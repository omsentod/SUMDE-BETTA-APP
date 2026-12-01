import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff, requirePermission } from '@/lib/permissions';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  badRequest,
  handleTaskApiError,
  HEX_COLOR_REGEX,
  normalizeText,
  TIME_24H_REGEX,
} from '@/lib/taskValidation';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    await requireInternalStaff(request);

    const shifts = await prisma.farmShift.findMany({
      orderBy: [{ orderIndex: 'asc' }, { startTime: 'asc' }],
      include: {
        schedules: {
          orderBy: [{ time: 'asc' }, { orderIndex: 'asc' }],
        },
      },
    });

    return NextResponse.json({ shifts });
  } catch (error) {
    return handleTaskApiError(error, 'GET /api/shifts');
  }
}

export async function POST(request) {
  try {
    await requirePermission(request, 'schedules:create');
    const body = await request.json();

    const name = normalizeText(body.name, 100);
    if (!name) {
      throw badRequest('Nama variabel shift wajib diisi.');
    }

    const startTime = normalizeText(body.startTime, 10);
    const endTime = normalizeText(body.endTime, 10);
    if (!TIME_24H_REGEX.test(startTime) || !TIME_24H_REGEX.test(endTime)) {
      throw badRequest('Format jam shift harus HH:mm (contoh: 07:30).');
    }

    const subtitle = normalizeText(body.subtitle, 120) || null;
    const color = HEX_COLOR_REGEX.test(body.color || '') ? body.color : '#EA580C';
    const orderIndex = Number.isInteger(Number(body.orderIndex)) ? Number(body.orderIndex) : 0;

    const shift = await prisma.farmShift.create({
      data: {
        name,
        subtitle,
        startTime,
        endTime,
        color,
        orderIndex,
      },
      include: { schedules: true },
    });
    await broadcastTasksSync('schedules', 'shift_created');

    return NextResponse.json({ shift }, { status: 201 });
  } catch (error) {
    return handleTaskApiError(error, 'POST /api/shifts');
  }
}
