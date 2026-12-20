'use client';

import { useState, useEffect, useCallback } from 'react';
import { useToast } from '@/context/ToastContext';
import {
  ORDER_SOURCE_LABELS,
  formatIDR,
  formatSignedIDR,
} from '@/lib/financeConstants';
import { FinanceModal } from './FinanceModalShell';
import FinanceSelect from './FinanceSelect';
import styles from './finance.module.css';

const SOURCE_OPTIONS = [
  { value: 'ALL', label: 'Semua Channel' },
  { value: 'WEB', label: 'Website', dotTone: 'info' },
  { value: 'TELEGRAM', label: 'Telegram Drop', dotTone: 'neutral' },
  { value: 'TIKTOK_LIVE', label: 'TikTok Live', dotTone: 'warning' },
];

const SETTLED_OPTIONS = [
  { value: 'ALL', label: 'Semua Settlement' },
  { value: 'UNSETTLED', label: 'Mengendap di DOKU', dotTone: 'warning' },
  { value: 'SETTLED', label: 'Sudah Cair ke Bank', dotTone: 'success' },
];

export default function FinanceTransactionsTab({ fromIso, toIso, canReconcile, onGlobalRefresh }) {
  const { toast } = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadedKey, setLoadedKey] = useState('');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [settledFilter, setSettledFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [editingOrder, setEditingOrder] = useState(null);
  const [actualShipInput, setActualShipInput] = useState('');
  const [actualDokuInput, setActualDokuInput] = useState('');
  const [saving, setSaving] = useState(false);

  const [reloadTick, setReloadTick] = useState(0);

  const currentKey = `${fromIso}|${toIso}|${sourceFilter}|${settledFilter}|${search.trim()}|${reloadTick}`;
  const isUpdating = !loading && loadedKey !== currentKey;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const qs = new URLSearchParams({
          from: fromIso,
          to: toIso,
          source: sourceFilter,
          settled: settledFilter,
          ...(search.trim() ? { search: search.trim() } : {}),
        });
        const res = await fetch(`/api/finance/transactions?${qs.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal memuat rincian transaksi.');
        if (!cancelled) {
          setRows(Array.isArray(data.rows) ? data.rows : []);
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
  }, [fromIso, toIso, sourceFilter, settledFilter, search, reloadTick, currentKey, toast]);

  const loadRows = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  const openEditModal = (row) => {
    setEditingOrder(row);
    setActualShipInput(
      row.actualShippingCost != null ? String(Math.round(row.actualShippingCost)) : ''
    );
    setActualDokuInput(
      row.dokuActualFee != null ? String(Math.round(row.dokuActualFee)) : ''
    );
  };

  const handleSaveAdjustment = async (e) => {
    e.preventDefault();
    if (!editingOrder) return;
    setSaving(true);
    try {
      const res = await fetch('/api/finance/transactions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: editingOrder.id,
          actualShippingCost: actualShipInput === '' ? null : Number(actualShipInput),
          dokuActualFee: actualDokuInput === '' ? null : Number(actualDokuInput),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan koreksi.');
      toast.success('Koreksi biaya order berhasil disimpan.');
      setEditingOrder(null);
      loadRows();
      onGlobalRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`${styles.card} ${isUpdating ? styles.cardUpdating : ''}`}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarGroup}>
          <FinanceSelect
            value={sourceFilter}
            onChange={setSourceFilter}
            options={SOURCE_OPTIONS}
            fullWidth={false}
            isActive={sourceFilter !== 'ALL'}
            ariaLabel="Filter channel order"
          />

          <FinanceSelect
            value={settledFilter}
            onChange={setSettledFilter}
            options={SETTLED_OPTIONS}
            fullWidth={false}
            isActive={settledFilter !== 'ALL'}
            ariaLabel="Filter status settlement"
          />

          <input
            type="search"
            className={`${styles.input} ${styles.searchInput}`}
            placeholder="Cari ID order / pembeli / resi..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {!loading && <span className={styles.toolbarCount}>{rows.length} order</span>}
      </div>

      {loading ? (
        <div className={styles.loadingNote}>Memuat ledger order...</div>
      ) : rows.length === 0 ? (
        <div className={styles.emptyState}>
          <svg className={styles.emptyIcon} width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="8" y1="13" x2="16" y2="13" />
          </svg>
          <p className={styles.emptyTitle}>
            {settledFilter === 'UNSETTLED'
              ? 'Tidak ada order yang mengendap di DOKU pada periode ini'
              : sourceFilter !== 'ALL'
                ? `Belum ada transaksi lunas dari ${ORDER_SOURCE_LABELS[sourceFilter] || sourceFilter}`
                : 'Belum ada transaksi lunas pada periode ini'}
          </p>
          <p className={styles.emptyDesc}>
            Ubah rentang tanggal atau filter channel untuk melihat rincian order lainnya.
          </p>
        </div>
      ) : (
        <>
          <div className={styles.desktopTableWrap}>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Order & Pembeli</th>
                    <th>Channel</th>
                    <th className={styles.numCell}>Subtotal Ikan</th>
                    <th className={styles.numCell}>Ongkir Kurir</th>
                    <th className={styles.numCell}>Potong Biteship</th>
                    <th className={styles.numCell}>Admin vs DOKU</th>
                    <th className={styles.numCell}>API Order</th>
                    <th className={styles.numCell}>Net Kontribusi</th>
                    <th>Settlement</th>
                    {canReconcile && <th>Aksi</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const m = r.metrics;
                    return (
                      <tr key={r.id}>
                        <td>
                          <span className={styles.monoText}>#{r.id.slice(0, 8)}</span>
                          <span className={styles.subCellText}>{r.name}</span>
                          <span className={styles.subCellText}>
                            {new Date(r.paidAt || r.createdAt).toLocaleDateString('id-ID')} • {r.status}
                          </span>
                        </td>
                        <td>
                          <span className={`${styles.pill} ${styles.pillNeutral}`}>
                            {ORDER_SOURCE_LABELS[r.orderSource] || r.orderSource}
                          </span>
                          {r.tiktokAccountName && (
                            <span className={styles.subCellText}>{r.tiktokAccountName}</span>
                          )}
                        </td>
                        <td className={styles.numCell}>
                          <strong>{formatIDR(m.subtotal)}</strong>
                          <span className={styles.subCellText}>Total: {formatIDR(r.total)}</span>
                        </td>
                        <td className={styles.numCell}>
                          {formatIDR(m.shippingBase)}
                          {m.shippingSurcharge > 0 && (
                            <span className={styles.subCellText}>
                              +{formatIDR(m.shippingSurcharge)} luar Jawa
                            </span>
                          )}
                        </td>
                        <td className={styles.numCell}>
                          {formatIDR(m.actualShippingCost)}
                          {m.shippingVariance !== 0 && (
                            <span
                              className={`${styles.subCellText} ${
                                m.shippingVariance < 0 ? styles.balanceNegative : styles.balancePositive
                              }`}
                            >
                              Selisih: {formatSignedIDR(m.shippingVariance)}
                            </span>
                          )}
                        </td>
                        <td className={styles.numCell}>
                          {formatIDR(m.paymentFeeCollected)} vs {formatIDR(m.actualDokuFee)}
                          <span
                            className={`${styles.subCellText} ${
                              m.gatewayVariance < 0 ? styles.balanceNegative : styles.balancePositive
                            }`}
                          >
                            {formatSignedIDR(m.gatewayVariance)}
                          </span>
                        </td>
                        <td className={styles.numCell}>
                          {m.biteshipApiCost > 0 ? `-${formatIDR(m.biteshipApiCost)}` : formatIDR(0)}
                        </td>
                        <td className={styles.numCell}>
                          <strong className={m.netOrderContribution < 0 ? styles.balanceNegative : styles.balancePositive}>
                            {formatIDR(m.netOrderContribution)}
                          </strong>
                        </td>
                        <td>
                          <span className={`${styles.pill} ${m.isSettled ? styles.pillSuccess : styles.pillWarning}`}>
                            {m.isSettled ? 'Cair ke Bank' : 'Di DOKU'}
                          </span>
                        </td>
                        {canReconcile && (
                          <td>
                            <button
                              type="button"
                              className={`${styles.btnSecondary} ${styles.btnSmall}`}
                              onClick={() => openEditModal(r)}
                            >
                              Koreksi
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className={styles.mobileCardList}>
            {rows.map((r) => {
              const m = r.metrics;
              return (
                <div key={r.id} className={styles.mobileCard}>
                  <div className={styles.mobileCardHeader}>
                    <div className={styles.mobileCardTitleGroup}>
                      <h3 className={styles.mobileCardTitle}>
                        <span className={styles.monoText}>#{r.id.slice(0, 8)}</span> · {r.name}
                      </h3>
                      <div className={styles.mobileCardMeta}>
                        {new Date(r.paidAt || r.createdAt).toLocaleDateString('id-ID')} • {r.status}
                        {r.tiktokAccountName ? ` • ${r.tiktokAccountName}` : ''}
                      </div>
                    </div>
                    <span className={`${styles.pill} ${m.isSettled ? styles.pillSuccess : styles.pillWarning}`}>
                      {m.isSettled ? 'Cair ke Bank' : 'Di DOKU'}
                    </span>
                  </div>

                  <div className={styles.mobileCardGrid}>
                    <div className={styles.mobileMetricItem}>
                      <span className={styles.mobileMetricLabel}>Subtotal / Total</span>
                      <span className={styles.mobileMetricValue}>
                        {formatIDR(m.subtotal)} / {formatIDR(r.total)}
                      </span>
                    </div>
                    <div className={styles.mobileMetricItem}>
                      <span className={styles.mobileMetricLabel}>Net Kontribusi</span>
                      <span className={`${styles.mobileMetricValue} ${m.netOrderContribution < 0 ? styles.balanceNegative : styles.balancePositive}`}>
                        {formatIDR(m.netOrderContribution)}
                      </span>
                    </div>
                    <div className={styles.mobileMetricItem}>
                      <span className={styles.mobileMetricLabel}>Ongkir / Biteship</span>
                      <span className={styles.mobileMetricValue}>
                        {formatIDR(m.shippingBase)} / {formatIDR(m.actualShippingCost)}
                      </span>
                    </div>
                    <div className={styles.mobileMetricItem}>
                      <span className={styles.mobileMetricLabel}>Selisih Admin DOKU</span>
                      <span className={`${styles.mobileMetricValue} ${m.gatewayVariance < 0 ? styles.balanceNegative : styles.balancePositive}`}>
                        {formatSignedIDR(m.gatewayVariance)}
                      </span>
                    </div>
                    <div className={styles.mobileMetricItem}>
                      <span className={styles.mobileMetricLabel}>Channel</span>
                      <span className={styles.mobileMetricValue}>
                        {ORDER_SOURCE_LABELS[r.orderSource] || r.orderSource}
                      </span>
                    </div>
                    <div className={styles.mobileMetricItem}>
                      <span className={styles.mobileMetricLabel}>Biaya API Order</span>
                      <span className={styles.mobileMetricValue}>
                        {m.biteshipApiCost > 0 ? `-${formatIDR(m.biteshipApiCost)}` : formatIDR(0)}
                      </span>
                    </div>
                  </div>

                  {canReconcile && (
                    <div className={styles.mobileCardFooter}>
                      <span className={styles.mobileMetricLabel}>
                        Admin: {formatIDR(m.paymentFeeCollected)} vs {formatIDR(m.actualDokuFee)}
                      </span>
                      <button
                        type="button"
                        className={`${styles.btnSecondary} ${styles.btnSmall}`}
                        onClick={() => openEditModal(r)}
                      >
                        Koreksi Biaya
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {editingOrder && (
        <FinanceModal
          title={`Koreksi Biaya Order #${editingOrder.id.slice(0, 8)}`}
          onClose={() => !saving && setEditingOrder(null)}
          footer={
            <>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setEditingOrder(null)}
                disabled={saving}
              >
                Batal
              </button>
              <button
                type="submit"
                form="order-adjust-form"
                className={styles.btnPrimary}
                disabled={saving}
              >
                {saving ? 'Menyimpan...' : 'Simpan Koreksi'}
              </button>
            </>
          }
        >
          <form id="order-adjust-form" onSubmit={handleSaveAdjustment} className={styles.formGrid}>
            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <p className={styles.fieldHint}>
                Gunakan form ini jika potongan Biteship aktual (misal penyesuaian berat kurir) atau potongan DOKU aktual berbeda dari estimasi awal. Kosongkan untuk kembali ke nilai otomatis.
              </p>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="adj-ship">
                Ongkir Aktual Biteship (Rp)
              </label>
              <input
                id="adj-ship"
                type="number"
                min="0"
                className={styles.input}
                value={actualShipInput}
                onChange={(e) => setActualShipInput(e.target.value)}
                placeholder={String(editingOrder.metrics?.shippingBase || 0)}
              />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="adj-doku">
                Potongan Aktual DOKU (Rp)
              </label>
              <input
                id="adj-doku"
                type="number"
                min="0"
                className={styles.input}
                value={actualDokuInput}
                onChange={(e) => setActualDokuInput(e.target.value)}
                placeholder={String(editingOrder.metrics?.estimatedDokuFee || 0)}
              />
            </div>
          </form>
        </FinanceModal>
      )}
    </div>
  );
}
