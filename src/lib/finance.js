/**
 * Core Server-Side Finance Engine
 * - Bootstrap FinanceSetting & default FinanceAccounts
 * - Compute per-account expected balances (Bank, DOKU Unsettled, Biteship Wallet, Cash)
 * - Compute period P&L, order margin breakdown, channel P&L, and Biteship API usage stats
 */

import prisma from '@/lib/prisma';
import {
  DEFAULT_FINANCE_ACCOUNTS,
  DEFAULT_FINANCE_SETTING,
  FINANCE_ACCOUNT_CODES,
  calculateEstimatedDokuFee,
} from '@/lib/financeConstants';

export const PAID_ORDER_STATUSES = ['PAID', 'PROCESSING', 'SHIPPED', 'COMPLETED'];

export function parseFinanceDateRange(searchParams) {
  const fromRaw = searchParams?.get ? searchParams.get('from') : searchParams?.from;
  const toRaw = searchParams?.get ? searchParams.get('to') : searchParams?.to;
  const now = new Date();
  const defaultFrom = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);

  const from = fromRaw ? new Date(fromRaw) : defaultFrom;
  const to = toRaw ? new Date(toRaw) : now;

  if (Number.isNaN(from.getTime())) from.setTime(defaultFrom.getTime());
  if (Number.isNaN(to.getTime())) to.setTime(now.getTime());

  from.setHours(0, 0, 0, 0);
  to.setHours(23, 59, 59, 999);
  return { from, to };
}

