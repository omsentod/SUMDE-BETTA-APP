import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff } from '@/lib/permissions';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  ACTIVE_BREEDING_STATUSES,
  addDays,
  assertContainerCodeAvailable,
  badRequest,
  BREEDING_STATUSES,
  forbidden,
  formatBreedingProgram,
  getFarmCapabilities,
  handleFarmApiError,
  normalizeText,
  parseValidDate,
  resolveFormCategory,
  resolveSpeciesFromSubCategory,
} from '@/lib/farmInventory';

export async function POST(request) {
  try {
    const session = await requireInternalStaff(request);
    const caps = await getFarmCapabilities(session);
    if (!caps.canManageProgram) {
      throw forbidden('Izin mengelola Program Breeding diperlukan.');
    }

    const body = await request.json();
    const containerCode = normalizeText(body.containerCode, 40);
    if (!containerCode) throw badRequest('Kode/nomor ember breeding wajib diisi.');

    const batchCode =
      normalizeText(body.batchCode, 48) ||
      `BRD-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;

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

    const sireInfo = normalizeText(body.sireInfo, 140);
    const damInfo = normalizeText(body.damInfo, 140);
    if (!sireInfo || !damInfo) {
      throw badRequest('Data indukan Jantan (Sire) dan Betina (Dam) wajib diisi.');
    }

    const pairingDate = parseValidDate(body.pairingDate, 'Tanggal pairing') || new Date();
    const expectedHatchDate =
      parseValidDate(body.expectedHatchDate, 'Perkiraan tanggal menetas') || addDays(pairingDate, 3);
    const hatchDate = parseValidDate(body.hatchDate, 'Tanggal aktual menetas');
    const status = BREEDING_STATUSES.includes(body.status) && body.status !== 'POURED_TO_POND'
      ? body.status
      : 'PAIRING';
    const notes = normalizeText(body.notes, 1000) || null;

    const created = await prisma.$transaction(async (tx) => {
      if (ACTIVE_BREEDING_STATUSES.includes(status)) {
        await assertContainerCodeAvailable(tx, containerCode);
      }

      return tx.breedingProgram.create({
        data: {
          batchCode,
          containerCode,
          subCategoryId,
          productCategoryId,
          speciesName,
          strain,
          formType,
          sireInfo,
          damInfo,
          pairingDate,
          expectedHatchDate,
          hatchDate,
          status,
          notes,
          createdById: session.id,
        },
        include: {
          pondBatches: { select: { id: true } },
          productCategory: { select: { id: true, name: true, slug: true } },
        },
      });
    });
    await broadcastTasksSync('farm', 'breeding_created');

    return NextResponse.json({ program: formatBreedingProgram(created) }, { status: 201 });
  } catch (error) {
    return handleFarmApiError(error, 'POST /api/farm/breeding');
  }
}
