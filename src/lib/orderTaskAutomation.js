import prisma from '@/lib/prisma';
import {
  getWibCurrentMinutes,
  hhmmToMinutes,
  isValidDateKey,
  shiftDateKey,
  toWibDateKey,
} from '@/lib/taskDates';
import { upsertTaskExecutionLog } from '@/lib/taskHistory';
import { badRequest, computeInitials, TIME_24H_REGEX } from '@/lib/taskValidation';
import { broadcastTasksSync } from '@/lib/tasksRealtime';

const AUTO_PRINT_PREFIX = 'auto-order-print-';
const AUTO_PACKING_PREFIX = 'auto-order-packing-';

export const DEFAULT_ORDER_AUTOMATION_SETTING = {
  packingSlots: ['08:00', '15:00'],
  dailyCutoffTime: '15:00',
  enableCutoffRollover: true,
};

function formatNowWibTime(now = new Date()) {
  return `${now.toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  })} WIB`;
}

function formatOrderPreview(orders) {
  if (!Array.isArray(orders) || orders.length === 0) return 'Tidak ada antrean';
  const items = orders.slice(0, 4).map((o) => {
    const code = `#${String(o.id || '').slice(0, 8).toUpperCase()}`;
    const buyer = o.name ? ` (${o.name})` : '';
    return `${code}${buyer}`;
  });
  if (orders.length > 4) {
    items.push(`+${orders.length - 4} lainnya`);
  }
  return items.join(', ');
}

function normalizeTimeHHmm(raw) {
  const val = String(raw || '').trim();
  if (!TIME_24H_REGEX.test(val)) return null;
  const [h, m] = val.split(':');
  return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
}

export function normalizeOrderAutomationSetting(raw) {
  const sourceSlots = Array.isArray(raw?.packingSlots)
    ? raw.packingSlots
    : Array.isArray(raw?.packingSlotsJson)
    ? raw.packingSlotsJson
    : DEFAULT_ORDER_AUTOMATION_SETTING.packingSlots;

  const uniqueMap = new Map();
  for (const item of sourceSlots) {
    const clean = normalizeTimeHHmm(item);
    if (clean) uniqueMap.set(clean, hhmmToMinutes(clean));
  }

  let packingSlots = Array.from(uniqueMap.entries())
    .sort((a, b) => a[1] - b[1])
    .slice(0, 6)
    .map(([hhmm]) => hhmm);

  if (packingSlots.length === 0) {
    packingSlots = [...DEFAULT_ORDER_AUTOMATION_SETTING.packingSlots];
  }

  const dailyCutoffTime =
    normalizeTimeHHmm(raw?.dailyCutoffTime) ||
    packingSlots[packingSlots.length - 1] ||
    DEFAULT_ORDER_AUTOMATION_SETTING.dailyCutoffTime;

  const enableCutoffRollover =
    raw?.enableCutoffRollover !== undefined
      ? Boolean(raw.enableCutoffRollover)
      : DEFAULT_ORDER_AUTOMATION_SETTING.enableCutoffRollover;

  return {
    packingSlots,
    dailyCutoffTime,
    enableCutoffRollover,
    updatedAt: raw?.updatedAt ? new Date(raw.updatedAt).toISOString() : null,
  };
}

export function parseOrderAutomationSettingInput(payload) {
  if (!payload || typeof payload !== 'object') {
    throw badRequest('Payload pengaturan antrean order tidak valid.');
  }

  const rawSlots = payload.packingSlots;
  if (!Array.isArray(rawSlots) || rawSlots.length === 0) {
    throw badRequest('Minimal satu jadwal jam kloter packing wajib diisi.');
  }
  if (rawSlots.length > 6) {
    throw badRequest('Maksimal 6 kloter packing per hari.');
  }

  const seen = new Set();
  const parsedSlots = [];
  for (const rawSlot of rawSlots) {
    const clean = normalizeTimeHHmm(rawSlot);
    if (!clean) {
      throw badRequest(`Format jam kloter tidak valid (${String(rawSlot || '')}). Gunakan format HH:mm.`);
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      parsedSlots.push(clean);
    }
  }
  parsedSlots.sort((a, b) => hhmmToMinutes(a) - hhmmToMinutes(b));

  const dailyCutoffTime = normalizeTimeHHmm(payload.dailyCutoffTime);
  if (!dailyCutoffTime) {
    throw badRequest('Format jam cut-off harian wajib HH:mm (contoh: 15:00).');
  }

  const enableCutoffRollover =
    payload.enableCutoffRollover !== undefined ? Boolean(payload.enableCutoffRollover) : true;

  return {
    packingSlots: parsedSlots,
    dailyCutoffTime,
    enableCutoffRollover,
  };
}

