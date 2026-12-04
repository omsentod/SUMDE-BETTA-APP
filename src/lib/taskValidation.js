import { NextResponse } from 'next/server';
import { computeInitials, LEGACY_DIVISION_LABELS } from './taskConstants.js';

export { computeInitials, LEGACY_DIVISION_LABELS };

export const ALLOWED_DIVISIONS = Object.keys(LEGACY_DIVISION_LABELS);
export const ALLOWED_TASK_TYPES = ['ROUTINE', 'ADHOC'];
export const ALLOWED_PRIORITIES = ['NORMAL', 'HIGH', 'URGENT'];
export const ALLOWED_TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'COMPLETED'];

export function getNextStepTaskStatus(currentStatus) {
  if (currentStatus === 'TODO') return 'IN_PROGRESS';
  if (currentStatus === 'IN_PROGRESS') return 'COMPLETED';
  return 'TODO';
}

export async function isValidDivision(prisma, division) {
  const clean = normalizeText(division, 64);
  if (!clean) return false;
  if (ALLOWED_DIVISIONS.includes(clean)) return true;
  if (clean === 'customer') return false;
  const role = await prisma.role.findUnique({
    where: { slug: clean },
    select: { slug: true },
  });
  return Boolean(role);
}

export const MAX_TASK_ASSIGNEES = 12;

