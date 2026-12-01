import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff } from '@/lib/permissions';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  badRequest,
  forbidden,
  formatRackGroup,
  getFarmCapabilities,
  handleFarmApiError,
  normalizeText,
  parsePositiveInt,
  parseValidDate,
  RACK_QC_STATUSES,
  resolveFormCategory,
  resolveSpeciesFromSubCategory,
} from '@/lib/farmInventory';

export async function POST(request) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManageRacks) {
      throw forbidden('Izin menambah grup blok rak ikan diperlukan.');
    }

    const body = await request.json();
    const rackCode = normalizeText(body.rackCode, 40);
    if (!rackCode) throw badRequest('Kode blok rak (mis. A001) wajib diisi.');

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
    if (!strain) throw badRequest('Strain / variasi warna wajib diisi.');

    const variantLabel = normalizeText(body.variantLabel, 40) || 'M';
    const grade = normalizeText(body.grade, 60) || 'Grade A';
    const initialQty = parsePositiveInt(body.initialQty, 'Jumlah ikan masuk rak', 50000);
    const hatchDate = parseValidDate(body.hatchDate, 'Tanggal menetas') || new Date();
    const movedToRackDate = parseValidDate(body.movedToRackDate, 'Tanggal masuk rak') || new Date();
    const qcStatus =
      RACK_QC_STATUSES.includes(body.qcStatus) && body.qcStatus !== 'EMPTY'
        ? body.qcStatus
        : 'GROOMING_MUTATION';
    const sourcePondCode = normalizeText(body.sourcePondCode, 40) || null;
    const sourceBatchCode = normalizeText(body.sourceBatchCode, 48) || null;
    const notes = normalizeText(body.notes, 1000) || null;

    const created = await prisma.fishRackGroup.create({
      data: {
        rackCode,
        sourcePondCode,
        sourceBatchCode,
        subCategoryId,
        productCategoryId,
        speciesName,
        strain,
        formType,
        variantLabel,
        grade,
        hatchDate,
        movedToRackDate,
        qcStatus,
        initialQty,
        deadQty: 0,
        injectedQty: 0,
        currentQty: initialQty,
        notes,
        createdById: session.id,
      },
      include: {
        pondBatch: {
          select: { id: true, batchCode: true, pond: { select: { code: true, name: true } } },
        },
        productCategory: { select: { id: true, name: true, slug: true } },
        injections: true,
      },
    });
    await broadcastTasksSync('farm', 'rack_created');

    return NextResponse.json({ rackGroup: formatRackGroup(created) }, { status: 201 });
  } catch (error) {
    return handleFarmApiError(error, 'POST /api/farm/racks');
  }
}