export async function getOrderAutomationSetting(prismaClient = prisma) {
  try {
    const row = await prismaClient.orderAutomationSetting.findUnique({
      where: { id: 'default' },
    });
    return normalizeOrderAutomationSetting(row);
  } catch (err) {
    // Fallback cleanly if table has not been pushed yet in an unmigrated DB
    if (err?.code === 'P2021' || err?.code === 'P2022') {
      return normalizeOrderAutomationSetting(DEFAULT_ORDER_AUTOMATION_SETTING);
    }
    throw err;
  }
}

export async function saveOrderAutomationSetting(
  prismaClient = prisma,
  payload,
  actorUserId = null
) {
  const clean = parseOrderAutomationSettingInput(payload);

  const saved = await prismaClient.orderAutomationSetting.upsert({
    where: { id: 'default' },
    update: {
      packingSlotsJson: clean.packingSlots,
      dailyCutoffTime: clean.dailyCutoffTime,
      enableCutoffRollover: clean.enableCutoffRollover,
      updatedById: actorUserId,
    },
    create: {
      id: 'default',
      packingSlotsJson: clean.packingSlots,
      dailyCutoffTime: clean.dailyCutoffTime,
      enableCutoffRollover: clean.enableCutoffRollover,
      updatedById: actorUserId,
    },
  });

  await syncOrderOperationalTasksSafe(prismaClient, {
    trigger: 'settings_updated',
    actorUserId,
  });

  return normalizeOrderAutomationSetting(saved);
}

/**
 * Determines which operational date key (`YYYY-MM-DD`, WIB) an order belongs to.
 * If cutoff rollover is enabled and the order timestamp is strictly after `dailyCutoffTime`,
 * the order rolls over to the next calendar day (`+1` day).
 */
export function classifyOrderOperationalDateKey(
  orderTimestamp,
  setting = DEFAULT_ORDER_AUTOMATION_SETTING,
  fallbackDateKey = toWibDateKey(new Date())
) {
  const dateKey = toWibDateKey(orderTimestamp) || fallbackDateKey;
  if (!setting?.enableCutoffRollover) {
    return dateKey;
  }
  const cutoffMins = hhmmToMinutes(setting.dailyCutoffTime);
  if (cutoffMins === null) {
    return dateKey;
  }
  const orderMins = getWibCurrentMinutes(orderTimestamp);
  if (orderMins > cutoffMins) {
    return shiftDateKey(dateKey, 1);
  }
  return dateKey;
}

export function partitionOrdersByTodayAndTomorrow(
  orders = [],
  todayKey,
  setting = DEFAULT_ORDER_AUTOMATION_SETTING,
  getOrderTimestamp = (o) => o.paidAt || o.createdAt || o.updatedAt
) {
  const todayOrders = [];
  const tomorrowOrders = [];

  for (const order of orders) {
    const ts = getOrderTimestamp(order);
    const targetDateKey = classifyOrderOperationalDateKey(ts, setting, todayKey);
    if (targetDateKey > todayKey) {
      tomorrowOrders.push(order);
    } else {
      todayOrders.push(order);
    }
  }

  return { todayOrders, tomorrowOrders };
}

export function resolveOrderKloterLabel(setting, nowMinutes, isTomorrow = false) {
  const slots = Array.isArray(setting?.packingSlots) && setting.packingSlots.length > 0
    ? setting.packingSlots
    : DEFAULT_ORDER_AUTOMATION_SETTING.packingSlots;

  if (isTomorrow) {
    return `Kloter ${slots[0]} WIB`;
  }

  const upcomingSlot = slots.find((slot) => {
    const slotMins = hhmmToMinutes(slot);
    return slotMins !== null && nowMinutes <= slotMins;
  });

  if (upcomingSlot) {
    return `Kloter ${upcomingSlot} WIB`;
  }

  return `Susulan (${slots.join(' & ')} WIB)`;
}

