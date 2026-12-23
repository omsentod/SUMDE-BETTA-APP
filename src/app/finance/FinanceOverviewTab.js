'use client';

import { useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from 'recharts';
import { useToast } from '@/context/ToastContext';
import {
  FINANCE_ACCOUNT_TYPES,
  ORDER_SOURCE_LABELS,
  formatIDR,
  formatSignedIDR,
  getCategoryLabel,
} from '@/lib/financeConstants';
import { FinanceModal } from './FinanceModalShell';
import styles from './finance.module.css';

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className={styles.chartTooltip}>
      <div className={styles.chartTooltipTitle}>{label}</div>
      {payload.map((item) => (
        <div key={item.dataKey} className={styles.chartTooltipRow}>
          <span>{item.name}:</span>
          <strong>{formatIDR(item.value)}</strong>
        </div>
      ))}
    </div>
  );
}

const formatDayShort = (iso) => {
  const parts = String(iso || '').split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
};

export default function FinanceOverviewTab({ overview, loading, canReconcile, onRefresh, onNavigateTab }) {
  const { toast } = useToast();
  const [opnameAccount, setOpnameAccount] = useState(null);
  const [actualInput, setActualInput] = useState('');
  const [opnameNotes, setOpnameNotes] = useState('');
  const [autoAdjust, setAutoAdjust] = useState(true);
  const [savingOpname, setSavingOpname] = useState(false);

  if (loading && !overview) {
    return <div className={styles.loadingNote}>Memuat posisi kas dan laporan balancing...</div>;
  }
  if (!overview) return null;

  const { accounts, kpis, biteshipSummary, channelBreakdown, expenseByCategory, dailyTrend, dokuUnsettled } = overview;

  const openOpnameModal = (acc) => {
    setOpnameAccount(acc);
    setActualInput(String(acc.expectedBalance ?? 0));
    setOpnameNotes('');
    setAutoAdjust(true);
  };

  const handleSaveOpname = async (e) => {
    e.preventDefault();
    if (!opnameAccount) return;
    setSavingOpname(true);
    try {
      const res = await fetch('/api/finance/opname', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: opnameAccount.id,
          actualBalance: Number(actualInput),
          notes: opnameNotes,
          autoAdjust,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan opname.');
      toast.success(data.variance === 0 ? 'Opname dicatat; saldo sistem sudah sesuai.' : data.adjustmentEntry ? 'Saldo sistem disesuaikan mengikuti saldo real.' : 'Opname dicatat tanpa mengubah saldo sistem.');
      setOpnameAccount(null);
      onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingOpname(false);
    }
  };

  const parsedActual = Number(actualInput);
  const previewVariance =
    opnameAccount && Number.isFinite(parsedActual)
      ? Math.round(parsedActual) - Math.round(opnameAccount.expectedBalance || 0)
      : 0;

  const expenseRows = Object.entries(expenseByCategory || {}).sort((a, b) => b[1] - a[1]);

  return (
    <>
      {/* 1. Posisi Saldo 4 Kantong Utama */}
      <div className={styles.kpiGrid4}>
        {accounts.map((acc) => {
          const op = acc.latestOpname;
          const isNeg = acc.expectedBalance < 0;
          return (
            <div key={acc.id} className={styles.card}>
              <div className={styles.accountCardTop}>
                <p className={styles.accountName}>{acc.name}</p>
                <span className={styles.accountTypeBadge}>
                  {FINANCE_ACCOUNT_TYPES[acc.accountType] || acc.accountType}
                </span>
              </div>

              <div className={`${styles.bigBalance} ${isNeg ? styles.balanceNegative : ''}`}>
                {formatIDR(acc.expectedBalance)}
              </div>

              <div className={styles.accountMetaRow}>
                <span>
                  {op
                    ? `Opname: ${formatSignedIDR(op.variance)}`
                    : 'Belum pernah opname'}
                </span>
                {canReconcile && (
                  <button
                    type="button"
                    className={`${styles.btnSecondary} ${styles.btnSmall}`}
                    onClick={() => openOpnameModal(acc)}
                  >
                    Cek Real
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 2. Ringkasan Balancing & P&L Periode */}
      <div className={styles.twoColGrid}>
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <h2 className={styles.cardTitle}>Breakdown Laba & Selisih Order</h2>
              <p className={styles.cardSubtitle}>
                {kpis.orderCount} pesanan lunas pada periode terpilih
              </p>
            </div>
            <button
              type="button"
              className={`${styles.btnSecondary} ${styles.btnSmall}`}
              onClick={() => onNavigateTab('transactions')}
            >
              Rincian Order
            </button>
          </div>

          <div className={styles.breakdownList}>
            <div className={styles.breakdownRow}>
              <span className={styles.breakdownLabel}>Tagihan Kotor Pembeli (Gross)</span>
              <span className={styles.breakdownValue}>{formatIDR(kpis.grossOrderTotal)}</span>
            </div>
            <div className={styles.breakdownRow}>
              <span className={styles.breakdownLabel}>Penjualan Ikan & Produk (Subtotal)</span>
              <span className={styles.breakdownValue}>{formatIDR(kpis.netProductSales)}</span>
            </div>
            <div className={styles.breakdownRow}>
              <span className={styles.breakdownLabel}>
                Margin Ongkir (Surcharge & Selisih Kurir)
              </span>
              <span
                className={`${styles.breakdownValue} ${
                  kpis.shippingMarginTotal < 0 ? styles.balanceNegative : styles.balancePositive
                }`}
              >
                {formatSignedIDR(kpis.shippingMarginTotal)}
              </span>
            </div>
            <div className={styles.breakdownRow}>
              <span className={styles.breakdownLabel}>
                Selisih Admin DOKU ({formatIDR(kpis.paymentFeeCollectedTotal)} vs {formatIDR(kpis.dokuFeeTotal)})
              </span>
              <span
                className={`${styles.breakdownValue} ${
                  kpis.gatewayVarianceTotal < 0 ? styles.balanceNegative : styles.balancePositive
                }`}
              >
                {formatSignedIDR(kpis.gatewayVarianceTotal)}
              </span>
            </div>
            <div className={styles.breakdownRow}>
              <span className={styles.breakdownLabel}>Biaya Hit API Biteship</span>
              <span className={`${styles.breakdownValue} ${styles.balanceNegative}`}>
                -{formatIDR(kpis.biteshipApiCost)}
              </span>
            </div>
            <div className={styles.breakdownRow}>
              <span className={styles.breakdownLabel}>Pengeluaran Operasional & API Lain</span>
              <span className={`${styles.breakdownValue} ${styles.balanceNegative}`}>
                -{formatIDR(kpis.operationalExpenses + kpis.settlementPayoutFees)}
              </span>
            </div>
            {kpis.manualIncome > 0 && (
              <div className={styles.breakdownRow}>
                <span className={styles.breakdownLabel}>Pemasukan Manual Non-Order</span>
                <span className={`${styles.breakdownValue} ${styles.balancePositive}`}>
                  +{formatIDR(kpis.manualIncome)}
                </span>
              </div>
            )}
            <div className={`${styles.breakdownRow} ${styles.breakdownRowTotal}`}>
              <span>Estimasi Laba Bersih (Net)</span>
              <span className={kpis.estimatedNetProfit < 0 ? styles.balanceNegative : styles.balancePositive}>
                {formatIDR(kpis.estimatedNetProfit)}
              </span>
            </div>
          </div>
        </div>

        {/* 3. Spotlight DOKU & Biteship API */}
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <h2 className={styles.cardTitle}>Monitor Gateway & API Kurir</h2>
              <p className={styles.cardSubtitle}>
                Pelacakan dana mengendap DOKU & penghematan cache Biteship
              </p>
            </div>
          </div>

          <div className={styles.calloutBox}>
            <div className={styles.opnameBannerRow}>
              <div>
                <strong>Estimasi Dana DOKU: {formatIDR(dokuUnsettled.estimatedNetPayout)}</strong>
                <span className={styles.subCellText}>
                  {dokuUnsettled.orderCount} order lunas (bruto {formatIDR(dokuUnsettled.grossAmount)}, est. fee {formatIDR(dokuUnsettled.estimatedFee)})
                </span>
              </div>
              <button
                type="button"
                className={`${styles.btnPrimary} ${styles.btnSmall}`}
                onClick={() => onNavigateTab('doku')}
              >
                Catat Payout
              </button>
            </div>
          </div>

          <div className={styles.breakdownList}>
            <div className={styles.breakdownRow}>
              <span className={styles.breakdownLabel}>Hit Eksternal Biteship (Berbayar)</span>
              <span className={styles.breakdownValue}>
                {biteshipSummary.externalHits} hit ({formatIDR(biteshipSummary.totalApiCost)})
              </span>
            </div>
            <div className={styles.breakdownRow}>
              <span className={styles.breakdownLabel}>Dilayani Cache Singkat (Gratis)</span>
              <span className={`${styles.breakdownValue} ${styles.balancePositive}`}>
                {biteshipSummary.cacheHits} hit (Hemat {formatIDR(biteshipSummary.totalSavedCost)})
              </span>
            </div>
            <div className={styles.breakdownRow}>
              <span className={styles.breakdownLabel}>Rincian Rates / Tracking / Maps</span>
              <span className={styles.breakdownValue}>
                {biteshipSummary.byEndpoint.RATES.externalHits} / {biteshipSummary.byEndpoint.TRACKING.externalHits} / {biteshipSummary.byEndpoint.MAPS.externalHits} hit
              </span>
            </div>
            <div className={styles.breakdownRow}>
              <span className={styles.breakdownLabel}>Top-up Biteship pada Periode Ini</span>
              <span className={styles.breakdownValue}>{formatIDR(kpis.biteshipTopups)}</span>
            </div>
          </div>

          <div>
            <button
              type="button"
              className={`${styles.btnSecondary} ${styles.btnSmall}`}
              onClick={() => onNavigateTab('shipping')}
            >
              Lihat Log API Biteship
            </button>
          </div>
        </div>
      </div>

      {/* 4. Grafik Harian */}
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>Arus Penjualan Bersih vs Pengeluaran Harian</h2>
            <p className={styles.cardSubtitle}>
              Subtotal produk per hari dibandingkan pengeluaran operasional dan biaya API
            </p>
          </div>
          <div className={styles.chartLegend} aria-label="Legenda grafik">
            <span className={styles.chartLegendItem}>
              <span className={`${styles.chartLegendSwatch} ${styles.chartLegendSwatchIncome}`} />
              <span>Penjualan Produk</span>
            </span>
            <span className={styles.chartLegendItem}>
              <span className={`${styles.chartLegendSwatch} ${styles.chartLegendSwatchExpense}`} />
              <span>Pengeluaran</span>
            </span>
          </div>
        </div>
        <div className={styles.chartWrapper}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dailyTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.22)" />
              <XAxis
                dataKey="date"
                tickFormatter={formatDayShort}
                fontSize={11}
                minTickGap={18}
                interval="preserveStartEnd"
              />
              <YAxis
                width={46}
                fontSize={11}
                tickFormatter={(v) =>
                  v >= 1_000_000
                    ? `${(v / 1_000_000).toFixed(1)}jt`
                    : v >= 1000
                      ? `${Math.round(v / 1000)}rb`
                      : v
                }
              />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="netSales" name="Penjualan Produk" fill="#059669" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expenses" name="Pengeluaran" fill="#EF4444" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 5. Breakdown Channel & Kategori Pengeluaran */}
      <div className={styles.twoColGrid}>
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Performa per Channel Penjualan</h2>
          </div>

          <div className={styles.desktopChannelTable}>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Channel</th>
                    <th className={styles.numCell}>Order</th>
                    <th className={styles.numCell}>Net Produk</th>
                    <th className={styles.numCell}>Selisih DOKU</th>
                    <th className={styles.numCell}>Margin Ongkir</th>
                  </tr>
                </thead>
                <tbody>
                  {channelBreakdown.map((ch) => (
                    <tr key={ch.source}>
                      <td><strong>{ORDER_SOURCE_LABELS[ch.source] || ch.source}</strong></td>
                      <td className={styles.numCell}>{ch.orders}</td>
                      <td className={styles.numCell}>{formatIDR(ch.netSales)}</td>
                      <td className={`${styles.numCell} ${ch.gatewayVariance < 0 ? styles.balanceNegative : styles.balancePositive}`}>
                        {formatSignedIDR(ch.gatewayVariance)}
                      </td>
                      <td className={`${styles.numCell} ${ch.shippingMargin < 0 ? styles.balanceNegative : styles.balancePositive}`}>
                        {formatSignedIDR(ch.shippingMargin)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className={styles.mobileChannelList}>
            {channelBreakdown.map((ch) => (
              <div key={ch.source} className={styles.mobileCard}>
                <div className={styles.mobileCardHeader}>
                  <h3 className={styles.mobileCardTitle}>{ORDER_SOURCE_LABELS[ch.source] || ch.source}</h3>
                  <span className={`${styles.pill} ${styles.pillNeutral}`}>{ch.orders} order</span>
                </div>
                <div className={styles.mobileCardGrid}>
                  <div className={styles.mobileMetricItem}>
                    <span className={styles.mobileMetricLabel}>Net Produk</span>
                    <span className={styles.mobileMetricValue}>{formatIDR(ch.netSales)}</span>
                  </div>
                  <div className={styles.mobileMetricItem}>
                    <span className={styles.mobileMetricLabel}>Selisih DOKU</span>
                    <span className={`${styles.mobileMetricValue} ${ch.gatewayVariance < 0 ? styles.balanceNegative : styles.balancePositive}`}>
                      {formatSignedIDR(ch.gatewayVariance)}
                    </span>
                  </div>
                  <div className={styles.mobileMetricItem}>
                    <span className={styles.mobileMetricLabel}>Margin Ongkir</span>
                    <span className={`${styles.mobileMetricValue} ${ch.shippingMargin < 0 ? styles.balanceNegative : styles.balancePositive}`}>
                      {formatSignedIDR(ch.shippingMargin)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Pengeluaran per Kategori</h2>
            <button
              type="button"
              className={`${styles.btnSecondary} ${styles.btnSmall}`}
              onClick={() => onNavigateTab('expenses')}
            >
              Catat Biaya
            </button>
          </div>
          {expenseRows.length === 0 ? (
            <div className={styles.emptyState}>
              <svg className={styles.emptyIcon} width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <line x1="2" y1="10" x2="22" y2="10" />
              </svg>
              <p className={styles.emptyTitle}>Belum ada pengeluaran tercatat</p>
              <p className={styles.emptyDesc}>
                Catat biaya server, packing, pakan farm, atau komisi host untuk menghitung laba bersih.
              </p>
            </div>
          ) : (
            <div className={styles.breakdownList}>
              {expenseRows.map(([catKey, totalAmt]) => (
                <div key={catKey} className={styles.breakdownRow}>
                  <span className={styles.breakdownLabel}>{getCategoryLabel(catKey)}</span>
                  <span className={`${styles.breakdownValue} ${styles.balanceNegative}`}>
                    -{formatIDR(totalAmt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal Opname Saldo Real */}
      {opnameAccount && (
        <FinanceModal
          title={`Cek Saldo Real: ${opnameAccount.name}`}
          onClose={() => !savingOpname && setOpnameAccount(null)}
          footer={
            <>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setOpnameAccount(null)}
                disabled={savingOpname}
              >
                Batal
              </button>
              <button
                type="submit"
                form="quick-opname-form"
                className={styles.btnPrimary}
                disabled={savingOpname}
              >
                {savingOpname ? 'Menyimpan...' : 'Simpan Opname'}
              </button>
            </>
          }
        >
          <form id="quick-opname-form" onSubmit={handleSaveOpname} className={styles.formGrid}>
            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <div className={styles.calloutBox}>
                <span>Saldo Hitungan Sistem Saat Ini: <strong>{formatIDR(opnameAccount.expectedBalance)}</strong></span>
                <span className={styles.fieldHint}>
                  Bandingkan dengan angka yang terlihat di m-Banking / dashboard asli sekarang.
                </span>
              </div>
            </div>

            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <label className={styles.label} htmlFor="quick-actual-balance">
                Saldo Real Sekarang (Rp)
              </label>
              <input
                id="quick-actual-balance"
                type="number"
                className={styles.input}
                value={actualInput}
                onChange={(e) => setActualInput(e.target.value)}
                required
              />
              <p className={styles.fieldHint}>
                Selisih terdeteksi:{' '}
                <strong className={previewVariance < 0 ? styles.balanceNegative : styles.balancePositive}>
                  {formatSignedIDR(previewVariance)}
                </strong>
              </p>
            </div>

            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <label className={styles.label} htmlFor="quick-opname-notes">
                Catatan Penyebab Selisih (opsional)
              </label>
              <textarea
                id="quick-opname-notes"
                className={styles.textarea}
                value={opnameNotes}
                onChange={(e) => setOpnameNotes(e.target.value)}
                placeholder="Contoh: Selisih biaya admin transfer / selisih berat kurir"
              />
            </div>

            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={autoAdjust}
                  onChange={(e) => setAutoAdjust(e.target.checked)}
                />
                <span>Sesuaikan saldo sistem ke saldo real (buat jurnal penyesuaian otomatis)</span>
              </label>
            </div>
          </form>
        </FinanceModal>
      )}
    </>
  );
}
