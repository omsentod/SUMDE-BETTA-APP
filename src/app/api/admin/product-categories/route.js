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

export async function GET(request) {
  try {
    await requirePermission(request, ['products:view', 'products:manage']);

    const { searchParams } = new URL(request.url);
    const subCategoryId = searchParams.get('subCategoryId');

    const where = {};
    if (subCategoryId && subCategoryId !== 'all') {
      where.subCategoryId = subCategoryId;
    }

    const categories = await prisma.productCategory.findMany({
      where,
      orderBy: { orderIndex: 'asc' },
      include: {
        subCategory: {
          select: { id: true, name: true, slug: true, departmentId: true },
        },
        _count: {
          select: {
            products: {
              where: { isArchived: false },
            },
          },
        },
      },
    });

    return NextResponse.json(categories);
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}

export async function POST(request) {
  try {
    await requirePermission(request, ['products:create', 'products:manage']);

    const body = await request.json();
    const { subCategoryId, name, slug, description, image, orderIndex } = body;

    if (!subCategoryId) {
      return NextResponse.json({ error: 'Jenis / Kategori induk (Tingkat 2) wajib dipilih.' }, { status: 400 });
    }

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Nama sub-kategori (Tingkat 3) wajib diisi.' }, { status: 400 });
    }

    const parentSub = await prisma.subCategory.findUnique({ where: { id: subCategoryId } });
    if (!parentSub) {
      return NextResponse.json({ error: 'Jenis / Kategori induk tidak ditemukan.' }, { status: 404 });
    }

    const finalSlug = slug && slug.trim() ? slugify(slug) : slugify(name);
    if (!finalSlug) {
      return NextResponse.json({ error: 'Nama sub-kategori tidak valid.' }, { status: 400 });
    }

    const existing = await prisma.productCategory.findUnique({
      where: {
        subCategoryId_slug: {
          subCategoryId,
          slug: finalSlug,
        },
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: `Sub-kategori "${name.trim()}" sudah ada di jenis "${parentSub.name}".` },
        { status: 400 }
      );
    }

    let finalOrderIndex = orderIndex !== undefined ? parseInt(orderIndex, 10) || 0 : 0;
    if (orderIndex === undefined) {
      const maxOrder = await prisma.productCategory.findFirst({
        where: { subCategoryId },
        orderBy: { orderIndex: 'desc' },
        select: { orderIndex: true },
      });
      finalOrderIndex = maxOrder ? maxOrder.orderIndex + 1 : 0;
    }

    const created = await prisma.productCategory.create({
      data: {
        subCategoryId,
        name: name.trim(),
        slug: finalSlug,
        description: description ? description.trim() : null,
        image: image && typeof image === 'string' && image.trim() ? image.trim() : null,
        orderIndex: finalOrderIndex,
      },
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

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}
