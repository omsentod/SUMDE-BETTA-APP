import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import { ensureFinanceBootstrap, parseFinanceDateRange } from '@/lib/finance';

export async function GET(request) {
  try {
    await requirePermission(request, 'finance:view');
    const setting = await ensureFinanceBootstrap();

    const { searchParams } = new URL(request.url);
    const { from, to } = parseFinanceDateRange(searchParams);
    const endpointFilter = (searchParams.get('endpoint') || 'ALL').toUpperCase();
    const statusFilter = (searchParams.get('cacheStatus') || 'ALL').toUpperCase();

    const where = {
      createdAt: { gte: from, lte: to },
      ...(endpointFilter !== 'ALL' ? { endpointType: endpointFilter } : {}),
      ...(statusFilter !== 'ALL' ? { cacheStatus: statusFilter } : {}),
    };

    const [logs, allPeriodLogs, activeCaches] = await Promise.all([
      prisma.biteshipApiLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 250,
      }),
      prisma.biteshipApiLog.findMany({
        where: { createdAt: { gte: from, lte: to } },
        select: {
          endpointType: true,
          cacheStatus: true,
          apiCost: true,
          savedCost: true,
        },
      }),
      prisma.biteshipApiCache.count({
        where: {
          OR: [{ isTerminal: true }, { expiresAt: { gt: new Date() } }],
        },
      }),
    ]);

    const summary = {
      totalCalls: allPeriodLogs.length,
      externalHits: 0,
      cacheHits: 0,
      errors: 0,
      totalBilledRp: 0,
      totalSavedRp: 0,
      activeCacheEntries: activeCaches,
      byEndpoint: {},
    };

    for (const row of allPeriodLogs) {
      if (!summary.byEndpoint[row.endpointType]) {
        summary.byEndpoint[row.endpointType] = {
          externalHits: 0,
          cacheHits: 0,
          errors: 0,
          billedRp: 0,
          savedRp: 0,
        };
      }
      const bucket = summary.byEndpoint[row.endpointType];
      if (row.cacheStatus === 'MISS_API_HIT') {
        summary.externalHits += 1;
        summary.totalBilledRp += Number(row.apiCost) || 0;
        bucket.externalHits += 1;
        bucket.billedRp += Number(row.apiCost) || 0;
      } else if (row.cacheStatus === 'CACHE_HIT' || row.cacheStatus === 'TERMINAL_CACHE') {
        summary.cacheHits += 1;
        summary.totalSavedRp += Number(row.savedCost) || 0;
        bucket.cacheHits += 1;
        bucket.savedRp += Number(row.savedCost) || 0;
      } else if (row.cacheStatus === 'ERROR') {
        summary.errors += 1;
        bucket.errors += 1;
      }
    }

    return NextResponse.json({
      period: { from: from.toISOString(), to: to.toISOString() },
      setting,
      summary,
      logs,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal memuat log API Biteship.' },
      { status: error.status || 500 }
    );
  }
}
