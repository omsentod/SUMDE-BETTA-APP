import { NextResponse } from 'next/server';
import { hasPermission } from '@/lib/permissions';

export const BREEDING_STATUSES = [
  'PAIRING',
  'EGGS_LAID',
  'HATCHED',
  'POURED_TO_POND',
  'FAILED',
];

export const ACTIVE_BREEDING_STATUSES = [
  'PAIRING',
  'EGGS_LAID',
  'HATCHED',
];

export const ARCHIVE_BREEDING_STATUSES = [
  'POURED_TO_POND',
  'FAILED',
];

export const BREEDING_STATUS_LABELS = {
  PAIRING: 'Pairing di Ember',
  EGGS_LAID: 'Sudah Bertelur',
  HATCHED: 'Menetas (Siap Tuang)',
  POURED_TO_POND: 'Sudah Dituang ke Lubuk',
  FAILED: 'Gagal Pijah',
};

export const RACK_QC_STATUSES = [
  'GROOMING_MUTATION',
  'QUARANTINE',
  'READY_FOR_SALE',
  'EMPTY',
];

export const RACK_QC_STATUS_LABELS = {
  GROOMING_MUTATION: 'Proses Mutasi',
  QUARANTINE: 'Karantina',
  READY_FOR_SALE: 'Siap Jual',
  EMPTY: 'Habis / Kosong',
};

export const FISH_GRADE_OPTIONS = [
  'VIP / Grade A+',
  'Grade A',
  'Reguler',
  'Partai / Grosir',
];

export const FISH_FORM_OPTIONS = [
  'Halfmoon Plakat (HMPK)',
  'Plakat (PK)',
  'Halfmoon (HM)',
  'Crowntail (CT)',
  'Giant',
  'Double Tail',
  'Dumbo Ear',
  'Standar / Non-Cupang',
];

export const FISH_VARIANT_OPTIONS = ['S', 'S+', 'M', 'M+', 'L', 'XL', 'Jantan', 'Betina', 'Pair', 'Partai'];

export function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

export function forbidden(message = 'Anda tidak memiliki izin untuk aksi ini.') {
  const err = new Error(message);
  err.status = 403;
  return err;
}

export function notFound(message = 'Data tidak ditemukan.') {
  const err = new Error(message);
  err.status = 404;
  return err;
}

export function normalizeText(val, maxLen = 200) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function parsePositiveInt(val, fieldLabel = 'Jumlah', max = 100000) {
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0 || num > max) {
    throw badRequest(`${fieldLabel} harus berupa bilangan bulat antara 1 sampai ${max}.`);
  }
  return num;
}

export function parseNonNegativeInt(val, fieldLabel = 'Jumlah', max = 100000) {
  const num = Number(val);
  if (!Number.isInteger(num) || num < 0 || num > max) {
    throw badRequest(`${fieldLabel} harus berupa bilangan bulat non-negatif (0–${max}).`);
  }
  return num;
}

export function parseValidDate(val, fieldLabel = 'Tanggal') {
  if (!val) return null;
  const parsed = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(parsed.getTime())) {
    throw badRequest(`${fieldLabel} tidak valid.`);
  }
  return parsed;
}

export function addDays(dateInput, days) {
  const base = dateInput instanceof Date ? new Date(dateInput.getTime()) : new Date(dateInput);
  base.setUTCDate(base.getUTCDate() + days);
  return base;
}

/**
 * Computes real-time fish age in days and concise human-readable Indonesian label
 * from `hatchDate` against the current timestamp (used on ponds, racks, and product sync).
 */
export function computeRealTimeFishAge(hatchDate, now = new Date()) {
  if (!hatchDate) return { days: 0, weeks: 0, months: 0, label: '-' };
  const start = hatchDate instanceof Date ? hatchDate : new Date(hatchDate);
  if (Number.isNaN(start.getTime())) {
    return { days: 0, weeks: 0, months: 0, label: '-' };
  }

  const diffMs = Math.max(0, now.getTime() - start.getTime());
  const days = Math.floor(diffMs / 86400000);
  const weeks = Math.floor(days / 7);
  const monthsExact = days / 30;

  let label = `${days} Hari`;
  if (days >= 60) {
    const roundedHalf = Math.round(monthsExact * 2) / 2;
    const display = Number.isInteger(roundedHalf) ? String(roundedHalf) : roundedHalf.toFixed(1);
    label = `${display} Bulan`;
  } else if (days >= 14) {
    label = `${weeks} Minggu`;
  }

  return {
    days,
    weeks,
    months: Number(monthsExact.toFixed(1)),
    label,
  };
}

