import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import { getActiveHomePopup } from '@/lib/events';

export const dynamic = 'force-dynamic';

const VALID_FREQUENCIES = new Set(['SESSION', 'DAILY', 'WEEKLY']);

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

function validateAndBuildPopupPayload(body, { isPartial = false } = {}) {
  const data = {};

  if (!isPartial || body.title !== undefined) {
    const title = String(body.title || '').trim().slice(0, 140);
    if (!title) return { error: 'Judul pop-up wajib diisi.' };
    data.title = title;
  }

  if (!isPartial || body.description !== undefined) {
    const description = String(body.description || '').trim().slice(0, 1200);
    if (!description) return { error: 'Deskripsi pop-up wajib diisi.' };
    data.description = description;
  }

  if (!isPartial || body.image !== undefined) {
    const image = body.image ? String(body.image).trim() : '/img/betta-2.png';
    if (!isSafeUrl(image)) {
      return { error: 'URL gambar poster tidak valid.' };
    }
    data.image = image;
  }

  if (!isPartial || body.targetUrl !== undefined) {
    const targetUrl = String(body.targetUrl || '').trim();
    if (!isSafeUrl(targetUrl)) {
      return { error: 'Link tujuan harus diawali http://, https://, atau path internal /.' };
    }
    data.targetUrl = targetUrl;
  }

  if (!isPartial || body.buttonText !== undefined) {
    const buttonText = String(body.buttonText || 'Lihat Penawaran').trim().slice(0, 50);
    data.buttonText = buttonText || 'Lihat Penawaran';
  }

  if (!isPartial || body.frequency !== undefined) {
    const frequency = String(body.frequency || 'DAILY').trim();
    if (!VALID_FREQUENCIES.has(frequency)) {
      return { error: 'Frekuensi kemunculan pop-up tidak valid.' };
    }
    data.frequency = frequency;
  }

  if (!isPartial || body.delaySeconds !== undefined) {
    const delay = body.delaySeconds !== undefined ? Number(body.delaySeconds) : 3;
    if (!Number.isFinite(delay) || delay < 0 || delay > 30) {
      return { error: 'Jeda tampil pop-up harus antara 0 hingga 30 detik.' };
    }
    data.delaySeconds = Math.trunc(delay);
  }

  if (!isPartial || body.priority !== undefined) {
    const prio = body.priority !== undefined ? Number(body.priority) : 0;
    if (!Number.isFinite(prio)) {
      return { error: 'Prioritas harus berupa angka valid.' };
    }
    data.priority = Math.max(-100, Math.min(1000, Math.trunc(prio)));
  }

  if (!isPartial || body.isActive !== undefined) {
    data.isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;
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

// GET: ?active=true untuk publik di beranda; tanpa query untuk admin
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    if (searchParams.get('active') === 'true') {
      const activePopup = await getActiveHomePopup();
      return NextResponse.json(activePopup);
    }

    await requirePermission(request, ['events:view', 'events:manage']);
    const popups = await prisma.homePopup.findMany({
      orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
    });
    return NextResponse.json(popups);
  } catch (error) {
    if (error.status) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Error GET home popups:', error);
    return NextResponse.json({ error: 'Gagal mengambil data pop-up.' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    await requirePermission(request, ['events:create', 'events:manage']);
    const body = await request.json();

    const { data, error } = validateAndBuildPopupPayload(body, { isPartial: false });
    if (error) {
      return NextResponse.json({ error }, { status: 400 });
    }

    const created = await prisma.homePopup.create({ data });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if (error.status) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Error POST home popup:', error);
    return NextResponse.json({ error: 'Gagal membuat pop-up beranda.' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    await requirePermission(request, ['events:update', 'events:manage']);
    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ error: 'ID pop-up wajib disertakan.' }, { status: 400 });
    }

    const existing = await prisma.homePopup.findUnique({ where: { id: String(id) } });
    if (!existing) {
      return NextResponse.json({ error: 'Pop-up tidak ditemukan.' }, { status: 404 });
    }

    const { data, error } = validateAndBuildPopupPayload(body, { isPartial: true });
    if (error) {
      return NextResponse.json({ error }, { status: 400 });
    }

    const updated = await prisma.homePopup.update({
      where: { id: String(id) },
      data,
    });
    return NextResponse.json(updated);
  } catch (error) {
    if (error.status) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Error PUT home popup:', error);
    return NextResponse.json({ error: 'Gagal memperbarui pop-up beranda.' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const session = await requirePermission(request, ['events:delete', 'events:manage']);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'ID pop-up wajib disertakan.' }, { status: 400 });
    }

    const popup = await prisma.homePopup.findUnique({ where: { id } });
    if (!popup) {
      return NextResponse.json({ error: 'Pop-up tidak ditemukan.' }, { status: 404 });
    }

    const { moveToRecycleBin } = await import('@/lib/recycleBin');
    await moveToRecycleBin({
      entityType: 'HOME_POPUP',
      entityId: id,
      name: popup.title,
      summary: popup.targetUrl || 'Pop-up Beranda',
      data: popup,
      deletedBy: session?.name || session?.email || 'Admin',
    });

    await prisma.homePopup.delete({ where: { id } });
    return NextResponse.json({ message: `Pop-up "${popup.title}" dipindahkan ke Recycle Bin.` });
  } catch (error) {
    if (error.status) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Error DELETE home popup:', error);
    return NextResponse.json({ error: 'Gagal menghapus pop-up beranda.' }, { status: 500 });
  }
}
