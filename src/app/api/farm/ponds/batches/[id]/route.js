import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff } from '@/lib/permissions';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  badRequest,
  forbidden,
  formatPondBatch,
  getFarmCapabilities,
  handleFarmApiError,
  normalizeText,
  notFound,
  parseNonNegativeInt,
  parsePositiveInt,
  parseValidDate,
  resolveSpeciesFromSubCategory,
} from '@/lib/farmInventory';

export async function PATCH(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManagePonds) {
      throw forbidden('Izin mengelola populasi lubukan diperlukan.');
    }

    const { id } = await context.params;
    const existing = await prisma.fishPondBatch.findUnique({ where: { id } });
    if (!existing) throw notFound('Batch lubukan tidak ditemukan.');

    const body = await request.json();
    const data = {};

    if (body.subCategoryId !== undefined || body.speciesName !== undefined) {
      const resolved = await resolveSpeciesFromSubCategory(
        prisma,
        body.subCategoryId !== undefined ? body.subCategoryId : existing.subCategoryId,
        body.speciesName !== undefined ? body.speciesName : existing.speciesName
      );
      data.subCategoryId = resolved.subCategoryId;
      data.speciesName = resolved.speciesName;
    }

    if (body.strain !== undefined) {
      const val = normalizeText(body.strain, 120);
      if (!val) throw badRequest('Strain wajib diisi.');
      data.strain = val;
    }
    if (body.formType !== undefined) {
      data.formType = normalizeText(body.formType, 80) || existing.formType;
    }
    if (body.hatchDate !== undefined) {
      data.hatchDate = parseValidDate(body.hatchDate, 'Tanggal menetas') || existing.hatchDate;
    }
    if (body.targetMoveAgeDays !== undefined) {
      data.targetMoveAgeDays = parsePositiveInt(
        body.targetMoveAgeDays,
        'Target umur pindah ke rak (hari)',
        365
      );
    }
    if (body.feedStage !== undefined) {
      data.feedStage = normalizeText(body.feedStage, 100) || null;
    }
    if (body.notes !== undefined) {
      data.notes = normalizeText(body.notes, 1000) || null;
    }

    const nextInitialQty =
      body.initialQty !== undefined
        ? parsePositiveInt(body.initialQty, 'Estimasi awal ikan', 50000)
        : existing.initialQty;

    let nextDeadQty = existing.deadOrCulledQty;
    if (body.addDeadOrCulledQty !== undefined) {
      const addDead = parseNonNegativeInt(body.addDeadOrCulledQty, 'Jumlah mati/afkir tambahan', 50000);
      nextDeadQty = existing.deadOrCulledQty + addDead;
    } else if (body.deadOrCulledQty !== undefined) {
      nextDeadQty = parseNonNegativeInt(body.deadOrCulledQty, 'Total mati/afkir', 50000);
    }

    const nextCurrentQty = nextInitialQty - nextDeadQty - existing.transferredToRackQty;
    if (nextCurrentQty < 0) {
      throw badRequest(
        `Total mati/afkir + pindah rak (${nextDeadQty + existing.transferredToRackQty}) melebihi populasi awal (${nextInitialQty}).`
      );
    }

    data.initialQty = nextInitialQty;
    data.deadOrCulledQty = nextDeadQty;
    data.currentQty = nextCurrentQty;
    data.status = nextCurrentQty === 0 ? 'COMPLETED' : 'ACTIVE';

    const updated = await prisma.fishPondBatch.update({
      where: { id },
      data,
      include: { pond: { select: { id: true, code: true, name: true } } },
    });
    await broadcastTasksSync('farm', 'pond_batch_updated');

    return NextResponse.json({ batch: formatPondBatch(updated) });
  } catch (error) {
    return handleFarmApiError(error, 'PATCH /api/farm/ponds/batches/[id]');
  }
}

export async function DELETE(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManagePonds) {
      throw forbidden('Izin menghapus batch lubukan diperlukan.');
    }

    const { id } = await context.params;
    const existing = await prisma.fishPondBatch.findUnique({ where: { id } });
    if (!existing) throw notFound('Batch lubukan tidak ditemukan.');
    if (existing.transferredToRackQty > 0) {
      throw badRequest('Batch ini sudah memiliki riwayat transfer ke Rak Ikan.');
    }

    await prisma.fishPondBatch.delete({ where: { id } });
    await broadcastTasksSync('farm', 'pond_batch_deleted');
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    return handleFarmApiError(error, 'DELETE /api/farm/ponds/batches/[id]');
  }
}
