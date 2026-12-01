import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff } from '@/lib/permissions';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  ACTIVE_BREEDING_STATUSES,
  assertContainerCodeAvailable,
  badRequest,
  BREEDING_STATUSES,
  forbidden,
  formatBreedingProgram,
  getFarmCapabilities,
  handleFarmApiError,
  normalizeText,
  notFound,
  parseValidDate,
  resolveFormCategory,
  resolveSpeciesFromSubCategory,
} from '@/lib/farmInventory';

export async function GET(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canViewProgram) {
      throw forbidden('Izin melihat Program Breeding diperlukan.');
    }

    const { id } = await context.params;
    const row = await prisma.breedingProgram.findUnique({
      where: { id },
      include: {
        pondBatches: { select: { id: true, pondId: true, batchCode: true } },
        productCategory: { select: { id: true, name: true, slug: true } },
      },
    });
    if (!row) throw notFound('Program breeding tidak ditemukan.');
    return NextResponse.json({ program: formatBreedingProgram(row), capabilities: caps });
  } catch (error) {
    return handleFarmApiError(error, 'GET /api/farm/breeding/[id]');
  }
}

export async function PATCH(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManageProgram) {
      throw forbidden('Izin mengubah Program Breeding diperlukan.');
    }

    const { id } = await context.params;
    const existing = await prisma.breedingProgram.findUnique({ where: { id } });
    if (!existing) throw notFound('Program breeding tidak ditemukan.');

    const body = await request.json();
    const data = {};

    if (body.containerCode !== undefined) {
      const val = normalizeText(body.containerCode, 40);
      if (!val) throw badRequest('Kode ember tidak boleh kosong.');
      data.containerCode = val;
    }

    if (body.batchCode !== undefined) {
      const val = normalizeText(body.batchCode, 48);
      if (!val) throw badRequest('Kode batch tidak boleh kosong.');
      data.batchCode = val;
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

    if (body.sireInfo !== undefined) {
      const val = normalizeText(body.sireInfo, 140);
      if (!val) throw badRequest('Indukan jantan wajib diisi.');
      data.sireInfo = val;
    }

    if (body.damInfo !== undefined) {
      const val = normalizeText(body.damInfo, 140);
      if (!val) throw badRequest('Indukan betina wajib diisi.');
      data.damInfo = val;
    }

    if (body.pairingDate !== undefined) {
      data.pairingDate = parseValidDate(body.pairingDate, 'Tanggal pairing') || existing.pairingDate;
    }

    if (body.expectedHatchDate !== undefined) {
      data.expectedHatchDate =
        parseValidDate(body.expectedHatchDate, 'Perkiraan tanggal menetas') ||
        existing.expectedHatchDate;
    }

    if (body.hatchDate !== undefined) {
      data.hatchDate = body.hatchDate ? parseValidDate(body.hatchDate, 'Tanggal menetas') : null;
    }

    if (body.status !== undefined) {
      if (!BREEDING_STATUSES.includes(body.status)) {
        throw badRequest('Status program breeding tidak valid.');
      }
      data.status = body.status;
      if (body.status === 'HATCHED' && !existing.hatchDate && body.hatchDate === undefined) {
        data.hatchDate = new Date();
      }
    }

    if (body.notes !== undefined) {
      data.notes = normalizeText(body.notes, 1000) || null;
    }

    const nextContainerCode =
      data.containerCode !== undefined ? data.containerCode : existing.containerCode;
    const nextStatus = data.status !== undefined ? data.status : existing.status;

    const updated = await prisma.$transaction(async (tx) => {
      if (ACTIVE_BREEDING_STATUSES.includes(nextStatus)) {
        const containerChanged =
          nextContainerCode.trim().toLowerCase() !==
          String(existing.containerCode || '').trim().toLowerCase();
        const reactivated = !ACTIVE_BREEDING_STATUSES.includes(existing.status);
        if (containerChanged || reactivated) {
          await assertContainerCodeAvailable(tx, nextContainerCode, existing.id);
        }
      }

      return tx.breedingProgram.update({
        where: { id },
        data,
        include: {
          pondBatches: { select: { id: true } },
          productCategory: { select: { id: true, name: true, slug: true } },
        },
      });
    });
    await broadcastTasksSync('farm', 'breeding_updated');

    return NextResponse.json({ program: formatBreedingProgram(updated) });
  } catch (error) {
    return handleFarmApiError(error, 'PATCH /api/farm/breeding/[id]');
  }
}

export async function DELETE(request, context) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManageProgram) {
      throw forbidden('Izin menghapus Program Breeding diperlukan.');
    }

    const { id } = await context.params;
    const existing = await prisma.breedingProgram.findUnique({
      where: { id },
      include: { pondBatches: { select: { id: true } } },
    });
    if (!existing) throw notFound('Program breeding tidak ditemukan.');

    if (existing.status === 'POURED_TO_POND' && existing.pondBatches.length > 0) {
      throw badRequest('Program ini sudah dituang ke lubukan aktif; hapus dari manajemen atau biarkan sebagai arsip riwayat.');
    }

    await prisma.breedingProgram.delete({ where: { id } });
    await broadcastTasksSync('farm', 'breeding_deleted');
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    return handleFarmApiError(error, 'DELETE /api/farm/breeding/[id]');
  }
}
