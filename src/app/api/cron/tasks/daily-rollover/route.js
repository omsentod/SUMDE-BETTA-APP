import { NextResponse } from 'next/server';
import crypto from 'crypto';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { toWibDateKey } from '@/lib/taskDates';
import { syncDailyRoutineResetAndLogs } from '@/lib/taskHistory';
import { handleTaskApiError } from '@/lib/taskValidation';

export const dynamic = 'force-dynamic';

async function isAuthorized(request) {
  const expected = process.env.RECONCILE_SECRET || process.env.CRON_SECRET;
  const url = new URL(request.url);
  const provided =
    request.headers.get('x-cron-key') ||
    request.headers.get('x-reconcile-key') ||
    url.searchParams.get('key') ||
    '';

  if (expected && provided) {
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }

  try {
    const session = await getSession(request);
    if (session && session.role === 'admin') {
      return true;
    }
  } catch {
    // ignore invalid session fallback
  }

  return false;
}

export async function GET(request) {
  try {
    const authorized = await isAuthorized(request);
    if (!authorized) {
      return NextResponse.json(
        { error: 'Unauthorized: Kunci otentikasi cron atau sesi admin tidak valid.' },
        { status: 401 }
      );
    }

    const todayKey = toWibDateKey(new Date());
    const result = await syncDailyRoutineResetAndLogs(prisma, todayKey);

    return NextResponse.json({
      ok: true,
      dateKey: todayKey,
      ...result,
    });
  } catch (error) {
    return handleTaskApiError(error, 'GET /api/cron/tasks/daily-rollover');
  }
}