/**
 * Resolves the target division slug and label for packing tasks:
 * prefers active custom roles granting `shipping:packing` (or `shipping:manage`),
 * falling back to `admin` if no dedicated packing role exists yet.
 */
export async function resolvePackingDivision(prismaClient = prisma) {
  const roles = await prismaClient.role.findMany({
    where: { slug: { not: 'customer' } },
    select: { slug: true, name: true, permissions: true, isSystem: true },
    orderBy: [{ isSystem: 'asc' }, { name: 'asc' }],
  });

  const nonAdminActive = roles.filter(
    (r) => r.slug !== 'admin' && Array.isArray(r.permissions) && r.permissions.length > 0
  );

  const matched =
    nonAdminActive.find((r) => r.permissions.includes('shipping:packing')) ||
    nonAdminActive.find((r) => r.permissions.includes('shipping:manage')) ||
    nonAdminActive.find((r) => /pack|gudang/i.test(r.slug) || /pack|gudang/i.test(r.name));

  if (matched) {
    return { divisionSlug: matched.slug, roleName: matched.name };
  }

  const adminRole = roles.find((r) => r.slug === 'admin');
  return {
    divisionSlug: 'admin',
    roleName: adminRole?.name || 'Administrator',
  };
}

async function upsertAggregateTaskSafe(prismaClient, id, createData, updateData) {
  const existing = await prismaClient.farmTask.findUnique({ where: { id } });
  if (existing) {
    return prismaClient.farmTask.update({
      where: { id },
      data: updateData,
      include: { shift: true },
    });
  }

  try {
    return await prismaClient.farmTask.create({
      data: { id, ...createData },
      include: { shift: true },
    });
  } catch (err) {
    if (err?.code === 'P2002') {
      return prismaClient.farmTask.update({
        where: { id },
        data: updateData,
        include: { shift: true },
      });
    }
    throw err;
  }
}

async function closeStaleAutomatedTasks(prismaClient, prefix, todayKey, now, actorUserId) {
  const openRows = await prismaClient.farmTask.findMany({
    where: {
      id: { startsWith: prefix },
      status: { not: 'COMPLETED' },
    },
    include: { shift: true },
  });

  const staleRows = openRows.filter((row) => {
    const datePart = row.id.slice(prefix.length);
    return isValidDateKey(datePart) && datePart < todayKey;
  });

  for (const stale of staleRows) {
    const staleDateKey = stale.id.slice(prefix.length);
    const completedAt = 'Dialihkan';
    const completedTimestamp = stale.updatedAt || stale.createdAt || now;
    const updated = await prismaClient.farmTask.update({
      where: { id: stale.id },
      data: {
        status: 'COMPLETED',
        completedAt,
        completedTimestamp,
        alertBadge: null,
        systemMetric: { count: 0, unit: 'Dilanjutkan Hari Ini' },
      },
      include: { shift: true },
    });
    await upsertTaskExecutionLog(prismaClient, updated, staleDateKey, actorUserId);
  }
}

