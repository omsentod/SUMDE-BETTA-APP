import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';

export async function GET(request) {
  try {
    await requirePermission(request, ['events:manage', 'orders:update', 'products:manage']);

    const { searchParams } = new URL(request.url);
    const exactUsername = searchParams.get('username');

    // 1. Lookup nomor WA spesifik untuk 1 username
    if (exactUsername !== null && exactUsername !== undefined) {
      const cleanUser = String(exactUsername).trim().replace(/^@+/, '').toLowerCase();
      if (!cleanUser) {
        return NextResponse.json({ buyer: null });
      }

      const match = await prisma.tikTokLiveBasket.findFirst({
        where: {
          tiktokUsername: cleanUser,
          OR: [
            { whatsappNumber: { not: null } },
            { order: { phone: { not: null } } },
          ],
        },
        orderBy: { updatedAt: 'desc' },
        select: {
          tiktokUsername: true,
          whatsappNumber: true,
          updatedAt: true,
          order: { select: { name: true, phone: true } },
        },
      });

      return NextResponse.json({
        buyer: match
          ? {
              username: match.tiktokUsername,
              whatsappNumber: match.whatsappNumber || match.order?.phone || null,
              name: match.order?.name || null,
            }
          : null,
      });
    }

    // 2. Autocomplete suggestions pencarian username
    const q = String(searchParams.get('q') || '').trim().replace(/^@+/, '').toLowerCase();

    const baskets = await prisma.tikTokLiveBasket.findMany({
      where: q ? { tiktokUsername: { contains: q } } : {},
      orderBy: { updatedAt: 'desc' },
      take: 60,
      select: {
        tiktokUsername: true,
        whatsappNumber: true,
        updatedAt: true,
        order: { select: { name: true, phone: true } },
      },
    });

    const buyersMap = new Map();
    for (const b of baskets) {
      const u = b.tiktokUsername.toLowerCase();
      const phone = b.whatsappNumber || b.order?.phone || null;
      const name = b.order?.name || null;

      if (!buyersMap.has(u)) {
        buyersMap.set(u, {
          username: b.tiktokUsername,
          whatsappNumber: phone,
          name,
          lastActive: b.updatedAt,
        });
      } else {
        const cur = buyersMap.get(u);
        if (!cur.whatsappNumber && phone) {
          cur.whatsappNumber = phone;
        }
        if (!cur.name && name) {
          cur.name = name;
        }
      }
    }

    const buyers = Array.from(buyersMap.values()).slice(0, 10);
    return NextResponse.json({ buyers });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: error.status || 500 });
  }
}
