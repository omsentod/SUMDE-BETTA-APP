import prisma from '@/lib/prisma';
import {
  getWibCurrentMinutes,
  hhmmToMinutes,
  isValidDateKey,
  shiftDateKey,
  toWibDateKey,
} from '@/lib/taskDates';
import { upsertTaskExecutionLog } from '@/lib/taskHistory';
import { notifyTaskAssignees } from '@/lib/taskNotifications';
import {
  badRequest,
  computeInitials,
  isValidDivision,
  LEGACY_DIVISION_LABELS,
  MAX_TASK_ASSIGNEES,
  normalizeText,
  resolveTaskAssignees,
  TIME_24H_REGEX,
} from '@/lib/taskValidation';
import { broadcastTasksSync } from '@/lib/tasksRealtime';

const AUTO_PRINT_PREFIX = 'auto-order-print-';
const AUTO_PACKING_PREFIX = 'auto-order-packing-';

export const DEFAULT_ORDER_AUTOMATION_SETTING = {
  packingSlots: ['08:00', '15:00'],
  dailyCutoffTime: '15:00',
  enableCutoffRollover: true,
  printDivision: 'admin',
  printAssigneeId: null,
  printAssigneeIds: [],
  packingDivision: null,
  packingAssigneeId: null,
  packingAssigneeIds: [],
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

function sanitizeIndividualAssigneeId(raw) {
  const clean = normalizeText(raw, 64);
  if (!clean || clean.startsWith('staff-')) return null;
  return clean;
}

function sanitizeIndividualAssigneeIds(rawArray, rawSingle) {
  const seen = new Set();
  const list = [];
  const candidates = Array.isArray(rawArray)
    ? rawArray
    : rawSingle
    ? [rawSingle]
    : [];
  for (const item of candidates) {
    const clean = sanitizeIndividualAssigneeId(typeof item === 'string' ? item : String(item || ''));
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      list.push(clean);
      if (list.length >= MAX_TASK_ASSIGNEES) break;
    }
  }
  return list;
}

export function normalizeOrderAutomationSetting(raw, fallbackPackingDivision = null) {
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

  const printDivision = normalizeText(raw?.printDivision, 64) || 'admin';
  const printAssigneeIds = sanitizeIndividualAssigneeIds(
    raw?.printAssigneeIds ?? raw?.printAssigneeIdsJson,
    raw?.printAssigneeId
  );
  const printAssigneeId = printAssigneeIds[0] || null;

  const packingDivision =
    normalizeText(raw?.packingDivision, 64) ||
    fallbackPackingDivision?.divisionSlug ||
    null;
  const packingAssigneeIds = sanitizeIndividualAssigneeIds(
    raw?.packingAssigneeIds ?? raw?.packingAssigneeIdsJson,
    raw?.packingAssigneeId
  );
  const packingAssigneeId = packingAssigneeIds[0] || null;

  return {
    packingSlots,
    dailyCutoffTime,
    enableCutoffRollover,
    printDivision,
    printAssigneeId,
    printAssigneeIds,
    packingDivision,
    packingAssigneeId,
    packingAssigneeIds,
    updatedAt: raw?.updatedAt ? new Date(raw.updatedAt).toISOString() : null,
  };
}