async function syncSingleAggregateStage({
  prismaClient,
  prefix,
  dateKey,
  todayKey,
  now,
  actorUserId,
  pendingCount,
  nextStatus,
  nextPriority,
  activePayload,
  completedPayload,
  deleteIfEmpty = false,
  shouldWriteLog = true,
}) {
  const taskId = `${prefix}${dateKey}`;
  const [existing] = await Promise.all([
    prismaClient.farmTask.findUnique({ where: { id: taskId }, include: { shift: true } }),
    dateKey === todayKey
      ? closeStaleAutomatedTasks(prismaClient, prefix, todayKey, now, actorUserId)
      : Promise.resolve(),
  ]);

  if (pendingCount === 0) {
    if (!existing) return null;

    if (deleteIfEmpty) {
      await prismaClient.farmTask.deleteMany({ where: { id: taskId } });
      return null;
    }

    const alreadySynced =
      existing.status === 'COMPLETED' &&
      existing.systemMetric?.count === 0 &&
      existing.alertBadge === null;

    if (alreadySynced) return existing;

    const completedAt =
      existing.status === 'COMPLETED' && existing.completedAt
        ? existing.completedAt
        : formatNowWibTime(now);
    const completedTimestamp =
      existing.status === 'COMPLETED' && existing.completedTimestamp
        ? existing.completedTimestamp
        : now;

    const updated = await prismaClient.farmTask.update({
      where: { id: taskId },
      data: {
        ...completedPayload,
        status: 'COMPLETED',
        completedAt,
        completedTimestamp,
      },
      include: { shift: true },
    });

    if (shouldWriteLog) {
      await upsertTaskExecutionLog(prismaClient, updated, dateKey, actorUserId);
    }
    return updated;
  }

  const unchanged =
    existing &&
    existing.title === activePayload.title &&
    existing.status === nextStatus &&
    existing.priority === nextPriority &&
    existing.division === activePayload.division &&
    existing.assignedId === activePayload.assignedId &&
    existing.dueDate === activePayload.dueDate &&
    existing.actionRoute === activePayload.actionRoute &&
    existing.systemMetric?.count === activePayload.systemMetric?.count &&
    existing.alertBadge === activePayload.alertBadge &&
    existing.batchInfo?.code === activePayload.batchInfo?.code &&
    existing.batchInfo?.stage === activePayload.batchInfo?.stage &&
    existing.batchInfo?.strain === activePayload.batchInfo?.strain &&
    existing.batchInfo?.targetDateKey === activePayload.batchInfo?.targetDateKey &&
    existing.batchInfo?.cutoffTime === activePayload.batchInfo?.cutoffTime;

  if (unchanged) return existing;

  const saved = await upsertAggregateTaskSafe(
    prismaClient,
    taskId,
    {
      ...activePayload,
      priority: nextPriority,
      status: nextStatus,
      completedAt: null,
      completedTimestamp: null,
      createdById: actorUserId,
    },
    {
      ...activePayload,
      priority: nextPriority,
      status: nextStatus,
      completedAt: null,
      completedTimestamp: null,
    }
  );

  if (shouldWriteLog) {
    await upsertTaskExecutionLog(prismaClient, saved, dateKey, actorUserId);
  }
  return saved;
}

/**
 * Reconciles the daily aggregate "Cetak Resi" and "Packing" operational cards
 * against live Order statuses and configured packing slots / daily cutoff.
 */