export async function resolveTaskAssignees(prisma, body) {
  const rawIds = [];

  if (Array.isArray(body?.assignedIds)) {
    for (const v of body.assignedIds) {
      const clean = normalizeText(typeof v === 'string' ? v : String(v || ''), 64);
      if (clean && !clean.startsWith('staff-')) rawIds.push(clean);
    }
  }
  if (rawIds.length === 0 && Array.isArray(body?.assignedUsers)) {
    for (const u of body.assignedUsers) {
      const candidate = typeof u === 'string' ? u : u?.id;
      const clean = normalizeText(candidate, 64);
      if (clean && !clean.startsWith('staff-')) rawIds.push(clean);
    }
  }
  if (rawIds.length === 0) {
    const singleId = normalizeText(body?.assignedId || body?.assignedTo?.id, 64) || null;
    if (singleId && !singleId.startsWith('staff-')) {
      rawIds.push(singleId);
    }
  }

  const uniqueRealIds = Array.from(new Set(rawIds));
  if (uniqueRealIds.length > MAX_TASK_ASSIGNEES) {
    throw badRequest(`Maksimal ${MAX_TASK_ASSIGNEES} PIC per tugas.`);
  }

  if (uniqueRealIds.length > 0) {
    const [users, roles] = await Promise.all([
      prisma.user.findMany({
        where: { id: { in: uniqueRealIds } },
        select: { id: true, name: true, role: true, avatarUrl: true },
      }),
      prisma.role.findMany({
        where: { slug: { not: 'customer' } },
        select: { slug: true, name: true, permissions: true },
      }),
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const roleMap = new Map(roles.map((r) => [r.slug, r]));
    const assigneesList = [];

    for (const id of uniqueRealIds) {
      const user = userMap.get(id);
      if (!user) {
        throw badRequest('Salah satu user PIC tidak ditemukan di database.');
      }
      if (user.role === 'customer') {
        throw badRequest('User dengan role customer tidak dapat menjadi PIC tugas internal.');
      }

      let roleLabel = user.role === 'admin' ? 'Administrator' : user.role;
      if (user.role !== 'admin') {
        const roleRow = roleMap.get(user.role);
        const perms = Array.isArray(roleRow?.permissions) ? roleRow.permissions : [];
        if (!roleRow || perms.length === 0) {
          throw badRequest(`User PIC "${user.name}" belum memiliki hak akses modul internal.`);
        }
        roleLabel = roleRow.name;
      }

      assigneesList.push({
        id: user.id,
        name: user.name,
        role: user.role,
        roleLabel,
        initial: computeInitials(user.name),
        avatarUrl: user.avatarUrl || null,
      });
    }

    const primary = assigneesList[0];
    return {
      assignedId: primary.id,
      assignedName: primary.name,
      assignedRole: primary.roleLabel,
      assignedInitial: primary.initial,
      assignedAvatarUrl: primary.avatarUrl,
      assignedUsersJson: assigneesList,
      assigneesList,
    };
  }

  // Fallback for legacy/custom non-UUID placeholder
  const assignedId = normalizeText(body?.assignedId || body?.assignedTo?.id, 64) || null;
  const assignedName = normalizeText(body?.assignedName || body?.assignedTo?.name, 80) || 'Staf Farm';
  const assignedRole = normalizeText(body?.assignedRole || body?.assignedTo?.roleLabel || body?.assignedTo?.role, 80) || 'Staf Farm';
  const assignedInitial =
    normalizeText(body?.assignedInitial || body?.assignedTo?.initial, 4) ||
    computeInitials(assignedName);

  const singleObj = {
    id: assignedId || 'staff-custom',
    name: assignedName,
    role: assignedRole,
    roleLabel: assignedRole,
    initial: assignedInitial,
    avatarUrl: null,
  };

  return {
    assignedId,
    assignedName,
    assignedRole,
    assignedInitial,
    assignedAvatarUrl: null,
    assignedUsersJson: [singleObj],
    assigneesList: [singleObj],
  };
}

export async function resolveTaskAssignee(prisma, body) {
  return resolveTaskAssignees(prisma, body);
}

export const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

export function notFound(message) {
  const err = new Error(message);
  err.status = 404;
  return err;
}

export function normalizeText(val, maxLen = 200) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function sanitizeActionRoute(raw) {
  const clean = normalizeText(raw, 200);
  if (!clean) return null;
  if (/^\/[a-zA-Z0-9/\-_?=&.%]*$/.test(clean) || /^#[a-zA-Z0-9\-_]+$/.test(clean)) {
    return clean;
  }
  throw badRequest('Tautan cepat harus berupa path internal (diawali "/" atau "#").');
}

export function extractAssignedUsersFromRecord(row, avatarMap = null) {
  const fallbackPrimaryName = row?.assignedName || row?.assignedTo?.name || 'Staf Farm';
  const fallbackPrimaryId = row?.assignedId || row?.assignedTo?.id || 'staff-custom';
  const fallbackPrimaryRole =
    row?.assignedRole || row?.assignedTo?.roleLabel || row?.assignedTo?.role || 'Staf Farm';
  const fallbackPrimaryInitial =
    row?.assignedInitial || row?.assignedTo?.initial || computeInitials(fallbackPrimaryName);
  const isRealPrimaryId =
    Boolean(fallbackPrimaryId) && !String(fallbackPrimaryId).startsWith('staff-');
  const livePrimaryAvatar =
    isRealPrimaryId && avatarMap && avatarMap.has(fallbackPrimaryId)
      ? avatarMap.get(fallbackPrimaryId)
      : undefined;
  const rawFallbackAvatar =
    livePrimaryAvatar !== undefined
      ? livePrimaryAvatar
      : row?.assignedAvatarUrl ?? row?.assignedTo?.avatarUrl ?? null;
  const fallbackPrimaryAvatar =
    typeof rawFallbackAvatar === 'string' && rawFallbackAvatar.trim()
      ? rawFallbackAvatar
      : null;

  const rawList = Array.isArray(row?.assignedUsersJson)
    ? row.assignedUsersJson
    : Array.isArray(row?.assignedUsers)
    ? row.assignedUsers
    : null;

  if (rawList && rawList.length > 0) {
    const seen = new Set();
    const cleaned = [];
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const name = normalizeText(item.name, 80);
      if (!name) continue;
      const id = normalizeText(item.id, 64) || 'staff-custom';
      const dedupeKey = id !== 'staff-custom' ? id : name.toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const rawItemAvatar =
        id && !id.startsWith('staff-') && avatarMap && avatarMap.has(id)
          ? avatarMap.get(id)
          : item.avatarUrl ?? null;
      const liveAvatar =
        typeof rawItemAvatar === 'string' && rawItemAvatar.trim() ? rawItemAvatar : null;

      cleaned.push({
        id,
        name,
        role: item.role || item.roleLabel || 'Staf Farm',
        roleLabel: item.roleLabel || item.role || 'Staf Farm',
        initial: item.initial || computeInitials(name),
        avatarUrl: liveAvatar,
      });
    }
    if (cleaned.length > 0) return cleaned;
  }

  return [
    {
      id: fallbackPrimaryId,
      name: fallbackPrimaryName,
      role: fallbackPrimaryRole,
      roleLabel: fallbackPrimaryRole,
      initial: fallbackPrimaryInitial,
      avatarUrl: fallbackPrimaryAvatar,
    },
  ];
}

export function collectAssigneeUserIdsFromRecords(records = []) {
  const ids = new Set();
  for (const row of records || []) {
    if (!row) continue;
    if (row.assignedId && !String(row.assignedId).startsWith('staff-')) {
      ids.add(String(row.assignedId));
    }
    if (Array.isArray(row.assignedUsersJson)) {
      for (const u of row.assignedUsersJson) {
        if (u?.id && !String(u.id).startsWith('staff-')) {
          ids.add(String(u.id));
        }
      }
    }
  }
  return Array.from(ids);
}

export function formatPicSummaryLabel(assignedUsers = [], fallbackName = '-') {
  if (!Array.isArray(assignedUsers) || assignedUsers.length === 0) return fallbackName;
  if (assignedUsers.length === 1) return assignedUsers[0].name || fallbackName;
  const first = (assignedUsers[0].name || '').split(/\s+/)[0] || assignedUsers[0].name;
  return `${first} +${assignedUsers.length - 1}`;
}

export function formatTaskForUI(row, avatarMap = null) {
  if (!row) return null;
  const assignedUsers = extractAssignedUsersFromRecord(row, avatarMap);
  const primary = assignedUsers[0];

  return {
    id: row.id,
    title: row.title,
    description: row.description || '',
    division: row.division || 'BREEDER',
    taskType: row.taskType || 'ROUTINE',
    priority: row.priority || 'NORMAL',
    status: row.status || 'TODO',
    dueDate: row.dueDate || '',
    routineSchedule: row.routineSchedule || null,
    assignedTo: row.assignedTo || primary,
    assignedUsers,
    location: row.location || 'Farm & Area Kerja',
    actionRoute: row.actionRoute || null,
    actionLabel: row.actionLabel || null,
    shiftId: row.shiftId || null,
    shift: row.shift || null,
    systemMetric: row.systemMetric || null,
    batchInfo: row.batchInfo || null,
    alertBadge: row.alertBadge || null,
    completedAt: row.completedAt || null,
    completedTimestamp: row.completedTimestamp ? new Date(row.completedTimestamp).toISOString() : null,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
    orderIndex: row.orderIndex ?? 0,
  };
}

export function handleTaskApiError(error, contextLabel = 'API') {
  if (error?.status) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error(`[${contextLabel}] Error:`, error);
  return NextResponse.json(
    { error: 'Terjadi kesalahan server saat memproses data operasional.' },
    { status: 500 }
  );
}
