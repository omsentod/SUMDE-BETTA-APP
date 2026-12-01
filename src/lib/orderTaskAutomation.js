import prisma from '@/lib/prisma';
import { toWibDateKey } from '@/lib/taskDates';
import { upsertTaskExecutionLog } from '@/lib/taskHistory';
import { computeInitials } from '@/lib/taskValidation';
import { broadcastTasksSync } from '@/lib/tasksRealtime';

const AUTO_PRINT_PREFIX = 'auto-order-print-';
const AUTO_PACKING_PREFIX = 'auto-order-packing-';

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
    // Handle concurrent webhook/request race cleanly by falling back to update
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

async function closeStaleAutomatedTasks(prismaClient, prefix, todayTaskId, now, actorUserId) {
  const staleRows = await prismaClient.farmTask.findMany({
    where: {
      id: { startsWith: prefix, not: todayTaskId },
      status: { not: 'COMPLETED' },
    },
    include: { shift: true },
  });

  for (const stale of staleRows) {
    const staleDateKey = toWibDateKey(stale.createdAt || now);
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

/**
 * Shared state synchronizer for both daily aggregate order tasks (`print` and `packing`).
 */
async function syncSingleAggregateStage({
  prismaClient,
  prefix,
  todayKey,
  now,
  actorUserId,
  pendingCount,
  nextStatus,
  activePayload,
  completedPayload,
}) {
  const taskId = `${prefix}${todayKey}`;
  const [existing] = await Promise.all([
    prismaClient.farmTask.findUnique({ where: { id: taskId }, include: { shift: true } }),
    closeStaleAutomatedTasks(prismaClient, prefix, taskId, now, actorUserId),
  ]);

  if (pendingCount === 0) {
    if (!existing) return null;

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

    await upsertTaskExecutionLog(prismaClient, updated, todayKey, actorUserId);
    return updated;
  }

  const unchanged =
    existing &&
    existing.status === nextStatus &&
    existing.division === activePayload.division &&
    existing.assignedId === activePayload.assignedId &&
    existing.actionRoute === activePayload.actionRoute &&
    existing.systemMetric?.count === activePayload.systemMetric?.count &&
    existing.alertBadge === activePayload.alertBadge &&
    existing.batchInfo?.strain === activePayload.batchInfo?.strain;

  if (unchanged) return existing;

  const saved = await upsertAggregateTaskSafe(
    prismaClient,
    taskId,
    {
      ...activePayload,
      status: nextStatus,
      completedAt: null,
      completedTimestamp: null,
      createdById: actorUserId,
    },
    {
      ...activePayload,
      status: nextStatus,
      completedAt: null,
      completedTimestamp: null,
    }
  );

  await upsertTaskExecutionLog(prismaClient, saved, todayKey, actorUserId);
  return saved;
}

/**
 * Reconciles the daily aggregate "Cetak Resi" and "Packing" operational cards
 * against live Order statuses (`PAID` -> `PROCESSING` -> `READY_FOR_PICKUP`).
 */
export async function syncOrderOperationalTasks(prismaClient = prisma, options = {}) {
  const { trigger = null, actorUserId = null } = options;
  const now = new Date();
  const todayKey = toWibDateKey(now);

  const [paidOrders, toPackOrders, packingDivision] = await Promise.all([
    prismaClient.order.findMany({
      where: { status: 'PAID' },
      select: { id: true, name: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    }),
    prismaClient.order.findMany({
      where: {
        status: 'PROCESSING',
        packingStatus: { in: ['PENDING', 'BAGGED'] },
      },
      select: { id: true, name: true, packingStatus: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    }),
    resolvePackingDivision(prismaClient),
  ]);

  const printTaskId = `${AUTO_PRINT_PREFIX}${todayKey}`;
  const packingTaskId = `${AUTO_PACKING_PREFIX}${todayKey}`;
  const [existingPrint, existingPacking] = await Promise.all([
    prismaClient.farmTask.findUnique({ where: { id: printTaskId }, select: { status: true } }),
    prismaClient.farmTask.findUnique({ where: { id: packingTaskId }, select: { status: true } }),
  ]);

  const paidPreview = formatOrderPreview(paidOrders);
  const nextPrintStatus =
    existingPrint?.status === 'IN_PROGRESS' || (trigger === 'print' && paidOrders.length > 0)
      ? 'IN_PROGRESS'
      : 'TODO';

  const printTask = await syncSingleAggregateStage({
    prismaClient,
    prefix: AUTO_PRINT_PREFIX,
    todayKey,
    now,
    actorUserId,
    pendingCount: paidOrders.length,
    nextStatus: nextPrintStatus,
    activePayload: {
      title: 'Cetak Resi Pesanan Terbayar (Hari Ini)',
      description: `Pesanan lunas menunggu cetak resi pengiriman (${paidOrders.length} pesanan): ${paidPreview}.`,
      division: 'admin',
      taskType: 'ADHOC',
      priority: 'URGENT',
      dueDate: 'Hari Ini, Segera (Otomatis)',
      routineSchedule: null,
      assignedId: 'staff-team-admin',
      assignedName: 'Tim Admin',
      assignedRole: 'Administrator',
      assignedInitial: 'TA',
      assignedAvatarUrl: null,
      location: 'Meja Admin & Printer Resi',
      actionRoute: '/admin/orders?status=PAID',
      actionLabel: 'Buka Antrean Resi',
      systemMetric: { count: paidOrders.length, unit: 'Resi Menunggu' },
      alertBadge: `${paidOrders.length} Order Lunas Belum Cetak Resi`,
      batchInfo: { code: 'AUTO-RESI', stage: 'Siap Cetak Resi', strain: paidPreview },
    },
    completedPayload: {
      description: 'Seluruh pesanan berstatus lunas (PAID) hari ini telah dicetak resinya dan masuk ke antrean packing.',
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
      batchInfo: { code: 'AUTO-RESI', stage: 'Semua Resi Tercetak', strain: 'Antrean cetak resi kosong' },
    },
  });

  const pendingBagCount = toPackOrders.filter((o) => o.packingStatus === 'PENDING').length;
  const baggedCount = toPackOrders.filter((o) => o.packingStatus === 'BAGGED').length;
  const packPreview = formatOrderPreview(toPackOrders);

  let nextPackingStatus = 'TODO';
  if (baggedCount > 0) {
    nextPackingStatus = 'IN_PROGRESS';
  } else if (trigger === 'undo') {
    nextPackingStatus = 'TODO';
  } else if (existingPacking?.status === 'IN_PROGRESS') {
    nextPackingStatus = 'IN_PROGRESS';
  }

  const packingAssigneeName =
    packingDivision.divisionSlug === 'admin' ? 'Tim Admin' : `Tim ${packingDivision.roleName}`;
  const packingAssignedId = `staff-team-${packingDivision.divisionSlug}`;

  const packingTask = await syncSingleAggregateStage({
    prismaClient,
    prefix: AUTO_PACKING_PREFIX,
    todayKey,
    now,
    actorUserId,
    pendingCount: toPackOrders.length,
    nextStatus: nextPackingStatus,
    activePayload: {
      title: 'Packing & Scan Resi Pesanan (Hari Ini)',
      description: `Antrean packing dari resi tercetak (${pendingBagCount} perlu bungkus ikan, ${baggedCount} siap pack box): ${packPreview}.`,
      division: packingDivision.divisionSlug,
      taskType: 'ADHOC',
      priority: 'URGENT',
      dueDate: 'Hari Ini, Segera (Otomatis)',
      routineSchedule: null,
      assignedId: packingAssignedId,
      assignedName: packingAssigneeName,
      assignedRole: packingDivision.roleName,
      assignedInitial: computeInitials(packingAssigneeName),
      assignedAvatarUrl: null,
      location: 'Meja Packing & Scanner Gudang',
      actionRoute: '/admin/packing',
      actionLabel: 'Buka Packing',
      systemMetric: { count: toPackOrders.length, unit: 'Paket Siap Kemas' },
      alertBadge: `${pendingBagCount} Bungkus • ${baggedCount} Pack Box`,
      batchInfo: { code: 'AUTO-PACK', stage: 'Pos 1–2 Gudang', strain: packPreview },
    },
    completedPayload: {
      description: 'Seluruh paket yang sudah dicetak resinya hari ini selesai dikemas dan siap dijemput kurir.',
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
      batchInfo: { code: 'AUTO-PACK', stage: 'Semua Terkemas', strain: 'Semua antrean packing selesai' },
    },
  });

  return { printTask, packingTask };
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
