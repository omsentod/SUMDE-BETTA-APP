import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import { getActivePromoEvents } from '@/lib/events';
import { normalizeActiveDays, normalizeShifts } from '@/lib/eventSchedule';

export const dynamic = 'force-dynamic';

const VALID_EVENT_TYPES = new Set(['PROMO', 'DAILY_LIVE']);
const VALID_SCHEDULE_MODES = new Set(['ONCE', 'DAILY_SHIFT']);

function isSafeUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500) return false;
  return /^(\/[^/]|https?:\/\/)/i.test(trimmed) || trimmed === '/';
}

function parseOptionalDate(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? 'INVALID' : d;
}

async function validateAndBuildEventPayload(body, { isPartial = false } = {}) {
  const data = {};

  if (!isPartial || body.title !== undefined) {
    const title = String(body.title || '').trim().slice(0, 160);
    if (!title) return { error: 'Judul event wajib diisi.' };
    data.title = title;
  }

  if (!isPartial || body.subtitle !== undefined) {
    const subtitle = body.subtitle ? String(body.subtitle).trim().slice(0, 160) : null;
    data.subtitle = subtitle || null;
  }

  if (!isPartial || body.description !== undefined) {
    const description = String(body.description || '').trim().slice(0, 2000);
    if (!description) return { error: 'Deskripsi event wajib diisi.' };
    data.description = description;
  }

  if (!isPartial || body.targetUrl !== undefined) {
    const targetUrl = String(body.targetUrl || '').trim();
    if (!isSafeUrl(targetUrl)) {
      return { error: 'URL target harus diawali http://, https://, atau path internal /.' };
    }
    data.targetUrl = targetUrl;
  }

  if (!isPartial || body.image !== undefined) {
    const image = body.image ? String(body.image).trim() : '/img/betta-2.png';
    if (!isSafeUrl(image)) {
      return { error: 'URL gambar tidak valid.' };
    }
    data.image = image;
  }

  if (!isPartial || body.buttonText !== undefined) {
    const buttonText = String(body.buttonText || 'Lihat Event').trim().slice(0, 60);
    data.buttonText = buttonText || 'Lihat Event';
  }

  if (!isPartial || body.isActive !== undefined) {
    data.isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;
  }

  if (!isPartial || body.priority !== undefined) {
    const prio = body.priority !== undefined ? Number(body.priority) : 0;
    if (!Number.isFinite(prio)) return { error: 'Prioritas harus berupa angka valid.' };
    data.priority = Math.max(-100, Math.min(1000, Math.trunc(prio)));
  }

  if (!isPartial || body.eventType !== undefined) {
    const eventType = String(body.eventType || 'PROMO').trim();
    if (!VALID_EVENT_TYPES.has(eventType)) {
      return { error: 'Tipe event tidak valid.' };
    }
    data.eventType = eventType;
  }

  if (!isPartial || body.scheduleMode !== undefined) {
    const scheduleMode = String(body.scheduleMode || 'ONCE').trim();
    if (!VALID_SCHEDULE_MODES.has(scheduleMode)) {
      return { error: 'Mode jadwal tidak valid.' };
    }
    data.scheduleMode = scheduleMode;
  }

  const effectiveMode = data.scheduleMode ?? body.scheduleMode;
  if (effectiveMode === 'DAILY_SHIFT' || body.activeDays !== undefined) {
    const days = normalizeActiveDays(body.activeDays);
    if (effectiveMode === 'DAILY_SHIFT' && days.length === 0) {
      return { error: 'Pilih minimal 1 hari aktif untuk jadwal harian.' };
    }
    data.activeDays = days;
  }

  if (effectiveMode === 'DAILY_SHIFT' || body.shifts !== undefined) {
    const shifts = normalizeShifts(body.shifts).map(({ label, startTime, endTime }) => ({
      label,
      startTime,
      endTime,
    }));
    if (effectiveMode === 'DAILY_SHIFT' && shifts.length === 0) {
      return { error: 'Tambahkan minimal 1 shift jam tayang yang valid (jam selesai tidak boleh sama dengan jam mulai).' };
    }
    if (shifts.length > 6) {
      return { error: 'Maksimal 6 shift per event.' };
    }
    data.shifts = shifts;
  }

  if (effectiveMode === 'ONCE') {
    if (body.activeDays === undefined) data.activeDays = null;
    if (body.shifts === undefined) data.shifts = null;
  }

  if (!isPartial || body.tiktokAccountId !== undefined) {
    const rawId = body.tiktokAccountId ? String(body.tiktokAccountId).trim() : null;
    if (rawId) {
      const account = await prisma.tikTokAccount.findUnique({
        where: { id: rawId },
        select: { id: true },
      });
      if (!account) {
        return { error: 'Akun TikTok yang dipilih tidak ditemukan.' };
      }
      data.tiktokAccountId = account.id;
    } else {
      data.tiktokAccountId = null;
    }
  }

  if (!isPartial || body.startDate !== undefined) {
    const parsed = parseOptionalDate(body.startDate);
    if (parsed === 'INVALID') return { error: 'Format tanggal mulai tidak valid.' };
    data.startDate = parsed;
  }

  if (!isPartial || body.endDate !== undefined) {
    const parsed = parseOptionalDate(body.endDate);
    if (parsed === 'INVALID') return { error: 'Format tanggal selesai tidak valid.' };
    data.endDate = parsed;
  }

  if (data.startDate && data.endDate && data.endDate < data.startDate) {
    return { error: 'Waktu selesai tidak boleh lebih awal dari waktu mulai.' };
  }

  return { data };
}

