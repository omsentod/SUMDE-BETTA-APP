import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff, requirePermission } from '@/lib/permissions';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  badRequest,
  handleTaskApiError,
  HEX_COLOR_REGEX,
  normalizeText,
  notFound,
  TIME_24H_REGEX,
} from '@/lib/taskValidation';

export async function GET(request, context) {
  try {
    await requireInternalStaff(request);
    const { id } = await context.params;
    const shift = await prisma.farmShift.findUnique({
      where: { id },
      include: {
        schedules: { orderBy: [{ time: 'asc' }, { orderIndex: 'asc' }] },
      },
    });
    if (!shift) throw notFound('Variabel shift tidak ditemukan.');
    return NextResponse.json({ shift });
  } catch (error) {
    return handleTaskApiError(error, 'GET /api/shifts/[id]');
  }
}

export async function PATCH(request, context) {
  try {
    await requirePermission(request, 'schedules:update');
    const { id } = await context.params;
    const body = await request.json();

    const existing = await prisma.farmShift.findUnique({ where: { id } });
    if (!existing) {
      throw notFound('Variabel shift tidak ditemukan.');
    }

    const data = {};

    if (body.name !== undefined) {
      const name = normalizeText(body.name, 100);
      if (!name) throw badRequest('Nama shift tidak boleh kosong.');
      data.name = name;
    }

    if (body.subtitle !== undefined) {
      data.subtitle = normalizeText(body.subtitle, 120) || null;
    }

    if (body.startTime !== undefined) {
      const startTime = normalizeText(body.startTime, 10);
      if (!TIME_24H_REGEX.test(startTime)) {
        throw badRequest('Format jam mulai harus HH:mm.');
      }
      data.startTime = startTime;
    }

    if (body.endTime !== undefined) {
      const endTime = normalizeText(body.endTime, 10);
      if (!TIME_24H_REGEX.test(endTime)) {
        throw badRequest('Format jam selesai harus HH:mm.');
      }
      data.endTime = endTime;
    }

    if (body.color !== undefined) {
      if (!HEX_COLOR_REGEX.test(body.color)) {
        throw badRequest('Format warna hex tidak valid.');
      }
      data.color = body.color;
    }

    if (body.orderIndex !== undefined && Number.isFinite(Number(body.orderIndex))) {
      data.orderIndex = Math.trunc(Number(body.orderIndex));
    }

    const shift = await prisma.farmShift.update({
      where: { id },
      data,
      include: {
        schedules: {
          orderBy: [{ time: 'asc' }, { orderIndex: 'asc' }],
        },
      },
    });
    await broadcastTasksSync('schedules', 'shift_updated');

    return NextResponse.json({ shift });
  } catch (error) {
    return handleTaskApiError(error, 'PATCH /api/shifts/[id]');
  }
}

export async function DELETE(request, context) {
  try {
    await requirePermission(request, 'schedules:delete');
    const { id } = await context.params;

    const existing = await prisma.farmShift.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      throw notFound('Variabel shift tidak ditemukan.');
    }

    await prisma.farmShift.delete({ where: { id } });
    await broadcastTasksSync('schedules', 'shift_deleted');
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    return handleTaskApiError(error, 'DELETE /api/shifts/[id]');
  }
}
