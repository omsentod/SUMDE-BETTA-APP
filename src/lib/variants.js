/**
 * Utilitas Varian Produk, Satuan Ekor (unitCount), & Paket Gabungan (bundleItems)
 *
 * Pure module (tanpa React, tanpa Prisma) — aman dipakai di client & server.
 *
 * Dua mode varian:
 * 1. Varian Mandiri (standalone): punya `stock` fisik sendiri, dan `unitCount`
 *    menentukan jumlah ekor per 1 unit pembelian (default 1, misal Pair = 2,
 *    Partai 5 Ekor = 5). Membeli 1 unit memotong `stock` varian sebesar 1,
 *    tetapi menghitung `1 * unitCount` ekor untuk ongkir, tier partai, & soldCount.
 * 2. Varian Paket (bundle): `bundleItems` berisi daftar komponen varian mandiri
 *    di produk yang sama, misal `[{ size: 'Male', qty: 1 }, { size: 'Female', qty: 1 }]`.
 *    Stok varian paket dihitung otomatis dari komponennya (`min(floor(stock / qty))`),
 *    tidak dihitung ganda ke total stok produk, dan pembeliannya memotong stok
 *    masing-masing varian komponen secara proporsional.
 */

/**
 * Normalisasi dan parsing aman untuk `bundleItems`.
 * @param {any} raw
 * @returns {Array<{ variantId: string|null, size: string, qty: number }>}
 */
export function parseBundleItems(raw) {
  if (!raw) return [];
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];

  return parsed
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const variantId = typeof item.variantId === 'string' && item.variantId.trim()
        ? item.variantId.trim()
        : null;
      const size = typeof item.size === 'string' ? item.size.trim() : '';
      const qty = parseInt(item.qty, 10);
      if ((!variantId && !size) || !Number.isInteger(qty) || qty < 1) {
        return null;
      }
      return { variantId, size, qty };
    })
    .filter(Boolean);
}

/**
 * Apakah varian merupakan varian paket/bundle yang mengambil stok dari varian lain?
 * @param {Object|null|undefined} variant
 * @returns {boolean}
 */
export function isBundleVariant(variant) {
  return parseBundleItems(variant?.bundleItems).length > 0;
}

/**
 * Mengembalikan jumlah ekor fisik per 1 unit pembelian varian (>= 1).
 * @param {Object|null|undefined} variant
 * @returns {number}
 */
