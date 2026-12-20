'use client';

import { useState, useEffect } from 'react';
import { useToast } from '@/context/ToastContext';
import {
  BITESHIP_CACHE_STATUS_LABELS,
  BITESHIP_ENDPOINT_LABELS,
  BITESHIP_PLANS,
  FINANCE_ACCOUNT_CODES,
  FINANCE_ACCOUNT_TYPES,
  formatIDR,
} from '@/lib/financeConstants';
import { FinanceModal } from './FinanceModalShell';
import FinanceSelect from './FinanceSelect';
import styles from './finance.module.css';

const ENDPOINT_OPTIONS = [
  { value: 'ALL', label: 'Semua Endpoint' },
  { value: 'RATES', label: 'Cek Ongkir (/rates)', sublabel: 'Kuotasi tarif kurir' },
  { value: 'TRACKING', label: 'Lacak Resi (/trackings)', sublabel: 'Update posisi pengiriman' },
  { value: 'MAPS', label: 'Cari Area (/maps)', sublabel: 'Autocomplete wilayah' },
  { value: 'ORDER_DETAIL', label: 'Cek Order (/orders/:id)', sublabel: 'Sinkronisasi detail order' },
  { value: 'CREATE_ORDER', label: 'Buat Pickup (/orders)', sublabel: 'Booking kurir otomatis' },
];

const CACHE_OPTIONS = [
  { value: 'ALL', label: 'Semua Status Hit' },
  { value: 'MISS_API_HIT', label: 'Hit API Berbayar', dotTone: 'warning' },
  { value: 'CACHE_HIT', label: 'Hemat (Cache Singkat)', dotTone: 'success' },
  { value: 'TERMINAL_CACHE', label: 'Hemat (Resi Final)', dotTone: 'success' },
  { value: 'ERROR', label: 'Gagal API', dotTone: 'danger' },
];

