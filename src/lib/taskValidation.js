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

export async function resolveTaskAssignee(prisma, body) {
  const assignedId = normalizeText(body.assignedId || body.assignedTo?.id, 64) || null;

  if (assignedId && !assignedId.startsWith('staff-')) {
    const user = await prisma.user.findUnique({
      where: { id: assignedId },
      select: { id: true, name: true, role: true, avatarUrl: true },
    });
    if (!user) {
      throw badRequest('User PIC tidak ditemukan di database.');
    }
    if (user.role === 'customer') {
      throw badRequest('User dengan role customer tidak dapat menjadi PIC tugas internal.');
    }

    let roleLabel = user.role === 'admin' ? 'Administrator' : user.role;
    if (user.role !== 'admin') {
      const roleRow = await prisma.role.findUnique({
        where: { slug: user.role },
        select: { name: true, permissions: true },
      });
      const perms = Array.isArray(roleRow?.permissions) ? roleRow.permissions : [];
      if (!roleRow || perms.length === 0) {
        throw badRequest('User PIC belum memiliki hak akses modul internal.');
      }
      roleLabel = roleRow.name;
    }

    return {
      assignedId: user.id,
      assignedName: user.name,
      assignedRole: roleLabel,
      assignedInitial: computeInitials(user.name),
      assignedAvatarUrl: user.avatarUrl || null,
    };
  }

  const assignedName = normalizeText(body.assignedName || body.assignedTo?.name, 80) || 'Tim Farm';
  const assignedRole = normalizeText(body.assignedRole || body.assignedTo?.role, 80) || 'Staf Farm';
  const assignedInitial =
    normalizeText(body.assignedInitial || body.assignedTo?.initial, 4) ||
    computeInitials(assignedName);

  return {
    assignedId,
    assignedName,
    assignedRole,
    assignedInitial,
    assignedAvatarUrl: null,
  };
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

export function formatTaskForUI(row) {
  if (!row) return null;
  const fallbackInitial = computeInitials(row.assignedName || 'Tim Farm');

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
    assignedTo: row.assignedTo || {
      id: row.assignedId || 'staff-custom',
      name: row.assignedName || 'Tim Farm',
      role: row.assignedRole || 'Staf Farm',
      initial: row.assignedInitial || fallbackInitial,
      avatarUrl: row.assignedAvatarUrl || null,
    },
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
