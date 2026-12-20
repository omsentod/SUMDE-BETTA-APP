import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import { createShipment } from '@/lib/shipping';
import { syncOrderOperationalTasksSafe } from '@/lib/orderTaskAutomation';

export async function POST(request, { params }) {
  try {
    await requirePermission(request, 'shipping:manage');

    const { id } = await params;
    const order = await prisma.order.findUnique({
      where: { id },
      include: { items: { include: { variant: true } } }
    });

    if (!order) {
      return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 });
    }

    // Only bookable once payment succeeded and stock has been reserved.
    // PAID / PROCESSING (tanpa shipmentId) = uang masuk, belum panggil kurir.
    // Prevents burning Biteship quota on PENDING (unpaid) or CANCELLED orders.
    if (order.status !== 'PAID' && !(order.status === 'PROCESSING' && !order.biteshipShipmentId)) {
      return NextResponse.json(
        { error: `Pesanan tidak bisa dibuat pickup (status saat ini: ${order.status}).` },
        { status: 409 }
      );
    }

    // If a shipment already exists AND we already have a real waybill, this
    // request is a duplicate — reject so the admin doesn't burn quota re-booking.
    if (order.biteshipShipmentId && order.trackingNumber) {
      return NextResponse.json(
        { error: 'Pesanan ini sudah memiliki jadwal kurir (pickup).' },
        { status: 409 }
      );
    }

    const totalQty = order.items.reduce((sum, item) => {
      const unitCount = Math.max(1, parseInt(item.unitCount, 10) || parseInt(item.variant?.unitCount, 10) || 1);
      return sum + item.quantity * unitCount;
    }, 0);

    // Book (or, when Biteship's async allocation hasn't produced a waybill yet,
    // re-use the existing shipment id and simply wait for the webhook to fill
    // the waybill in).
    let shipmentData;
    let bookedFresh = false;
    if (order.biteshipShipmentId) {
      // Shipment already booked; waybill will arrive via webhook. Don't call
      // Biteship again — that would create a duplicate shipment.
      shipmentData = {
        id: order.biteshipShipmentId,
        status: order.biteshipStatus || 'allocated',
        courier: {},
      };
    } else {
      shipmentData = await createShipment(order, totalQty, { source: 'admin-shipment' });
      bookedFresh = true;
    }

    const freshWaybill =
      shipmentData.courier?.waybill_id ||
      shipmentData.courier?.tracking_id ||
      shipmentData.waybill_id ||
      null;

    const actualCost = Number(shipmentData.price ?? shipmentData.courier?.price ?? 0);

    // Only write trackingNumber when it came from a fresh Biteship response.
    // Prior code fell back to `TEST-<truncated-id>` which would overwrite a
    // real waybill once the webhook filled one in.
    // Status → PROCESSING (arti: resi sudah dipanggil). SHIPPED transition
    // dilakukan oleh shipping webhook saat Biteship report 'picked' /
    // 'dropping_off' atau saat `order.waybill_id` event fire (AWB baru
    // ter-assign beberapa menit setelah booking).
    const data = {
      biteshipShipmentId: shipmentData.id,
      biteshipStatus: shipmentData.status || 'allocated',
      status: 'PROCESSING',
      ...(Number.isFinite(actualCost) && actualCost > 0 ? { actualShippingCost: Math.round(actualCost) } : {}),
    };
    if (freshWaybill) {
      data.trackingNumber = freshWaybill;
    }

    const updated = await prisma.order.update({
      where: { id },
      data,
      include: { items: { include: { product: true } } }
    });

    await syncOrderOperationalTasksSafe(prisma, { trigger: 'print' });

    return NextResponse.json({
      ...updated,
      _meta: {
        bookedFresh,
        awaitingWaybill: !freshWaybill,
      },
    });
  } catch (error) {
    console.error('Shipment error:', error);
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}