export function getVariantUnitCount(variant) {
  const n = parseInt(variant?.unitCount, 10);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/**
 * Mencari varian komponen dari daftar varian produk (cocokkan `variantId` dulu, lalu `size`).
 * @param {Array} allVariants
 * @param {{ variantId?: string|null, size?: string }} component
 * @returns {Object|null}
 */
export function findComponentVariant(allVariants, component) {
  if (!Array.isArray(allVariants) || !component) return null;
  if (component.variantId) {
    const byId = allVariants.find((v) => v.id && v.id === component.variantId);
    if (byId) return byId;
  }
  if (component.size) {
    const targetSize = component.size.trim().toLowerCase();
    const bySize = allVariants.find(
      (v) => String(v.size || '').trim().toLowerCase() === targetSize
    );
    if (bySize) return bySize;
  }
  return null;
}

/**
 * Menghitung stok efektif varian paket/bundle berdasarkan stok varian komponennya.
 * @param {any} rawBundleItems
 * @param {Array} allVariants
 * @returns {number}
 */
export function computeBundleStock(rawBundleItems, allVariants) {
  const items = parseBundleItems(rawBundleItems);
  if (items.length === 0 || !Array.isArray(allVariants) || allVariants.length === 0) {
    return 0;
  }

  let minAvailable = Infinity;
  for (const comp of items) {
    const target = findComponentVariant(allVariants, comp);
    if (!target || isBundleVariant(target)) {
      return 0;
    }
    const targetStock = Math.max(0, parseInt(target.stock ?? target.quantity, 10) || 0);
    const possible = Math.floor(targetStock / comp.qty);
    if (possible < minAvailable) {
      minAvailable = possible;
    }
  }

  return Number.isFinite(minAvailable) ? Math.max(0, minAvailable) : 0;
}

/**
 * Menghitung jumlah ekor otomatis untuk varian paket berdasarkan komponennya.
 * Contoh: 1 Male (unitCount=1) + 1 Female (unitCount=1) => 2 ekor.
 * @param {any} rawBundleItems
 * @param {Array} allVariants
 * @returns {number}
 */
export function computeBundleUnitCount(rawBundleItems, allVariants) {
  const items = parseBundleItems(rawBundleItems);
  if (items.length === 0) return 1;

  let total = 0;
  for (const comp of items) {
    const target = findComponentVariant(allVariants, comp);
    const compUnit = target ? getVariantUnitCount(target) : 1;
    total += comp.qty * compUnit;
  }
  return Math.max(1, total);
}

/**
 * Mengembalikan salinan daftar varian di mana stok varian bundle sudah disinkronkan
 * dengan stok komponen mandirinya.
 * @param {Array} variants
 * @returns {Array}
 */
export function resolveVariantsWithComputedBundles(variants) {
  if (!Array.isArray(variants) || variants.length === 0) return [];
  return variants.map((v) => {
    const bundleItems = parseBundleItems(v?.bundleItems);
    if (bundleItems.length === 0) {
      return {
        ...v,
        unitCount: getVariantUnitCount(v),
        bundleItems: null,
      };
    }
    return {
      ...v,
      unitCount: getVariantUnitCount(v),
      bundleItems,
      stock: computeBundleStock(bundleItems, variants),
    };
  });
}

/**
 * Menghitung total stok produk dari daftar varian tanpa menghitung ganda varian paket.
 * @param {Array} variants
 * @param {number} fallbackQuantity
 * @returns {number}
 */
export function computeProductTotalStock(variants, fallbackQuantity = 0) {
  if (!Array.isArray(variants) || variants.length === 0) {
    return Math.max(0, parseInt(fallbackQuantity, 10) || 0);
  }
  return variants.reduce((sum, v) => {
    if (isBundleVariant(v)) return sum;
    return sum + Math.max(0, parseInt(v?.stock ?? v?.quantity, 10) || 0);
  }, 0);
}

/**
 * Validasi dan normalisasi payload array varian dari admin form / API.
 * @param {Array} rawVariants
 * @returns {{ valid: boolean, error?: string, variants?: Array }}
 */
export function validateAndNormalizeVariantsInput(rawVariants) {
  if (!Array.isArray(rawVariants)) {
    return { valid: true, variants: [] };
  }

  const sizeSet = new Set();
  const normalized = [];

  for (const raw of rawVariants) {
    const size = String(raw?.size || '').trim();
    if (!size) {
      return { valid: false, error: 'Nama varian tidak boleh kosong.' };
    }
    const sizeKey = size.toLowerCase();
    if (sizeSet.has(sizeKey)) {
      return { valid: false, error: `Nama varian "${size}" tidak boleh duplikat.` };
    }
    sizeSet.add(sizeKey);

    const parsedUnit = raw?.unitCount === undefined || raw?.unitCount === null || raw?.unitCount === ''
      ? 1
      : parseInt(raw.unitCount, 10);
    if (!Number.isInteger(parsedUnit) || parsedUnit < 1 || parsedUnit > 1000) {
      return {
        valid: false,
        error: `Satuan isi ekor pada varian "${size}" harus bilangan bulat 1–1000.`,
      };
    }

    const parsedStock = Math.max(0, parseInt(raw?.stock, 10) || 0);
    const parsedPrice =
      raw?.price !== undefined && raw?.price !== null && raw?.price !== ''
        ? parseFloat(raw.price)
        : null;
    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      return { valid: false, error: `Harga varian "${size}" tidak valid.` };
    }

    const rawBundle = raw?.bundleItems;
    let bundleItems = null;
    if (rawBundle !== undefined && rawBundle !== null) {
      if (Array.isArray(rawBundle) && rawBundle.length > 0) {
        bundleItems = [];
        for (const item of rawBundle) {
          const qty = parseInt(item?.qty, 10);
          const compSize = String(item?.size || '').trim();
          const compId = typeof item?.variantId === 'string' && item.variantId.trim()
            ? item.variantId.trim()
            : null;
          if ((!compSize && !compId) || !Number.isInteger(qty) || qty < 1 || qty > 1000) {
            return {
              valid: false,
              error: `Komponen paket pada varian "${size}" harus memiliki varian tujuan dan jumlah 1–1000.`,
            };
          }
          bundleItems.push({ variantId: compId, size: compSize, qty });
        }
      }
    }

    normalized.push({
      id: typeof raw?.id === 'string' && raw.id.trim() ? raw.id.trim() : undefined,
      size,
      stock: parsedStock,
      price: parsedPrice,
      imageUrl: raw?.imageUrl ? String(raw.imageUrl).trim() : null,
      unitCount: parsedUnit,
      bundleItems,
    });
  }

  // Validasi referensi komponen paket (tidak boleh merujuk diri sendiri,
  // tidak boleh duplikat komponen, dan komponen tidak boleh berupa paket lain).
  for (const v of normalized) {
    if (!v.bundleItems || v.bundleItems.length === 0) continue;

    const seenCompKeys = new Set();
    for (const comp of v.bundleItems) {
      const target = findComponentVariant(normalized, comp);
      if (!target) {
        return {
          valid: false,
          error: `Komponen "${comp.size || comp.variantId}" pada varian paket "${v.size}" tidak ditemukan.`,
        };
      }
      if (target === v || target.size.toLowerCase() === v.size.toLowerCase()) {
        return {
          valid: false,
          error: `Varian paket "${v.size}" tidak boleh merujuk ke dirinya sendiri.`,
        };
      }
      if (target.bundleItems && target.bundleItems.length > 0) {
        return {
          valid: false,
          error: `Komponen "${target.size}" pada varian "${v.size}" tidak boleh berupa varian paket juga.`,
        };
      }
      const targetKey = target.size.toLowerCase();
      if (seenCompKeys.has(targetKey)) {
        return {
          valid: false,
          error: `Komponen "${target.size}" pada varian "${v.size}" tidak boleh duplikat.`,
        };
      }
      seenCompKeys.add(targetKey);
      comp.size = target.size;
      if (target.id) comp.variantId = target.id;
    }

    v.stock = computeBundleStock(v.bundleItems, normalized);
  }

  return { valid: true, variants: normalized };
}

