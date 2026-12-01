import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  verifyTelegramCartToken,
  updateTelegramDropMessage,
  broadcastLiveRecap,
  isTelegramConfigured,
} from '@/lib/telegram';

export const dynamic = 'force-dynamic';

/**
 * GET /api/telegram/cart?token=<signedToken>
 * Mengambil seluruh ikan yang sedang aktif di-book oleh satu pembeli Telegram (untuk 1x ongkir).
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get('token');

    const tgId = verifyTelegramCartToken(token);
    if (!tgId) {
      return NextResponse.json(
        { error: 'Sesi keranjang Telegram tidak valid atau sudah kedaluwarsa.' },
        { status: 401 }
      );
    }

    const now = new Date();
    const products = await prisma.product.findMany({
      where: {
        bookedTelegramId: tgId,
        isDailyDrop: true,
        isSold: false,
        bookedUntil: { gt: now },
        OR: [{ dropExpiresAt: null }, { dropExpiresAt: { gt: now } }],
      },
      orderBy: [{ dropNumber: 'asc' }, { updatedAt: 'asc' }],
      select: {
        id: true,
        name: true,
        price: true,
        image: true,
        images: true,
        category: true,
        dropNumber: true,
        bookedBy: true,
        bookedUntil: true,
        broadcastEventId: true,
        weight: true,
        isLiveFish: true,
      },
    });

    let maxBookedUntil = null;
    let telegramUser = null;
    for (const p of products) {
      if (p.bookedBy && !telegramUser) telegramUser = p.bookedBy;
      if (p.bookedUntil) {
        const d = new Date(p.bookedUntil);
        if (!maxBookedUntil || d > maxBookedUntil) maxBookedUntil = d;
      }
    }

    return NextResponse.json({
      success: true,
      telegramUser: telegramUser || 'Pembeli',
      expiresAt: maxBookedUntil ? maxBookedUntil.toISOString() : null,
      products,
    });
  } catch (error) {
    console.error('Error GET /api/telegram/cart:', error);
    return NextResponse.json(
      { error: 'Gagal memuat keranjang booking Telegram.' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/telegram/cart
 * Melepaskan satu produk (jika productId diberikan) atau seluruh produk aktif
 * milik pembeli Telegram berdasarkan token bertanda tangan.
 */
export async function DELETE(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    const productId = typeof body?.productId === 'string' ? body.productId.trim() : '';

    const tgId = verifyTelegramCartToken(token);
    if (!tgId) {
      return NextResponse.json(
        { error: 'Sesi keranjang Telegram tidak valid atau sudah kedaluwarsa.' },
        { status: 401 }
      );
    }

    const whereClause = {
      bookedTelegramId: tgId,
      isSold: false,
      ...(productId ? { id: productId } : {}),
    };

    const targets = await prisma.product.findMany({
      where: whereClause,
    });

    if (targets.length === 0) {
      return NextResponse.json({
        success: true,
        releasedIds: [],
        message: 'Tidak ada booking aktif yang perlu dilepas.',
      });
    }

    const targetIds = targets.map((p) => p.id);

    await prisma.$transaction(async (tx) => {
      await tx.product.updateMany({
        where: {
          id: { in: targetIds },
          bookedTelegramId: tgId,
          isSold: false,
        },
        data: {
          bookedBy: null,
          bookedTelegramId: null,
          bookedUntil: null,
        },
      });
    });

    if (isTelegramConfigured()) {
      const eventRecapTargets = new Map();
      for (const p of targets) {
        const reopened = {
          ...p,
          bookedBy: null,
          bookedTelegramId: null,
          bookedUntil: null,
        };
        try {
          await updateTelegramDropMessage(reopened, 'OPEN');
        } catch (tgErr) {
          console.warn('Gagal kembalikan tombol OPEN Telegram:', tgErr.message);
        }
        if (p.broadcastEventId) {
          eventRecapTargets.set(p.broadcastEventId, p.telegramChatId);
        }
      }

      for (const [evId, chatId] of eventRecapTargets.entries()) {
        try {
          await broadcastLiveRecap(evId, chatId);
        } catch {
          // ignore
        }
      }
    }

    return NextResponse.json({
      success: true,
      releasedIds: targetIds,
      message:
        targetIds.length === 1
          ? 'Booking ikan berhasil dilepas.'
          : `${targetIds.length} booking ikan berhasil dilepas.`,
    });
  } catch (error) {
    console.error('Error DELETE /api/telegram/cart:', error);
    return NextResponse.json(
      { error: 'Gagal melepaskan booking Telegram.' },
      { status: 500 }
    );
  }
}
