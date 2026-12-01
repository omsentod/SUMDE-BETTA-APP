import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff } from '@/lib/permissions';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  badRequest,
  forbidden,
  formatPond,
  getFarmCapabilities,
  handleFarmApiError,
  normalizeText,
  notFound,
  parsePositiveInt,
} from '@/lib/farmInventory';

export async function GET(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canViewPonds) {
      throw forbidden('Izin melihat kartu lubukan diperlukan.');
    }

    const { id } = await context.params;
    const pond = await prisma.fishPond.findUnique({
      where: { id },
      include: {
        batches: {
          include: {
            pond: { select: { id: true, code: true, name: true } },
            productCategory: { select: { id: true, name: true, slug: true } },
          },
          orderBy: [{ status: 'asc' }, { pouredDate: 'desc' }],
        },
      },
    });
    if (!pond) throw notFound('Kartu lubukan tidak ditemukan.');
    return NextResponse.json({ pond: formatPond(pond), capabilities: caps });
  } catch (error) {
    return handleFarmApiError(error, 'GET /api/farm/ponds/[id]');
  }
}

export async function PATCH(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManagePonds) {
      throw forbidden('Izin mengubah kartu lubukan diperlukan.');
    }

    const { id } = await context.params;
    const existing = await prisma.fishPond.findUnique({
      where: { id },
      include: {
        batches: {
          where: { status: 'ACTIVE' },
          select: { id: true, currentQty: true },
        },
      },
    });
    if (!existing) throw notFound('Kartu lubukan tidak ditemukan.');

    const body = await request.json();
    const data = {};

    if (body.code !== undefined) {
      const val = normalizeText(body.code, 40);
      if (!val) throw badRequest('Kode lubuk wajib diisi.');
      data.code = val;
    }
    if (body.name !== undefined) {
      const val = normalizeText(body.name, 100);
      if (!val) throw badRequest('Nama lubukan wajib diisi.');
      data.name = val;
    }
    if (body.blockArea !== undefined) {
      data.blockArea = normalizeText(body.blockArea, 80) || null;
    }
    if (body.capacity !== undefined) {
      data.capacity =
        body.capacity === '' || body.capacity === null
          ? null
          : parsePositiveInt(body.capacity, 'Kapasitas lubuk', 100000);
      if (data.capacity !== null) {
        const totalCurrentQty = existing.batches.reduce(
          (sum, b) => sum + (Number(b.currentQty) || 0),
          0
        );
        if (data.capacity < totalCurrentQty) {
          throw badRequest(
            `Kapasitas tidak boleh lebih kecil dari total populasi aktif saat ini (${totalCurrentQty} ekor).`
          );
        }
      }
    }
    if (body.notes !== undefined) {
      data.notes = normalizeText(body.notes, 1000) || null;
    }

    const updated = await prisma.fishPond.update({
      where: { id },
      data,
      include: {
        batches: {
          include: {
            pond: { select: { id: true, code: true, name: true } },
            productCategory: { select: { id: true, name: true, slug: true } },
          },
          orderBy: [{ status: 'asc' }, { pouredDate: 'desc' }],
        },
      },
    });
    await broadcastTasksSync('farm', 'pond_updated');

    return NextResponse.json({ pond: formatPond(updated) });
  } catch (error) {
    return handleFarmApiError(error, 'PATCH /api/farm/ponds/[id]');
  }
}

export async function DELETE(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManagePonds) {
      throw forbidden('Izin menghapus kartu lubukan diperlukan.');
    }

    const { id } = await context.params;
    const existing = await prisma.fishPond.findUnique({
      where: { id },
      include: {
        batches: {
          where: { status: 'ACTIVE' },
          select: { id: true },
        },
      },
    });
    if (!existing) throw notFound('Kartu lubukan tidak ditemukan.');
    if (existing.batches.length > 0) {
      throw badRequest('Lubuk ini masih menampung batch ikan aktif. Pindahkan ikan ke rak terlebih dahulu.');
    }

    await prisma.fishPond.delete({ where: { id } });
    await broadcastTasksSync('farm', 'pond_deleted');
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    return handleFarmApiError(error, 'DELETE /api/farm/ponds/[id]');
  }
}
