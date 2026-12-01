import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import { normalizeImages, findCoverImage } from '@/lib/productImages';
import { validateWholesaleTiersInput } from '@/lib/wholesale';
import { validateAndNormalizeVariantsInput } from '@/lib/variants';
import { saveProductVariantsTx } from '@/lib/variantStock';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category');
    const departmentId = searchParams.get('departmentId');
    const subCategoryId = searchParams.get('subCategoryId');
    const productCategoryId = searchParams.get('productCategoryId');
    const archivedParam = searchParams.get('archived');
    const includeArchived = archivedParam === 'true';
    const archivedOnly = archivedParam === 'only';
    const includeOrigins = searchParams.get('includeOrigins') === 'true';

    if (includeArchived || archivedOnly || includeOrigins) {
      await requirePermission(request, ['products:view', 'products:manage']);
    }

    const where = {};
    if (archivedOnly) {
      where.isArchived = true;
    } else if (!includeArchived) {
      where.isArchived = false;
    }
    if (departmentId && departmentId !== 'all') {
      where.departmentId = departmentId;
    }
    if (subCategoryId && subCategoryId !== 'all') {
      where.subCategoryId = subCategoryId;
    }
    if (productCategoryId && productCategoryId !== 'all') {
      where.productCategoryId = productCategoryId;
    }

    const products = await prisma.product.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        department: true,
        subCategory: true,
        productCategory: true,
        variants: { orderBy: { displayOrder: 'asc' } },
        ...(includeOrigins
          ? {
              stockInjections: {
                orderBy: { injectedAt: 'desc' },
                take: 15,
                select: {
                  id: true,
                  rackCode: true,
                  sourcePondCode: true,
                  sourceBatchCode: true,
                  speciesName: true,
                  strain: true,
                  formType: true,
                  grade: true,
                  variantSize: true,
                  quantityInjected: true,
                  computedAgeLabel: true,
                  injectedByName: true,
                  injectedAt: true,
                },
              },
            }
          : {}),
      },
    });

    let filtered = products;
    if (category && category !== 'Semua') {
      filtered = products.filter(p => p.form.toLowerCase() === category.toLowerCase());
    }

    return NextResponse.json(filtered, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}

export async function POST(request) {
  try {
    await requirePermission(request, ['products:create', 'products:manage']);
    const {
      name, price, category, form, coloration, description,
      image, images, isPremium, statsForm, age, statsSpirit,
      quantity, variants, soldCount,
      videoUrl, isDailyDrop, dropNumber,
      departmentId, subCategoryId, productCategoryId, brand, weight,
      isWholesale, wholesaleTiers,
    } = await request.json();

    const gallery = normalizeImages(images, image, videoUrl);
    const coverImage = findCoverImage(gallery, image);

    let resolvedProductCategory = null;
    if (productCategoryId) {
      resolvedProductCategory = await prisma.productCategory.findUnique({
        where: { id: productCategoryId },
        select: { id: true, name: true, subCategoryId: true },
      });
      if (!resolvedProductCategory) {
        return NextResponse.json({ error: 'Sub-kategori produk tidak ditemukan.' }, { status: 400 });
      }
    }

    // Fallback defaults for dry goods / equipment
    const finalForm = resolvedProductCategory?.name || (form && form.trim()) || 'Standard';
    const finalColoration = (coloration && coloration.trim()) || 'Standard';
    const finalCategory = resolvedProductCategory?.name || (category && category.trim()) || 'Umum';

    if (!name || price === undefined || !description || gallery.length === 0) {
      return NextResponse.json({ error: 'Data produk tidak lengkap (nama, harga, deskripsi, dan minimal 1 foto wajib diisi).' }, { status: 400 });
    }

    let finalIsWholesale = false;
    let finalWholesaleTiers = null;
    if (Boolean(isWholesale)) {
      const wholesaleValidation = validateWholesaleTiersInput(wholesaleTiers, price);
      if (!wholesaleValidation.valid) {
        return NextResponse.json({ error: wholesaleValidation.error }, { status: 400 });
      }
      finalIsWholesale = true;
      finalWholesaleTiers = wholesaleValidation.tiers;
    }

    const rawVariants = Array.isArray(variants) ? variants : [];
    const variantValidation = validateAndNormalizeVariantsInput(rawVariants);
    if (!variantValidation.valid) {
      return NextResponse.json({ error: variantValidation.error }, { status: 400 });
    }
    const normalizedVariants = variantValidation.variants;

    const initialTotalStock = normalizedVariants.length > 0
      ? 0
      : (quantity !== undefined ? Math.max(0, parseInt(quantity) || 0) : 1);

    const newProduct = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          name,
          price: parseFloat(price),
          category: finalCategory,
          form: finalForm,
          coloration: finalColoration,
          description,
          image: coverImage,
          images: gallery,
          videoUrl: videoUrl || null,
          isDailyDrop: Boolean(isDailyDrop),
          dropNumber: dropNumber || null,
          isPremium: Boolean(isPremium),
          statsForm: statsForm || 'COMP',
          age: age || '4 Month',
          statsSpirit: statsSpirit || 'Aktif',
          quantity: initialTotalStock,
          isSold: initialTotalStock === 0,
          soldCount: soldCount !== undefined ? Math.max(0, parseInt(soldCount) || 0) : 0,
          ...(departmentId ? { department: { connect: { id: departmentId } } } : {}),
          ...(subCategoryId ? { subCategory: { connect: { id: subCategoryId } } } : {}),
          ...(resolvedProductCategory ? { productCategory: { connect: { id: resolvedProductCategory.id } } } : {}),
          brand: brand ? brand.trim() : null,
          weight: weight !== undefined ? Math.max(50, parseInt(weight) || 1000) : 1000,
          isWholesale: finalIsWholesale,
          wholesaleTiers: finalWholesaleTiers,
        },
      });

      if (normalizedVariants.length > 0) {
        const { totalStock } = await saveProductVariantsTx(tx, created.id, normalizedVariants);
        await tx.product.update({
          where: { id: created.id },
          data: {
            quantity: totalStock,
            isSold: totalStock === 0,
          },
        });
      }

      return tx.product.findUnique({
        where: { id: created.id },
        include: {
          department: true,
          subCategory: true,
          productCategory: true,
          variants: { orderBy: { displayOrder: 'asc' } },
        },
      });
    });

    return NextResponse.json(newProduct, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}
