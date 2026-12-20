import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import { ensureFinanceBootstrap, parseFinanceDateRange } from '@/lib/finance';
import { ALL_VALID_ENTRY_TYPES, ENTRY_CATEGORIES } from '@/lib/financeConstants';

const VALID_CATEGORY_SET = new Set(
  Object.values(ENTRY_CATEGORIES)
    .flat()
    .map((c) => c.key)
);

export async function GET(request) {
  try {
    await requirePermission(request, 'finance:view');
    await ensureFinanceBootstrap();

    const { searchParams } = new URL(request.url);
    const { from, to } = parseFinanceDateRange(searchParams);
    const entryType = (searchParams.get('entryType') || 'ALL').toUpperCase();
    const category = (searchParams.get('category') || 'ALL').toUpperCase();
    const accountId = (searchParams.get('accountId') || '').trim();

    const where = {
      occurredAt: { gte: from, lte: to },
      ...(entryType !== 'ALL' && ALL_VALID_ENTRY_TYPES.has(entryType) ? { entryType } : {}),
      ...(category !== 'ALL' ? { category } : {}),
      ...(accountId
        ? { OR: [{ accountId }, { toAccountId: accountId }] }
        : {}),
    };

    const entries = await prisma.financeEntry.findMany({
      where,
      include: {
        account: { select: { id: true, code: true, name: true, accountType: true } },
        toAccount: { select: { id: true, code: true, name: true, accountType: true } },
      },
      orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    });

    return NextResponse.json({ entries });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal memuat catatan kas.' },
      { status: error.status || 500 }
    );
  }
}

export async function POST(request) {
  try {
    const session = await requirePermission(request, 'finance:expenses');
    await ensureFinanceBootstrap();

    const body = await request.json();
    const entryType = String(body.entryType || '').toUpperCase().trim();
    const category = String(body.category || '').toUpperCase().trim();
    const amount = Math.round(Number(body.amount));
    const accountId = String(body.accountId || '').trim();
    const toAccountId = body.toAccountId ? String(body.toAccountId).trim() : null;
    const title = String(body.title || '').trim().slice(0, 180);
    const description = body.description ? String(body.description).trim().slice(0, 2000) : null;
    const referenceCode = body.referenceCode ? String(body.referenceCode).trim().slice(0, 100) : null;
    const orderId = body.orderId ? String(body.orderId).trim() : null;
    const isRecurring = Boolean(body.isRecurring);
    const occurredAt = body.occurredAt ? new Date(body.occurredAt) : new Date();

    if (!ALL_VALID_ENTRY_TYPES.has(entryType)) {
      return NextResponse.json({ error: 'Jenis transaksi kas tidak valid.' }, { status: 400 });
    }
    if (!VALID_CATEGORY_SET.has(category)) {
      return NextResponse.json({ error: 'Kategori kas tidak valid.' }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000_000) {
      return NextResponse.json({ error: 'Nominal harus lebih dari Rp 0.' }, { status: 400 });
    }
    if (!title) {
      return NextResponse.json({ error: 'Judul / keterangan transaksi wajib diisi.' }, { status: 400 });
    }
    if (Number.isNaN(occurredAt.getTime())) {
      return NextResponse.json({ error: 'Tanggal transaksi tidak valid.' }, { status: 400 });
    }
    if (!accountId) {
      return NextResponse.json({ error: 'Pilih akun sumber terlebih dahulu.' }, { status: 400 });
    }

    const sourceAcc = await prisma.financeAccount.findUnique({ where: { id: accountId } });
    if (!sourceAcc || sourceAcc.isArchived) {
      return NextResponse.json({ error: 'Akun sumber tidak ditemukan.' }, { status: 400 });
    }

    if (entryType === 'TRANSFER') {
      if (!toAccountId || toAccountId === accountId) {
        return NextResponse.json({ error: 'Pilih akun tujuan transfer yang berbeda dari akun asal.' }, { status: 400 });
      }
      const destAcc = await prisma.financeAccount.findUnique({ where: { id: toAccountId } });
      if (!destAcc || destAcc.isArchived) {
        return NextResponse.json({ error: 'Akun tujuan tidak ditemukan.' }, { status: 400 });
      }
    }

    const entry = await prisma.financeEntry.create({
      data: {
        entryType,
        category,
        amount,
        accountId,
        toAccountId: entryType === 'TRANSFER' ? toAccountId : null,
        title,
        description,
        referenceCode,
        orderId,
        isRecurring,
        occurredAt,
        createdById: session.id,
        createdByName: session.name || session.email || 'Admin',
      },
      include: {
        account: { select: { id: true, code: true, name: true, accountType: true } },
        toAccount: { select: { id: true, code: true, name: true, accountType: true } },
      },
    });

    return NextResponse.json({ entry }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal menyimpan catatan kas.' },
      { status: error.status || 500 }
    );
  }
}
