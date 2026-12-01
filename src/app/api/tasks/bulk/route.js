import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import { toWibDateKey } from '@/lib/taskDates';
import { upsertTaskExecutionLog } from '@/lib/taskHistory';
import { broadcastTasksSync } from '@/lib/tasksRealtime';
import {
  ALLOWED_TASK_STATUSES,
  badRequest,
  handleTaskApiError,
  isValidDivision,
  normalizeText,
} from '@/lib/taskValidation';

const MAX_BULK_IDS = 100;

export async function PATCH(request) {
  try {
    const session = await requirePermission(request, 'tasks:update');
    const body = await request.json();

    const ids = Array.isArray(body.ids)
      ? Array.from(new Set(body.ids.map((v) => String(v).trim()).filter(Boolean)))
      : [];

    if (ids.length === 0) {
      throw badRequest('Pilih minimal satu tugas.');
    }
    if (ids.length > MAX_BULK_IDS) {
      throw badRequest(`Maksimal ${MAX_BULK_IDS} tugas per aksi massal.`);
    }

    const data = {};

    if (body.status !== undefined) {
      if (!ALLOWED_TASK_STATUSES.includes(body.status)) {
        throw badRequest('Status tugas tidak valid.');
      }
      data.status = body.status;
      data.completedAt =
        body.status === 'COMPLETED'
          ? new Date().toLocaleTimeString('id-ID', {
              timeZone: 'Asia/Jakarta',
              hour: '2-digit',
              minute: '2-digit',
            }) + ' WIB'
          : null;
      data.completedTimestamp = body.status === 'COMPLETED' ? new Date() : null;
    }

    if (body.shiftId !== undefined) {
      if (body.shiftId === null || body.shiftId === '') {
        data.shiftId = null;
      } else {
        const shift = await prisma.farmShift.findUnique({
          where: { id: String(body.shiftId) },
          select: { id: true },
        });
        if (!shift) throw badRequest('Variabel shift tidak ditemukan.');
        data.shiftId = shift.id;
      }
    }

    if (body.division !== undefined) {
      const div = normalizeText(body.division, 64);
      if (!(await isValidDivision(prisma, div))) {
        throw badRequest('Divisi tidak valid.');
      }
      data.division = div;
    }

    if (Object.keys(data).length === 0) {
      throw badRequest('Tidak ada perubahan yang dikirim.');
    }

    const result = await prisma.farmTask.updateMany({
      where: { id: { in: ids } },
      data,
    });

    const updatedRows = await prisma.farmTask.findMany({
      where: { id: { in: ids } },
      include: { shift: true },
    });
    const todayKey = toWibDateKey(new Date());
    await Promise.all(
      updatedRows.map((row) => upsertTaskExecutionLog(prisma, row, todayKey, session.id))
    );
    await broadcastTasksSync('tasks', 'bulk_updated');

    return NextResponse.json({ updatedCount: result.count });
  } catch (error) {
    return handleTaskApiError(error, 'PATCH /api/tasks/bulk');
  }
}

export async function DELETE(request) {
  try {
    await requirePermission(request, 'tasks:delete');
    const body = await request.json();

    const ids = Array.from(
      new Set(
        (Array.isArray(body.ids) ? body.ids : [])
          .map((v) => String(v).trim())
          .filter(Boolean)
      )
    );

    if (ids.length === 0) {
      throw badRequest('Pilih minimal satu tugas untuk dihapus.');
    }
    if (ids.length > MAX_BULK_IDS) {
      throw badRequest(`Maksimal ${MAX_BULK_IDS} tugas per aksi hapus massal.`);
    }

    const result = await prisma.farmTask.deleteMany({
      where: { id: { in: ids } },
    });
    await broadcastTasksSync('tasks', 'bulk_deleted');

    return NextResponse.json({ deletedCount: result.count });
  } catch (error) {
    return handleTaskApiError(error, 'DELETE /api/tasks/bulk');
  }
}
