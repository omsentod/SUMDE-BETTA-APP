import {
  parseBundleItems,
  isBundleVariant,
  getVariantUnitCount,
  findComponentVariant,
  computeBundleStock,
  computeProductTotalStock,
} from './variants.js';

/**
 * Menyinkronkan stok semua varian paket (bundle) dan `Product.quantity` / `isSold`
 * berdasarkan stok varian mandiri terbaru dalam transaksi.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {string} productId
 * @returns {Promise<{ totalStock: number, variants: Array }>}
 */
export async function syncBundleVariantsAndProductTx(tx, productId) {
  const variants = await tx.productVariant.findMany({
    where: { productId },
    orderBy: { displayOrder: 'asc' },
  });

  if (variants.length === 0) {
    return { totalStock: 0, variants: [] };
  }

  const updatedList = variants.map((v) => ({ ...v }));

  for (const v of updatedList) {
    const bundleItems = parseBundleItems(v.bundleItems);
    if (bundleItems.length === 0) continue;

    // Pastikan referensi `size` & `variantId` tetap sinkron jika komponen pernah di-rename
    const canonicalBundle = bundleItems.map((comp) => {
      const target = findComponentVariant(updatedList, comp);
      return target
        ? { variantId: target.id, size: target.size, qty: comp.qty }
        : comp;
    });
    const nextStock = computeBundleStock(canonicalBundle, updatedList);
    const bundleChanged = JSON.stringify(canonicalBundle) !== JSON.stringify(v.bundleItems);

    if (nextStock !== v.stock || bundleChanged) {
      v.stock = nextStock;
      v.bundleItems = canonicalBundle;
      await tx.productVariant.update({
        where: { id: v.id },
        data: {
          stock: nextStock,
          bundleItems: canonicalBundle,
        },
      });
    }
  }

  const totalStock = computeProductTotalStock(updatedList);
  await tx.product.update({
    where: { id: productId },
    data: {
      quantity: totalStock,
      isSold: totalStock === 0,
    },
  });

  return { totalStock, variants: updatedList };
}

/**
 * Menyimpan daftar varian yang sudah divalidasi oleh `validateAndNormalizeVariantsInput`
 * ke database dalam satu transaksi, menyelesaikan UUID komponen bundle, dan menghitung
 * ulang stok bundle serta `Product.quantity`.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {string} productId
 * @param {Array} normalizedVariants
 * @returns {Promise<{ totalStock: number, variants: Array }>}
 */
export async function saveProductVariantsTx(tx, productId, normalizedVariants) {
  const existingVariants = await tx.productVariant.findMany({
    where: { productId },
  });
  const existingById = new Map(existingVariants.map((v) => [v.id, v]));
  const existingBySize = new Map(
    existingVariants.map((v) => [String(v.size || '').trim().toLowerCase(), v])
  );

  // Tentukan ID existing yang dipertahankan (cocokkan id dulu, fallback nama size)
  const matchedExistingIds = new Set();
  const resolvedIncoming = normalizedVariants.map((v) => {
    let matched = v.id ? existingById.get(v.id) : null;
    if (!matched) {
      const candidate = existingBySize.get(v.size.toLowerCase());
      if (candidate && !matchedExistingIds.has(candidate.id)) {
        matched = candidate;
      }
    }
    if (matched) matchedExistingIds.add(matched.id);
    return { ...v, resolvedId: matched?.id || null };
  });

  const toDelete = existingVariants
    .filter((v) => !matchedExistingIds.has(v.id))
    .map((v) => v.id);

  if (toDelete.length > 0) {
    await tx.productVariant.deleteMany({
      where: { id: { in: toDelete } },
    });
  }

  // Pass 1: create/update setiap varian dengan `bundleItems: null` sementara
  // agar semua varian punya UUID final terlebih dahulu.
  const savedVariants = [];
  for (let idx = 0; idx < resolvedIncoming.length; idx++) {
    const v = resolvedIncoming[idx];
    const data = {
      size: v.size,
      stock: v.bundleItems && v.bundleItems.length > 0 ? 0 : v.stock,
      price: v.price,
      imageUrl: v.imageUrl || null,
      displayOrder: idx,
      unitCount: v.unitCount,
      bundleItems: null,
    };

    const row = v.resolvedId
      ? await tx.productVariant.update({
          where: { id: v.resolvedId },
          data,
        })
      : await tx.productVariant.create({
          data: { productId, ...data },
        });
    savedVariants.push({ row, incomingBundle: v.bundleItems });
  }

  const allSavedRows = savedVariants.map((x) => x.row);

  // Pass 2: resolve UUID komponen pada varian bundle & hitung stoknya.
  for (const entry of savedVariants) {
    if (!entry.incomingBundle || entry.incomingBundle.length === 0) continue;

    const canonicalBundle = entry.incomingBundle.map((comp) => {
      const target = findComponentVariant(allSavedRows, comp);
      return {
        variantId: target?.id || comp.variantId || null,
        size: target?.size || comp.size,
        qty: comp.qty,
      };
    });

    const computedStock = computeBundleStock(canonicalBundle, allSavedRows);
    entry.row.bundleItems = canonicalBundle;
    entry.row.stock = computedStock;

    await tx.productVariant.update({
      where: { id: entry.row.id },
      data: {
        bundleItems: canonicalBundle,
        stock: computedStock,
      },
    });
  }

  const totalStock = computeProductTotalStock(allSavedRows);
  return { totalStock, variants: allSavedRows };
}

