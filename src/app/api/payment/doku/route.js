import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { createCheckoutSession } from '@/lib/doku';
import { PAYMENT_METHODS } from '@/lib/paymentFee';
import { markChannelInactive, isChannelRuntimeInactive } from '@/lib/channelStatus';
import { isOrderExpired } from '@/lib/orderExpiry';
import { syncOrderOperationalTasksSafe } from '@/lib/orderTaskAutomation';

export async function POST(request) {
  try {
    const { orderId, callbackUrl } = await request.json();

    if (!orderId || !callbackUrl) {
      return NextResponse.json({ error: 'Order ID dan Callback URL wajib diisi.' }, { status: 400 });
    }

    // Retrieve order details from database
    const order = await prisma.order.findUnique({
      where: { id: orderId }
    });

    if (!order) {
      return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 });
    }

    if (order.status !== 'PENDING') {
      return NextResponse.json(
        { error: `Pesanan sudah berstatus ${order.status} dan tidak dapat dibayar.` },
        { status: 400 }
      );
    }

    // Tolak pembuatan sesi pembayaran baru jika pesanan telah kadaluwarsa (> 24 jam)
    if (isOrderExpired(order)) {
      await prisma.order.update({
        where: { id: orderId },
        data: { status: 'CANCELLED' },
      });
      return NextResponse.json(
        { error: 'Batas waktu pembayaran pesanan ini (24 jam) telah berakhir. Pesanan otomatis dibatalkan.' },
        { status: 400 }
      );
    }

    // Jika total pesanan 0 (misal giveaway / 100% gratis), langsung tandai PAID tanpa panggil gateway DOKU
    if (order.total <= 0) {
      await prisma.order.update({
        where: { id: order.id },
        data: { status: 'PAID', paidAt: new Date() },
      });
      await syncOrderOperationalTasksSafe(prisma, { trigger: 'paid' });
      return NextResponse.json({
        success: true,
        paymentUrl: callbackUrl,
        amount: 0,
        orderId: order.id,
      });
    }

    // Restrict DOKU hosted page to the specific channel the customer picked
    // when creating the order. Skip filter if:
    //  - paymentMethod missing (legacy orders pre-picker)
    //  - channel hardcoded inactive in paymentFee.js
    //  - channel recently detected inactive at runtime (auto-detect)
    const method = order.paymentMethod ? PAYMENT_METHODS[order.paymentMethod] : null;
    const channelHardcodeInactive = !!method?.inactive;
    const channelRuntimeInactive = method?.dokuType ? isChannelRuntimeInactive(method.dokuType) : false;
    const paymentMethodTypes = method?.dokuType && !channelHardcodeInactive && !channelRuntimeInactive
      ? [method.dokuType]
      : undefined;

    // Request Checkout Session from Doku Sandbox
    // Append timestamp to avoid 'INVOICE ALREADY USED' if retrying payment
    const dokuInvoiceNumber = `${order.id}_${Date.now()}`;
    // DOKU require customer.id — pakai userId (kalau login) atau order.id
    // sebagai fallback untuk guest checkout.
    //
    // address/city/state/postcode diambil dari alamat pengiriman order —
    // channel Paylater (Akulaku) menolak sesi tanpa field ini.
    const addressLine = [
      order.streetAddress,
      order.rtRw && `RT/RW ${order.rtRw}`,
      order.village,
      order.district,
    ]
      .filter(Boolean)
      .join(', ');

    const customer = {
      id: order.userId || order.id,
      name: order.name,
      email: order.email,
      phone: order.phone,
      address: addressLine,
      city: order.city,
      state: order.province,
      postcode: order.postalCode,
    };
    let dokuResponse;
    try {
      dokuResponse = await createCheckoutSession({
        invoiceNumber: dokuInvoiceNumber,
        amount: order.total,
        callbackUrl,
        paymentMethodTypes,
        customer,
      });
    } catch (err) {
      // Safety net kalau registry drift dari dashboard DOKU (channel dimatikan
      // tanpa update kode). Ulangi sekali tanpa filter supaya user tetap bisa
      // membayar lewat katalog penuh, bukan buntu di layar error.
      const channelDown = /CHANNEL.*(?:INACTIVE|NOT.*ACTIVE|NOT.*FOUND|NOT.*CONFIGURED|INVALID)|INACTIVE.*CHANNEL/i.test(err.message || '');
      if (!channelDown || !paymentMethodTypes) throw err;

      // Auto-detect: catat channel ini sebagai inactive supaya picker
      // langsung menyembunyikannya untuk visitor berikutnya (tanpa deploy).
      markChannelInactive(method?.dokuType);

      console.warn(
        `Doku: channel ${method?.dokuType} inactive for order ${order.id}. ` +
        `Marked as runtime-inactive (auto-recovery 24h). Retrying with full catalog.`
      );
      dokuResponse = await createCheckoutSession({
        invoiceNumber: `${order.id}_${Date.now()}`,
        amount: order.total,
        callbackUrl,
        customer,
      });
    }

    return NextResponse.json({
      success: true,
      paymentUrl: dokuResponse.response.payment.url,
      amount: order.total,
      orderId: order.id
    });
  } catch (error) {
    console.error('Error generating Doku Checkout URL:', error);
    return NextResponse.json({ error: error.message || 'Gagal membuat sesi pembayaran.' }, { status: 500 });
  }
}
