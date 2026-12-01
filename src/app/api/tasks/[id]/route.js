import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff, requirePermission } from '@/lib/permissions';
import { toWibDateKey } from '@/lib/taskDates';
import { upsertTaskExecutionLog } from '@/lib/taskHistory';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import { notifyTaskAssignees } from '@/lib/taskNotifications';
import {
  ALLOWED_PRIORITIES,
  ALLOWED_TASK_STATUSES,
  ALLOWED_TASK_TYPES,
  badRequest,
  collectAssigneeUserIdsFromRecords,
  extractAssignedUsersFromRecord,
  formatTaskForUI,
  handleTaskApiError,
  isValidDivision,
  normalizeText,
  notFound,
  resolveTaskAssignees,
  sanitizeActionRoute,
} from '@/lib/taskValidation';

export async function GET(request, context) {
  try {
    await requireInternalStaff(request);
    const { id } = await context.params;

    const row = await prisma.farmTask.findUnique({
      where: { id },
      include: { shift: true },
    });
    if (!row) {
      throw notFound('Tugas tidak ditemukan.');
    }

    const userIds = collectAssigneeUserIdsFromRecords([row]);
    const liveUsers =
      userIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: userIds }, role: { not: 'customer' } },
            select: { id: true, avatarUrl: true },
          })
        : [];
    const avatarMap = new Map(liveUsers.map((u) => [u.id, u.avatarUrl || null]));

    return NextResponse.json({
      task: formatTaskForUI(row, avatarMap),
    });
  } catch (error) {
    return handleTaskApiError(error, 'GET /api/tasks/[id]');
  }
}

