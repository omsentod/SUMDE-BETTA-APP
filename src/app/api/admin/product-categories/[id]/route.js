import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

function slugify(text) {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w\-]+/g, '')
    .replace(/\-\-+/g, '-');
}

export async function PUT(request, { params }) {
  try {
    await requirePermission(request, ['products:update', 'products:manage']);
    const { id } = await params;
    const body = await request.json();
    const { name, slug, description, image, orderIndex, subCategoryId } = body;

    const existing = await prisma.productCategory.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Sub-kategori tidak ditemukan.' }, { status: 404 });
    }

    const targetSubId = subCategoryId || existing.subCategoryId;
    if (subCategoryId && subCategoryId !== existing.subCategoryId) {
      const parentSub = await prisma.subCategory.findUnique({ where: { id: subCategoryId } });
      if (!parentSub) {
        return NextResponse.json({ error: 'Jenis / Kategori induk tidak ditemukan.' }, { status: 404 });
      }
    }

    const dataToUpdate = {};
    if (subCategoryId !== undefined) dataToUpdate.subCategoryId = subCategoryId;
    if (name !== undefined) {
      const trimmed = name.trim();
      if (!trimmed) {
        return NextResponse.json({ error: 'Nama sub-kategori wajib diisi.' }, { status: 400 });
      }
      dataToUpdate.name = trimmed;
    }
    if (description !== undefined) dataToUpdate.description = description ? description.trim() : null;
    if (image !== undefined) dataToUpdate.image = image && typeof image === 'string' && image.trim() ? image.trim() : null;
    if (orderIndex !== undefined) dataToUpdate.orderIndex = parseInt(orderIndex, 10) || 0;

    const nextSlugSource = slug !== undefined && slug.trim() ? slug : (name !== undefined && slug === undefined ? name : null);
    if (nextSlugSource) {
      const finalSlug = slugify(nextSlugSource);
      if (finalSlug && (finalSlug !== existing.slug || targetSubId !== existing.subCategoryId)) {
        const conflict = await prisma.productCategory.findUnique({
          where: {
            subCategoryId_slug: {
              subCategoryId: targetSubId,
              slug: finalSlug,
            },
          },
        });
        if (conflict && conflict.id !== id) {
          return NextResponse.json({ error: `Sub-kategori dengan slug "${finalSlug}" sudah ada di jenis ini.` }, { status: 400 });
        }
        dataToUpdate.slug = finalSlug;
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.productCategory.update({
        where: { id },
        data: dataToUpdate,
        include: {
          _count: {
            select: {
              products: {
                where: { isArchived: false },
              },
            },
          },
        },
      });

      if (dataToUpdate.name && dataToUpdate.name !== existing.name) {
        await Promise.all([
          tx.product.updateMany({
            where: { productCategoryId: id },
            data: { form: row.name, category: row.name },
          }),
          tx.breedingProgram.updateMany({
            where: { productCategoryId: id },
            data: { formType: row.name },
          }),
          tx.fishPondBatch.updateMany({
            where: { productCategoryId: id },
            data: { formType: row.name },
          }),
          tx.fishRackGroup.updateMany({
            where: { productCategoryId: id },
            data: { formType: row.name },
          }),
        ]);
      }

      return row;
    });

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const session = await requirePermission(request, ['products:delete', 'products:manage']);
    const { id } = await params;

    const existing = await prisma.productCategory.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Sub-kategori tidak ditemukan.' }, { status: 404 });
    }

    const activeProductsCount = await prisma.product.count({
      where: {
        productCategoryId: id,
        isArchived: false,
      },
    });

    if (activeProductsCount > 0) {
      return NextResponse.json(
        {
          error: `Sub-kategori "${existing.name}" tidak dapat dihapus karena masih digunakan oleh ${activeProductsCount} produk aktif. Pindahkan atau hapus produk aktif terlebih dahulu.`,
        },
        { status: 400 }
      );
    }

    await prisma.product.updateMany({
      where: { productCategoryId: id },
      data: { productCategoryId: null },
    });

    const { moveToRecycleBin } = await import('@/lib/recycleBin');
    await moveToRecycleBin({
      entityType: 'PRODUCT_CATEGORY',
      entityId: id,
      name: existing.name,
      summary: `Sub-Kategori • Slug: ${existing.slug}`,
      data: existing,
      deletedBy: session?.name || session?.email || 'Admin',
    });

    await prisma.productCategory.delete({ where: { id } });

    return NextResponse.json({ message: `Sub-kategori "${existing.name}" dipindahkan ke Recycle Bin.` });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}
