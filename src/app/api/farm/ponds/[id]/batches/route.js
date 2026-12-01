import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff } from '@/lib/permissions';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  assertPondCapacityAllowsBatch,
  assertPondSpeciesCompatible,
  badRequest,
  forbidden,
  formatPondBatch,
  getFarmCapabilities,
  handleFarmApiError,
  normalizeText,
  notFound,
  parsePositiveInt,
  parseValidDate,
  resolveFormCategory,
  resolveSpeciesFromSubCategory,
} from '@/lib/farmInventory';

export async function POST(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManagePonds) {
      throw forbidden('Izin menambah batch ikan ke lubukan diperlukan.');
    }

    const { id: pondId } = await context.params;
    const body = await request.json();
    const { subCategoryId, speciesName } = await resolveSpeciesFromSubCategory(
      prisma,
      body.subCategoryId,
      body.speciesName
    );
    const { productCategoryId, formType } = await resolveFormCategory(
      prisma,
      body.productCategoryId,
      subCategoryId,
      body.formType
    );
    const strain = normalizeText(body.strain, 120);
    if (!strain) throw badRequest('Strain / warna ikan wajib diisi.');

    const sireInfo = normalizeText(body.sireInfo, 140) || null;
    const damInfo = normalizeText(body.damInfo, 140) || null;
    const hatchDate = parseValidDate(body.hatchDate, 'Tanggal menetas') || new Date();
    const pouredDate = parseValidDate(body.pouredDate, 'Tanggal masuk lubuk') || new Date();
    const initialQty = parsePositiveInt(body.initialQty, 'Jumlah ikan awal', 50000);
    const targetMoveAgeDays = body.targetMoveAgeDays
      ? parsePositiveInt(body.targetMoveAgeDays, 'Target umur pindah ke rak (hari)', 365)
      : 45;
    const feedStage = normalizeText(body.feedStage, 100) || 'Artemia / Kutu Air';
    const notes = normalizeText(body.notes, 1000) || null;
    const customBatchCode = normalizeText(body.batchCode, 48);

    const created = await prisma.$transaction(async (tx) => {
      const pond = await tx.fishPond.findUnique({
        where: { id: pondId },
        include: {
          batches: {
            where: { status: 'ACTIVE' },
            select: {
              id: true,
              currentQty: true,
              subCategoryId: true,
              speciesName: true,
              status: true,
            },
          },
        },
      });
      if (!pond) throw notFound('Kartu lubukan tidak ditemukan.');

      assertPondSpeciesCompatible(pond, subCategoryId, speciesName);
      assertPondCapacityAllowsBatch(pond, initialQty);

      const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, '');
      const batchCode =
        customBatchCode ||
        (pond.batches.length > 0
          ? `LUB-${pond.code}-${dateTag}-B${pond.batches.length + 1}`
          : `LUB-${pond.code}-${dateTag}`);

      return tx.fishPondBatch.create({
        data: {
          pondId: pond.id,
          batchCode,
          subCategoryId,
          productCategoryId,
          speciesName,
          strain,
          formType,
          sireInfo,
          damInfo,
          hatchDate,
          pouredDate,
          targetMoveAgeDays,
          initialQty,
          deadOrCulledQty: 0,
          transferredToRackQty: 0,
          currentQty: initialQty,
          status: 'ACTIVE',
          feedStage,
          notes,
          createdById: session.id,
        },
        include: {
          pond: { select: { id: true, code: true, name: true } },
          productCategory: { select: { id: true, name: true, slug: true } },
        },
      });
    });
    await broadcastTasksSync('farm', 'pond_batch_created');

    return NextResponse.json({ batch: formatPondBatch(created) }, { status: 201 });
  } catch (error) {
    return handleFarmApiError(error, 'POST /api/farm/ponds/[id]/batches');
  }
}