/**
 * Validasi gabungan kebutuhan stok fisik lintas item dalam satu pesanan/keranjang.
 * Mencegah pembelian gabungan (misal 1 Male + 1 Pair) melebihi stok komponen Male.
 *
 * @param {Array<{ productId: string, variantId?: string|null, selectedSize?: string|null, quantity: number }>} items
 * @param {Map<string, Object>} productById
 * @returns {{ ok: boolean, error?: string }}
 */
export function validatePooledStockDemand(items, productById) {
  const demandByVariantId = new Map(); // variantId -> { needed, variant, product }
  const demandByProductId = new Map(); // productId -> { needed, product }

  for (const item of items) {
    if (!item?.productId) continue;
    const product = productById.get(item.productId);
    if (!product) {
      return { ok: false, error: `Produk ${item.productId} tidak ditemukan.` };
    }
    if (product.isArchived) {
      return { ok: false, error: `Produk "${product.name}" sudah tidak tersedia.` };
    }

    const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
    const variants = Array.isArray(product.variants) ? product.variants : [];

    if (variants.length > 0) {
      let variant = null;
      if (item.variantId) {
        variant = variants.find((v) => v.id === item.variantId) || null;
      }
      if (!variant && item.selectedSize) {
        variant = variants.find((v) => v.size === item.selectedSize) || null;
      }
      if (!variant) {
        return {
          ok: false,
          error: item.selectedSize
            ? `Varian "${item.selectedSize}" tidak ditemukan untuk "${product.name}".`
            : `Silakan pilih varian untuk "${product.name}".`,
        };
      }

      const bundleItems = parseBundleItems(variant.bundleItems);
      if (bundleItems.length > 0) {
        for (const comp of bundleItems) {
          const target = findComponentVariant(variants, comp);
          if (!target) {
            return {
              ok: false,
              error: `Komponen stok untuk varian "${variant.size}" pada "${product.name}" tidak tersedia.`,
            };
          }
          const addNeeded = qty * comp.qty;
          const prev = demandByVariantId.get(target.id);
          demandByVariantId.set(target.id, {
            needed: (prev?.needed || 0) + addNeeded,
            variant: target,
            product,
          });
        }
      } else {
        const prev = demandByVariantId.get(variant.id);
        demandByVariantId.set(variant.id, {
          needed: (prev?.needed || 0) + qty,
          variant,
          product,
        });
      }
    } else {
      const prev = demandByProductId.get(product.id);
      demandByProductId.set(product.id, {
        needed: (prev?.needed || 0) + qty,
        product,
      });
    }
  }

  for (const { needed, variant, product } of demandByVariantId.values()) {
    const available = Math.max(0, parseInt(variant.stock, 10) || 0);
    if (available < needed) {
      return {
        ok: false,
        error: `Stok varian "${variant.size}" pada "${product.name}" tidak mencukupi (tersedia: ${available}, dibutuhkan: ${needed}).`,
      };
    }
  }

  for (const { needed, product } of demandByProductId.values()) {
    const available = Math.max(0, parseInt(product.quantity, 10) || 0);
    if (available < needed) {
      return {
        ok: false,
        error: `Stok produk "${product.name}" tidak mencukupi (tersedia: ${available}, dibutuhkan: ${needed}).`,
      };
    }
  }

  return { ok: true };
}
