import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff } from '@/lib/permissions';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  badRequest,
  computeRealTimeFishAge,
  forbidden,
  formatRackGroup,
  getFarmCapabilities,
  handleFarmApiError,
  normalizeText,
  notFound,
  parseLegacySizes,
  parsePositiveInt,
} from '@/lib/farmInventory';
import { isBundleVariant } from '@/lib/variants';
import { syncBundleVariantsAndProductTx } from '@/lib/variantStock';

export async function POST(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canInjectCatalog) {
      throw forbidden('Izin menyuntikkan stok dari Rak ke Katalog Produk diperlukan.');
    }

    const { id: rackGroupId } = await context.params;
    const body = await request.json();
    const productId = normalizeText(body.productId, 64);
    if (!productId) {
      throw badRequest('Pilih produk yang sudah terdaftar di Katalog terlebih dahulu.');
    }

    const quantity = parsePositiveInt(body.quantity, 'Jumlah ekor disuntik', 50000);
    const productVariantId = normalizeText(body.productVariantId, 64) || null;
    const legacySizeLabel = normalizeText(body.legacySizeLabel, 40) || null;
    const notes = normalizeText(body.notes, 500) || null;

    const result = await prisma.$transaction(async (tx) => {
      const rack = await tx.fishRackGroup.findUnique({ where: { id: rackGroupId } });
      if (!rack) throw notFound('Grup blok rak tidak ditemukan.');
      if (rack.qcStatus !== 'READY_FOR_SALE') {
        throw badRequest('Hanya grup rak berstatus "Siap Jual" yang dapat disuntik ke Katalog Produk.');
      }
      if (rack.currentQty < quantity) {
        throw badRequest(`Sisa stok di rak ${rack.rackCode} hanya ${rack.currentQty} ekor.`);
      }

      const product = await tx.product.findUnique({
        where: { id: productId },
        include: {
          variants: { orderBy: { displayOrder: 'asc' } },
          department: { select: { id: true, name: true, isLiveFish: true } },
        },
      });
      if (!product) {
        throw notFound('Produk katalog tujuan tidak ditemukan. Tambahkan produk di halaman Katalog terlebih dahulu.');
      }
      if (product.isArchived) {
        throw badRequest(
          `Produk "${product.name}" sedang berada di Recycle Bin. Pulihkan produk terlebih dahulu sebelum menyuntikkan stok.`
        );
      }

      const now = new Date();
      const realTimeAge = computeRealTimeFishAge(rack.hatchDate, now);
      const nextRackQty = rack.currentQty - quantity;

      const atomicRackUpdate = await tx.fishRackGroup.updateMany({
        where: {
          id: rack.id,
          qcStatus: 'READY_FOR_SALE',
          currentQty: { gte: quantity },
        },
        data: {
          currentQty: { decrement: quantity },
          injectedQty: { increment: quantity },
          qcStatus: nextRackQty === 0 ? 'EMPTY' : 'READY_FOR_SALE',
        },
      });
      if (atomicRackUpdate.count === 0) {
        throw badRequest('Stok rak berubah bersamaan atau tidak mencukupi. Silakan muat ulang.');
      }

      let resolvedVariantId = null;
      let resolvedVariantSize = null;

      if (Array.isArray(product.variants) && product.variants.length > 0) {
        if (!productVariantId) {
          throw badRequest(`Produk "${product.name}" memiliki varian ukuran. Pilih varian tujuan terlebih dahulu.`);
        }
        const targetVariant = product.variants.find((v) => v.id === productVariantId);
        if (!targetVariant) {
          throw badRequest('Varian ukuran tidak cocok dengan produk yang dipilih.');
        }
        if (isBundleVariant(targetVariant)) {
          throw badRequest(`Varian "${targetVariant.size}" adalah varian paket (bundle). Suntikkan stok ke varian komponennya (misal Male/Female).`);
        }

        await tx.productVariant.update({
          where: { id: targetVariant.id },
          data: { stock: { increment: quantity } },
        });

        await syncBundleVariantsAndProductTx(tx, product.id);

        await tx.product.update({
          where: { id: product.id },
          data: {
            age: realTimeAge.label,
          },
        });

        resolvedVariantId = targetVariant.id;
        resolvedVariantSize = targetVariant.size;
      } else {
        const legacySizes = parseLegacySizes(product.sizes);
        if (legacySizes.length > 0) {
          if (!legacySizeLabel) {
            throw badRequest(`Pilih ukuran target untuk produk "${product.name}".`);
          }
          const matchedIndex = legacySizes.findIndex(
            (s) => String(s.size || '').toLowerCase() === legacySizeLabel.toLowerCase()
          );
          if (matchedIndex === -1) {
            throw badRequest('Ukuran yang dipilih tidak ditemukan pada produk ini.');
          }
          const updatedSizes = legacySizes.map((s, idx) =>
            idx === matchedIndex
              ? { ...s, quantity: (parseInt(s.quantity, 10) || 0) + quantity }
              : s
          );
          const totalStock = updatedSizes.reduce(
            (sum, s) => sum + (parseInt(s.quantity, 10) || 0),
            0
          );

          await tx.product.update({
            where: { id: product.id },
            data: {
              sizes: updatedSizes,
              quantity: totalStock,
              isSold: totalStock === 0,
              age: realTimeAge.label,
            },
          });

          resolvedVariantSize = legacySizes[matchedIndex].size;
        } else {
          const nextProductQty = Math.max(0, (product.quantity || 0) + quantity);
          await tx.product.update({
            where: { id: product.id },
            data: {
              quantity: nextProductQty,
              isSold: nextProductQty === 0,
              age: realTimeAge.label,
            },
          });
        }
      }

      const injection = await tx.fishStockInjection.create({
        data: {
          rackGroupId: rack.id,
          productId: product.id,
          productVariantId: resolvedVariantId,
          variantSize: resolvedVariantSize || rack.variantLabel || null,
          quantityInjected: quantity,
          rackCode: rack.rackCode,
          sourcePondCode: rack.sourcePondCode,
          sourceBatchCode: rack.sourceBatchCode,
          speciesName: rack.speciesName,
          strain: rack.strain,
          formType: rack.formType,
          grade: rack.grade,
          computedAgeDays: realTimeAge.days,
          computedAgeLabel: realTimeAge.label,
          injectedById: session.id,
          injectedByName: session.name || session.email || 'Staf Farm',
          notes,
        },
      });

      const refreshedRack = await tx.fishRackGroup.findUnique({
        where: { id: rack.id },
        include: {
          pondBatch: {
            select: { id: true, batchCode: true, pond: { select: { code: true, name: true } } },
          },
          injections: {
            orderBy: { injectedAt: 'desc' },
            take: 10,
            include: { product: { select: { id: true, name: true } } },
          },
        },
      });

      return { refreshedRack, injection };
    });

    await broadcastTasksSync('farm', 'stock_injected');

    return NextResponse.json(
      {
        rackGroup: formatRackGroup(result.refreshedRack),
        injection: result.injection,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleFarmApiError(error, 'POST /api/farm/racks/[id]/inject');
  }
}
