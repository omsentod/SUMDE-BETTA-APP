import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff } from '@/lib/permissions';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  badRequest,
  forbidden,
  formatPondBatch,
  formatRackGroup,
  getFarmCapabilities,
  handleFarmApiError,
  normalizeText,
  notFound,
  parsePositiveInt,
} from '@/lib/farmInventory';

export async function POST(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManagePonds) {
      throw forbidden('Izin memindahkan ikan dari lubukan ke rak diperlukan.');
    }

    const { id: batchId } = await context.params;
    const body = await request.json();
    const quantity = parsePositiveInt(body.quantity, 'Jumlah ikan yang dipindah', 50000);
    const existingRackGroupId = normalizeText(body.existingRackGroupId, 64) || null;
    const rackCode = normalizeText(body.rackCode, 40);
    const variantLabel = normalizeText(body.variantLabel, 40) || 'M';
    const grade = normalizeText(body.grade, 60) || 'Grade A';
    const formType = normalizeText(body.formType, 80);
    const strain = normalizeText(body.strain, 120);
    const notes = normalizeText(body.notes, 1000) || null;

    if (!existingRackGroupId && !rackCode) {
      throw badRequest('Kode blok rak tujuan (mis. A001) wajib diisi.');
    }

    const result = await prisma.$transaction(async (tx) => {
      const batch = await tx.fishPondBatch.findUnique({
        where: { id: batchId },
        include: { pond: { select: { id: true, code: true, name: true } } },
      });
      if (!batch) throw notFound('Batch lubukan tidak ditemukan.');
      if (batch.status !== 'ACTIVE' || batch.currentQty <= 0) {
        throw badRequest('Batch lubukan ini sudah kosong.');
      }

      const nextQty = batch.currentQty - quantity;
      if (nextQty < 0) {
        throw badRequest(`Sisa ikan di lubuk hanya ${batch.currentQty} ekor.`);
      }

      // Guard against concurrent double-transfer depleting currentQty below 0
      const updatedCount = await tx.fishPondBatch.updateMany({
        where: {
          id: batch.id,
          status: 'ACTIVE',
          currentQty: { gte: quantity },
        },
        data: {
          currentQty: { decrement: quantity },
          transferredToRackQty: { increment: quantity },
          status: nextQty === 0 ? 'COMPLETED' : 'ACTIVE',
        },
      });
      if (updatedCount.count === 0) {
        throw badRequest('Stok lubuk berubah, silakan muat ulang dan coba lagi.');
      }

      const refreshedBatch = await tx.fishPondBatch.findUnique({
        where: { id: batch.id },
        include: { pond: { select: { id: true, code: true, name: true } } },
      });

      let rackGroup;
      if (existingRackGroupId) {
        const targetRack = await tx.fishRackGroup.findUnique({
          where: { id: existingRackGroupId },
        });
        if (!targetRack) throw notFound('Grup blok rak tujuan tidak ditemukan.');

        rackGroup = await tx.fishRackGroup.update({
          where: { id: targetRack.id },
          data: {
            initialQty: { increment: quantity },
            currentQty: { increment: quantity },
            qcStatus:
              targetRack.qcStatus === 'EMPTY' ? 'GROOMING_MUTATION' : targetRack.qcStatus,
            notes: notes || targetRack.notes,
          },
          include: {
            pondBatch: {
              select: {
                id: true,
                batchCode: true,
                pond: { select: { code: true, name: true } },
              },
            },
            injections: {
              orderBy: { injectedAt: 'desc' },
              take: 10,
              include: { product: { select: { id: true, name: true } } },
            },
          },
        });
      } else {
        rackGroup = await tx.fishRackGroup.create({
          data: {
            rackCode,
            pondBatchId: batch.id,
            sourcePondCode: batch.pond?.code || null,
            sourceBatchCode: batch.batchCode,
            subCategoryId: batch.subCategoryId,
            productCategoryId: batch.productCategoryId || null,
            speciesName: batch.speciesName,
            strain: strain || batch.strain,
            formType: formType || batch.formType,
            variantLabel,
            grade,
            hatchDate: batch.hatchDate,
            movedToRackDate: new Date(),
            qcStatus: 'GROOMING_MUTATION',
            initialQty: quantity,
            deadQty: 0,
            injectedQty: 0,
            currentQty: quantity,
            notes,
            createdById: session.id,
          },
          include: {
            pondBatch: {
              select: {
                id: true,
                batchCode: true,
                pond: { select: { code: true, name: true } },
              },
            },
            injections: {
              orderBy: { injectedAt: 'desc' },
              take: 10,
              include: { product: { select: { id: true, name: true } } },
            },
          },
        });
      }

      return { refreshedBatch, rackGroup };
    });

    await broadcastTasksSync('farm', 'pond_transferred_to_rack');

    return NextResponse.json(
      {
        batch: formatPondBatch(result.refreshedBatch),
        rackGroup: formatRackGroup(result.rackGroup),
      },
      { status: 201 }
    );
  } catch (error) {
    return handleFarmApiError(error, 'POST /api/farm/ponds/batches/[id]/transfer');
  }
}