export function parseLegacySizes(rawSizes) {
  if (!rawSizes) return [];
  if (Array.isArray(rawSizes)) return rawSizes;
  if (typeof rawSizes === 'string') {
    try {
      const parsed = JSON.parse(rawSizes);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Resolves live-fish species label from SubCategory if provided,
 * validating that the selected SubCategory belongs to a live-fish department.
 */
export async function resolveSpeciesFromSubCategory(prisma, subCategoryId, fallbackSpeciesName) {
  const cleanId = normalizeText(subCategoryId, 64) || null;
  if (cleanId) {
    const sub = await prisma.subCategory.findUnique({
      where: { id: cleanId },
      include: { department: { select: { id: true, name: true, isLiveFish: true } } },
    });
    if (!sub) {
      throw badRequest('Jenis ikan (sub-kategori) tidak ditemukan di katalog.');
    }
    if (sub.department && sub.department.isLiveFish === false) {
      throw badRequest('Sub-kategori yang dipilih bukan kategori ikan hidup.');
    }
    return { subCategoryId: sub.id, speciesName: sub.name };
  }

  const cleanName = normalizeText(fallbackSpeciesName, 80);
  if (!cleanName) {
    throw badRequest('Jenis ikan wajib dipilih atau diisi.');
  }
  return { subCategoryId: null, speciesName: cleanName };
}

/**
 * Resolves sub-kategori / form ikan (Tingkat 3) from ProductCategory if provided,
 * validating it exists and falls back gracefully to free-text formType.
 */
export async function resolveFormCategory(prisma, productCategoryId, subCategoryId, fallbackFormType) {
  const cleanId = normalizeText(productCategoryId, 64) || null;
  if (cleanId) {
    const cat = await prisma.productCategory.findUnique({
      where: { id: cleanId },
      select: { id: true, name: true, subCategoryId: true },
    });
    if (!cat) {
      throw badRequest('Sub-kategori / form ikan tidak ditemukan di katalog.');
    }
    if (subCategoryId && cat.subCategoryId !== subCategoryId) {
      throw badRequest('Sub-kategori tidak cocok dengan jenis ikan yang dipilih.');
    }
    return { productCategoryId: cat.id, formType: cat.name };
  }

  const cleanForm = normalizeText(fallbackFormType, 80) || 'Halfmoon Plakat (HMPK)';
  return { productCategoryId: null, formType: cleanForm };
}

/**
 * Evaluates fine-grained farm capabilities for an internal user session.
 * Keeps legacy `tasks:breeding_view` backward compatible as full-module read access.
 */
export async function getFarmCapabilities(session) {
  if (!session || session.role === 'customer') {
    return {
      canViewProgram: false,
      canManageProgram: false,
      canViewPonds: false,
      canManagePonds: false,
      canViewRacks: false,
      canManageRacks: false,
      canInjectCatalog: false,
      canViewAny: false,
    };
  }

  if (session.role === 'admin') {
    return {
      canViewProgram: true,
      canManageProgram: true,
      canViewPonds: true,
      canManagePonds: true,
      canViewRacks: true,
      canManageRacks: true,
      canInjectCatalog: true,
      canViewAny: true,
    };
  }

  const [
    legacyView,
    progView,
    progManage,
    pondView,
    pondManage,
    rackView,
    rackManage,
    rackInject,
  ] = await Promise.all([
    hasPermission(session.role, 'tasks:breeding_view'),
    hasPermission(session.role, 'tasks:breeding_program_view'),
    hasPermission(session.role, 'tasks:breeding_program_manage'),
    hasPermission(session.role, 'tasks:pond_view'),
    hasPermission(session.role, 'tasks:pond_manage'),
    hasPermission(session.role, 'tasks:rack_view'),
    hasPermission(session.role, 'tasks:rack_manage'),
    hasPermission(session.role, 'tasks:rack_inject'),
  ]);

  const canViewProgram = legacyView || progView || progManage;
  const canViewPonds = legacyView || pondView || pondManage;
  const canViewRacks = legacyView || rackView || rackManage || rackInject;

  return {
    canViewProgram,
    canManageProgram: progManage,
    canViewPonds,
    canManagePonds: pondManage,
    canViewRacks,
    canManageRacks: rackManage,
    canInjectCatalog: rackInject,
    canViewAny: canViewProgram || canViewPonds || canViewRacks,
  };
}

export function formatBreedingProgram(row) {
  const now = new Date();
  const baseAgeSource = row.hatchDate || (row.status === 'HATCHED' ? row.expectedHatchDate : null);
  const age = baseAgeSource ? computeRealTimeFishAge(baseAgeSource, now) : null;
  return {
    id: row.id,
    batchCode: row.batchCode,
    containerCode: row.containerCode,
    subCategoryId: row.subCategoryId || null,
    speciesName: row.speciesName,
    productCategoryId: row.productCategoryId || null,
    productCategoryName: row.productCategory?.name || null,
    strain: row.strain,
    formType: row.productCategory?.name || row.formType,
    sireInfo: row.sireInfo,
    damInfo: row.damInfo,
    pairingDate: row.pairingDate ? new Date(row.pairingDate).toISOString() : null,
    expectedHatchDate: row.expectedHatchDate ? new Date(row.expectedHatchDate).toISOString() : null,
    hatchDate: row.hatchDate ? new Date(row.hatchDate).toISOString() : null,
    status: row.status,
    notes: row.notes || '',
    computedAgeDays: age?.days ?? null,
    computedAgeLabel: age?.label ?? null,
    pondBatchesCount: Array.isArray(row.pondBatches) ? row.pondBatches.length : undefined,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
  };
}

export function formatPondBatch(batch, now = new Date()) {
  const age = computeRealTimeFishAge(batch.hatchDate, now);
  const survivalRate =
    batch.initialQty > 0
      ? Math.max(0, Math.round(((batch.initialQty - batch.deadOrCulledQty) / batch.initialQty) * 100))
      : 100;

  return {
    id: batch.id,
    pondId: batch.pondId,
    pondCode: batch.pond?.code || null,
    pondName: batch.pond?.name || null,
    breedingProgramId: batch.breedingProgramId || null,
    batchCode: batch.batchCode,
    subCategoryId: batch.subCategoryId || null,
    speciesName: batch.speciesName,
    productCategoryId: batch.productCategoryId || null,
    productCategoryName: batch.productCategory?.name || null,
    strain: batch.strain,
    formType: batch.productCategory?.name || batch.formType,
    sireInfo: batch.sireInfo || '',
    damInfo: batch.damInfo || '',
    hatchDate: batch.hatchDate ? new Date(batch.hatchDate).toISOString() : null,
    pouredDate: batch.pouredDate ? new Date(batch.pouredDate).toISOString() : null,
    targetMoveAgeDays: batch.targetMoveAgeDays ?? 45,
    initialQty: batch.initialQty,
    deadOrCulledQty: batch.deadOrCulledQty,
    transferredToRackQty: batch.transferredToRackQty,
    currentQty: batch.currentQty,
    status: batch.status,
    feedStage: batch.feedStage || '',
    notes: batch.notes || '',
    age: {
      days: age.days,
      weeks: age.weeks,
      months: age.months,
      label: age.label,
    },
    computedAgeDays: age.days,
    computedAgeLabel: age.label,
    isReadyToMoveRack: batch.status === 'ACTIVE' && batch.currentQty > 0 && age.days >= (batch.targetMoveAgeDays ?? 45),
    survivalRate,
    createdAt: batch.createdAt ? new Date(batch.createdAt).toISOString() : null,
  };
}

function sortBatchesOldestFirst(a, b) {
  const ta = a.hatchDate ? new Date(a.hatchDate).getTime() : 0;
  const tb = b.hatchDate ? new Date(b.hatchDate).getTime() : 0;
  if (ta !== tb) return ta - tb;
  const ca = a.createdAt ? new Date(a.createdAt).getTime() : 0;
  const cb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
  return ca - cb;
}

export function assertPondSpeciesCompatible(pond, incomingSubCategoryId, incomingSpeciesName) {
  const activeBatches = Array.isArray(pond?.batches)
    ? pond.batches.filter((b) => !b.status || b.status === 'ACTIVE')
    : [];
  if (activeBatches.length === 0) return;

  const normalizedIncomingSpecies = (incomingSpeciesName || '').trim().toLowerCase();
  for (const existing of activeBatches) {
    if (existing.subCategoryId && incomingSubCategoryId) {
      if (existing.subCategoryId !== incomingSubCategoryId) {
        throw badRequest(
          `Lubuk ${pond.code} sedang berisi jenis ikan berbeda (${existing.speciesName || 'Lainnya'}). Jenis ikan berbeda tidak dapat digabung dalam satu lubuk.`
        );
      }
    } else if (existing.speciesName && normalizedIncomingSpecies) {
      if (existing.speciesName.trim().toLowerCase() !== normalizedIncomingSpecies) {
        throw badRequest(
          `Lubuk ${pond.code} sedang berisi jenis ikan berbeda (${existing.speciesName}). Jenis ikan berbeda tidak dapat digabung dalam satu lubuk.`
        );
      }
    }
  }
}

export function assertPondCapacityAllowsBatch(pond, incomingQty) {
  if (pond?.capacity == null) return;
  const activeBatches = Array.isArray(pond?.batches)
    ? pond.batches.filter((b) => !b.status || b.status === 'ACTIVE')
    : [];
  const currentTotal = activeBatches.reduce((sum, b) => sum + (Number(b.currentQty) || 0), 0);
  const nextTotal = currentTotal + (Number(incomingQty) || 0);
  if (nextTotal > pond.capacity) {
    const remaining = Math.max(0, pond.capacity - currentTotal);
    throw badRequest(
      `Kapasitas lubuk ${pond.code} tidak mencukupi. Terisi ${currentTotal} / ${pond.capacity} ekor (sisa ${remaining} ekor), sedangkan batch baru berisi ${incomingQty} ekor.`
    );
  }
}

export async function assertContainerCodeAvailable(db, containerCode, excludeProgramId = null) {
  const normalized = normalizeText(containerCode, 40);
  if (!normalized) {
    throw badRequest('Kode/nomor ember breeding wajib diisi.');
  }
  const activeRows = await db.breedingProgram.findMany({
    where: {
      status: { in: ACTIVE_BREEDING_STATUSES },
      ...(excludeProgramId ? { id: { not: excludeProgramId } } : {}),
    },
    select: {
      id: true,
      batchCode: true,
      containerCode: true,
      strain: true,
    },
  });
  const targetLower = normalized.toLowerCase();
  const conflict = activeRows.find(
    (row) => String(row.containerCode || '').trim().toLowerCase() === targetLower
  );
  if (conflict) {
    throw badRequest(
      `Nomor ember ${conflict.containerCode} sedang dipakai batch aktif ${conflict.batchCode} (${conflict.strain}). Tuang ke lubuk atau selesaikan siklus sebelumnya terlebih dahulu.`
    );
  }
}

export function summarizeContainerAvailability(programs = []) {
  const activeMap = new Map();
  const seenReusable = new Map();

  for (const p of programs || []) {
    const code = String(p?.containerCode || '').trim();
    if (!code) continue;
    const key = code.toLowerCase();
    if (ACTIVE_BREEDING_STATUSES.includes(p.status)) {
      if (!activeMap.has(key)) {
        activeMap.set(key, p);
      }
    } else if (!seenReusable.has(key)) {
      seenReusable.set(key, code);
    }
  }

  const reusableContainers = [];
  for (const [key, displayCode] of seenReusable.entries()) {
    if (!activeMap.has(key)) {
      reusableContainers.push(displayCode);
    }
  }
  reusableContainers.sort((a, b) => a.localeCompare(b, 'id-ID', { numeric: true }));

  return {
    activeContainerMap: activeMap,
    reusableContainers,
  };
}

export function formatPond(pond, now = new Date()) {
  const batches = Array.isArray(pond.batches) ? pond.batches.map((b) => formatPondBatch(b, now)) : [];
  const activeBatches = batches.filter((b) => b.status === 'ACTIVE').sort(sortBatchesOldestFirst);
  const activeBatch = activeBatches[0] || null;
  const totalCurrentQty = activeBatches.reduce((sum, b) => sum + (b.currentQty || 0), 0);
  const totalInitialQty = activeBatches.reduce((sum, b) => sum + (b.initialQty || 0), 0);
  const totalDeadOrCulledQty = activeBatches.reduce((sum, b) => sum + (b.deadOrCulledQty || 0), 0);
  const capacity = pond.capacity ?? null;
  const remainingCapacity = capacity !== null ? Math.max(0, capacity - totalCurrentQty) : null;

  const uniqueStrains = Array.from(
    new Set(activeBatches.map((b) => (b.strain || '').trim()).filter(Boolean))
  );
  const hasMixedStrains = uniqueStrains.length > 1;
  const strainSummary = uniqueStrains.join(', ');

  const readyMoveCount = activeBatches.filter((b) => b.isReadyToMoveRack).length;
  const ageDaysList = activeBatches.map((b) => b.computedAgeDays).filter((d) => typeof d === 'number');
  const minAgeDays = ageDaysList.length > 0 ? Math.min(...ageDaysList) : null;
  const maxAgeDays = ageDaysList.length > 0 ? Math.max(...ageDaysList) : null;
  const ageSpreadDays = minAgeDays !== null && maxAgeDays !== null ? maxAgeDays - minAgeDays : 0;

  return {
    id: pond.id,
    code: pond.code,
    name: pond.name,
    blockArea: pond.blockArea || '',
    capacity,
    notes: pond.notes || '',
    hasActiveBatch: activeBatches.length > 0,
    activeBatch,
    activeBatches,
    activeBatchCount: activeBatches.length,
    totalCurrentQty,
    totalInitialQty,
    totalDeadOrCulledQty,
    remainingCapacity,
    hasMixedStrains,
    strainSummary,
    readyMoveCount,
    isReadyToMoveRack: readyMoveCount > 0,
    minAgeDays,
    maxAgeDays,
    ageSpreadDays,
    speciesName: activeBatch?.speciesName || '',
    subCategoryId: activeBatch?.subCategoryId || null,
    batches,
    createdAt: pond.createdAt ? new Date(pond.createdAt).toISOString() : null,
  };
}

export function formatRackGroup(row, now = new Date()) {
  const age = computeRealTimeFishAge(row.hatchDate, now);
  return {
    id: row.id,
    rackCode: row.rackCode,
    pondBatchId: row.pondBatchId || null,
    sourcePondCode: row.sourcePondCode || row.pondBatch?.pond?.code || null,
    sourceBatchCode: row.sourceBatchCode || row.pondBatch?.batchCode || null,
    subCategoryId: row.subCategoryId || null,
    speciesName: row.speciesName,
    productCategoryId: row.productCategoryId || null,
    productCategoryName: row.productCategory?.name || null,
    strain: row.strain,
    formType: row.productCategory?.name || row.formType,
    variantLabel: row.variantLabel || 'Standard',
    grade: row.grade || 'Grade A',
    hatchDate: row.hatchDate ? new Date(row.hatchDate).toISOString() : null,
    movedToRackDate: row.movedToRackDate ? new Date(row.movedToRackDate).toISOString() : null,
    qcStatus: row.qcStatus,
    initialQty: row.initialQty,
    deadQty: row.deadQty,
    injectedQty: row.injectedQty,
    currentQty: row.currentQty,
    notes: row.notes || '',
    computedAgeDays: age.days,
    computedAgeLabel: age.label,
    injections: Array.isArray(row.injections) ? row.injections : [],
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
  };
}

export function handleFarmApiError(error, contextLabel = 'Farm API') {
  if (error?.status) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error?.code === 'P2002') {
    return NextResponse.json(
      { error: 'Kode atau identitas tersebut sudah digunakan. Gunakan kode yang unik.' },
      { status: 400 }
    );
  }
  console.error(`[${contextLabel}] Error:`, error);
  return NextResponse.json(
    { error: 'Terjadi kesalahan server saat memproses data farm & stok ikan.' },
    { status: 500 }
  );
}