export async function syncOrderOperationalTasks(prismaClient = prisma, options = {}) {
  const { trigger = null, actorUserId = null, now: customNow = null } = options;
  const now = customNow instanceof Date ? customNow : new Date();
  const todayKey = toWibDateKey(now);
  const tomorrowKey = shiftDateKey(todayKey, 1);
  const nowMinutes = getWibCurrentMinutes(now);

  const [paidOrders, toPackOrders, packingDivision, setting] = await Promise.all([
    prismaClient.order.findMany({
      where: { status: 'PAID' },
      select: { id: true, name: true, paidAt: true, createdAt: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    }),
    prismaClient.order.findMany({
      where: {
        status: 'PROCESSING',
        packingStatus: { in: ['PENDING', 'BAGGED'] },
      },
      select: {
        id: true,
        name: true,
        packingStatus: true,
        paidAt: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: 'desc' },
    }),
    resolvePackingDivision(prismaClient),
    getOrderAutomationSetting(prismaClient),
  ]);

  const { todayOrders: todayPaidOrders, tomorrowOrders: tomorrowPaidOrders } =
    partitionOrdersByTodayAndTomorrow(
      paidOrders,
      todayKey,
      setting,
      (o) => o.paidAt || o.updatedAt || o.createdAt
    );

  const { todayOrders: todayPackOrders, tomorrowOrders: tomorrowPackOrders } =
    partitionOrdersByTodayAndTomorrow(
      toPackOrders,
      todayKey,
      setting,
      (o) => o.paidAt || o.createdAt || o.updatedAt
    );

  const todayPrintId = `${AUTO_PRINT_PREFIX}${todayKey}`;
  const todayPackingId = `${AUTO_PACKING_PREFIX}${todayKey}`;
  const [existingPrint, existingPacking] = await Promise.all([
    prismaClient.farmTask.findUnique({ where: { id: todayPrintId }, select: { status: true } }),
    prismaClient.farmTask.findUnique({ where: { id: todayPackingId }, select: { status: true } }),
  ]);

  const todayKloterLabel = resolveOrderKloterLabel(setting, nowMinutes, false);
  const tomorrowKloterLabel = resolveOrderKloterLabel(setting, nowMinutes, true);
  const slotsSummary = setting.packingSlots.join(' & ');

  // 1. TODAY PRINT TASK
  const todayPaidPreview = formatOrderPreview(todayPaidOrders);
  const nextTodayPrintStatus =
    existingPrint?.status === 'IN_PROGRESS' || (trigger === 'print' && todayPaidOrders.length > 0)
      ? 'IN_PROGRESS'
      : 'TODO';

  const printTask = await syncSingleAggregateStage({
    prismaClient,
    prefix: AUTO_PRINT_PREFIX,
    dateKey: todayKey,
    todayKey,
    now,
    actorUserId,
    pendingCount: todayPaidOrders.length,
    nextStatus: nextTodayPrintStatus,
    nextPriority: 'URGENT',
    deleteIfEmpty: false,
    shouldWriteLog: true,
    activePayload: {
      title: 'Cetak Resi Pesanan Terbayar (Hari Ini)',
      description: `Pesanan lunas jadwal hari ini (${todayKloterLabel}, ${todayPaidOrders.length} pesanan): ${todayPaidPreview}.`,
      division: 'admin',
      taskType: 'ADHOC',
      dueDate: `Hari Ini · ${todayKloterLabel}`,
      routineSchedule: `Kloter ${slotsSummary} WIB · Batas ${setting.dailyCutoffTime} WIB`,
      assignedId: 'staff-team-admin',
      assignedName: 'Tim Admin',
      assignedRole: 'Administrator',
      assignedInitial: 'TA',
      assignedAvatarUrl: null,
      location: 'Meja Admin & Printer Resi',
      actionRoute: '/admin/orders?status=PAID',
      actionLabel: 'Buka Antrean Resi',
      systemMetric: { count: todayPaidOrders.length, unit: 'Resi Menunggu' },
      alertBadge: `${todayPaidOrders.length} Order Lunas Belum Cetak Resi`,
      batchInfo: {
        code: 'AUTO-RESI',
        stage: `Siap Cetak (${todayKloterLabel})`,
        strain: todayPaidPreview,
        targetDateKey: todayKey,
        cutoffTime: setting.dailyCutoffTime,
        slots: setting.packingSlots,
      },
    },
    completedPayload: {
      description: 'Seluruh pesanan jadwal hari ini yang berstatus lunas (PAID) telah dicetak resinya.',
      division: 'admin',
      assignedId: 'staff-team-admin',
      assignedName: 'Tim Admin',
      assignedRole: 'Administrator',
      assignedInitial: 'TA',
      assignedAvatarUrl: null,
      actionRoute: '/admin/orders?status=PAID',
      actionLabel: 'Buka Antrean Resi',
      systemMetric: { count: 0, unit: 'Resi Menunggu' },
      alertBadge: null,
      batchInfo: {
        code: 'AUTO-RESI',
        stage: 'Semua Resi Tercetak',
        strain: 'Antrean cetak resi hari ini kosong',
        targetDateKey: todayKey,
        cutoffTime: setting.dailyCutoffTime,
        slots: setting.packingSlots,
      },
    },
  });

  // 2. TODAY PACKING TASK
  const todayPendingBagCount = todayPackOrders.filter((o) => o.packingStatus === 'PENDING').length;
  const todayBaggedCount = todayPackOrders.filter((o) => o.packingStatus === 'BAGGED').length;
  const todayPackPreview = formatOrderPreview(todayPackOrders);

  let nextTodayPackingStatus = 'TODO';
  if (todayBaggedCount > 0) {
    nextTodayPackingStatus = 'IN_PROGRESS';
  } else if (trigger === 'undo') {
    nextTodayPackingStatus = 'TODO';
  } else if (existingPacking?.status === 'IN_PROGRESS') {
    nextTodayPackingStatus = 'IN_PROGRESS';
  }

  const packingAssigneeName =
    packingDivision.divisionSlug === 'admin' ? 'Tim Admin' : `Tim ${packingDivision.roleName}`;
  const packingAssignedId = `staff-team-${packingDivision.divisionSlug}`;

  const packingTask = await syncSingleAggregateStage({
    prismaClient,
    prefix: AUTO_PACKING_PREFIX,
    dateKey: todayKey,
    todayKey,
    now,
    actorUserId,
    pendingCount: todayPackOrders.length,
    nextStatus: nextTodayPackingStatus,
    nextPriority: 'URGENT',
    deleteIfEmpty: false,
    shouldWriteLog: true,
    activePayload: {
      title: 'Packing & Scan Resi Pesanan (Hari Ini)',
      description: `Antrean packing ${todayKloterLabel} (${todayPendingBagCount} perlu bungkus ikan, ${todayBaggedCount} siap pack box): ${todayPackPreview}.`,
      division: packingDivision.divisionSlug,
      taskType: 'ADHOC',
      dueDate: `Hari Ini · ${todayKloterLabel}`,
      routineSchedule: `Kloter ${slotsSummary} WIB · Batas ${setting.dailyCutoffTime} WIB`,
      assignedId: packingAssignedId,
      assignedName: packingAssigneeName,
      assignedRole: packingDivision.roleName,
      assignedInitial: computeInitials(packingAssigneeName),
      assignedAvatarUrl: null,
      location: 'Meja Packing & Scanner Gudang',
      actionRoute: '/admin/packing',
      actionLabel: 'Buka Packing',
      systemMetric: { count: todayPackOrders.length, unit: 'Paket Siap Kemas' },
      alertBadge: `${todayPendingBagCount} Bungkus • ${todayBaggedCount} Pack Box`,
      batchInfo: {
        code: 'AUTO-PACK',
        stage: `Pos 1–2 (${todayKloterLabel})`,
        strain: todayPackPreview,
        targetDateKey: todayKey,
        cutoffTime: setting.dailyCutoffTime,
        slots: setting.packingSlots,
      },
    },
    completedPayload: {
      description: 'Seluruh paket jadwal hari ini yang sudah dicetak resinya selesai dikemas.',
      division: packingDivision.divisionSlug,
      assignedId: packingAssignedId,
      assignedName: packingAssigneeName,
      assignedRole: packingDivision.roleName,
      assignedInitial: computeInitials(packingAssigneeName),
      assignedAvatarUrl: null,
      actionRoute: '/admin/packing',
      actionLabel: 'Buka Packing',
      systemMetric: { count: 0, unit: 'Paket Siap Kemas' },
      alertBadge: null,
      batchInfo: {
        code: 'AUTO-PACK',
        stage: 'Semua Terkemas',
        strain: 'Semua antrean packing hari ini selesai',
        targetDateKey: todayKey,
        cutoffTime: setting.dailyCutoffTime,
        slots: setting.packingSlots,
      },
    },
  });

  // 3. TOMORROW PRINT TASK (Orders paid after dailyCutoffTime)
  const tomorrowPaidPreview = formatOrderPreview(tomorrowPaidOrders);
  const tomorrowPrintTask = await syncSingleAggregateStage({
    prismaClient,
    prefix: AUTO_PRINT_PREFIX,
    dateKey: tomorrowKey,
    todayKey,
    now,
    actorUserId,
    pendingCount: tomorrowPaidOrders.length,
    nextStatus: 'TODO',
    nextPriority: 'NORMAL',
    deleteIfEmpty: true,
    shouldWriteLog: false,
    activePayload: {
      title: `Cetak Resi Pesanan Terbayar (${tomorrowKloterLabel} Besok)`,
      description: `Pesanan lunas melewati batas jam ${setting.dailyCutoffTime} WIB, otomatis masuk antrean besok (${tomorrowPaidOrders.length} pesanan): ${tomorrowPaidPreview}.`,
      division: 'admin',
      taskType: 'ADHOC',
      dueDate: `Besok · ${tomorrowKloterLabel}`,
      routineSchedule: `Kloter ${slotsSummary} WIB · Batas ${setting.dailyCutoffTime} WIB`,
      assignedId: 'staff-team-admin',
      assignedName: 'Tim Admin',
      assignedRole: 'Administrator',
      assignedInitial: 'TA',
      assignedAvatarUrl: null,
      location: 'Meja Admin & Printer Resi',
      actionRoute: '/admin/orders?status=PAID',
      actionLabel: 'Buka Antrean Resi',
      systemMetric: { count: tomorrowPaidOrders.length, unit: 'Resi Besok' },
      alertBadge: `Lewat ${setting.dailyCutoffTime} WIB · Masuk Besok`,
      batchInfo: {
        code: 'AUTO-RESI-BESOK',
        stage: `Terjadwal Besok (${tomorrowKloterLabel})`,
        strain: tomorrowPaidPreview,
        targetDateKey: tomorrowKey,
        cutoffTime: setting.dailyCutoffTime,
        slots: setting.packingSlots,
      },
    },
    completedPayload: {},
  });

  // 4. TOMORROW PACKING TASK (Orders paid after dailyCutoffTime already printed early)
  const tomorrowPendingBagCount = tomorrowPackOrders.filter(
    (o) => o.packingStatus === 'PENDING'
  ).length;
  const tomorrowBaggedCount = tomorrowPackOrders.filter(
    (o) => o.packingStatus === 'BAGGED'
  ).length;
  const tomorrowPackPreview = formatOrderPreview(tomorrowPackOrders);

  const tomorrowPackingTask = await syncSingleAggregateStage({
    prismaClient,
    prefix: AUTO_PACKING_PREFIX,
    dateKey: tomorrowKey,
    todayKey,
    now,
    actorUserId,
    pendingCount: tomorrowPackOrders.length,
    nextStatus: tomorrowBaggedCount > 0 ? 'IN_PROGRESS' : 'TODO',
    nextPriority: 'NORMAL',
    deleteIfEmpty: true,
    shouldWriteLog: false,
    activePayload: {
      title: `Packing & Scan Resi Pesanan (${tomorrowKloterLabel} Besok)`,
      description: `Antrean pesanan lewat batas jam ${setting.dailyCutoffTime} WIB untuk jadwal besok (${tomorrowPendingBagCount} perlu bungkus, ${tomorrowBaggedCount} siap pack box): ${tomorrowPackPreview}.`,
      division: packingDivision.divisionSlug,
      taskType: 'ADHOC',
      dueDate: `Besok · ${tomorrowKloterLabel}`,
      routineSchedule: `Kloter ${slotsSummary} WIB · Batas ${setting.dailyCutoffTime} WIB`,
      assignedId: packingAssignedId,
      assignedName: packingAssigneeName,
      assignedRole: packingDivision.roleName,
      assignedInitial: computeInitials(packingAssigneeName),
      assignedAvatarUrl: null,
      location: 'Meja Packing & Scanner Gudang',
      actionRoute: '/admin/packing',
      actionLabel: 'Buka Packing',
      systemMetric: { count: tomorrowPackOrders.length, unit: 'Paket Besok' },
      alertBadge: `Lewat ${setting.dailyCutoffTime} WIB · Masuk Besok`,
      batchInfo: {
        code: 'AUTO-PACK-BESOK',
        stage: `Terjadwal Besok (${tomorrowKloterLabel})`,
        strain: tomorrowPackPreview,
        targetDateKey: tomorrowKey,
        cutoffTime: setting.dailyCutoffTime,
        slots: setting.packingSlots,
      },
    },
    completedPayload: {},
  });

  return {
    printTask,
    packingTask,
    tomorrowPrintTask,
    tomorrowPackingTask,
    setting,
  };
}

/**
 * Best-effort wrapper so payment webhooks, label printing, and packing scans
 * never fail if task synchronization encounters a transient issue.
 */
export async function syncOrderOperationalTasksSafe(prismaClient = prisma, options = {}) {
  try {
    const result = await syncOrderOperationalTasks(prismaClient, options);
    if (options?.trigger) {
      await broadcastTasksSync('tasks', `order_${options.trigger}`);
    }
    return result;
  } catch (err) {
    console.warn('[OrderTaskAutomation] Sync skipped:', err?.message || err);
    return null;
  }
}
