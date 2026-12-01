import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import {
  isValidDateKey,
  shiftDateKey,
  toWibDateKey,
} from '@/lib/taskDates';
import { buildTaskReportPayload, syncDailyRoutineResetAndLogs } from '@/lib/taskHistory';
import { handleTaskApiError, normalizeText } from '@/lib/taskValidation';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    await requirePermission(request, 'tasks:reports');

    const todayKey = toWibDateKey(new Date());
    await syncDailyRoutineResetAndLogs(prisma, todayKey);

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

    // Cap historical query window to 120 days
    const minAllowedFrom = shiftDateKey(toKey, -119);
    if (fromKey < minAllowedFrom) {
      fromKey = minAllowedFrom;
    }

    const division = normalizeText(searchParams.get('division') || 'ALL', 64) || 'ALL';
    const pic = normalizeText(searchParams.get('pic') || 'ALL', 120) || 'ALL';
    const shift = normalizeText(searchParams.get('shift') || 'ALL', 64) || 'ALL';
    const rawType = normalizeText(searchParams.get('taskType') || 'ALL', 24) || 'ALL';
    const taskType = ['ALL', 'ROUTINE', 'ADHOC'].includes(rawType) ? rawType : 'ALL';

    const payload = await buildTaskReportPayload(prisma, {
      fromKey,
      toKey,
      todayKey,
      division,
      pic,
      shift,
      taskType,
    });

    return NextResponse.json(payload);
  } catch (error) {
    return handleTaskApiError(error, 'GET /api/tasks/reports');
  }
}
