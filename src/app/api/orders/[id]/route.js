import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { requirePermission, hasPermission } from '@/lib/permissions';
import { isOrderExpired } from '@/lib/orderExpiry';
import { syncOrderOperationalTasksSafe } from '@/lib/orderTaskAutomation';

const VALID_STATUSES = ['PENDING', 'PAID', 'PROCESSING', 'SHIPPED', 'COMPLETED', 'CANCELLED', 'RETURNED'];

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const order = await prisma.order.findUnique({
      where: { id },
      include: { items: { include: { product: true } } }
    });
    if (!order) {
      return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 });
    }

    // Auto-cancel jika pesanan PENDING melebihi batas waktu 24 jam
    if (order.status === 'PENDING' && isOrderExpired(order)) {
      order.status = 'CANCELLED';
      await prisma.order.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
    }

    // Full order details (name, email, phone, address, items) are PII —
    // require the owner or an admin/staff with orders:view permission.
    const session = await getSession(request);
    if (!session) {
      return NextResponse.json({ error: 'Autentikasi diperlukan.' }, { status: 401 });
    }
    const canManageOrders = session.role === 'admin' || (await hasPermission(session.role, 'orders:view'));
    if (order.userId !== session.id && !canManageOrders) {
      return NextResponse.json({ error: 'Anda tidak memiliki akses ke pesanan ini.' }, { status: 403 });
    }

    return NextResponse.json(order);
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}

export async function PUT(request, { params }) {
  try {
    await requirePermission(request, 'orders:write');

    const { id } = await params;
    const { status } = await request.json();

    // PAID = "uang masuk" — hanya boleh di-set oleh DOKU webhook setelah
    // signature verification. Admin tidak boleh set PAID manual (untuk itu
    // pakai flow webhook manual atau bulk status override yang log warning).
    if (status === 'PAID') {
      return NextResponse.json(
        { error: 'Status PAID hanya dapat ditetapkan oleh webhook pembayaran DOKU.' },
        { status: 403 }
      );
    }
    if (!status || !VALID_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Status tidak valid.' }, { status: 400 });
    }

    const updated = await prisma.order.update({
      where: { id },
      data: { status },
      include: { items: { include: { product: true } } }
    });
    await syncOrderOperationalTasksSafe(prisma, { trigger: 'status_override' });
    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}
