import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff } from '@/lib/permissions';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  assertPondCapacityAllowsBatch,
  assertPondSpeciesCompatible,
  badRequest,
  forbidden,
  formatBreedingProgram,
  formatPondBatch,
  getFarmCapabilities,
  handleFarmApiError,
  normalizeText,
  notFound,
  parsePositiveInt,
  parseValidDate,
} from '@/lib/farmInventory';

export async function POST(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManageProgram && !caps.canManagePonds) {
      throw forbidden('Izin menuang program breeding ke lubukan diperlukan.');
    }

    const { id } = await context.params;
    const program = await prisma.breedingProgram.findUnique({ where: { id } });
    if (!program) throw notFound('Program breeding tidak ditemukan.');
    if (program.status === 'POURED_TO_POND') {
      throw badRequest('Program breeding ini sudah pernah dituang ke lubukan.');
    }
    if (program.status === 'FAILED') {
      throw badRequest('Program berstatus gagal tidak dapat dituang ke lubukan.');
    }

    const body = await request.json();
    const initialQty = parsePositiveInt(body.initialQty, 'Estimasi jumlah burayak', 50000);
    const targetMoveAgeDays = body.targetMoveAgeDays
      ? parsePositiveInt(body.targetMoveAgeDays, 'Target umur pindah ke rak (hari)', 365)
      : 45;
    const hatchDate =
      parseValidDate(body.hatchDate, 'Tanggal menetas') ||
      program.hatchDate ||
      program.expectedHatchDate ||
      new Date();
    const pouredDate = parseValidDate(body.pouredDate, 'Tanggal tuang ke lubuk') || new Date();
    const feedStage = normalizeText(body.feedStage, 100) || 'Artemia / Kutu Air';
    const notes = normalizeText(body.notes, 1000) || program.notes || null;

    const targetPondId = normalizeText(body.pondId, 64) || null;
    const newPondCode = normalizeText(body.newPondCode, 40);
    const newPondName = normalizeText(body.newPondName, 100);
    const newPondBlockArea = normalizeText(body.newPondBlockArea, 80) || null;
    const newPondCapacity = body.newPondCapacity
      ? parsePositiveInt(body.newPondCapacity, 'Kapasitas lubuk', 50000)
      : null;

    if (!targetPondId && (!newPondCode || !newPondName)) {
      throw badRequest('Pilih kartu lubukan tujuan atau isi kode & nama lubukan baru.');
    }

    const result = await prisma.$transaction(async (tx) => {
      const lockedProgram = await tx.breedingProgram.findUnique({ where: { id: program.id } });
      if (!lockedProgram) throw notFound('Program breeding tidak ditemukan.');
      if (lockedProgram.status === 'POURED_TO_POND') {
        throw badRequest('Program breeding ini sudah pernah dituang ke lubukan.');
      }
      if (lockedProgram.status === 'FAILED') {
        throw badRequest('Program berstatus gagal tidak dapat dituang ke lubukan.');
      }

      let pond;
      if (targetPondId) {
        pond = await tx.fishPond.findUnique({
          where: { id: targetPondId },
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
        if (!pond) throw notFound('Kartu lubukan tujuan tidak ditemukan.');
        assertPondSpeciesCompatible(pond, program.subCategoryId, program.speciesName);
        assertPondCapacityAllowsBatch(pond, initialQty);
      } else {
        if (newPondCapacity !== null && initialQty > newPondCapacity) {
          throw badRequest(
            `Kapasitas lubuk baru (${newPondCapacity} ekor) lebih kecil dari estimasi burayak (${initialQty} ekor).`
          );
        }
        pond = await tx.fishPond.create({
          data: {
            code: newPondCode,
            name: newPondName,
            blockArea: newPondBlockArea,
            capacity: newPondCapacity,
            createdById: session.id,
          },
        });
      }

      const pondBatch = await tx.fishPondBatch.create({
        data: {
          pondId: pond.id,
          breedingProgramId: program.id,
          batchCode: program.batchCode,
          subCategoryId: program.subCategoryId,
          productCategoryId: program.productCategoryId || null,
          speciesName: program.speciesName,
          strain: program.strain,
          formType: program.formType,
          sireInfo: program.sireInfo,
          damInfo: program.damInfo,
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
        include: { pond: { select: { id: true, code: true, name: true } } },
      });

      const updatedProgram = await tx.breedingProgram.update({
        where: { id: program.id },
        data: {
          status: 'POURED_TO_POND',
          hatchDate,
        },
        include: { pondBatches: { select: { id: true } } },
      });

      return { updatedProgram, pondBatch };
    });

    await broadcastTasksSync('farm', 'breeding_poured');

    return NextResponse.json(
      {
        program: formatBreedingProgram(result.updatedProgram),
        batch: formatPondBatch(result.pondBatch),
      },
      { status: 201 }
    );
  } catch (error) {
    return handleFarmApiError(error, 'POST /api/farm/breeding/[id]/pour');
  }
}
