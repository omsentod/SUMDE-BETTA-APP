/**
 * Biteship API Cache & Usage Cost Telemetry
 *
 * Mencatat setiap hit API ke Biteship (RATES, TRACKING, MAPS, ORDER_DETAIL, CREATE_ORDER)
 * beserta estimasi biaya Bitepoints dan penghematan dari short-TTL cache.
 * Semua operasi DB bersifat best-effort agar tidak pernah mengganggu alur checkout/tracking.
 */

import prisma from '@/lib/prisma';
import {
  BITESHIP_PLANS,
  DEFAULT_FINANCE_SETTING,
} from '@/lib/financeConstants';

const SETTING_TTL_MS = 30 * 1000;
let cachedSetting = null;
let cachedSettingAt = 0;

export function invalidateFinanceSettingCache() {
  cachedSetting = null;
  cachedSettingAt = 0;
}

export async function getFinanceShippingSetting() {
  const now = Date.now();
  if (cachedSetting && now - cachedSettingAt < SETTING_TTL_MS) {
    return cachedSetting;
  }
  try {
    const row = await prisma.financeSetting.findUnique({
      where: { id: 'default' },
    });
    cachedSetting = row ? { ...DEFAULT_FINANCE_SETTING, ...row } : { ...DEFAULT_FINANCE_SETTING };
    cachedSettingAt = now;
    return cachedSetting;
  } catch {
    return { ...DEFAULT_FINANCE_SETTING };
  }
}

export function getUnitFeeForEndpoint(setting, endpointType) {
  const cfg = setting || DEFAULT_FINANCE_SETTING;
  switch (endpointType) {
    case 'RATES':
      return Math.max(0, Number(cfg.biteshipRatesFee) || 0);
    case 'TRACKING':
      return Math.max(0, Number(cfg.biteshipTrackingFee) || 0);
    case 'MAPS':
      return Math.max(0, Number(cfg.biteshipMapsFee) || 0);
    case 'ORDER_DETAIL':
      return Math.max(0, Number(cfg.biteshipOrderDetailFee) || 0);
    case 'CREATE_ORDER':
      return Math.max(0, Number(cfg.biteshipCreateOrderFee) || 0);
    default:
      return 0;
  }
}

function getMonthlyQuotaForEndpoint(planKey, endpointType) {
  const plan = BITESHIP_PLANS[String(planKey || 'STARTER').toUpperCase()] || BITESHIP_PLANS.STARTER;
  if (endpointType === 'RATES') return plan.monthlyRatesQuota || 0;
  if (endpointType === 'TRACKING') return plan.monthlyTrackingQuota || 0;
  if (endpointType === 'MAPS') return plan.monthlyMapsQuota || 0;
  return 0;
}

/**
 * Tentukan biaya aktual hit API eksternal dengan mempertimbangkan paket Biteship.
 * Paket STARTER punya kuota gratis 0 sehingga selalu mengenakan tarif per hit sejak hit ke-1.
 */
export async function resolveExternalApiCost(setting, endpointType) {
  const unitFee = getUnitFeeForEndpoint(setting, endpointType);
  if (unitFee <= 0) return 0;

  const quota = getMonthlyQuotaForEndpoint(setting?.biteshipPlan, endpointType);
  if (quota <= 0) return unitFee;

  try {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const usedThisMonth = await prisma.biteshipApiLog.count({
      where: {
        endpointType,
        cacheStatus: 'MISS_API_HIT',
        createdAt: { gte: startOfMonth },
      },
    });
    return usedThisMonth >= quota ? unitFee : 0;
  } catch {
    return unitFee;
  }
}

export async function readBiteshipCache(cacheKey) {
  if (!cacheKey) return null;
  try {
    const row = await prisma.biteshipApiCache.findUnique({
      where: { cacheKey },
    });
    if (!row) return null;
    if (!row.isTerminal && new Date(row.expiresAt).getTime() <= Date.now()) {
      return null;
    }
    prisma.biteshipApiCache
      .update({
        where: { cacheKey },
        data: { hitCount: { increment: 1 } },
      })
      .catch(() => {});
    return row;
  } catch {
    return null;
  }
}

export async function writeBiteshipCache({ cacheKey, endpointType, payloadJson, ttlMinutes = 10, isTerminal = false }) {
  if (!cacheKey) return;
  try {
    const safeMinutes = Math.max(1, Number(ttlMinutes) || 1);
    const expiresAt = isTerminal
      ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
      : new Date(Date.now() + safeMinutes * 60 * 1000);

    await prisma.biteshipApiCache.upsert({
      where: { cacheKey },
      create: {
        cacheKey,
        endpointType,
        payloadJson,
        isTerminal,
        hitCount: 0,
        expiresAt,
      },
      update: {
        payloadJson,
        isTerminal,
        expiresAt,
      },
    });
  } catch (err) {
    console.warn('[BiteshipCache] Write skipped:', err.message);
  }
}

export async function invalidateTrackingCache(waybillId, courierCode) {
  const cleanWaybill = String(waybillId || '').trim();
  if (!cleanWaybill) return;
  try {
    const cleanCourier = String(courierCode || '').trim().toLowerCase();
    if (cleanCourier) {
      await prisma.biteshipApiCache.deleteMany({
        where: { cacheKey: `track:${cleanCourier}:${cleanWaybill}` },
      });
    } else {
      await prisma.biteshipApiCache.deleteMany({
        where: {
          endpointType: 'TRACKING',
          cacheKey: { endsWith: `:${cleanWaybill}` },
        },
      });
    }
  } catch {
    // Non-fatal
  }
}

export async function recordBiteshipApiLog({
  endpointType,
  source,
  cacheStatus,
  apiCost = 0,
  savedCost = 0,
  orderId = null,
  waybillId = null,
  courierCode = null,
  postalCode = null,
  requestSummary = null,
  httpStatus = null,
  durationMs = null,
}) {
  try {
    await prisma.biteshipApiLog.create({
      data: {
        endpointType,
        source: String(source || 'system').slice(0, 60),
        cacheStatus,
        apiCost: Math.max(0, Number(apiCost) || 0),
        savedCost: Math.max(0, Number(savedCost) || 0),
        orderId: orderId || null,
        waybillId: waybillId ? String(waybillId).slice(0, 80) : null,
        courierCode: courierCode ? String(courierCode).slice(0, 40) : null,
        postalCode: postalCode ? String(postalCode).slice(0, 16) : null,
        requestSummary: requestSummary ? String(requestSummary).slice(0, 180) : null,
        httpStatus: Number.isInteger(httpStatus) ? httpStatus : null,
        durationMs: Number.isFinite(durationMs) ? Math.round(durationMs) : null,
      },
    });
  } catch (err) {
    console.warn('[BiteshipLog] Write skipped:', err.message);
  }
}
