import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import { normalizeWhatsAppNumber, normalizeTikTokUsername } from '@/lib/tiktokLive';

const BASKET_INCLUDE = {
  tiktokAccount: { select: { id: true, name: true, handle: true, avatar: true, hostName: true } },
  items: {
    orderBy: { createdAt: 'asc' },
    include: {
      tiktokAccount: { select: { id: true, name: true, handle: true, avatar: true } },
      product: { select: { id: true, name: true, image: true } },
    },
  },
  order: {
    select: {
      id: true,
      status: true,
      total: true,
      subtotal: true,
      shippingFee: true,
      trackingNumber: true,
      name: true,
      createdAt: true,
    },
  },
};

export async function PATCH(request, { params }) {
  try {
    await requirePermission(request, ['events:manage', 'orders:update', 'products:manage']);

    const { id } = await params;
    const body = await request.json();
    const { tiktokUsername, whatsappNumber, tiktokAccountId, notes, markWaSent, toggleWaSent } = body;

    const basket = await prisma.tikTokLiveBasket.findUnique({ where: { id } });
    if (!basket) {
      return NextResponse.json({ error: 'Keranjang live tidak ditemukan.' }, { status: 404 });
    }

    const updateData = { updatedAt: new Date() };

    // 1. Edit Username TikTok
    if (tiktokUsername !== undefined) {
      const normUser = normalizeTikTokUsername(tiktokUsername);
      if (!normUser.ok) {
        return NextResponse.json({ error: normUser.error }, { status: 400 });
      }
      const newUsername = normUser.username;

      if (newUsername !== basket.tiktokUsername) {
        // Cek jika username tujuan sudah memiliki keranjang OPEN lain
        const existingTarget = await prisma.tikTokLiveBasket.findFirst({
          where: { tiktokUsername: newUsername, status: 'OPEN', id: { not: basket.id } },
        });

        if (existingTarget) {
          // Gabungkan item dari keranjang ini ke keranjang target yang sudah ada
          await prisma.$transaction(async (tx) => {
            await tx.tikTokLiveItem.updateMany({
              where: { basketId: basket.id },
              data: { basketId: existingTarget.id },
            });

            const targetUpdate = { updatedAt: new Date() };
            if (whatsappNumber !== undefined) {
              const norm = normalizeWhatsAppNumber(whatsappNumber);
              if (norm.ok) targetUpdate.whatsappNumber = norm.normalized;
            } else if (basket.whatsappNumber && !existingTarget.whatsappNumber) {
              targetUpdate.whatsappNumber = basket.whatsappNumber;
            }
            if (notes !== undefined && notes) {
              targetUpdate.notes = existingTarget.notes
                ? `${existingTarget.notes}\n${notes}`.slice(0, 500)
                : String(notes).slice(0, 500);
            }
            await tx.tikTokLiveBasket.update({
              where: { id: existingTarget.id },
              data: targetUpdate,
            });

            await tx.tikTokLiveBasket.delete({ where: { id: basket.id } });
          });

          const mergedBasket = await prisma.tikTokLiveBasket.findUnique({
            where: { id: existingTarget.id },
            include: BASKET_INCLUDE,
          });

          return NextResponse.json({
            success: true,
            merged: true,
            basket: mergedBasket,
            message: `Item berhasil digabungkan ke keranjang @${newUsername} (${existingTarget.claimCode}).`,
          });
        }

        updateData.tiktokUsername = newUsername;
      }
    }

    // 2. Edit Nomor WhatsApp
    if (whatsappNumber !== undefined) {
      if (whatsappNumber === null || String(whatsappNumber).trim() === '') {
        updateData.whatsappNumber = null;
      } else {
        const trimmed = String(whatsappNumber).trim();
        const norm = normalizeWhatsAppNumber(trimmed);
        if (!norm.ok) {
          return NextResponse.json({ error: norm.error }, { status: 400 });
        }
        updateData.whatsappNumber = norm.normalized;
      }
    }

    // 3. Edit Akun TikTok Live Host
    if (tiktokAccountId !== undefined) {
      if (tiktokAccountId) {
        const acc = await prisma.tikTokAccount.findUnique({ where: { id: String(tiktokAccountId) } });
        if (!acc) {
          return NextResponse.json({ error: 'Akun TikTok Live tidak ditemukan.' }, { status: 400 });
        }
        updateData.tiktokAccountId = acc.id;
      } else {
        updateData.tiktokAccountId = null;
      }
    }

    // 4. Edit Catatan Khusus
    if (notes !== undefined) {
      updateData.notes = notes ? String(notes).trim().slice(0, 500) : null;
    }

    // 5. Toggle / Mark WA Sent
    if (toggleWaSent === true) {
      if (basket.waSentAt) {
        updateData.waSentAt = null;
      } else {
        updateData.waSentAt = new Date();
        updateData.waSentCount = { increment: 1 };
      }
    } else if (markWaSent === true) {
      updateData.waSentAt = new Date();
      updateData.waSentCount = { increment: 1 };
    } else if (markWaSent === false) {
      updateData.waSentAt = null;
    }

    const updated = await prisma.tikTokLiveBasket.update({
      where: { id },
      data: updateData,
      include: BASKET_INCLUDE,
    });

    return NextResponse.json({ success: true, basket: updated });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    await requirePermission(request, ['events:manage', 'orders:update', 'products:manage']);

    const { id } = await params;
    const basket = await prisma.tikTokLiveBasket.findUnique({ where: { id } });
    if (!basket) {
      return NextResponse.json({ error: 'Keranjang live tidak ditemukan.' }, { status: 404 });
    }
    if (basket.status !== 'OPEN') {
      return NextResponse.json({ error: 'Hanya keranjang yang belum di-checkout yang dapat dihapus.' }, { status: 400 });
    }

    await prisma.tikTokLiveBasket.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}