// GET: Mengambil daftar event
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const activeOnly = searchParams.get('active') === 'true';

    if (activeOnly) {
      const activeEvents = await getActivePromoEvents();
      return NextResponse.json(activeEvents);
    }

    const events = await prisma.promoEvent.findMany({
      include: {
        tiktokAccount: {
          select: {
            id: true,
            name: true,
            handle: true,
            avatar: true,
            hostName: true,
          },
        },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
    });
    return NextResponse.json(events);
  } catch (error) {
    console.error('Error GET events:', error);
    return NextResponse.json({ error: 'Gagal mengambil data event.' }, { status: 500 });
  }
}

// POST: Membuat event baru
export async function POST(request) {
  try {
    await requirePermission(request, ['events:create', 'events:manage']);
    const body = await request.json();

    const { data, error } = await validateAndBuildEventPayload(body, { isPartial: false });
    if (error) {
      return NextResponse.json({ error }, { status: 400 });
    }

    const newEvent = await prisma.promoEvent.create({
      data,
      include: {
        tiktokAccount: {
          select: {
            id: true,
            name: true,
            handle: true,
            avatar: true,
            hostName: true,
          },
        },
      },
    });

    return NextResponse.json(newEvent, { status: 201 });
  } catch (error) {
    if (error.status) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Error POST event:', error);
    return NextResponse.json({ error: 'Gagal membuat event baru.' }, { status: 500 });
  }
}

// PUT: Memperbarui event
export async function PUT(request) {
  try {
    await requirePermission(request, ['events:update', 'events:manage']);
    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ error: 'ID event wajib disertakan.' }, { status: 400 });
    }

    const existing = await prisma.promoEvent.findUnique({ where: { id: String(id) } });
    if (!existing) {
      return NextResponse.json({ error: 'Event tidak ditemukan.' }, { status: 404 });
    }

    const { data, error } = await validateAndBuildEventPayload(body, { isPartial: true });
    if (error) {
      return NextResponse.json({ error }, { status: 400 });
    }

    const updatedEvent = await prisma.promoEvent.update({
      where: { id: String(id) },
      data,
      include: {
        tiktokAccount: {
          select: {
            id: true,
            name: true,
            handle: true,
            avatar: true,
            hostName: true,
          },
        },
      },
    });

    return NextResponse.json(updatedEvent);
  } catch (error) {
    if (error.status) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Error PUT event:', error);
    return NextResponse.json({ error: 'Gagal memperbarui event.' }, { status: 500 });
  }
}

// DELETE: Menghapus event (dipindahkan ke Recycle Bin)
export async function DELETE(request) {
  try {
    const session = await requirePermission(request, ['events:delete', 'events:manage']);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'ID event wajib disertakan.' }, { status: 400 });
    }

    const event = await prisma.promoEvent.findUnique({ where: { id } });
    if (!event) {
      return NextResponse.json({ error: 'Event tidak ditemukan.' }, { status: 404 });
    }

    const { moveToRecycleBin } = await import('@/lib/recycleBin');
    await moveToRecycleBin({
      entityType: 'EVENT',
      entityId: id,
      name: event.title,
      summary: event.subtitle || event.targetUrl || 'Promo Event',
      data: event,
      deletedBy: session?.name || session?.email || 'Admin',
    });

    await prisma.promoEvent.delete({
      where: { id },
    });

    return NextResponse.json({ message: `Event "${event.title}" dipindahkan ke Recycle Bin.` });
  } catch (error) {
    if (error.status) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Error DELETE event:', error);
    return NextResponse.json({ error: 'Gagal menghapus event.' }, { status: 500 });
  }
}