/**
 * Mengurangi atau mengembalikan stok pesanan (mendukung varian mandiri, varian
 * paket/bundle, dan satuan unitCount untuk soldCount).
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {Object} order - Harus memuat `items`
 * @param {'decrement'|'restock'} direction
 */
export async function applyOrderStockDeltaTx(tx, order, direction = 'decrement') {
  const itemsByProductId = new Map();
  for (const item of order?.items || []) {
    if (!item?.productId) continue; // Custom TikTok Live item tidak memotong stok katalog web
    const list = itemsByProductId.get(item.productId) || [];
    list.push(item);
    itemsByProductId.set(item.productId, list);
  }

  for (const [productId, items] of itemsByProductId.entries()) {
    const product = await tx.product.findUnique({
      where: { id: productId },
      include: { variants: { orderBy: { displayOrder: 'asc' } } },
    });
    if (!product) continue;

    if (Array.isArray(product.variants) && product.variants.length > 0) {
      const deltaByVariantId = new Map();
      let soldFishDelta = 0;

      for (const item of items) {
        let variant = null;
        if (item.variantId) {
          variant = product.variants.find((v) => v.id === item.variantId) || null;
        } else if (item.selectedSize) {
          variant = product.variants.find((v) => v.size === item.selectedSize) || null;
        }

        const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
        const itemUnitCount = Math.max(
          1,
          parseInt(item.unitCount, 10) || (variant ? getVariantUnitCount(variant) : 1)
        );
        soldFishDelta += qty * itemUnitCount;

        if (!variant) continue;

        const bundleItems = parseBundleItems(variant.bundleItems);
        if (bundleItems.length > 0) {
          for (const comp of bundleItems) {
            const target = findComponentVariant(product.variants, comp);
            if (target) {
              deltaByVariantId.set(
                target.id,
                (deltaByVariantId.get(target.id) || 0) + qty * comp.qty
              );
            }
          }
        } else {
          deltaByVariantId.set(
            variant.id,
            (deltaByVariantId.get(variant.id) || 0) + qty
          );
        }
      }

      const updatedVariants = product.variants.map((v) => ({ ...v }));

      for (const [vId, delta] of deltaByVariantId.entries()) {
        const target = updatedVariants.find((v) => v.id === vId);
        if (!target) continue;
        const nextStock =
          direction === 'decrement'
            ? Math.max(0, target.stock - delta)
            : Math.max(0, target.stock + delta);
        target.stock = nextStock;
        await tx.productVariant.update({
          where: { id: vId },
          data: { stock: nextStock },
        });
      }

      for (const v of updatedVariants) {
        if (!isBundleVariant(v)) continue;
        const nextBundleStock = computeBundleStock(v.bundleItems, updatedVariants);
        if (nextBundleStock !== v.stock) {
          v.stock = nextBundleStock;
          await tx.productVariant.update({
            where: { id: v.id },
            data: { stock: nextBundleStock },
          });
        }
      }

      const newTotalQty = computeProductTotalStock(updatedVariants);
      const soldUpdate =
        direction === 'decrement'
          ? { soldCount: { increment: soldFishDelta } }
          : (() => {
              const decAmount = Math.min(product.soldCount || 0, soldFishDelta);
              return decAmount > 0 ? { soldCount: { decrement: decAmount } } : {};
            })();

      await tx.product.update({
        where: { id: product.id },
        data: {
          quantity: newTotalQty,
          isSold: newTotalQty === 0,
          ...soldUpdate,
        },
      });
    } else {
      const qtySum = items.reduce(
        (sum, it) => sum + Math.max(1, parseInt(it.quantity, 10) || 1),
        0
      );
      const fishSum = items.reduce(
        (sum, it) =>
          sum +
          Math.max(1, parseInt(it.quantity, 10) || 1) *
            Math.max(1, parseInt(it.unitCount, 10) || 1),
        0
      );
      const newTotalQty =
        direction === 'decrement'
          ? Math.max(0, product.quantity - qtySum)
          : Math.max(0, product.quantity + qtySum);

      const soldUpdate =
        direction === 'decrement'
          ? { soldCount: { increment: fishSum } }
          : (() => {
              const decAmount = Math.min(product.soldCount || 0, fishSum);
              return decAmount > 0 ? { soldCount: { decrement: decAmount } } : {};
            })();

      await tx.product.update({
        where: { id: product.id },
        data: {
          quantity: newTotalQty,
          isSold: newTotalQty === 0,
          ...soldUpdate,
        },
      });
    }
  }
}
