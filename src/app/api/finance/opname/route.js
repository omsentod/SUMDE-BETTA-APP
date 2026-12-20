import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import { computeAllAccountBalances, ensureFinanceBootstrap } from '@/lib/finance';

export async function GET(request) {
  try {
    await requirePermission(request, 'finance:view');
    await ensureFinanceBootstrap();

    const opnames = await prisma.financeOpname.findMany({
      include: {
        account: { select: { id: true, code: true, name: true, accountType: true } },
      },
      orderBy: { checkedAt: 'desc' },
      take: 100,
    });

    return NextResponse.json({ opnames });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal memuat riwayat opname saldo.' },
      { status: error.status || 500 }
    );
  }
}

export async function POST(request) {
  try {
    const session = await requirePermission(request, 'finance:reconcile');
    const setting = await ensureFinanceBootstrap();

    const body = await request.json();
    const accountId = String(body.accountId || '').trim();
    const actualBalance = Math.round(Number(body.actualBalance));
    const notes = body.notes ? String(body.notes).trim().slice(0, 1000) : null;
    const autoAdjust = Boolean(body.autoAdjust);

    if (!accountId) {
      return NextResponse.json({ error: 'Pilih akun yang akan di-opname.' }, { status: 400 });
    }
    if (!Number.isFinite(actualBalance)) {
      return NextResponse.json({ error: 'Nominal saldo real tidak valid.' }, { status: 400 });
    }

    const balanceState = await computeAllAccountBalances(setting);
    const targetAcc = balanceState.accounts.find((a) => a.id === accountId);
    if (!targetAcc) {
      return NextResponse.json({ error: 'Akun kas tidak ditemukan.' }, { status: 404 });
    }

    const expectedBalance = Math.round(Number(targetAcc.expectedBalance) || 0);
    const variance = actualBalance - expectedBalance;

    const result = await prisma.$transaction(async (tx) => {
      const opname = await tx.financeOpname.create({
        data: {
          accountId,
          expectedBalance,
          actualBalance,
          variance,
          notes,
          checkedAt: new Date(),
          checkedById: session.id,
          checkedByName: session.name || session.email || 'Admin',
        },
        include: {
          account: { select: { id: true, code: true, name: true, accountType: true } },
        },
      });

      let adjustmentEntry = null;
      if (autoAdjust && variance !== 0) {
        adjustmentEntry = await tx.financeEntry.create({
          data: {
            entryType: 'ADJUSTMENT',
            category: variance > 0 ? 'ADJUSTMENT_ADD' : 'ADJUSTMENT_SUB',
            amount: Math.abs(variance),
            accountId,
            title: `Penyesuaian Opname: ${targetAcc.name}`,
            description: notes || `Selisih opname saldo real (${actualBalance}) vs sistem (${expectedBalance})`,
            occurredAt: new Date(),
            createdById: session.id,
            createdByName: session.name || session.email || 'Admin',
          },
        });
      }

      return { opname, adjustmentEntry };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal menyimpan opname saldo.' },
      { status: error.status || 500 }
    );
  }
}
