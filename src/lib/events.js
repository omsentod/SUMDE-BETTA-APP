import prisma from '@/lib/prisma';

/**
 * Mengambil daftar event promosi aktif:
 * - Mengutamakan event yang SEDANG BERLANGSUNG (isActive=true dan dalam rentang tanggal)
 * - Jika kurang dari 5, mengisi sisa slot dari event MENDATANG (upcoming) terdekat
 * - Mengembalikan plain JSON-serializable array untuk Server Component / Client props
 */
export async function getActivePromoEvents() {
  try {
    const now = new Date();

    // 1. Ambil event yang SEDANG BERLANGSUNG
    const ongoingEvents = await prisma.promoEvent.findMany({
      where: {
        isActive: true,
        AND: [
          {
            OR: [
              { startDate: null },
              { startDate: { lte: now } }
            ]
          },
          {
            OR: [
              { endDate: null },
              { endDate: { gte: now } }
            ]
          }
        ]
      },
      orderBy: { createdAt: 'desc' }
    });

    let combined = [...ongoingEvents];

    // 2. Jika event berlangsung kurang dari 5, ambil sisa slot dari event MENDATANG (upcoming) terdekat
    if (combined.length < 5) {
      const slotsNeeded = 5 - combined.length;
      const upcomingEvents = await prisma.promoEvent.findMany({
        where: {
          isActive: true,
          startDate: { gt: now }
        },
        orderBy: { startDate: 'asc' },
        take: slotsNeeded
      });
      combined = [...combined, ...upcomingEvents];
    }

    // Pastikan serialize Date objects ke ISO string agar aman dilempar sebagai props dari Server ke Client
    return JSON.parse(JSON.stringify(combined));
  } catch (error) {
    console.error('Gagal mengambil active promo events:', error);
    return [];
  }
}
