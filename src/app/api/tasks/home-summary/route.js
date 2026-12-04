import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff } from '@/lib/permissions';
import { isValidDateKey, shiftDateKey, toWibDateKey } from '@/lib/taskDates';
import { buildTaskReportPayload, syncDailyRoutineResetAndLogs } from '@/lib/taskHistory';
import { syncOrderOperationalTasksSafe } from '@/lib/orderTaskAutomation';
import { handleTaskApiError, normalizeText } from '@/lib/taskValidation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request) {
  try {
    await requireInternalStaff(request);

    const todayKey = toWibDateKey(new Date());
    await syncDailyRoutineResetAndLogs(prisma, todayKey);
    await syncOrderOperationalTasksSafe(prisma);

    const { searchParams } = new URL(request.url);
    let fromKey = normalizeText(searchParams.get('from') || '', 16);
    let toKey = normalizeText(searchParams.get('to') || '', 16);

    if (!isValidDateKey(fromKey)) fromKey = todayKey;
    if (!isValidDateKey(toKey)) toKey = todayKey;

    if (toKey > todayKey) toKey = todayKey;
    if (fromKey > todayKey) fromKey = todayKey;
    if (fromKey > toKey) {
      const swap = fromKey;
      fromKey = toKey;
      toKey = swap;
    }

    const minAllowedFrom = shiftDateKey(toKey, -119);
    if (fromKey < minAllowedFrom) {
      fromKey = minAllowedFrom;
    }

    const payload = await buildTaskReportPayload(prisma, {
      fromKey,
      toKey,
      todayKey,
      division: 'ALL',
      pic: 'ALL',
      shift: 'ALL',
      taskType: 'ALL',
    });

    const summary = payload.summary || {};

    return NextResponse.json({
      fromKey: payload.fromKey,
      toKey: payload.toKey,
      dayCount: payload.dayCount,
      todayKey,
      summary: {
        total: summary.total || 0,
        todo: summary.todo || 0,
        urgent: summary.urgent || 0,
        inProgress: summary.inProgress || 0,
        completed: summary.completed || 0,
      },
    });
  } catch (error) {
    return handleTaskApiError(error, 'GET /api/tasks/home-summary');
  }
}
