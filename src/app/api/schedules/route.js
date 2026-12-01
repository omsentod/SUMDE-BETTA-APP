import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff, requirePermission } from '@/lib/permissions';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  badRequest,
  handleTaskApiError,
  isValidDivision,
  normalizeText,
  TIME_24H_REGEX,
} from '@/lib/taskValidation';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    await requireInternalStaff(request);

    const [shifts, schedules] = await Promise.all([
      prisma.farmShift.findMany({
        orderBy: [{ orderIndex: 'asc' }, { startTime: 'asc' }],
        include: {
          schedules: {
            orderBy: [{ time: 'asc' }, { orderIndex: 'asc' }],
          },
        },
      }),
      prisma.farmSchedule.findMany({
        orderBy: [{ time: 'asc' }, { orderIndex: 'asc' }],
        include: { shift: true },
      }),
    ]);

    return NextResponse.json({ shifts, schedules });
  } catch (error) {
    return handleTaskApiError(error, 'GET /api/schedules');
  }
}

export async function POST(request) {
  try {
    await requirePermission(request, 'schedules:create');
    const body = await request.json();

    const shiftId = normalizeText(body.shiftId, 80);
    if (!shiftId) {
      throw badRequest('Variabel shift induk wajib dipilih.');
    }

    const shiftExists = await prisma.farmShift.findUnique({
      where: { id: shiftId },
      select: { id: true },
    });
    if (!shiftExists) {
      throw badRequest('Variabel shift induk tidak ditemukan.');
    }

    const time = normalizeText(body.time, 10);
    if (!TIME_24H_REGEX.test(time)) {
      throw badRequest('Format jam jadwal harus HH:mm (contoh: 08:00).');
    }

    const title = normalizeText(body.title, 200);
    if (!title) {
      throw badRequest('Judul jadwal wajib diisi.');
    }

    const division = normalizeText(body.division, 64) || 'admin';
    if (!(await isValidDivision(prisma, division))) {
      throw badRequest('Divisi tidak valid.');
    }
    const description = normalizeText(body.description, 1000) || null;
    const picName = normalizeText(body.picName, 80) || null;
    const location = normalizeText(body.location, 120) || null;
    const isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;

    const schedule = await prisma.farmSchedule.create({
      data: {
        shiftId,
        time,
        title,
        description,
        division,
        picName,
        location,
        isActive,
      },
      include: { shift: true },
    });
    await broadcastTasksSync('schedules', 'created');

    return NextResponse.json({ schedule }, { status: 201 });
  } catch (error) {
    return handleTaskApiError(error, 'POST /api/schedules');
  }
}