export default function FinanceShippingTab({
  fromIso,
  toIso,
  accounts,
  biteshipTotals,
  canRecordExpense,
  refreshTick = 0,
  onGlobalRefresh,
}) {
  const { toast } = useToast();
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadedKey, setLoadedKey] = useState('');
  const [endpointFilter, setEndpointFilter] = useState('ALL');
  const [cacheFilter, setCacheFilter] = useState('ALL');

  const [topupOpen, setTopupOpen] = useState(false);
  const [topupAmount, setTopupAmount] = useState('');
  const [topupFromId, setTopupFromId] = useState('');
  const [topupRef, setTopupRef] = useState('');
  const [savingTopup, setSavingTopup] = useState(false);

  const currentKey = `${fromIso}|${toIso}|${endpointFilter}|${cacheFilter}|${refreshTick}`;
  const isUpdating = !loading && loadedKey !== currentKey;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const qs = new URLSearchParams({
          from: fromIso,
          to: toIso,
          endpoint: endpointFilter,
          cacheStatus: cacheFilter,
        });
        const res = await fetch(`/api/finance/biteship-logs?${qs.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal memuat log API Biteship.');
        if (!cancelled) {
          setPayload(data);
          setLoadedKey(currentKey);
        }
      } catch (err) {
        if (!cancelled) toast.error(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fromIso, toIso, endpointFilter, cacheFilter, refreshTick, currentKey, toast]);

  const biteshipWallet = accounts.find((a) => a.code === FINANCE_ACCOUNT_CODES.BITESHIP_WALLET);
  const sourceBanks = accounts.filter((a) => a.accountType === 'BANK' || a.accountType === 'CASH');

  const openTopupModal = () => {
    if (sourceBanks.length > 0 && !topupFromId) {
      setTopupFromId(sourceBanks[0].id);
    }
    setTopupAmount('');
    setTopupRef('');
    setTopupOpen(true);
  };

  const handleTopupSubmit = async (e) => {
    e.preventDefault();
    if (!biteshipWallet) {
      toast.error('Akun Wallet Biteship belum tersedia.');
      return;
    }
    setSavingTopup(true);
    try {
      const res = await fetch('/api/finance/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entryType: 'TRANSFER',
          category: 'TOPUP_BITESHIP',
          amount: Number(topupAmount),
          accountId: topupFromId,
          toAccountId: biteshipWallet.id,
          title: 'Top-up Deposit Bitepoints Biteship',
          referenceCode: topupRef,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mencatat top-up Biteship.');
      toast.success('Top-up deposit Biteship berhasil dicatat.');
      setTopupOpen(false);
      onGlobalRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingTopup(false);
    }
  };

  const summary = payload?.summary;
  const logs = payload?.logs || [];
  const planInfo = BITESHIP_PLANS[payload?.setting?.biteshipPlan || 'STARTER'] || BITESHIP_PLANS.STARTER;

  return (
    <>
      <div className={styles.kpiGrid4}>
        <div className={styles.card}>
          <p className={styles.accountName}>Estimasi Saldo Biteship</p>
          <div className={`${styles.bigBalance} ${(biteshipWallet?.expectedBalance || 0) < 0 ? styles.balanceNegative : ''}`}>
            {formatIDR(biteshipWallet?.expectedBalance || 0)}
          </div>
          <span className={styles.subCellText}>Paket aktif: {planInfo.label}</span>
        </div>

        <div className={styles.card}>
          <p className={styles.accountName}>Biaya API Periode Ini</p>
          <div className={`${styles.bigBalance} ${styles.balanceNegative}`}>
            {formatIDR(summary?.totalBilledRp || 0)}
          </div>
          <span className={styles.subCellText}>{summary?.externalHits || 0} hit eksternal ke Biteship</span>
        </div>

        <div className={styles.card}>
          <p className={styles.accountName}>Dihemat oleh Cache Singkat</p>
          <div className={`${styles.bigBalance} ${styles.balancePositive}`}>
            {formatIDR(summary?.totalSavedRp || 0)}
          </div>
          <span className={styles.subCellText}>
            {summary?.cacheHits || 0} hit dilayani cache ({summary?.activeCacheEntries || 0} kunci aktif)
          </span>
        </div>

        <div className={styles.card}>
          <p className={styles.accountName}>Kumulatif Potongan Ongkir</p>
          <div className={styles.bigBalance}>{formatIDR(biteshipTotals?.shipmentDeduction || 0)}</div>
          <span className={styles.subCellText}>
            Total hit API kumulatif: {formatIDR(biteshipTotals?.apiFeeDeduction || 0)}
          </span>
        </div>
      </div>

      <div className={`${styles.card} ${isUpdating ? styles.cardUpdating : ''}`}>
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>Log Request API & Cache Biteship</h2>
          </div>
          {canRecordExpense && (
            <button type="button" className={styles.btnPrimary} onClick={openTopupModal}>
              + Catat Top-up Biteship
            </button>
          )}
        </div>

        <div className={styles.toolbar}>
          <div className={styles.toolbarGroup}>
            <FinanceSelect
              value={endpointFilter}
              onChange={setEndpointFilter}
              options={ENDPOINT_OPTIONS}
              fullWidth={false}
              isActive={endpointFilter !== 'ALL'}
              ariaLabel="Filter endpoint Biteship"
            />

            <FinanceSelect
              value={cacheFilter}
              onChange={setCacheFilter}
              options={CACHE_OPTIONS}
              fullWidth={false}
              isActive={cacheFilter !== 'ALL'}
              ariaLabel="Filter status cache"
            />
          </div>
          {!loading && <span className={styles.toolbarCount}>{logs.length} log</span>}
        </div>

        {loading ? (
          <div className={styles.loadingNote}>Memuat log penggunaan API Biteship...</div>
        ) : logs.length === 0 ? (
          <div className={styles.emptyState}>
            <svg className={styles.emptyIcon} width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="1" y="3" width="15" height="13" rx="1" />
              <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
              <circle cx="5.5" cy="18.5" r="2.5" />
              <circle cx="18.5" cy="18.5" r="2.5" />
            </svg>
            <p className={styles.emptyTitle}>
              {cacheFilter !== 'ALL' || endpointFilter !== 'ALL'
                ? 'Tidak ada log API sesuai filter ini'
                : 'Belum ada log API Biteship pada periode ini'}
            </p>
            <p className={styles.emptyDesc}>
              Log akan terisi otomatis setiap ada cek ongkir di checkout, pelacakan resi, atau sinkronisasi kurir.
            </p>
          </div>
        ) : (
          <>
            <div className={styles.desktopTableWrap}>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Waktu</th>
                      <th>Endpoint</th>
                      <th>Sumber Pemicu</th>
                      <th>Status</th>
                      <th className={styles.numCell}>Biaya</th>
                      <th className={styles.numCell}>Dihemat</th>
                      <th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((l) => {
                      const isSaved = l.cacheStatus === 'CACHE_HIT' || l.cacheStatus === 'TERMINAL_CACHE';
                      const isErr = l.cacheStatus === 'ERROR';
                      return (
                        <tr key={l.id}>
                          <td>
                            {new Date(l.createdAt).toLocaleString('id-ID', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {l.durationMs != null && (
                              <span className={styles.subCellText}>{l.durationMs} ms</span>
                            )}
                          </td>
                          <td>
                            <strong>{BITESHIP_ENDPOINT_LABELS[l.endpointType] || l.endpointType}</strong>
                          </td>
                          <td>
                            <span className={styles.monoText}>{l.source}</span>
                            {l.orderId && (
                              <span className={styles.subCellText}>Order #{l.orderId.slice(0, 8)}</span>
                            )}
                          </td>
                          <td>
                            <span
                              className={`${styles.pill} ${
                                isSaved
                                  ? styles.pillSuccess
                                  : isErr
                                    ? styles.pillDanger
                                    : styles.pillWarning
                              }`}
                            >
                              {BITESHIP_CACHE_STATUS_LABELS[l.cacheStatus] || l.cacheStatus}
                            </span>
                          </td>
                          <td className={`${styles.numCell} ${l.apiCost > 0 ? styles.balanceNegative : ''}`}>
                            {l.apiCost > 0 ? `-${formatIDR(l.apiCost)}` : formatIDR(0)}
                          </td>
                          <td className={`${styles.numCell} ${l.savedCost > 0 ? styles.balancePositive : ''}`}>
                            {l.savedCost > 0 ? `+${formatIDR(l.savedCost)}` : '-'}
                          </td>
                          <td className={styles.wrapCell}>
                            <span className={styles.monoText}>{l.requestSummary || '-'}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className={styles.mobileCardList}>
              {logs.map((l) => {
                const isSaved = l.cacheStatus === 'CACHE_HIT' || l.cacheStatus === 'TERMINAL_CACHE';
                const isErr = l.cacheStatus === 'ERROR';
                return (
                  <div key={l.id} className={styles.mobileCard}>
                    <div className={styles.mobileCardHeader}>
                      <div className={styles.mobileCardTitleGroup}>
                        <h3 className={styles.mobileCardTitle}>
                          {BITESHIP_ENDPOINT_LABELS[l.endpointType] || l.endpointType}
                        </h3>
                        <div className={styles.mobileCardMeta}>
                          {new Date(l.createdAt).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {l.durationMs != null ? ` • ${l.durationMs} ms` : ''}
                          {l.source ? ` • ${l.source}` : ''}
                        </div>
                      </div>
                      <span
                        className={`${styles.pill} ${
                          isSaved
                            ? styles.pillSuccess
                            : isErr
                              ? styles.pillDanger
                              : styles.pillWarning
                        }`}
                      >
                        {BITESHIP_CACHE_STATUS_LABELS[l.cacheStatus] || l.cacheStatus}
                      </span>
                    </div>

                    <div className={styles.mobileCardGrid}>
                      <div className={styles.mobileMetricItem}>
                        <span className={styles.mobileMetricLabel}>Biaya API</span>
                        <span className={`${styles.mobileMetricValue} ${l.apiCost > 0 ? styles.balanceNegative : ''}`}>
                          {l.apiCost > 0 ? `-${formatIDR(l.apiCost)}` : formatIDR(0)}
                        </span>
                      </div>
                      <div className={styles.mobileMetricItem}>
                        <span className={styles.mobileMetricLabel}>Dihemat Cache</span>
                        <span className={`${styles.mobileMetricValue} ${l.savedCost > 0 ? styles.balancePositive : ''}`}>
                          {l.savedCost > 0 ? `+${formatIDR(l.savedCost)}` : '-'}
                        </span>
                      </div>
                    </div>

                    {(l.requestSummary || l.orderId) && (
                      <div className={styles.mobileCardFooter}>
                        <span className={`${styles.mobileCardMeta} ${styles.monoText}`}>
                          {l.orderId ? `Order #${l.orderId.slice(0, 8)} · ` : ''}
                          {l.requestSummary || '-'}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {topupOpen && (
        <FinanceModal
          title="Catat Top-up Deposit Biteship"
          onClose={() => !savingTopup && setTopupOpen(false)}
          footer={
            <>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setTopupOpen(false)}
                disabled={savingTopup}
              >
                Batal
              </button>
              <button
                type="submit"
                form="biteship-topup-form"
                className={styles.btnPrimary}
                disabled={savingTopup}
              >
                {savingTopup ? 'Menyimpan...' : 'Simpan Top-up'}
              </button>
            </>
          }
        >
          <form id="biteship-topup-form" onSubmit={handleTopupSubmit} className={styles.formGrid}>
            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <p className={styles.fieldHint}>
                Dicatat sebagai transfer internal dari Rekening Bank ke Wallet Biteship (tidak dihitung sebagai pengeluaran ganda).
              </p>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="topup-source">Dari Rekening / Kas</label>
              <FinanceSelect
                id="topup-source"
                value={topupFromId}
                onChange={setTopupFromId}
                options={sourceBanks.map((acc) => ({
                  value: acc.id,
                  label: acc.name,
                  sublabel: FINANCE_ACCOUNT_TYPES[acc.accountType] || acc.accountType,
                }))}
                ariaLabel="Dari Rekening / Kas"
              />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="topup-amount">Nominal Top-up (Rp)</label>
              <input
                id="topup-amount"
                type="number"
                min="1000"
                className={styles.input}
                value={topupAmount}
                onChange={(e) => setTopupAmount(e.target.value)}
                placeholder="Contoh: 500000"
                required
              />
            </div>

            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <label className={styles.label} htmlFor="topup-ref">No Referensi / VA Top-up (opsional)</label>
              <input
                id="topup-ref"
                type="text"
                className={styles.input}
                value={topupRef}
                onChange={(e) => setTopupRef(e.target.value)}
                placeholder="Contoh: VA Biteship 17/12"
              />
            </div>
          </form>
        </FinanceModal>
      )}
    </>
  );
}
