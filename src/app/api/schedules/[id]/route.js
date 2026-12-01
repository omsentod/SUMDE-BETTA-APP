import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff, requirePermission } from '@/lib/permissions';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  badRequest,
  handleTaskApiError,
  isValidDivision,
  normalizeText,
  notFound,
  TIME_24H_REGEX,
} from '@/lib/taskValidation';

export async function GET(request, context) {
  try {
    await requireInternalStaff(request);
    const { id } = await context.params;
    const schedule = await prisma.farmSchedule.findUnique({
      where: { id },
      include: { shift: true },
    });
    if (!schedule) throw notFound('Jadwal tidak ditemukan.');
    return NextResponse.json({ schedule });
  } catch (error) {
    return handleTaskApiError(error, 'GET /api/schedules/[id]');
  }
}

export async function PATCH(request, context) {
  try {
    await requirePermission(request, 'schedules:update');
    const { id } = await context.params;
    const body = await request.json();

    const existing = await prisma.farmSchedule.findUnique({ where: { id } });
    if (!existing) {
      throw notFound('Jadwal tidak ditemukan.');
    }

    const data = {};

    if (body.shiftId !== undefined) {
      const shiftId = normalizeText(body.shiftId, 80);
      const shiftExists = await prisma.farmShift.findUnique({
        where: { id: shiftId },
        select: { id: true },
      });
      if (!shiftExists) throw badRequest('Variabel shift induk tidak ditemukan.');
      data.shiftId = shiftId;
    }

    if (body.time !== undefined) {
      const time = normalizeText(body.time, 10);
      if (!TIME_24H_REGEX.test(time)) {
        throw badRequest('Format jam jadwal harus HH:mm.');
      }
      data.time = time;
    }

    if (body.title !== undefined) {
      const title = normalizeText(body.title, 200);
      if (!title) throw badRequest('Judul jadwal tidak boleh kosong.');
      data.title = title;
    }

    if (body.description !== undefined) {
      data.description = normalizeText(body.description, 1000) || null;
    }

    if (body.division !== undefined) {
      const div = normalizeText(body.division, 64);
      if (!(await isValidDivision(prisma, div))) {
        throw badRequest('Divisi tidak valid.');
      }
      data.division = div;
    }

    if (body.picName !== undefined) data.picName = normalizeText(body.picName, 80) || null;
    if (body.location !== undefined) data.location = normalizeText(body.location, 120) || null;
    if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);

    const schedule = await prisma.farmSchedule.update({
      where: { id },
      data,
      include: { shift: true },
    });
    await broadcastTasksSync('schedules', 'updated');

    return NextResponse.json({ schedule });
  } catch (error) {
    return handleTaskApiError(error, 'PATCH /api/schedules/[id]');
  }
}

export async function DELETE(request, context) {
  try {
    await requirePermission(request, 'schedules:delete');
    const { id } = await context.params;

    const existing = await prisma.farmSchedule.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      throw notFound('Jadwal tidak ditemukan.');
    }

    await prisma.farmSchedule.delete({ where: { id } });
    await broadcastTasksSync('schedules', 'deleted');
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    return handleTaskApiError(error, 'DELETE /api/schedules/[id]');
  }
}