export async function PATCH(request, context) {
  try {
    const { id } = await context.params;
    const body = await request.json();

    const PROGRESS_ONLY_KEYS = new Set(['status', 'completedAt']);
    const bodyKeys = Object.keys(body || {}).filter((k) => body[k] !== undefined);
    const isProgressOnly =
      bodyKeys.length > 0 && bodyKeys.every((k) => PROGRESS_ONLY_KEYS.has(k));

    const session = isProgressOnly
      ? // Staf internal diizinkan menandai progres (TODO -> IN_PROGRESS -> COMPLETED) di halaman View
        await requireInternalStaff(request)
      : // Edit field manajemen (judul, SOP, divisi, PIC, jadwal, shift) khusus role berizin tasks:update
        await requirePermission(request, 'tasks:update');

    const existing = await prisma.farmTask.findUnique({ where: { id } });
    if (!existing) {
      throw notFound('Tugas tidak ditemukan.');
    }

    const data = {};

    if (body.title !== undefined) {
      const title = normalizeText(body.title, 200);
      if (!title) throw badRequest('Judul tugas tidak boleh kosong.');
      data.title = title;
    }

    if (body.description !== undefined) {
      data.description = normalizeText(body.description, 2000);
    }

    if (body.division !== undefined) {
      const div = normalizeText(body.division, 64);
      if (!(await isValidDivision(prisma, div))) {
        throw badRequest('Divisi tidak valid.');
      }
      data.division = div;
    }

    if (body.taskType !== undefined) {
      if (!ALLOWED_TASK_TYPES.includes(body.taskType)) {
        throw badRequest('Tipe tugas tidak valid.');
      }
      data.taskType = body.taskType;
    }

    if (body.priority !== undefined) {
      if (!ALLOWED_PRIORITIES.includes(body.priority)) {
        throw badRequest('Prioritas tidak valid.');
      }
      data.priority = body.priority;
    }

    if ((data.taskType || existing.taskType) === 'ADHOC') {
      data.priority = 'URGENT';
    }

    if (body.status !== undefined) {
      if (!ALLOWED_TASK_STATUSES.includes(body.status)) {
        throw badRequest('Status tugas tidak valid.');
      }
      data.status = body.status;
      if (body.status === 'COMPLETED') {
        const now = new Date();
        const existingCompKey = existing.completedTimestamp
          ? toWibDateKey(existing.completedTimestamp)
          : null;
        const isAlreadyCompletedToday =
          existing.status === 'COMPLETED' && existingCompKey === toWibDateKey(now);

        data.completedAt =
          normalizeText(body.completedAt, 40) ||
          now.toLocaleTimeString('id-ID', {
            timeZone: 'Asia/Jakarta',
            hour: '2-digit',
            minute: '2-digit',
          }) + ' WIB';
        data.completedTimestamp = isAlreadyCompletedToday ? existing.completedTimestamp : now;
      } else {
        data.completedAt = null;
        data.completedTimestamp = null;
      }
    }

    if (body.dueDate !== undefined) data.dueDate = normalizeText(body.dueDate, 100) || null;
    if (body.routineSchedule !== undefined) {
      data.routineSchedule = normalizeText(body.routineSchedule, 120) || null;
    }
    if (body.location !== undefined) data.location = normalizeText(body.location, 120) || null;
    if (body.actionRoute !== undefined) data.actionRoute = sanitizeActionRoute(body.actionRoute);
    if (body.actionLabel !== undefined) data.actionLabel = normalizeText(body.actionLabel, 80) || null;

    if (body.shiftId !== undefined) {
      if (body.shiftId === null || body.shiftId === '') {
        data.shiftId = null;
      } else {
        const shiftExists = await prisma.farmShift.findUnique({
          where: { id: String(body.shiftId) },
          select: { id: true },
        });
        if (!shiftExists) throw badRequest('Shift induk tidak ditemukan.');
        data.shiftId = shiftExists.id;
      }
    }

    let newlyAssignedUsers = [];
    if (
      body.assignedIds !== undefined ||
      body.assignedUsers !== undefined ||
      body.assignedId !== undefined ||
      body.assignedName !== undefined ||
      body.assignedTo !== undefined
    ) {
      const prevIds = new Set(
        extractAssignedUsersFromRecord(existing)
          .map((u) => u.id)
          .filter(Boolean)
      );
      const assignee = await resolveTaskAssignees(prisma, body);
      data.assignedId = assignee.assignedId;
      data.assignedName = assignee.assignedName;
      data.assignedRole = assignee.assignedRole;
      data.assignedInitial = assignee.assignedInitial;
      data.assignedAvatarUrl = assignee.assignedAvatarUrl;
      data.assignedUsersJson = assignee.assignedUsersJson;
      newlyAssignedUsers = assignee.assigneesList.filter((u) => u.id && !prevIds.has(u.id));
    }

    if (body.orderIndex !== undefined && Number.isInteger(body.orderIndex)) {
      data.orderIndex = body.orderIndex;
    }

    const updated = await prisma.farmTask.update({
      where: { id },
      data,
      include: { shift: true },
    });

    await upsertTaskExecutionLog(prisma, updated, toWibDateKey(new Date()), session.id);
    if (newlyAssignedUsers.length > 0) {
      await notifyTaskAssignees({
        task: updated,
        assignedUsers: newlyAssignedUsers,
        type: 'task.assigned',
        title: `Penugasan Baru: ${updated.title}`,
        body: `${updated.dueDate || 'Jadwal fleksibel'} • ${updated.location || 'Area Farm'}`,
        link: `/tasks/${updated.id}`,
        excludeUserId: session.id,
      });
    }
    await broadcastTasksSync('tasks', 'updated');

    return NextResponse.json({ task: formatTaskForUI(updated) });
  } catch (error) {
    return handleTaskApiError(error, 'PATCH /api/tasks/[id]');
  }
}

export async function DELETE(request, context) {
  try {
    await requirePermission(request, 'tasks:delete');
    const { id } = await context.params;

    const existing = await prisma.farmTask.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      throw notFound('Tugas tidak ditemukan.');
    }

    await prisma.farmTask.delete({ where: { id } });
    await broadcastTasksSync('tasks', 'deleted');
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    return handleTaskApiError(error, 'DELETE /api/tasks/[id]');
  }
}