function dayKey(dateObj) {
  const d = new Date(dateObj);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function ensureFinanceBootstrap() {
  let setting = await prisma.financeSetting.findUnique({ where: { id: 'default' } });
  if (!setting) {
    setting = await prisma.financeSetting.create({ data: DEFAULT_FINANCE_SETTING });
  }

  const existingAccounts = await prisma.financeAccount.findMany({
    select: { code: true },
  });
  const existingCodes = new Set(existingAccounts.map((a) => a.code));

  for (const acc of DEFAULT_FINANCE_ACCOUNTS) {
    if (!existingCodes.has(acc.code)) {
      await prisma.financeAccount.create({ data: acc });
    }
  }

  return setting;
}

export function isPaidOrder(order) {
  if (!order) return false;
  return Boolean(order.paidAt) || PAID_ORDER_STATUSES.includes(order.status);
}

/**
 * Hitung kontribusi biaya DOKU, ongkir bersih, dan margin untuk 1 objek Order.
 */
export function buildOrderFinanceMetrics(order, setting, apiCostByOrderId = new Map()) {
  const subtotal = Math.round(Number(order.subtotal) || 0);
  const shippingCharged = Math.round(Number(order.shippingFee) || 0);
  const shippingBase =
    order.shippingBaseFee != null
      ? Math.round(Number(order.shippingBaseFee) || 0)
      : shippingCharged;
  const shippingSurcharge =
    order.shippingSurcharge != null
      ? Math.round(Number(order.shippingSurcharge) || 0)
      : Math.max(0, shippingCharged - shippingBase);

  const hasShipment = Boolean(order.biteshipShipmentId);
  const actualShippingCost =
    order.actualShippingCost != null
      ? Math.round(Number(order.actualShippingCost) || 0)
      : hasShipment && order.status !== 'CANCELLED'
        ? shippingBase
        : 0;

  const paymentFeeCollected = Math.round(Number(order.paymentFee) || 0);
  const total = Math.round(Number(order.total) || 0);

  const estimatedDokuFee =
    order.dokuEstimatedFee != null
      ? Math.round(Number(order.dokuEstimatedFee) || 0)
      : total > 0
        ? calculateEstimatedDokuFee(order.paymentMethod, total, setting)
        : 0;

  const actualDokuFee =
    order.dokuActualFee != null
      ? Math.round(Number(order.dokuActualFee) || 0)
      : estimatedDokuFee;

  // Positif = surplus fee (misal tagih Rp 1.000, dipotong Rp 555 -> +Rp 445)
  // Negatif = toko nombok potongan admin DOKU
  const gatewayVariance = total > 0 ? paymentFeeCollected - actualDokuFee : 0;

  // Margin ongkir: surcharge luar Jawa + selisih kuotasi vs potongan aktual Biteship
  const shippingVariance = hasShipment ? shippingCharged - actualShippingCost : 0;

  const biteshipApiCost = Math.round(Number(apiCostByOrderId.get(order.id)) || 0);

  const netOrderContribution =
    subtotal + shippingVariance + gatewayVariance - biteshipApiCost;

  return {
    subtotal,
    shippingCharged,
    shippingBase,
    shippingSurcharge,
    actualShippingCost,
    shippingVariance,
    paymentFeeCollected,
    estimatedDokuFee,
    actualDokuFee,
    gatewayVariance,
    biteshipApiCost,
    netOrderContribution,
    isSettled: Boolean(order.dokuSettledAt),
  };
}

/**
 * Hitung saldo expected seluruh akun kas/rekening/wallet secara kumulatif (all-time).
 */
export async function computeAllAccountBalances(setting) {
  await ensureFinanceBootstrap();

  const [accounts, paidOrders, settlements, entries, apiCostAgg, latestOpnames] = await Promise.all([
    prisma.financeAccount.findMany({
      where: { isArchived: false },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.order.findMany({
      where: {
        OR: [
          { paidAt: { not: null } },
          { status: { in: PAID_ORDER_STATUSES } },
        ],
      },
      select: {
        id: true,
        status: true,
        total: true,
        shippingFee: true,
        shippingBaseFee: true,
        actualShippingCost: true,
        paymentMethod: true,
        dokuEstimatedFee: true,
        dokuActualFee: true,
        dokuSettledAt: true,
        biteshipShipmentId: true,
      },
    }),
    prisma.financeSettlement.findMany({
      select: {
        targetAccountId: true,
        netSettledAmount: true,
      },
    }),
    prisma.financeEntry.findMany({
      select: {
        entryType: true,
        category: true,
        amount: true,
        accountId: true,
        toAccountId: true,
      },
    }),
    prisma.biteshipApiLog.aggregate({
      where: { cacheStatus: 'MISS_API_HIT' },
      _sum: { apiCost: true },
    }),
    prisma.financeOpname.findMany({
      orderBy: { checkedAt: 'desc' },
      take: 100,
    }),
  ]);

  const latestOpnameByAccount = new Map();
  for (const op of latestOpnames) {
    if (!latestOpnameByAccount.has(op.accountId)) {
      latestOpnameByAccount.set(op.accountId, op);
    }
  }

  // Hitung agregat DOKU Unsettled & Biteship Shipment Deductions
  let dokuUnsettledGross = 0;
  let dokuUnsettledEstimatedFee = 0;
  let dokuUnsettledCount = 0;
  let totalBiteshipShipmentDeduction = 0;

  for (const o of paidOrders) {
    const gross = Math.round(Number(o.total) || 0);
    if (!o.dokuSettledAt && gross > 0) {
      dokuUnsettledGross += gross;
      dokuUnsettledCount += 1;
      const estFee =
        o.dokuEstimatedFee != null
          ? Math.round(Number(o.dokuEstimatedFee) || 0)
          : calculateEstimatedDokuFee(o.paymentMethod, gross, setting);
      dokuUnsettledEstimatedFee += estFee;
    }

    if (o.biteshipShipmentId) {
      const shipCost =
        o.actualShippingCost != null
          ? Math.round(Number(o.actualShippingCost) || 0)
          : o.status === 'CANCELLED'
            ? 0
            : Math.round(Number(o.shippingBaseFee ?? o.shippingFee) || 0);
      totalBiteshipShipmentDeduction += shipCost;
    }
  }

  const totalBiteshipApiFee = Math.round(Number(apiCostAgg?._sum?.apiCost) || 0);

  // Hitung mutasi FinanceSettlement & FinanceEntry per accountId
  const deltaByAccountId = new Map(accounts.map((a) => [a.id, 0]));
  const addDelta = (accId, val) => {
    if (!accId || !deltaByAccountId.has(accId)) return;
    deltaByAccountId.set(accId, deltaByAccountId.get(accId) + val);
  };

  for (const s of settlements) {
    addDelta(s.targetAccountId, Math.round(Number(s.netSettledAmount) || 0));
  }

  for (const e of entries) {
    const amt = Math.round(Number(e.amount) || 0);
    if (e.entryType === 'INCOME') {
      addDelta(e.accountId, amt);
    } else if (e.entryType === 'EXPENSE') {
      addDelta(e.accountId, -amt);
    } else if (e.entryType === 'TRANSFER') {
      addDelta(e.accountId, -amt);
      if (e.toAccountId) addDelta(e.toAccountId, amt);
    } else if (e.entryType === 'ADJUSTMENT') {
      const signed = e.category === 'ADJUSTMENT_SUB' ? -amt : amt;
      addDelta(e.accountId, signed);
    }
  }

  const enrichedAccounts = accounts.map((acc) => {
    const opening = Math.round(Number(acc.openingBalance) || 0);
    const entryDelta = deltaByAccountId.get(acc.id) || 0;
    let expectedBalance = opening + entryDelta;

    if (acc.code === FINANCE_ACCOUNT_CODES.DOKU_PENDING) {
      expectedBalance = opening + entryDelta + dokuUnsettledGross;
    } else if (acc.code === FINANCE_ACCOUNT_CODES.BITESHIP_WALLET) {
      expectedBalance = opening + entryDelta - totalBiteshipShipmentDeduction - totalBiteshipApiFee;
    }

    const latestOpname = latestOpnameByAccount.get(acc.id) || null;
    return {
      ...acc,
      expectedBalance: Math.round(expectedBalance),
      latestOpname,
    };
  });

  return {
    accounts: enrichedAccounts,
    dokuUnsettled: {
      grossAmount: dokuUnsettledGross,
      estimatedFee: dokuUnsettledEstimatedFee,
      estimatedNetPayout: Math.max(0, dokuUnsettledGross - dokuUnsettledEstimatedFee),
      orderCount: dokuUnsettledCount,
    },
    biteshipTotals: {
      shipmentDeduction: totalBiteshipShipmentDeduction,
      apiFeeDeduction: totalBiteshipApiFee,
    },
  };
}

/**
 * Snapshot lengkap untuk tab Overview Finance pada rentang waktu [from, to].
 */
export async function buildFinanceOverview(from, to) {
  const setting = await ensureFinanceBootstrap();

  const [balanceState, periodOrders, periodEntries, periodLogs, periodSettlements] = await Promise.all([
    computeAllAccountBalances(setting),
    prisma.order.findMany({
      where: {
        OR: [
          { paidAt: { gte: from, lte: to } },
          {
            paidAt: null,
            status: { in: PAID_ORDER_STATUSES },
            createdAt: { gte: from, lte: to },
          },
        ],
      },
      select: {
        id: true,
        status: true,
        subtotal: true,
        shippingFee: true,
        shippingBaseFee: true,
        shippingSurcharge: true,
        actualShippingCost: true,
        paymentFee: true,
        paymentMethod: true,
        dokuEstimatedFee: true,
        dokuActualFee: true,
        dokuSettledAt: true,
        total: true,
        orderSource: true,
        tiktokAccountName: true,
        biteshipShipmentId: true,
        paidAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.financeEntry.findMany({
      where: { occurredAt: { gte: from, lte: to } },
      include: {
        account: { select: { id: true, name: true, code: true } },
        toAccount: { select: { id: true, name: true, code: true } },
      },
      orderBy: { occurredAt: 'desc' },
    }),
    prisma.biteshipApiLog.findMany({
      where: { createdAt: { gte: from, lte: to } },
      select: {
        endpointType: true,
        cacheStatus: true,
        apiCost: true,
        savedCost: true,
        orderId: true,
        createdAt: true,
      },
    }),
    prisma.financeSettlement.findMany({
      where: { settledAt: { gte: from, lte: to } },
      orderBy: { settledAt: 'desc' },
    }),
  ]);

  const apiCostByOrderId = new Map();
  const biteshipSummary = {
    totalCalls: periodLogs.length,
    externalHits: 0,
    cacheHits: 0,
    errorCount: 0,
    totalApiCost: 0,
    totalSavedCost: 0,
    byEndpoint: {
      RATES: { externalHits: 0, cacheHits: 0, apiCost: 0, savedCost: 0 },
      TRACKING: { externalHits: 0, cacheHits: 0, apiCost: 0, savedCost: 0 },
      MAPS: { externalHits: 0, cacheHits: 0, apiCost: 0, savedCost: 0 },
      ORDER_DETAIL: { externalHits: 0, cacheHits: 0, apiCost: 0, savedCost: 0 },
      CREATE_ORDER: { externalHits: 0, cacheHits: 0, apiCost: 0, savedCost: 0 },
    },
  };

  for (const log of periodLogs) {
    const ep = biteshipSummary.byEndpoint[log.endpointType] || null;
    if (log.cacheStatus === 'MISS_API_HIT') {
      biteshipSummary.externalHits += 1;
      biteshipSummary.totalApiCost += Number(log.apiCost) || 0;
      if (ep) {
        ep.externalHits += 1;
        ep.apiCost += Number(log.apiCost) || 0;
      }
      if (log.orderId) {
        apiCostByOrderId.set(
          log.orderId,
          (apiCostByOrderId.get(log.orderId) || 0) + (Number(log.apiCost) || 0)
        );
      }
    } else if (log.cacheStatus === 'CACHE_HIT' || log.cacheStatus === 'TERMINAL_CACHE') {
      biteshipSummary.cacheHits += 1;
      biteshipSummary.totalSavedCost += Number(log.savedCost) || 0;
      if (ep) {
        ep.cacheHits += 1;
        ep.savedCost += Number(log.savedCost) || 0;
      }
    } else if (log.cacheStatus === 'ERROR') {
      biteshipSummary.errorCount += 1;
    }
  }

  let grossOrderTotal = 0;
  let netProductSales = 0;
  let shippingChargedTotal = 0;
  let shippingBaseTotal = 0;
  let shippingSurchargeTotal = 0;
  let actualShippingTotal = 0;
  let paymentFeeCollectedTotal = 0;
  let dokuFeeTotal = 0;
  let gatewayVarianceTotal = 0;

  const channelAgg = {
    WEB: { source: 'WEB', orders: 0, grossTotal: 0, netSales: 0, gatewayVariance: 0, shippingMargin: 0 },
    TELEGRAM: { source: 'TELEGRAM', orders: 0, grossTotal: 0, netSales: 0, gatewayVariance: 0, shippingMargin: 0 },
    TIKTOK_LIVE: { source: 'TIKTOK_LIVE', orders: 0, grossTotal: 0, netSales: 0, gatewayVariance: 0, shippingMargin: 0 },
  };

  const dailyMap = {};
  for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
    dailyMap[dayKey(d)] = { date: dayKey(d), netSales: 0, grossTotal: 0, expenses: 0, apiCost: 0 };
  }

  for (const o of periodOrders) {
    const m = buildOrderFinanceMetrics(o, setting, apiCostByOrderId);
    const total = Math.round(Number(o.total) || 0);

    grossOrderTotal += total;
    netProductSales += m.subtotal;
    shippingChargedTotal += m.shippingCharged;
    shippingBaseTotal += m.shippingBase;
    shippingSurchargeTotal += m.shippingSurcharge;
    actualShippingTotal += m.actualShippingCost;
    paymentFeeCollectedTotal += m.paymentFeeCollected;
    dokuFeeTotal += m.actualDokuFee;
    gatewayVarianceTotal += m.gatewayVariance;

    const src = channelAgg[o.orderSource] ? o.orderSource : 'WEB';
    channelAgg[src].orders += 1;
    channelAgg[src].grossTotal += total;
    channelAgg[src].netSales += m.subtotal;
    channelAgg[src].gatewayVariance += m.gatewayVariance;
    channelAgg[src].shippingMargin += m.shippingVariance;

    const key = dayKey(o.paidAt || o.createdAt);
    if (dailyMap[key]) {
      dailyMap[key].netSales += m.subtotal;
      dailyMap[key].grossTotal += total;
    }
  }

  let operationalExpenses = 0;
  let manualIncome = 0;
  let biteshipTopups = 0;
  const expenseByCategory = {};

  for (const e of periodEntries) {
    const amt = Math.round(Number(e.amount) || 0);
    if (e.entryType === 'EXPENSE') {
      operationalExpenses += amt;
      expenseByCategory[e.category] = (expenseByCategory[e.category] || 0) + amt;
      const key = dayKey(e.occurredAt);
      if (dailyMap[key]) dailyMap[key].expenses += amt;
    } else if (e.entryType === 'INCOME') {
      manualIncome += amt;
    } else if (e.entryType === 'TRANSFER' && e.category === 'TOPUP_BITESHIP') {
      biteshipTopups += amt;
    }
  }

  for (const log of periodLogs) {
    if (log.cacheStatus === 'MISS_API_HIT') {
      const key = dayKey(log.createdAt);
      if (dailyMap[key]) dailyMap[key].apiCost += Number(log.apiCost) || 0;
    }
  }

  const shippingMarginTotal = shippingChargedTotal - actualShippingTotal;
  const settlementPayoutFees = periodSettlements.reduce(
    (s, st) => s + Math.round(Number(st.payoutTransferFee) || 0),
    0
  );

  const estimatedNetProfit =
    netProductSales +
    shippingMarginTotal +
    gatewayVarianceTotal +
    manualIncome -
    Math.round(biteshipSummary.totalApiCost) -
    operationalExpenses -
    settlementPayoutFees;

  const cashAccountsTotal = balanceState.accounts
    .filter((a) => a.accountType === 'BANK' || a.accountType === 'CASH')
    .reduce((s, a) => s + a.expectedBalance, 0);

  const totalCombinedAssets = balanceState.accounts.reduce(
    (s, a) => s + a.expectedBalance,
    0
  );

  return {
    period: { from: from.toISOString(), to: to.toISOString() },
    setting,
    accounts: balanceState.accounts,
    dokuUnsettled: balanceState.dokuUnsettled,
    biteshipTotals: balanceState.biteshipTotals,
    kpis: {
      orderCount: periodOrders.length,
      grossOrderTotal,
      netProductSales,
      shippingChargedTotal,
      shippingBaseTotal,
      shippingSurchargeTotal,
      actualShippingTotal,
      shippingMarginTotal,
      paymentFeeCollectedTotal,
      dokuFeeTotal,
      gatewayVarianceTotal,
      biteshipApiCost: Math.round(biteshipSummary.totalApiCost),
      biteshipSavedCost: Math.round(biteshipSummary.totalSavedCost),
      operationalExpenses,
      manualIncome,
      biteshipTopups,
      settlementPayoutFees,
      estimatedNetProfit,
      cashAccountsTotal,
      totalCombinedAssets,
    },
    biteshipSummary,
    channelBreakdown: Object.values(channelAgg),
    expenseByCategory,
    dailyTrend: Object.values(dailyMap),
    recentEntries: periodEntries.slice(0, 8),
  };
}
