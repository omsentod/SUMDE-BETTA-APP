import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import {
  PAID_ORDER_STATUSES,
  buildFinanceOverview,
  buildOrderFinanceMetrics,
  parseFinanceDateRange,
} from '@/lib/finance';
import {
  BITESHIP_CACHE_STATUS_LABELS,
  BITESHIP_ENDPOINT_LABELS,
  ENTRY_TYPES,
  FINANCE_ACCOUNT_TYPES,
  getCategoryLabel,
} from '@/lib/financeConstants';

function fmtDateTag(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

export async function GET(request) {
  try {
    await requirePermission(request, 'finance:export');
    const { searchParams } = new URL(request.url);
    const { from, to } = parseFinanceDateRange(searchParams);

    const overview = await buildFinanceOverview(from, to);

    const [orders, settlements, entries, apiLogs] = await Promise.all([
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
        orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
      }),
      prisma.financeSettlement.findMany({
        where: { settledAt: { gte: from, lte: to } },
        include: { targetAccount: { select: { name: true } } },
        orderBy: { settledAt: 'desc' },
      }),
      prisma.financeEntry.findMany({
        where: { occurredAt: { gte: from, lte: to } },
        include: {
          account: { select: { name: true } },
          toAccount: { select: { name: true } },
        },
        orderBy: { occurredAt: 'desc' },
      }),
      prisma.biteshipApiLog.findMany({
        where: { createdAt: { gte: from, lte: to } },
        orderBy: { createdAt: 'desc' },
        take: 2000,
      }),
    ]);

    const apiCostByOrderId = new Map();
    for (const log of apiLogs) {
      if (log.orderId && log.cacheStatus === 'MISS_API_HIT') {
        apiCostByOrderId.set(
          log.orderId,
          (apiCostByOrderId.get(log.orderId) || 0) + (Number(log.apiCost) || 0)
        );
      }
    }

    const wb = XLSX.utils.book_new();

    // Sheet 1: Ringkasan & Saldo Kantong
    const summaryRows = [
      ['Laporan Keuangan & Rekonsiliasi Kas SUMDE BETTA'],
      ['Periode', `${from.toLocaleDateString('id-ID')} - ${to.toLocaleDateString('id-ID')}`],
      ['Dibuat Pada', new Date().toLocaleString('id-ID')],
      [],
      ['RINGKASAN POSISI SALDO SAAT INI (KUMULATIF)'],
      ['Nama Akun', 'Tipe', 'Saldo Sistem (Expected)', 'Opname Terakhir (Actual)', 'Selisih'],
      ...overview.accounts.map((a) => [
        a.name,
        FINANCE_ACCOUNT_TYPES[a.accountType] || a.accountType,
        a.expectedBalance,
        a.latestOpname ? a.latestOpname.actualBalance : '',
        a.latestOpname ? a.latestOpname.variance : '',
      ]),
      [],
      ['RINGKASAN LABA RUGI PERIODE'],
      ['Total Tagihan Customer (Gross)', overview.kpis.grossOrderTotal],
      ['Penjualan Produk Murni (Subtotal)', overview.kpis.netProductSales],
      ['Ongkir Ditagih ke Pembeli', overview.kpis.shippingChargedTotal],
      ['Ongkir Dasar Kurir + Aktual', overview.kpis.actualShippingTotal],
      ['Margin Ongkir (Surcharge Luar Jawa & Selisih)', overview.kpis.shippingMarginTotal],
      ['Admin Payment Ditagih ke Pembeli', overview.kpis.paymentFeeCollectedTotal],
      ['Potongan Aktual/Estimasi DOKU', overview.kpis.dokuFeeTotal],
      ['Selisih Admin DOKU', overview.kpis.gatewayVarianceTotal],
      ['Biaya API Biteship (Cek Ongkir/Tracking/Maps)', overview.kpis.biteshipApiCost],
      ['Penghematan Cache Biteship', overview.kpis.biteshipSavedCost],
      ['Pengeluaran Operasional Lainnya', overview.kpis.operationalExpenses],
      ['Pemasukan Manual Non-Order', overview.kpis.manualIncome],
      ['Estimasi Laba Bersih (Net Profit)', overview.kpis.estimatedNetProfit],
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    wsSummary['!cols'] = [{ wch: 42 }, { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan & Saldo');

    // Sheet 2: Ledger Order
    const orderHeader = [
      'ID Order', 'Tanggal Bayar', 'Channel', 'Pembeli', 'Status', 'Metode Bayar',
      'Subtotal Ikan', 'Ongkir Kurir', 'Surcharge Luar Jawa', 'Ongkir Aktual Biteship',
      'Admin Pembeli', 'Potongan DOKU', 'Selisih DOKU', 'Biaya API Order',
      'Total Tagihan', 'Status Settlement',
    ];
    const orderRows = orders.map((o) => {
      const m = buildOrderFinanceMetrics(o, overview.setting, apiCostByOrderId);
      return [
        o.id,
        new Date(o.paidAt || o.createdAt).toLocaleString('id-ID'),
        o.orderSource || 'WEB',
        o.name,
        o.status,
        o.paymentMethod || '-',
        m.subtotal,
        m.shippingBase,
        m.shippingSurcharge,
        m.actualShippingCost,
        m.paymentFeeCollected,
        m.actualDokuFee,
        m.gatewayVariance,
        m.biteshipApiCost,
        Math.round(o.total || 0),
        m.isSettled ? 'Settled' : 'Unsettled (Di DOKU)',
      ];
    });
    const wsOrders = XLSX.utils.aoa_to_sheet([orderHeader, ...orderRows]);
    wsOrders['!cols'] = orderHeader.map((_, idx) => ({ wch: idx === 0 ? 18 : 16 }));
    XLSX.utils.book_append_sheet(wb, wsOrders, 'Ledger Order');

    // Sheet 3: Settlement DOKU
    const stlHeader = [
      'Kode Batch', 'Tanggal Cair', 'Rekening Tujuan', 'Jml Order',
      'Nominal Bruto', 'Estimasi Fee', 'Potongan Aktual DOKU',
      'Biaya Payout', 'Net Masuk Rekening', 'Selisih Admin', 'Catatan',
    ];
    const stlRows = settlements.map((s) => [
      s.batchCode,
      new Date(s.settledAt).toLocaleString('id-ID'),
      s.targetAccount?.name || '-',
      s.orderCount,
      s.grossAmount,
      s.expectedGatewayFee,
      s.actualGatewayFee,
      s.payoutTransferFee,
      s.netSettledAmount,
      s.feeVariance,
      s.notes || '',
    ]);
    const wsSettlements = XLSX.utils.aoa_to_sheet([stlHeader, ...stlRows]);
    wsSettlements['!cols'] = stlHeader.map(() => ({ wch: 18 }));
    XLSX.utils.book_append_sheet(wb, wsSettlements, 'Settlement DOKU');

    // Sheet 4: Pengeluaran & Mutasi
    const entryHeader = [
      'Tanggal', 'Jenis', 'Kategori', 'Judul', 'Akun Asal', 'Akun Tujuan',
      'Nominal', 'Rutin Bulanan', 'No Referensi', 'Dicatat Oleh', 'Catatan',
    ];
    const entryRows = entries.map((e) => [
      new Date(e.occurredAt).toLocaleString('id-ID'),
      ENTRY_TYPES[e.entryType] || e.entryType,
      getCategoryLabel(e.category),
      e.title,
      e.account?.name || '-',
      e.toAccount?.name || '-',
      e.amount,
      e.isRecurring ? 'Ya' : 'Tidak',
      e.referenceCode || '',
      e.createdByName || '-',
      e.description || '',
    ]);
    const wsEntries = XLSX.utils.aoa_to_sheet([entryHeader, ...entryRows]);
    wsEntries['!cols'] = entryHeader.map((_, idx) => ({ wch: idx === 3 ? 32 : 18 }));
    XLSX.utils.book_append_sheet(wb, wsEntries, 'Kas & Pengeluaran');

    // Sheet 5: Log API Biteship
    const logHeader = [
      'Waktu', 'Endpoint', 'Sumber Pemicu', 'Status Cache',
      'Biaya Bitepoints', 'Dihemat Cache', 'Order ID', 'Resi', 'Kurir', 'Ringkasan',
    ];
    const logRows = apiLogs.map((l) => [
      new Date(l.createdAt).toLocaleString('id-ID'),
      BITESHIP_ENDPOINT_LABELS[l.endpointType] || l.endpointType,
      l.source,
      BITESHIP_CACHE_STATUS_LABELS[l.cacheStatus] || l.cacheStatus,
      l.apiCost,
      l.savedCost,
      l.orderId || '',
      l.waybillId || '',
      l.courierCode || '',
      l.requestSummary || '',
    ]);
    const wsLogs = XLSX.utils.aoa_to_sheet([logHeader, ...logRows]);
    wsLogs['!cols'] = logHeader.map(() => ({ wch: 18 }));
    XLSX.utils.book_append_sheet(wb, wsLogs, 'Log API Biteship');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const filename = `finance-sumde-${fmtDateTag(from)}-${fmtDateTag(to)}.xlsx`;

    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(buf.byteLength),
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal mengekspor laporan keuangan.' },
      { status: error.status || 500 }
    );
  }
}
