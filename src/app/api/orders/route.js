import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession, requireUser } from '@/lib/auth';
import { findAndValidateRate } from '@/lib/shipping';
import { notifyAllAdmins } from '@/lib/notification';
import { calcPaymentFee, isValidPaymentMethod } from '@/lib/paymentFee';
import { hasPermission } from '@/lib/permissions';
import { getEffectiveUnitPrice } from '@/lib/wholesale';
import { sweepExpiredPendingOrders } from '@/lib/orderExpiry';
import { getVariantUnitCount, validatePooledStockDemand } from '@/lib/variants';
import { getFinanceShippingSetting } from '@/lib/biteshipTelemetry';
import { calculateEstimatedDokuFee } from '@/lib/financeConstants';

export async function GET(request) {
  try {
    const session = await requireUser(request);

    // Sapu pesanan PENDING yang telah melebihi batas waktu 24 jam menjadi CANCELLED
    await sweepExpiredPendingOrders(prisma);
    const { searchParams } = new URL(request.url);
    const mineOnly = searchParams.get('mine') === 'true' || searchParams.get('scope') === 'mine';

    // canViewAll hanya aktif untuk dashboard / admin ERP saat tidak meminta pesanan pribadi (?mine=true).
    // Jika user (termasuk admin) membuka "Pesanan Saya", selalu scope ke userId / email milik akun sendiri.
    const canViewAll = !mineOnly && (session.role === 'admin' || (await hasPermission(session.role, 'orders:view')));
    const where = canViewAll
      ? {}
      : {
          OR: [
            { userId: session.id },
            ...(session.email ? [{ email: session.email }] : []),
          ],
        };

    const orders = await prisma.order.findMany({
      where,
      include: {
        items: {
          include: {
            product: true,
            variant: true,
          },
        },
        user: true,
        tiktokLiveBasket: {
          select: {
            claimCode: true,
            tiktokUsername: true,
            tiktokAccount: {
              select: {
                id: true,
                name: true,
                handle: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' }
    });
    return NextResponse.json(orders);
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}

export async function POST(request) {
  try {
    const { name, email, phone, streetAddress, rtRw, province, city, district, village, postalCode, items, shipping, paymentMethod, telegramUsername } = await request.json();
    const cleanedPostal = String(postalCode || '').trim();
    if (!name || !email || !phone || !streetAddress || !rtRw || !province || !city || !district || !village || !/^\d{5}$/.test(cleanedPostal) || !items || items.length === 0) {
      return NextResponse.json({ error: 'Detail pesanan tidak lengkap atau kode pos tidak valid (harus 5 digit).' }, { status: 400 });
    }
    if (!shipping?.courier || !shipping?.service) {
      return NextResponse.json({ error: 'Pilih kurir pengiriman terlebih dahulu.' }, { status: 400 });
    }
    if (!isValidPaymentMethod(paymentMethod)) {
      return NextResponse.json({ error: 'Pilih metode pembayaran terlebih dahulu.' }, { status: 400 });
    }

    // Normalize incoming items — client only supplies productId, quantity, and
    // (optional) selectedSize. Price and total are authoritative from the DB.
    const normalized = [];
    for (const raw of items) {
      const productId = raw.productId || raw.id;
      const quantity = parseInt(raw.quantity, 10);
      if (!productId || !Number.isInteger(quantity) || quantity <= 0 || quantity > 100000) {
        return NextResponse.json({ error: 'Item pesanan atau kuantitas tidak valid.' }, { status: 400 });
      }
      normalized.push({ productId, quantity, selectedSize: raw.selectedSize ?? null });
    }

    // Load authoritative prices from DB in a single query.
    const productIds = [...new Set(normalized.map(i => i.productId))];
    const products = await prisma.product.findMany({
      where: { id: { in: productIds } },
      include: { variants: true },
    });
    const productById = new Map(products.map(p => [p.id, p]));

    // Validasi gabungan ketersediaan stok lintas item (menangani varian paket/bundle
    // yang mengambil stok dari komponen seperti Male + Female agar tidak bentrok)
    const stockCheck = validatePooledStockDemand(normalized, productById);
    if (!stockCheck.ok) {
      return NextResponse.json({ error: stockCheck.error }, { status: 400 });
    }

    // Hitung akumulasi kuantitas ekor per produk (Cross-Variant Pooled Fish Quantity)
    // Memungkinkan pembeli mencampur varian (misal 4 Male + 3 Pair (6 ekor) = 10 ekor)
    // untuk tetap berhak mendapatkan harga partai tier 10 pada produk yang sama.
    const totalFishQtyByProductId = new Map();
    for (const item of normalized) {
      const product = productById.get(item.productId);
      const variant = (product?.variants && product.variants.length > 0 && item.selectedSize)
        ? product.variants.find((v) => v.size === item.selectedSize) || null
        : null;
      const unitCount = getVariantUnitCount(variant);
      item.variantId = variant ? variant.id : null;
      item.unitCount = unitCount;
      item._resolvedUnitCount = unitCount;
      totalFishQtyByProductId.set(
        item.productId,
        (totalFishQtyByProductId.get(item.productId) || 0) + item.quantity * unitCount
      );
    }

    for (const item of normalized) {
      const product = productById.get(item.productId);
      const pooledFishQty = totalFishQtyByProductId.get(item.productId) || item.quantity * item.unitCount;
      const variant = item.variantId
        ? product.variants.find((v) => v.id === item.variantId) || null
        : null;
      item.resolvedPrice = getEffectiveUnitPrice(product, variant, pooledFishQty);
    }

    // Compute the authoritative subtotal server-side. The client's total is
    // ignored — trusting it would let a caller pay any amount they want.
    const subtotal = normalized.reduce((sum, item) => {
      return sum + item.resolvedPrice * item.quantity;
    }, 0);

    // Re-quote shipping from Biteship right now, using the same courier+service
    // the client picked (including outer Java surcharge if applicable). The fee we
    // store is what Biteship says NOW — never what the client sent — so a tampered
    // shippingFee in the body is ignored.
    const rate = await findAndValidateRate({
      destinationPostal: cleanedPostal,
      destinationCity: city,
      destinationProvince: province,
      items: normalized,
      courier: shipping.courier,
      service: shipping.service,
      source: 'order-validate',
    });
    if (!rate) {
      return NextResponse.json(
        { error: 'Layanan kurir yang dipilih tidak lagi tersedia. Pilih ulang ongkir.' },
        { status: 400 }
      );
    }
    const shippingFee = Number(rate.price) || 0;
    const shippingBaseFee = Number(rate.base_price ?? rate.price) || 0;
    const shippingSurcharge = Number(rate.surcharge) || 0;
    // Payment gateway admin fee — calculated server-side on subtotal + shipping.
    // Flat methods (QRIS Rp 1.000, VA Rp 4.000, Alfa Rp 5.000, Indomaret Rp 6.500) use nominal.
    const paymentFee = calcPaymentFee(paymentMethod, subtotal + shippingFee);
    const total = subtotal + shippingFee + paymentFee;
    const financeSetting = await getFinanceShippingSetting();
    const dokuEstimatedFee = calculateEstimatedDokuFee(paymentMethod, total, financeSetting);

    // Attribute the order to the logged-in user (guest checkout => null).
    // userId is taken from the session, never trusted from the request body.
    const session = await getSession(request);
    const userId = session?.id ?? null;

    // Stock is NOT decremented here — that happens in the DOKU webhook on
    // successful payment. selectedSize is persisted for the webhook.
    const order = await prisma.$transaction(async (tx) => {
      const newOrder = await tx.order.create({
        data: {
          status: 'PENDING',
          subtotal, shippingFee, shippingBaseFee, shippingSurcharge,
          paymentFee, paymentMethod, dokuEstimatedFee, total,
          shippingCourier: rate.courier_code,
          shippingService: rate.courier_service_code,
          shippingEta: rate.duration || null,
          name, email, phone, streetAddress, rtRw,
          province, city, district, village, postalCode: cleanedPostal,
          telegramUsername: telegramUsername ? String(telegramUsername).trim() : null,
          orderSource: telegramUsername ? 'TELEGRAM' : 'WEB',
          ...(userId ? { user: { connect: { id: userId } } } : {}),
        },
      });
      for (const item of normalized) {
        await tx.orderItem.create({
          data: {
            orderId: newOrder.id,
            productId: item.productId,
            variantId: item.variantId ?? null,
            quantity: item.quantity,
            unitCount: item.unitCount ?? 1,
            price: item.resolvedPrice,
            selectedSize: item.selectedSize,
          }
        });
      }
      return newOrder;
    });

    // Notif admin: pesanan baru masuk (status PENDING, belum bayar).
    // Best-effort — jangan gagalkan order create kalau notif error.
    try {
      const firstProductImage = products?.[0]?.image || null;
      await notifyAllAdmins({
        type: 'order.new',
        title: 'Pesanan baru masuk',
        body: `Pesanan #${order.id.slice(0, 8)} (${name}) — ${normalized.length} item — menunggu pembayaran`,
        link: `/admin/orders?status=PENDING&highlightOrder=${order.id}`,
        imageUrl: firstProductImage,
      });
      if (userId) {
        await createNotification({
          userId,
          type: 'order.created',
          title: 'Pesanan Dibuat',
          body: `Pesanan #${order.id.slice(0, 8)} berhasil dibuat. Menunggu konfirmasi pembayaran.`,
          link: '/customer/orders',
          imageUrl: firstProductImage,
        });
      }
    } catch (notifErr) {
      console.error('New order notification fanout failed:', notifErr.message);
    }

    return NextResponse.json(order, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}