export function parseOrderAutomationSettingInput(payload) {
  if (!payload || typeof payload !== 'object') {
    throw badRequest('Payload pengaturan antrean order tidak valid.');
  }

  const rawSlots = payload.packingSlots;
  if (!Array.isArray(rawSlots) || rawSlots.length === 0) {
    throw badRequest('Minimal satu jadwal jam kloter wajib diisi.');
  }
  if (rawSlots.length > 6) {
    throw badRequest('Maksimal 6 kloter per hari.');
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

  const printDivision = normalizeText(payload.printDivision, 64) || 'admin';
  const printAssigneeIds = sanitizeIndividualAssigneeIds(
    payload.printAssigneeIds,
    payload.printAssigneeId
  );
  const printAssigneeId = printAssigneeIds[0] || null;

  const packingDivision = normalizeText(payload.packingDivision, 64) || null;
  const packingAssigneeIds = sanitizeIndividualAssigneeIds(
    payload.packingAssigneeIds,
    payload.packingAssigneeId
  );
  const packingAssigneeId = packingAssigneeIds[0] || null;

  return {
    packingSlots: parsedSlots,
    dailyCutoffTime,
    enableCutoffRollover,
    printDivision,
    printAssigneeId,
    printAssigneeIds,
    packingDivision,
    packingAssigneeId,
    packingAssigneeIds,
  };
}

async function validateConfiguredAssignees(prismaClient, assigneeIds, label) {
  const cleanIds = Array.isArray(assigneeIds)
    ? assigneeIds.filter((id) => id && !String(id).startsWith('staff-'))
    : [];

  if (cleanIds.length === 0) {
    throw badRequest(`PIC untuk ${label} wajib memilih minimal 1 orang staf (bukan seluruh divisi/tim).`);
  }
  if (cleanIds.length > MAX_TASK_ASSIGNEES) {
    throw badRequest(`Maksimal ${MAX_TASK_ASSIGNEES} PIC staf untuk ${label}.`);
  }

  const [users, roles] = await Promise.all([
    prismaClient.user.findMany({
      where: { id: { in: cleanIds } },
      select: { id: true, name: true, role: true },
    }),
    prismaClient.role.findMany({
      where: { slug: { not: 'customer' } },
      select: { slug: true, permissions: true },
    }),
  ]);

  const userMap = new Map(users.map((u) => [u.id, u]));
  const activeRoles = new Set(
    roles
      .filter((r) => r.slug === 'admin' || (Array.isArray(r.permissions) && r.permissions.length > 0))
      .map((r) => r.slug)
  );

  for (const id of cleanIds) {
    const user = userMap.get(id);
    if (!user) {
      throw badRequest(`Salah satu PIC staf untuk ${label} tidak ditemukan di database.`);
    }
    if (user.role === 'customer') {
      throw badRequest(`User customer tidak dapat dipilih sebagai PIC ${label}.`);
    }
    if (user.role !== 'admin' && !activeRoles.has(user.role)) {
      throw badRequest(`PIC "${user.name}" untuk ${label} belum memiliki hak akses modul internal.`);
    }
  }

  return cleanIds;
}

async function resolveDefaultSingleUserForDivision(prismaClient, divisionSlug) {
  const [roles, users] = await Promise.all([
    prismaClient.role.findMany({
      where: { slug: { not: 'customer' } },
      select: { slug: true, name: true, permissions: true },
    }),
    prismaClient.user.findMany({
      where: { role: { not: 'customer' } },
      select: { id: true, name: true, role: true, avatarUrl: true },
      orderBy: [{ createdAt: 'asc' }, { name: 'asc' }],
    }),
  ]);

  const roleMap = new Map();
  for (const r of roles) {
    const perms = Array.isArray(r.permissions) ? r.permissions : [];
    if (r.slug === 'admin' || perms.length > 0) {
      roleMap.set(r.slug, r.name);
    }
  }

  const eligibleUsers = users.filter((u) => u.role === 'admin' || roleMap.has(u.role));
  if (eligibleUsers.length === 0) return null;

  const picked =
    (divisionSlug && eligibleUsers.find((u) => u.role === divisionSlug)) ||
    eligibleUsers.find((u) => u.role === 'admin') ||
    eligibleUsers[0];

  const roleLabel =
    picked.role === 'admin' ? 'Administrator' : roleMap.get(picked.role) || picked.role;

  return {
    assignedId: picked.id,
    assignedName: picked.name,
    assignedRole: roleLabel,
    assignedInitial: computeInitials(picked.name),
    assignedAvatarUrl: picked.avatarUrl || null,
  };
}

export async function getOrderAutomationSetting(prismaClient = prisma) {
  const fallbackPacking = await resolvePackingDivision(prismaClient).catch(() => ({
    divisionSlug: 'admin',
    roleName: 'Administrator',
  }));
  let normalized;
  try {
    const row = await prismaClient.orderAutomationSetting.findUnique({
      where: { id: 'default' },
    });
    normalized = normalizeOrderAutomationSetting(row, fallbackPacking);
  } catch (err) {
    // Fallback cleanly if table or newly added columns have not been pushed yet
    if (err?.code === 'P2021' || err?.code === 'P2022') {
      normalized = normalizeOrderAutomationSetting(DEFAULT_ORDER_AUTOMATION_SETTING, fallbackPacking);
    } else {
      throw err;
    }
  }

  if (normalized.printAssigneeIds.length === 0) {
    const defaultPrintUser = await resolveDefaultSingleUserForDivision(
      prismaClient,
      normalized.printDivision
    ).catch(() => null);
    if (defaultPrintUser) {
      normalized.printAssigneeId = defaultPrintUser.assignedId;
      normalized.printAssigneeIds = [defaultPrintUser.assignedId];
    }
  }

  if (normalized.packingAssigneeIds.length === 0) {
    const defaultPackUser = await resolveDefaultSingleUserForDivision(
      prismaClient,
      normalized.packingDivision || 'admin'
    ).catch(() => null);
    if (defaultPackUser) {
      normalized.packingAssigneeId = defaultPackUser.assignedId;
      normalized.packingAssigneeIds = [defaultPackUser.assignedId];
    }
  }

  return normalized;
}

export async function saveOrderAutomationSetting(
  prismaClient = prisma,
  payload,
  actorUserId = null
) {
  const clean = parseOrderAutomationSettingInput(payload);

  if (!(await isValidDivision(prismaClient, clean.printDivision))) {
    throw badRequest('Divisi penanggung jawab task Cetak Resi tidak valid.');
  }
  if (clean.packingDivision && !(await isValidDivision(prismaClient, clean.packingDivision))) {
    throw badRequest('Divisi penanggung jawab task Packing tidak valid.');
  }

  const validPrintIds = await validateConfiguredAssignees(
    prismaClient,
    clean.printAssigneeIds,
    'Cetak Resi'
  );
  const validPackingIds = await validateConfiguredAssignees(
    prismaClient,
    clean.packingAssigneeIds,
    'Packing'
  );

  const saved = await prismaClient.orderAutomationSetting.upsert({
    where: { id: 'default' },
    update: {
      packingSlotsJson: clean.packingSlots,
      dailyCutoffTime: clean.dailyCutoffTime,
      enableCutoffRollover: clean.enableCutoffRollover,
      printDivision: clean.printDivision,
      printAssigneeId: validPrintIds[0],
      printAssigneeIdsJson: validPrintIds,
      packingDivision: clean.packingDivision,
      packingAssigneeId: validPackingIds[0],
      packingAssigneeIdsJson: validPackingIds,
      updatedById: actorUserId,
    },
    create: {
      id: 'default',
      packingSlotsJson: clean.packingSlots,
      dailyCutoffTime: clean.dailyCutoffTime,
      enableCutoffRollover: clean.enableCutoffRollover,
      printDivision: clean.printDivision,
      printAssigneeId: validPrintIds[0],
      printAssigneeIdsJson: validPrintIds,
      packingDivision: clean.packingDivision,
      packingAssigneeId: validPackingIds[0],
      packingAssigneeIdsJson: validPackingIds,
      updatedById: actorUserId,
    },
  });

  await syncOrderOperationalTasksSafe(prismaClient, {
    trigger: 'settings_updated',
    actorUserId,
  });

  const fallbackPacking = await resolvePackingDivision(prismaClient).catch(() => ({
    divisionSlug: 'admin',
    roleName: 'Administrator',
  }));
  return normalizeOrderAutomationSetting(saved, fallbackPacking);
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

async function resolveStageDivisionMeta(prismaClient, configuredSlug, fallbackFn) {
  if (configuredSlug) {
    if (configuredSlug === 'admin') {
      const adminRole = await prismaClient.role.findUnique({
        where: { slug: 'admin' },
        select: { slug: true, name: true },
      });
      return {
        divisionSlug: 'admin',
        roleName: adminRole?.name || 'Administrator',
      };
    }

    const customRole = await prismaClient.role.findUnique({
      where: { slug: configuredSlug },
      select: { slug: true, name: true },
    });
    if (customRole) {
      return {
        divisionSlug: customRole.slug,
        roleName: customRole.name,
      };
    }
    if (LEGACY_DIVISION_LABELS[configuredSlug]) {
      return {
        divisionSlug: configuredSlug,
        roleName: LEGACY_DIVISION_LABELS[configuredSlug],
      };
    }
  }
  return fallbackFn();
}

async function resolveOrderStageAssignment(
  prismaClient,
  { configuredDivision, configuredAssigneeIds, configuredAssigneeId, fallbackDivisionResolver }
) {
  const divMeta = await resolveStageDivisionMeta(
    prismaClient,
    configuredDivision,
    fallbackDivisionResolver
  );

  const candidateIds = sanitizeIndividualAssigneeIds(configuredAssigneeIds, configuredAssigneeId);

  if (candidateIds.length > 0) {
    try {
      const resolved = await resolveTaskAssignees(prismaClient, { assignedIds: candidateIds });
      if (resolved.assigneesList?.length > 0 && resolved.assignedId) {
        return {
          division: divMeta.divisionSlug,
          assignedId: resolved.assignedId,
          assignedName: resolved.assignedName,
          assignedRole: resolved.assignedRole,
          assignedInitial: resolved.assignedInitial,
          assignedAvatarUrl: resolved.assignedAvatarUrl,
          assignedUsersJson: resolved.assignedUsersJson,
        };
      }
    } catch {
      // If a configured user was later deleted or lost access, resolve active active subset or fallback
      const [users, roles] = await Promise.all([
        prismaClient.user.findMany({
          where: { id: { in: candidateIds }, role: { not: 'customer' } },
          select: { id: true, name: true, role: true, avatarUrl: true },
        }),
        prismaClient.role.findMany({
          where: { slug: { not: 'customer' } },
          select: { slug: true, name: true, permissions: true },
        }),
      ]);
      const roleMap = new Map(
        roles
          .filter((r) => r.slug === 'admin' || (Array.isArray(r.permissions) && r.permissions.length > 0))
          .map((r) => [r.slug, r.name])
      );
      const userMap = new Map(users.map((u) => [u.id, u]));
      const activeSubset = [];
      for (const id of candidateIds) {
        const u = userMap.get(id);
        if (!u || (u.role !== 'admin' && !roleMap.has(u.role))) continue;
        activeSubset.push({
          id: u.id,
          name: u.name,
          role: u.role,
          roleLabel: u.role === 'admin' ? 'Administrator' : roleMap.get(u.role) || u.role,
          initial: computeInitials(u.name),
          avatarUrl: u.avatarUrl || null,
        });
      }
      if (activeSubset.length > 0) {
        const first = activeSubset[0];
        return {
          division: divMeta.divisionSlug,
          assignedId: first.id,
          assignedName: first.name,
          assignedRole: first.roleLabel,
          assignedInitial: first.initial,
          assignedAvatarUrl: first.avatarUrl,
          assignedUsersJson: activeSubset,
        };
      }
    }
  }

  const fallbackSingle = await resolveDefaultSingleUserForDivision(
    prismaClient,
    divMeta.divisionSlug
  );
  if (fallbackSingle) {
    return {
      division: divMeta.divisionSlug,
      ...fallbackSingle,
      assignedUsersJson: [
        {
          id: fallbackSingle.assignedId,
          name: fallbackSingle.assignedName,
          role: divMeta.divisionSlug,
          roleLabel: fallbackSingle.assignedRole,
          initial: fallbackSingle.assignedInitial,
          avatarUrl: fallbackSingle.assignedAvatarUrl,
        },
      ],
    };
  }

  const fallbackObj = {
    id: 'staff-custom',
    name: divMeta.roleName || 'Administrator',
    role: divMeta.divisionSlug,
    roleLabel: divMeta.roleName || 'Administrator',
    initial: computeInitials(divMeta.roleName || 'Administrator'),
    avatarUrl: null,
  };
  return {
    division: divMeta.divisionSlug,
    assignedId: null,
    assignedName: fallbackObj.name,
    assignedRole: fallbackObj.roleLabel,
    assignedInitial: fallbackObj.initial,
    assignedAvatarUrl: null,
    assignedUsersJson: [fallbackObj],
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
      existing.alertBadge === null &&
      existing.division === completedPayload.division &&
      existing.assignedId === completedPayload.assignedId &&
      existing.assignedName === completedPayload.assignedName &&
      existing.assignedRole === completedPayload.assignedRole &&
      JSON.stringify(existing.assignedUsersJson || []) ===
        JSON.stringify(completedPayload.assignedUsersJson || []);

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
    existing.assignedName === activePayload.assignedName &&
    existing.assignedRole === activePayload.assignedRole &&
    existing.assignedAvatarUrl === activePayload.assignedAvatarUrl &&
    JSON.stringify(existing.assignedUsersJson || []) ===
      JSON.stringify(activePayload.assignedUsersJson || []) &&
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

  const [paidOrders, toPackOrders, setting] = await Promise.all([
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
    getOrderAutomationSetting(prismaClient),
  ]);

  const [printAssignment, packingAssignment] = await Promise.all([
    resolveOrderStageAssignment(prismaClient, {
      configuredDivision: setting.printDivision,
      configuredAssigneeIds: setting.printAssigneeIds,
      configuredAssigneeId: setting.printAssigneeId,
      fallbackDivisionResolver: async () => ({
        divisionSlug: 'admin',
        roleName: 'Administrator',
      }),
    }),
    resolveOrderStageAssignment(prismaClient, {
      configuredDivision: setting.packingDivision,
      configuredAssigneeIds: setting.packingAssigneeIds,
      configuredAssigneeId: setting.packingAssigneeId,
      fallbackDivisionResolver: () => resolvePackingDivision(prismaClient),
    }),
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
      ...printAssignment,
      taskType: 'ADHOC',
      dueDate: `Hari Ini · ${todayKloterLabel}`,
      routineSchedule: `Kloter ${slotsSummary} WIB · Batas ${setting.dailyCutoffTime} WIB`,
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
      ...printAssignment,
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
      ...packingAssignment,
      taskType: 'ADHOC',
      dueDate: `Hari Ini · ${todayKloterLabel}`,
      routineSchedule: `Kloter ${slotsSummary} WIB · Batas ${setting.dailyCutoffTime} WIB`,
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
      ...packingAssignment,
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
      ...printAssignment,
      taskType: 'ADHOC',
      dueDate: `Besok · ${tomorrowKloterLabel}`,
      routineSchedule: `Kloter ${slotsSummary} WIB · Batas ${setting.dailyCutoffTime} WIB`,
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
      ...packingAssignment,
      taskType: 'ADHOC',
      dueDate: `Besok · ${tomorrowKloterLabel}`,
      routineSchedule: `Kloter ${slotsSummary} WIB · Batas ${setting.dailyCutoffTime} WIB`,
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

  if (trigger && ['paid', 'settings_updated'].includes(trigger) && todayPaidOrders.length > 0 && printTask) {
    await notifyTaskAssignees({
      task: printTask,
      assignedUsers: printAssignment.assignedUsersJson,
      type: 'order.task.print',
      title: `Antrean Cetak Resi (${todayPaidOrders.length} Order)`,
      body: `${todayPaidPreview} • Jadwal ${todayKloterLabel}`,
      link: `/tasks/${printTask.id}`,
      overwriteType: true,
    });
  }

  if (trigger && ['print', 'settings_updated', 'bagged'].includes(trigger) && todayPackOrders.length > 0 && packingTask) {
    await notifyTaskAssignees({
      task: packingTask,
      assignedUsers: packingAssignment.assignedUsersJson,
      type: 'order.task.packing',
      title: `Antrean Packing (${todayPackOrders.length} Paket)`,
      body: `${todayPendingBagCount} perlu bungkus, ${todayBaggedCount} siap pack box`,
      link: `/tasks/${packingTask.id}`,
      overwriteType: true,
    });
  }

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
