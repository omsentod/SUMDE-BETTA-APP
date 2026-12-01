import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff, requirePermission } from '@/lib/permissions';
import { toWibDateKey } from '@/lib/taskDates';
import { syncDailyRoutineResetAndLogs, upsertTaskExecutionLog } from '@/lib/taskHistory';
import { syncOrderOperationalTasksSafe } from '@/lib/orderTaskAutomation';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  ALLOWED_PRIORITIES,
  ALLOWED_TASK_STATUSES,
  ALLOWED_TASK_TYPES,
  badRequest,
  formatTaskForUI,
  handleTaskApiError,
  isValidDivision,
  normalizeText,
  resolveTaskAssignee,
  sanitizeActionRoute,
} from '@/lib/taskValidation';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    await requireInternalStaff(request);
    await syncDailyRoutineResetAndLogs(prisma, toWibDateKey(new Date()));
    await syncOrderOperationalTasksSafe(prisma);

    const rows = await prisma.farmTask.findMany({
      include: { shift: true },
      orderBy: [{ orderIndex: 'asc' }, { createdAt: 'desc' }],
    });

    const userIds = Array.from(
      new Set(rows.map((r) => r.assignedId).filter((id) => id && !id.startsWith('staff-')))
    );
    const liveUsers =
      userIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: userIds }, role: { not: 'customer' } },
            select: { id: true, avatarUrl: true },
          })
        : [];
    const avatarMap = new Map(liveUsers.map((u) => [u.id, u.avatarUrl || null]));

    return NextResponse.json({
      tasks: rows.map((row) =>
        formatTaskForUI({
          ...row,
          assignedAvatarUrl:
            (row.assignedId && avatarMap.get(row.assignedId)) ?? row.assignedAvatarUrl ?? null,
        })
      ),
    });
  } catch (error) {
    return handleTaskApiError(error, 'GET /api/tasks');
  }
}

export async function POST(request) {
  try {
    const session = await requirePermission(request, 'tasks:create');
    const body = await request.json();

    const title = normalizeText(body.title, 200);
    if (!title) {
      throw badRequest('Judul tugas wajib diisi.');
    }

    const description = normalizeText(body.description, 2000) || 'Tugas operasional baru.';
    const rawDivision = normalizeText(body.division, 64) || 'admin';
    if (!(await isValidDivision(prisma, rawDivision))) {
      throw badRequest('Divisi tidak valid.');
    }
    const division = rawDivision;
    const taskType = ALLOWED_TASK_TYPES.includes(body.taskType) ? body.taskType : 'ROUTINE';
    const priority =
      taskType === 'ADHOC'
        ? 'URGENT'
        : ALLOWED_PRIORITIES.includes(body.priority)
        ? body.priority
        : 'NORMAL';
    const status = ALLOWED_TASK_STATUSES.includes(body.status) ? body.status : 'TODO';

    let shiftId = null;
    if (body.shiftId) {
      const shiftExists = await prisma.farmShift.findUnique({
        where: { id: String(body.shiftId) },
        select: { id: true },
      });
      if (!shiftExists) {
        throw badRequest('Shift induk tidak ditemukan.');
      }
      shiftId = shiftExists.id;
    }

    const assignee = await resolveTaskAssignee(prisma, body);

    const dueDate = normalizeText(body.dueDate, 100) || null;
    const routineSchedule = normalizeText(body.routineSchedule, 120) || null;
    const location = normalizeText(body.location, 120) || 'Farm & Area Kerja';
    const actionRoute = sanitizeActionRoute(body.actionRoute);
    const actionLabel = normalizeText(body.actionLabel, 80) || null;
    const completedAt =
      status === 'COMPLETED'
        ? normalizeText(body.completedAt, 40) ||
          new Date().toLocaleTimeString('id-ID', {
            timeZone: 'Asia/Jakarta',
            hour: '2-digit',
            minute: '2-digit',
          }) + ' WIB'
        : null;
    const completedTimestamp = status === 'COMPLETED' ? new Date() : null;

    const created = await prisma.farmTask.create({
      data: {
        title,
        description,
        division,
        taskType,
        priority,
        status,
        dueDate,
        routineSchedule,
        assignedId: assignee.assignedId,
        assignedName: assignee.assignedName,
        assignedRole: assignee.assignedRole,
        assignedInitial: assignee.assignedInitial,
        assignedAvatarUrl: assignee.assignedAvatarUrl,
        location,
        actionRoute,
        actionLabel,
        completedAt,
        completedTimestamp,
        shiftId,
        createdById: session.id,
      },
      include: { shift: true },
    });

    await upsertTaskExecutionLog(prisma, created, toWibDateKey(new Date()), session.id);
    await broadcastTasksSync('tasks', 'created');

    return NextResponse.json({ task: formatTaskForUI(created) }, { status: 201 });
  } catch (error) {
    return handleTaskApiError(error, 'POST /api/tasks');
  }
}
