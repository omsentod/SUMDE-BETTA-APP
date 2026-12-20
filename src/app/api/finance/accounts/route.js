import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import { computeAllAccountBalances, ensureFinanceBootstrap } from '@/lib/finance';

const VALID_CUSTOM_TYPES = new Set(['BANK', 'CASH']);

export async function GET(request) {
  try {
    await requirePermission(request, 'finance:view');
    const setting = await ensureFinanceBootstrap();
    const balanceState = await computeAllAccountBalances(setting);

    return NextResponse.json({
      accounts: balanceState.accounts,
      dokuUnsettled: balanceState.dokuUnsettled,
      biteshipTotals: balanceState.biteshipTotals,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal memuat daftar akun kas.' },
      { status: error.status || 500 }
    );
  }
}

export async function POST(request) {
  try {
    await requirePermission(request, 'finance:accounts');
    await ensureFinanceBootstrap();

    const body = await request.json();
    const name = String(body.name || '').trim().slice(0, 100);
    const accountType = String(body.accountType || 'BANK').toUpperCase().trim();
    const openingBalance = Math.round(Number(body.openingBalance || 0));
    const notes = body.notes ? String(body.notes).trim().slice(0, 500) : null;

    if (!name) {
      return NextResponse.json({ error: 'Nama rekening / kas wajib diisi.' }, { status: 400 });
    }
    if (!VALID_CUSTOM_TYPES.has(accountType)) {
      return NextResponse.json({ error: 'Tipe akun hanya boleh BANK atau CASH.' }, { status: 400 });
    }
    if (!Number.isFinite(openingBalance)) {
      return NextResponse.json({ error: 'Saldo awal tidak valid.' }, { status: 400 });
    }

    const code = `${accountType}_${Date.now().toString(36).toUpperCase()}`;
    const count = await prisma.financeAccount.count();

    const account = await prisma.financeAccount.create({
      data: {
        code,
        name,
        accountType,
        openingBalance,
        isSystem: false,
        sortOrder: count + 1,
        notes,
      },
    });

    return NextResponse.json({ account }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal menambah rekening kas.' },
      { status: error.status || 500 }
    );
  }
}
