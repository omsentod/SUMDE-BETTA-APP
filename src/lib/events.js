import prisma from '@/lib/prisma';
import { sortEventsForHero } from '@/lib/eventSchedule';

/**
 * Mengambil daftar event aktif untuk Hero Carousel Beranda:
 * - Memasukkan promo aktif + event live harian multi-shift (tetap tampil meski sesi hari ini selesai)
 * - Mengurutkan prioritas: sedang LIVE -> promo aktif / tayang hari ini -> hadir besok / hari aktif berikutnya
 * - Mengembalikan plain JSON-serializable array untuk Server Component / Client props
 */
export async function getActivePromoEvents() {
  try {
    const now = new Date();

    const candidateEvents = await prisma.promoEvent.findMany({
      where: {
        isActive: true,
        OR: [
          { endDate: null },
          { endDate: { gte: now } },
        ],
      },
      include: {
        tiktokAccount: {
          select: {
            id: true,
            name: true,
            handle: true,
            avatar: true,
            hostName: true,
          },
        },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
    });

    const sorted = sortEventsForHero(candidateEvents, now, 6);
    return JSON.parse(JSON.stringify(sorted));
  } catch (error) {
    console.error('Gagal mengambil active promo events:', error);
    return [];
  }
}

/**
 * Mengambil 1 Pop-up Beranda aktif dengan prioritas tertinggi dalam rentang tanggal.
 */
export async function getActiveHomePopup() {
  try {
    const now = new Date();
    const popup = await prisma.homePopup.findFirst({
      where: {
        isActive: true,
        AND: [
          {
            OR: [
              { startDate: null },
              { startDate: { lte: now } },
            ],
          },
          {
            OR: [
              { endDate: null },
              { endDate: { gte: now } },
            ],
          },
        ],
      },
      orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
    });

    return popup ? JSON.parse(JSON.stringify(popup)) : null;
  } catch (error) {
    console.error('Gagal mengambil active home popup:', error);
    return null;
  }
}

export async function getHomeBannerAndPopupData() {
  const [initialEvents, initialPopup] = await Promise.all([
    getActivePromoEvents(),
    getActiveHomePopup(),
  ]);
  return {
    initialEvents,
    initialPopup,
    initialServerTime: Date.now(),
  };
}
