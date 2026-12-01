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
  notFound,
  parseNonNegativeInt,
  parseValidDate,
  RACK_QC_STATUSES,
  resolveFormCategory,
  resolveSpeciesFromSubCategory,
} from '@/lib/farmInventory';

export async function GET(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canViewRacks) {
      throw forbidden('Izin melihat blok rak ikan diperlukan.');
    }

    const { id } = await context.params;
    const row = await prisma.fishRackGroup.findUnique({
      where: { id },
      include: {
        pondBatch: {
          select: { id: true, batchCode: true, pond: { select: { code: true, name: true } } },
        },
        productCategory: { select: { id: true, name: true, slug: true } },
        injections: {
          orderBy: { injectedAt: 'desc' },
          take: 25,
          include: { product: { select: { id: true, name: true, image: true } } },
        },
      },
    });
    if (!row) throw notFound('Grup blok rak tidak ditemukan.');
    return NextResponse.json({ rackGroup: formatRackGroup(row), capabilities: caps });
  } catch (error) {
    return handleFarmApiError(error, 'GET /api/farm/racks/[id]');
  }
}

export async function PATCH(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManageRacks) {
      throw forbidden('Izin memperbarui blok rak ikan diperlukan.');
    }

    const { id } = await context.params;
    const existing = await prisma.fishRackGroup.findUnique({ where: { id } });
    if (!existing) throw notFound('Grup blok rak tidak ditemukan.');

    const body = await request.json();
    const data = {};

    if (body.rackCode !== undefined) {
      const val = normalizeText(body.rackCode, 40);
      if (!val) throw badRequest('Kode blok rak wajib diisi.');
      data.rackCode = val;
    }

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
    if (body.productCategoryId !== undefined || body.formType !== undefined) {
      const targetSubId = data.subCategoryId !== undefined ? data.subCategoryId : existing.subCategoryId;
      const resolvedCat = await resolveFormCategory(
        prisma,
        body.productCategoryId !== undefined ? body.productCategoryId : null,
        targetSubId,
        body.formType !== undefined ? body.formType : existing.formType
      );
      data.productCategoryId = resolvedCat.productCategoryId;
      data.formType = resolvedCat.formType;
    }
    if (body.variantLabel !== undefined) {
      data.variantLabel = normalizeText(body.variantLabel, 40) || existing.variantLabel;
    }
    if (body.grade !== undefined) {
      data.grade = normalizeText(body.grade, 60) || existing.grade;
    }
    if (body.hatchDate !== undefined) {
      data.hatchDate = parseValidDate(body.hatchDate, 'Tanggal menetas') || existing.hatchDate;
    }
    if (body.notes !== undefined) {
      data.notes = normalizeText(body.notes, 1000) || null;
    }

    let nextDeadQty = existing.deadQty;
    if (body.addDeadQty !== undefined) {
      const addDead = parseNonNegativeInt(body.addDeadQty, 'Jumlah ikan mati', 50000);
      nextDeadQty = existing.deadQty + addDead;
    }

    const nextCurrentQty = existing.initialQty - nextDeadQty - existing.injectedQty;
    if (nextCurrentQty < 0) {
      throw badRequest(
        `Total mati + suntik katalog (${nextDeadQty + existing.injectedQty}) melebihi jumlah masuk rak (${existing.initialQty}).`
      );
    }

    data.deadQty = nextDeadQty;
    data.currentQty = nextCurrentQty;

    if (nextCurrentQty === 0) {
      data.qcStatus = 'EMPTY';
    } else if (body.qcStatus !== undefined) {
      if (!RACK_QC_STATUSES.includes(body.qcStatus)) {
        throw badRequest('Status QC rak tidak valid.');
      }
      data.qcStatus = body.qcStatus;
    } else if (existing.qcStatus === 'EMPTY' && nextCurrentQty > 0) {
      data.qcStatus = 'GROOMING_MUTATION';
    }

    const updated = await prisma.fishRackGroup.update({
      where: { id },
      data,
      include: {
        pondBatch: {
          select: { id: true, batchCode: true, pond: { select: { code: true, name: true } } },
        },
        productCategory: { select: { id: true, name: true, slug: true } },
        injections: {
          orderBy: { injectedAt: 'desc' },
          take: 10,
          include: { product: { select: { id: true, name: true } } },
        },
      },
    });
    await broadcastTasksSync('farm', 'rack_updated');

    return NextResponse.json({ rackGroup: formatRackGroup(updated) });
  } catch (error) {
    return handleFarmApiError(error, 'PATCH /api/farm/racks/[id]');
  }
}

export async function DELETE(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManageRacks) {
      throw forbidden('Izin menghapus blok rak diperlukan.');
    }

    const { id } = await context.params;
    const existing = await prisma.fishRackGroup.findUnique({
      where: { id },
      include: { injections: { select: { id: true } } },
    });
    if (!existing) throw notFound('Grup blok rak tidak ditemukan.');
    if (existing.injections.length > 0 || existing.injectedQty > 0) {
      throw badRequest('Blok rak ini sudah memiliki riwayat suntik stok ke produk katalog dan tidak dapat dihapus.');
    }

    await prisma.fishRackGroup.delete({ where: { id } });
    await broadcastTasksSync('farm', 'rack_deleted');
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    return handleFarmApiError(error, 'DELETE /api/farm/racks/[id]');
  }
}
