import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import { ensureFinanceBootstrap } from '@/lib/finance';
import { invalidateFinanceSettingCache } from '@/lib/biteshipTelemetry';
import { BITESHIP_PLANS } from '@/lib/financeConstants';

function parseNonNegNumber(val, fallback) {
  if (val === undefined) return fallback;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) {
    const err = new Error('Nilai tarif tidak boleh negatif.');
    err.status = 400;
    throw err;
  }
  return n;
}

export async function GET(request) {
  try {
    await requirePermission(request, 'finance:view');
    const setting = await ensureFinanceBootstrap();
    return NextResponse.json({ setting });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal memuat pengaturan finance.' },
      { status: error.status || 500 }
    );
  }
}

export async function PUT(request) {
  try {
    const session = await requirePermission(request, 'finance:settings');
    const current = await ensureFinanceBootstrap();
    const body = await request.json();

    const biteshipPlan = body.biteshipPlan
      ? String(body.biteshipPlan).toUpperCase().trim()
      : current.biteshipPlan;

    if (!BITESHIP_PLANS[biteshipPlan]) {
      return NextResponse.json({ error: 'Paket Biteship tidak valid.' }, { status: 400 });
    }

    const ratesCacheMin =
      body.biteshipRatesCacheMinutes !== undefined
        ? Math.min(1440, Math.max(0, Math.round(parseNonNegNumber(body.biteshipRatesCacheMinutes, current.biteshipRatesCacheMinutes))))
        : current.biteshipRatesCacheMinutes;

    const trackingCacheMin =
      body.biteshipTrackingCacheMinutes !== undefined
        ? Math.min(1440, Math.max(0, Math.round(parseNonNegNumber(body.biteshipTrackingCacheMinutes, current.biteshipTrackingCacheMinutes))))
        : current.biteshipTrackingCacheMinutes;

    const updated = await prisma.financeSetting.update({
      where: { id: 'default' },
      data: {
        biteshipPlan,
        biteshipRatesFee: parseNonNegNumber(body.biteshipRatesFee, current.biteshipRatesFee),
        biteshipTrackingFee: parseNonNegNumber(body.biteshipTrackingFee, current.biteshipTrackingFee),
        biteshipMapsFee: parseNonNegNumber(body.biteshipMapsFee, current.biteshipMapsFee),
        biteshipOrderDetailFee: parseNonNegNumber(body.biteshipOrderDetailFee, current.biteshipOrderDetailFee),
        biteshipCreateOrderFee: parseNonNegNumber(body.biteshipCreateOrderFee, current.biteshipCreateOrderFee),
        biteshipRatesCacheMinutes: ratesCacheMin,
        biteshipTrackingCacheMinutes: trackingCacheMin,
        dokuQrisThreshold: parseNonNegNumber(body.dokuQrisThreshold, current.dokuQrisThreshold),
        dokuQrisFlatBelow: parseNonNegNumber(body.dokuQrisFlatBelow, current.dokuQrisFlatBelow),
        dokuQrisPercentAbove: parseNonNegNumber(body.dokuQrisPercentAbove, current.dokuQrisPercentAbove),
        dokuQrisAboveAddVat:
          body.dokuQrisAboveAddVat !== undefined
            ? Boolean(body.dokuQrisAboveAddVat)
            : current.dokuQrisAboveAddVat,
        dokuVaDefaultFee: parseNonNegNumber(body.dokuVaDefaultFee, current.dokuVaDefaultFee),
        dokuVaBcaFee: parseNonNegNumber(body.dokuVaBcaFee, current.dokuVaBcaFee),
        dokuEwalletPercent: parseNonNegNumber(body.dokuEwalletPercent, current.dokuEwalletPercent),
        dokuRetailFee: parseNonNegNumber(body.dokuRetailFee, current.dokuRetailFee),
        dokuPayoutFee: parseNonNegNumber(body.dokuPayoutFee, current.dokuPayoutFee),
        updatedById: session.id,
      },
    });

    invalidateFinanceSettingCache();
    return NextResponse.json({ setting: updated });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal menyimpan pengaturan finance.' },
      { status: error.status || 500 }
    );
  }
}
