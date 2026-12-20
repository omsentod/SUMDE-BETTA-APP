import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getTrackingDetails } from '@/lib/shipping';
import { applyBiteshipUpdate } from '@/lib/shipmentStatus';
import { consume, clientIp } from '@/lib/rateLimit';
import { getSession } from '@/lib/auth';
import { hasPermission } from '@/lib/permissions';

const RATE_LIMIT = { limit: 30, windowMs: 60 * 1000 }; // 30 track lookups / min / IP

export async function GET(request) {
  try {
    const gate = consume(`track:${clientIp(request)}`, RATE_LIMIT);
    if (!gate.ok) {
      return NextResponse.json(
        { error: 'Terlalu banyak permintaan pelacakan. Coba lagi sebentar.' },
        { status: 429, headers: { 'Retry-After': String(gate.retryAfterSec) } }
      );
    }

    const { searchParams } = new URL(request.url);
    const waybill = searchParams.get('waybill');
    const courier = searchParams.get('courier');
    const wantsRefresh = searchParams.get('refresh') === '1';

    if (!waybill || !courier) {
      return NextResponse.json({ error: 'Missing waybill or courier' }, { status: 400 });
    }

    // Hanya admin/staf berizin yang boleh memaksa bypass cache (mencegah spam bakar saldo Biteship)
    let bypassCache = false;
    let source = 'public-track';
    if (wantsRefresh) {
      const session = await getSession(request);
      const isInternal =
        session &&
        (session.role === 'admin' ||
          (await hasPermission(session.role, 'shipping:view')) ||
          (await hasPermission(session.role, 'finance:view')));
      if (isInternal) {
        bypassCache = true;
        source = 'admin-refresh';
      }
    }

    const matchedOrder = await prisma.order.findFirst({
      where: { trackingNumber: waybill },
      include: { items: { include: { product: true } } },
    });

    const data = await getTrackingDetails(waybill, courier, {
      source,
      orderId: matchedOrder?.id || null,
      bypassCache,
    });

    // Opportunistic self-healing sync: jika Biteship mengembalikan status,
    // sinkronkan status Order di database agar badge pesanan tidak tertinggal di PROCESSING/SHIPPED
    if (data && data.status && matchedOrder && (matchedOrder.status === 'PROCESSING' || matchedOrder.status === 'SHIPPED')) {
      applyBiteshipUpdate({
        order: matchedOrder,
        biteshipStatus: data.status,
        waybillId: waybill,
        source: 'track-sync',
      }).catch((err) => console.error('Opportunistic track sync failed:', err.message));
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Tracking error:', error);
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}
