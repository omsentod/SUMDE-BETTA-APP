import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import { PAID_ORDER_STATUSES, ensureFinanceBootstrap } from '@/lib/finance';
import { calculateEstimatedDokuFee } from '@/lib/financeConstants';

function buildBatchCode() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `STL-${y}${m}${d}-${rand}`;
}

export async function GET(request) {
  try {
    await requirePermission(request, 'finance:view');
    const setting = await ensureFinanceBootstrap();

    const [unsettledRaw, settlements, targetAccounts] = await Promise.all([
      prisma.order.findMany({
        where: {
          dokuSettledAt: null,
          total: { gt: 0 },
          OR: [
            { paidAt: { not: null } },
            { status: { in: PAID_ORDER_STATUSES } },
          ],
        },
        select: {
          id: true,
          name: true,
          status: true,
          orderSource: true,
          paymentMethod: true,
          subtotal: true,
          shippingFee: true,
          paymentFee: true,
          dokuEstimatedFee: true,
          total: true,
          paidAt: true,
          createdAt: true,
        },
        orderBy: [{ paidAt: 'asc' }, { createdAt: 'asc' }],
        take: 300,
      }),
      prisma.financeSettlement.findMany({
        include: {
          targetAccount: { select: { id: true, name: true, code: true } },
          _count: { select: { orders: true } },
        },
        orderBy: { settledAt: 'desc' },
        take: 100,
      }),
      prisma.financeAccount.findMany({
        where: { isArchived: false, accountType: { in: ['BANK', 'CASH'] } },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

    const unsettledOrders = unsettledRaw.map((o) => {
      const estFee =
        o.dokuEstimatedFee != null
          ? Math.round(Number(o.dokuEstimatedFee) || 0)
          : calculateEstimatedDokuFee(o.paymentMethod, o.total, setting);
      return {
        ...o,
        estimatedDokuFee: estFee,
        estimatedNetPayout: Math.max(0, Math.round(o.total) - estFee),
      };
    });

    return NextResponse.json({
      unsettledOrders,
      settlements,
      targetAccounts,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal memuat data settlement DOKU.' },
      { status: error.status || 500 }
    );
  }
}

export async function POST(request) {
  try {
    const session = await requirePermission(request, 'finance:reconcile');
    const setting = await ensureFinanceBootstrap();

    const body = await request.json();
    const orderIds = Array.isArray(body.orderIds)
      ? [...new Set(body.orderIds.map((id) => String(id).trim()).filter(Boolean))]
      : [];
    const targetAccountId = String(body.targetAccountId || '').trim();
    const actualGatewayFee = Math.round(Number(body.actualGatewayFee));
    const payoutTransferFee = Math.round(Number(body.payoutTransferFee || 0));
    const settledAt = body.settledAt ? new Date(body.settledAt) : new Date();
    const notes = body.notes ? String(body.notes).trim().slice(0, 1000) : null;

    if (orderIds.length === 0) {
      return NextResponse.json({ error: 'Pilih minimal 1 order untuk dicairkan.' }, { status: 400 });
    }
    if (orderIds.length > 300) {
      return NextResponse.json({ error: 'Maksimum 300 order per batch settlement.' }, { status: 400 });
    }
    if (!targetAccountId) {
      return NextResponse.json({ error: 'Pilih rekening bank tujuan pencairan.' }, { status: 400 });
    }
    if (!Number.isFinite(actualGatewayFee) || actualGatewayFee < 0) {
      return NextResponse.json({ error: 'Nominal potongan aktual DOKU tidak valid.' }, { status: 400 });
    }
    if (!Number.isFinite(payoutTransferFee) || payoutTransferFee < 0) {
      return NextResponse.json({ error: 'Nominal biaya transfer payout tidak valid.' }, { status: 400 });
    }
    if (Number.isNaN(settledAt.getTime())) {
      return NextResponse.json({ error: 'Tanggal pencairan tidak valid.' }, { status: 400 });
    }

    const targetAccount = await prisma.financeAccount.findUnique({
      where: { id: targetAccountId },
    });
    if (!targetAccount || targetAccount.isArchived) {
      return NextResponse.json({ error: 'Rekening tujuan tidak ditemukan.' }, { status: 400 });
    }

    const settlement = await prisma.$transaction(async (tx) => {
      const orders = await tx.order.findMany({
        where: {
          id: { in: orderIds },
          dokuSettledAt: null,
          total: { gt: 0 },
          OR: [
            { paidAt: { not: null } },
            { status: { in: PAID_ORDER_STATUSES } },
          ],
        },
        select: {
          id: true,
          total: true,
          paymentFee: true,
          paymentMethod: true,
          dokuEstimatedFee: true,
        },
      });

      if (orders.length !== orderIds.length) {
        const err = new Error('Sebagian order tidak ditemukan, belum lunas, atau sudah dicairkan sebelumnya.');
        err.status = 409;
        throw err;
      }

      const grossAmount = orders.reduce((s, o) => s + Math.round(Number(o.total) || 0), 0);
      if (actualGatewayFee + payoutTransferFee > grossAmount) {
        const err = new Error('Total potongan tidak boleh melebihi nominal bruto order.');
        err.status = 400;
        throw err;
      }

      const expectedGatewayFee = orders.reduce((s, o) => {
        const est =
          o.dokuEstimatedFee != null
            ? Math.round(Number(o.dokuEstimatedFee) || 0)
            : calculateEstimatedDokuFee(o.paymentMethod, o.total, setting);
        return s + est;
      }, 0);

      const customerPaidFeeTotal = orders.reduce(
        (s, o) => s + Math.round(Number(o.paymentFee) || 0),
        0
      );

      const netSettledAmount = grossAmount - actualGatewayFee - payoutTransferFee;
      const feeVariance = customerPaidFeeTotal - actualGatewayFee - payoutTransferFee;

      const created = await tx.financeSettlement.create({
        data: {
          batchCode: buildBatchCode(),
          targetAccountId,
          orderCount: orders.length,
          grossAmount,
          expectedGatewayFee,
          actualGatewayFee,
          payoutTransferFee,
          netSettledAmount,
          customerPaidFeeTotal,
          feeVariance,
          settledAt,
          notes,
          createdById: session.id,
          createdByName: session.name || session.email || 'Admin',
        },
      });

      // Distribusikan actualFee secara proporsional ke tiap order agar laporan margin per-order tetap akurat
      let remainingActualFee = actualGatewayFee;
      for (let i = 0; i < orders.length; i += 1) {
        const o = orders[i];
        const oEst =
          o.dokuEstimatedFee != null
            ? Math.round(Number(o.dokuEstimatedFee) || 0)
            : calculateEstimatedDokuFee(o.paymentMethod, o.total, setting);

        let allocatedFee = 0;
        if (i === orders.length - 1) {
          allocatedFee = Math.max(0, remainingActualFee);
        } else if (expectedGatewayFee > 0) {
          allocatedFee = Math.round((oEst / expectedGatewayFee) * actualGatewayFee);
          allocatedFee = Math.min(allocatedFee, remainingActualFee);
        } else if (grossAmount > 0) {
          allocatedFee = Math.round((Math.round(o.total) / grossAmount) * actualGatewayFee);
          allocatedFee = Math.min(allocatedFee, remainingActualFee);
        }
        remainingActualFee -= allocatedFee;

        await tx.order.update({
          where: { id: o.id },
          data: {
            dokuEstimatedFee: oEst,
            dokuActualFee: allocatedFee,
            dokuSettledAt: settledAt,
            dokuSettlementId: created.id,
          },
        });
      }

      return created;
    });

    return NextResponse.json({ settlement }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal mencatat settlement DOKU.' },
      { status: error.status || 500 }
    );
  }
}
