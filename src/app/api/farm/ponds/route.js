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
  parsePositiveInt,
} from '@/lib/farmInventory';

export async function POST(request) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManagePonds) {
      throw forbidden('Izin mengelola Kolam & Lubukan diperlukan.');
    }

    const body = await request.json();
    const code = normalizeText(body.code, 40);
    const name = normalizeText(body.name, 100);
    if (!code || !name) {
      throw badRequest('Kode lubuk dan nama kolam/lubukan wajib diisi.');
    }

    const blockArea = normalizeText(body.blockArea, 80) || null;
    const capacity =
      body.capacity !== undefined && body.capacity !== '' && body.capacity !== null
        ? parsePositiveInt(body.capacity, 'Kapasitas lubuk', 100000)
        : null;
    const notes = normalizeText(body.notes, 1000) || null;

    const created = await prisma.fishPond.create({
      data: {
        code,
        name,
        blockArea,
        capacity,
        notes,
        createdById: session.id,
      },
      include: { batches: true },
    });
    await broadcastTasksSync('farm', 'pond_created');

    return NextResponse.json({ pond: formatPond(created) }, { status: 201 });
  } catch (error) {
    return handleFarmApiError(error, 'POST /api/farm/ponds');
  }
}
