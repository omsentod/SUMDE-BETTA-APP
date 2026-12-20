import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import { createShipment } from '@/lib/shipping';
import { syncOrderOperationalTasksSafe } from '@/lib/orderTaskAutomation';

// POST /api/admin/orders/bulk/pickup
// Body: { orderIds: string[] }
// Book Biteship pickup untuk multiple order sekaligus. Partial success:
// tiap order dieksekusi terpisah, error di satu tidak menghentikan yang lain.
// Return per-order result supaya UI bisa tampilkan sukses/gagal spesifik.
export async function POST(request) {
  try {
    await requirePermission(request, 'shipping:manage');

    const { orderIds } = await request.json();
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return NextResponse.json({ error: 'orderIds wajib array non-kosong.' }, { status: 400 });
    }
    if (orderIds.length > 50) {
      return NextResponse.json({ error: 'Maksimum 50 order per batch.' }, { status: 400 });
    }

    const orders = await prisma.order.findMany({
      where: { id: { in: orderIds } },
      include: { items: { include: { variant: true } } },
    });

    const results = [];

    for (const orderId of orderIds) {
      const order = orders.find((o) => o.id === orderId);
      if (!order) {
        results.push({ orderId, ok: false, error: 'Pesanan tidak ditemukan.' });
        continue;
      }
      if (order.status !== 'PAID' && !(order.status === 'PROCESSING' && !order.biteshipShipmentId)) {
        results.push({ orderId, ok: false, error: `Status ${order.status} — hanya pesanan lunas yang belum memiliki kurir yang bisa di-pickup.` });
        continue;
      }
      if (order.biteshipShipmentId) {
        results.push({ orderId, ok: false, error: 'Sudah memiliki jadwal shipment — skip.' });
        continue;
      }

      const totalQty = order.items.reduce((s, i) => {
        const unitCount = Math.max(1, parseInt(i.unitCount, 10) || parseInt(i.variant?.unitCount, 10) || 1);
        return s + i.quantity * unitCount;
      }, 0);
      try {
        const shipmentData = await createShipment(order, totalQty, { source: 'bulk-pickup' });
        const freshWaybill =
          shipmentData.courier?.waybill_id ||
          shipmentData.courier?.tracking_id ||
          shipmentData.waybill_id ||
          null;

        const actualCost = Number(shipmentData.price ?? shipmentData.courier?.price ?? 0);

        // Panggil Kurir sukses → status PROCESSING (arti: resi sudah dipanggil).
        // SHIPPED transition dilakukan oleh shipping webhook saat Biteship
        // report status 'picked'/'dropping_off' atau `order.waybill_id` event
        // (untuk kasus AWB baru muncul beberapa menit kemudian).
        const data = {
          biteshipShipmentId: shipmentData.id,
          biteshipStatus: shipmentData.status || 'allocated',
          status: 'PROCESSING',
          ...(Number.isFinite(actualCost) && actualCost > 0 ? { actualShippingCost: Math.round(actualCost) } : {}),
        };
        if (freshWaybill) {
          data.trackingNumber = freshWaybill;
        }

        await prisma.order.update({ where: { id: order.id }, data });
        results.push({
          orderId,
          ok: true,
          trackingNumber: freshWaybill,
          awaitingWaybill: !freshWaybill,
        });
      } catch (err) {
        console.error(`Bulk pickup failed for order ${orderId}:`, err);
        results.push({ orderId, ok: false, error: err.message || 'Biteship error' });
      }
    }

    if (results.some((r) => r.ok)) {
      await syncOrderOperationalTasksSafe(prisma, { trigger: 'print' });
    }

    return NextResponse.json({ results });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}
