import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import {
  PAID_ORDER_STATUSES,
  buildOrderFinanceMetrics,
  ensureFinanceBootstrap,
  parseFinanceDateRange,
} from '@/lib/finance';

export async function GET(request) {
  try {
    await requirePermission(request, 'finance:view');
    const setting = await ensureFinanceBootstrap();

    const { searchParams } = new URL(request.url);
    const { from, to } = parseFinanceDateRange(searchParams);
    const sourceFilter = (searchParams.get('source') || 'ALL').toUpperCase();
    const settledFilter = (searchParams.get('settled') || 'ALL').toUpperCase();
    const search = (searchParams.get('search') || '').trim();

    const where = {
      AND: [
        {
          OR: [
            { paidAt: { gte: from, lte: to } },
            {
              paidAt: null,
              status: { in: PAID_ORDER_STATUSES },
              createdAt: { gte: from, lte: to },
            },
          ],
        },
        ...(sourceFilter !== 'ALL' ? [{ orderSource: sourceFilter }] : []),
        ...(settledFilter === 'SETTLED' ? [{ dokuSettledAt: { not: null } }] : []),
        ...(settledFilter === 'UNSETTLED' ? [{ dokuSettledAt: null, total: { gt: 0 } }] : []),
        ...(search
          ? [
              {
                OR: [
                  { id: { contains: search } },
                  { name: { contains: search } },
                  { trackingNumber: { contains: search } },
                  { tiktokUsername: { contains: search } },
                ],
              },
            ]
          : []),
      ],
    };

    const orders = await prisma.order.findMany({
      where,
      select: {
        id: true,
        status: true,
        name: true,
        orderSource: true,
        tiktokAccountName: true,
        tiktokUsername: true,
        paymentMethod: true,
        shippingCourier: true,
        shippingService: true,
        trackingNumber: true,
        biteshipShipmentId: true,
        subtotal: true,
        shippingFee: true,
        shippingBaseFee: true,
        shippingSurcharge: true,
        actualShippingCost: true,
        paymentFee: true,
        dokuEstimatedFee: true,
        dokuActualFee: true,
        dokuSettledAt: true,
        dokuSettlementId: true,
        total: true,
        paidAt: true,
        createdAt: true,
      },
      orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
      take: 250,
    });

    const orderIds = orders.map((o) => o.id);
    const apiCostByOrderId = new Map();
    if (orderIds.length > 0) {
      const apiRows = await prisma.biteshipApiLog.groupBy({
        by: ['orderId'],
        where: {
          orderId: { in: orderIds },
          cacheStatus: 'MISS_API_HIT',
        },
        _sum: { apiCost: true },
      });
      for (const r of apiRows) {
        if (r.orderId) apiCostByOrderId.set(r.orderId, r._sum?.apiCost || 0);
      }
    }

    const rows = orders.map((o) => ({
      ...o,
      metrics: buildOrderFinanceMetrics(o, setting, apiCostByOrderId),
    }));

    return NextResponse.json({
      period: { from: from.toISOString(), to: to.toISOString() },
      rows,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal memuat rincian transaksi.' },
      { status: error.status || 500 }
    );
  }
}

export async function PATCH(request) {
  try {
    await requirePermission(request, 'finance:reconcile');
    const body = await request.json();
    const orderId = String(body.orderId || '').trim();
    if (!orderId) {
      return NextResponse.json({ error: 'orderId wajib diisi.' }, { status: 400 });
    }

    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) {
      return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 });
    }

    const data = {};
    if (body.actualShippingCost !== undefined) {
      if (body.actualShippingCost === null || body.actualShippingCost === '') {
        data.actualShippingCost = null;
      } else {
        const val = Number(body.actualShippingCost);
        if (!Number.isFinite(val) || val < 0 || val > 100_000_000) {
          return NextResponse.json({ error: 'Nominal ongkir aktual tidak valid.' }, { status: 400 });
        }
        data.actualShippingCost = Math.round(val);
      }
    }

    if (body.dokuActualFee !== undefined) {
      if (body.dokuActualFee === null || body.dokuActualFee === '') {
        data.dokuActualFee = null;
      } else {
        const val = Number(body.dokuActualFee);
        if (!Number.isFinite(val) || val < 0 || val > 100_000_000) {
          return NextResponse.json({ error: 'Nominal potongan DOKU aktual tidak valid.' }, { status: 400 });
        }
        data.dokuActualFee = Math.round(val);
      }
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'Tidak ada perubahan yang dikirim.' }, { status: 400 });
    }

    const updated = await prisma.order.update({
      where: { id: orderId },
      data,
    });

    return NextResponse.json({ success: true, order: updated });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal memperbarui data rekonsiliasi order.' },
      { status: error.status || 500 }
    );
  }
}
