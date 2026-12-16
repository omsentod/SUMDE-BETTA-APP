import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff } from '@/lib/permissions';
import {
  forbidden,
  formatBreedingProgram,
  formatPond,
  formatRackGroup,
  getFarmCapabilities,
  handleFarmApiError,
  parseLegacySizes,
} from '@/lib/farmInventory';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request) {
  try {
    const session = await requireInternalStaff(request);
    const capabilities = await getFarmCapabilities(session);

    if (!capabilities.canViewAny) {
      throw forbidden('Anda tidak memiliki izin mengakses modul Kartu Stok Ikan & Farm.');
    }

    const now = new Date();

    const liveSpeciesRows = await prisma.subCategory.findMany({
      where: {
        department: { isLiveFish: true },
      },
      include: {
        department: { select: { id: true, name: true } },
        categories: {
          orderBy: [{ orderIndex: 'asc' }, { name: 'asc' }],
          select: { id: true, name: true, slug: true, subCategoryId: true },
        },
      },
      orderBy: [{ department: { orderIndex: 'asc' } }, { orderIndex: 'asc' }, { name: 'asc' }],
    });

    const [breedingRows, pondRows, rackRows, productRows, injectionRows] = await Promise.all([
      capabilities.canViewProgram
        ? prisma.breedingProgram.findMany({
            include: {
              pondBatches: { select: { id: true } },
              productCategory: { select: { id: true, name: true, slug: true } },
            },
            orderBy: [{ createdAt: 'desc' }],
          })
        : Promise.resolve([]),
      capabilities.canViewPonds || capabilities.canViewProgram
        ? prisma.fishPond.findMany({
            include: {
              batches: {
                include: {
                  pond: { select: { id: true, code: true, name: true } },
                  productCategory: { select: { id: true, name: true, slug: true } },
                },
                orderBy: [{ status: 'asc' }, { pouredDate: 'desc' }],
              },
            },
            orderBy: [{ code: 'asc' }],
          })
        : Promise.resolve([]),
      capabilities.canViewRacks || capabilities.canViewPonds
        ? prisma.fishRackGroup.findMany({
            include: {
              pondBatch: {
                select: {
                  id: true,
                  batchCode: true,
                  pond: { select: { code: true, name: true } },
                },
              },
              productCategory: { select: { id: true, name: true, slug: true } },
              injections: {
                orderBy: { injectedAt: 'desc' },
                take: 10,
                include: {
                  product: { select: { id: true, name: true } },
                },
              },
            },
            orderBy: [{ qcStatus: 'desc' }, { rackCode: 'asc' }, { createdAt: 'desc' }],
          })
        : Promise.resolve([]),
      capabilities.canViewRacks
        ? prisma.product.findMany({
            where: {
              isArchived: false,
              OR: [
                { department: { isLiveFish: true } },
                { departmentId: null },
              ],
            },
            include: {
              department: { select: { id: true, name: true, isLiveFish: true } },
              subCategory: { select: { id: true, name: true } },
              productCategory: { select: { id: true, name: true, slug: true } },
              variants: { orderBy: { displayOrder: 'asc' } },
              stockInjections: {
                orderBy: { injectedAt: 'desc' },
                take: 25,
              },
            },
            orderBy: [{ createdAt: 'desc' }],
          })
        : Promise.resolve([]),
      capabilities.canViewRacks
        ? prisma.fishStockInjection.findMany({
            orderBy: { injectedAt: 'desc' },
            take: 30,
            include: {
              product: { select: { id: true, name: true, image: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const catalogProducts = productRows.map((p) => {
      const legacySizes = parseLegacySizes(p.sizes);
      return {
        id: p.id,
        name: p.name,
        image: p.image,
        price: p.price,
        form: p.form,
        coloration: p.coloration,
        age: p.age,
        quantity: p.quantity,
        isSold: p.isSold,
        isPremium: p.isPremium,
        isArchived: p.isArchived,
        departmentId: p.departmentId || null,
        departmentName: p.department?.name || null,
        subCategoryId: p.subCategoryId || null,
        subCategoryName: p.subCategory?.name || null,
        productCategoryId: p.productCategoryId || null,
        productCategoryName: p.productCategory?.name || null,
        variants: Array.isArray(p.variants)
          ? p.variants.map((v) => ({
              id: v.id,
              size: v.size,
              stock: v.stock,
              price: v.price ?? null,
            }))
          : [],
        legacySizes,
        stockInjections: Array.isArray(p.stockInjections)
          ? p.stockInjections.map((inj) => ({
              id: inj.id,
              rackGroupId: inj.rackGroupId,
              rackCode: inj.rackCode,
              sourcePondCode: inj.sourcePondCode,
              sourceBatchCode: inj.sourceBatchCode,
              speciesName: inj.speciesName,
              strain: inj.strain,
              formType: inj.formType,
              grade: inj.grade,
              variantSize: inj.variantSize,
              quantityInjected: inj.quantityInjected,
              computedAgeDays: inj.computedAgeDays,
              computedAgeLabel: inj.computedAgeLabel,
              injectedByName: inj.injectedByName,
              injectedAt: inj.injectedAt ? new Date(inj.injectedAt).toISOString() : null,
            }))
          : [],
      };
    });

    return NextResponse.json({
      capabilities,
      liveSpecies: liveSpeciesRows.map((s) => ({
        id: s.id,
        name: s.name,
        slug: s.slug,
        departmentId: s.departmentId,
        departmentName: s.department?.name || 'Ikan Hias',
        categories: Array.isArray(s.categories) ? s.categories : [],
      })),
      breedingPrograms: capabilities.canViewProgram
        ? breedingRows.map(formatBreedingProgram)
        : [],
      ponds: capabilities.canViewPonds
        ? pondRows.map((p) => formatPond(p, now))
        : capabilities.canViewProgram
        ? pondRows.map((p) => {
            const formatted = formatPond(p, now);
            return {
              id: formatted.id,
              code: formatted.code,
              name: formatted.name,
              blockArea: formatted.blockArea,
              capacity: formatted.capacity,
              hasActiveBatch: formatted.hasActiveBatch,
              activeBatchCount: formatted.activeBatchCount,
              totalCurrentQty: formatted.totalCurrentQty,
              remainingCapacity: formatted.remainingCapacity,
              hasMixedStrains: formatted.hasMixedStrains,
              strainSummary: formatted.strainSummary,
              speciesName: formatted.speciesName,
              subCategoryId: formatted.subCategoryId,
              minAgeDays: formatted.minAgeDays,
              maxAgeDays: formatted.maxAgeDays,
              ageSpreadDays: formatted.ageSpreadDays,
              activeBatches: formatted.activeBatches.map((b) => ({
                id: b.id,
                batchCode: b.batchCode,
                strain: b.strain,
                speciesName: b.speciesName,
                subCategoryId: b.subCategoryId,
                currentQty: b.currentQty,
                hatchDate: b.hatchDate,
                computedAgeDays: b.computedAgeDays,
                computedAgeLabel: b.computedAgeLabel,
              })),
            };
          })
        : [],
      racks: capabilities.canViewRacks
        ? rackRows.map((r) => formatRackGroup(r, now))
        : [],
      catalogProducts,
      recentInjections: injectionRows.map((inj) => ({
        id: inj.id,
        productId: inj.productId,
        productName: inj.product?.name || 'Produk',
        productImage: inj.product?.image || null,
        rackCode: inj.rackCode,
        sourcePondCode: inj.sourcePondCode,
        sourceBatchCode: inj.sourceBatchCode,
        speciesName: inj.speciesName,
        strain: inj.strain,
        formType: inj.formType,
        grade: inj.grade,
        variantSize: inj.variantSize,
        quantityInjected: inj.quantityInjected,
        computedAgeLabel: inj.computedAgeLabel,
        injectedByName: inj.injectedByName,
        injectedAt: inj.injectedAt ? new Date(inj.injectedAt).toISOString() : null,
      })),
    });
  } catch (error) {
    return handleFarmApiError(error, 'GET /api/farm/overview');
  }
}
