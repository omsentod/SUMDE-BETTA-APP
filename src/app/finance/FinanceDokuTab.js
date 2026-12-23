'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useToast } from '@/context/ToastContext';
import { FINANCE_ACCOUNT_TYPES, formatIDR, formatSignedIDR } from '@/lib/financeConstants';
import { FinanceModal } from './FinanceModalShell';
import FinanceSelect from './FinanceSelect';
import styles from './finance.module.css';

export default function FinanceDokuTab({ canReconcile, onGlobalRefresh }) {
  const { toast } = useToast();
  const [unsettledOrders, setUnsettledOrders] = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [targetAccounts, setTargetAccounts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedIds, setSelectedIds] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [targetAccountId, setTargetAccountId] = useState('');
  const [actualFeeInput, setActualFeeInput] = useState('0');
  const [payoutFeeInput, setPayoutFeeInput] = useState('0');
  const [settledDate, setSettledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/finance/settlements');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal memuat data settlement DOKU.');
        if (cancelled) return;
        setUnsettledOrders(data.unsettledOrders || []);
        setSettlements(data.settlements || []);
        const accs = data.targetAccounts || [];
        setTargetAccounts(accs);
        if (accs.length > 0) {
          setTargetAccountId((prev) => prev || accs[0].id);
        }
        setSelectedIds([]);
      } catch (err) {
        if (!cancelled) toast.error(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadTick, toast]);

  const loadData = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedOrders = useMemo(
    () => unsettledOrders.filter((o) => selectedSet.has(o.id)),
    [unsettledOrders, selectedSet]
  );

  const selectionSummary = useMemo(() => {
    const gross = selectedOrders.reduce((s, o) => s + Math.round(o.total || 0), 0);
    const estFee = selectedOrders.reduce((s, o) => s + Math.round(o.estimatedDokuFee || 0), 0);
    const custFee = selectedOrders.reduce((s, o) => s + Math.round(o.paymentFee || 0), 0);
    return { gross, estFee, custFee };
  }, [selectedOrders]);

  const toggleAll = () => {
    if (selectedIds.length === unsettledOrders.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(unsettledOrders.map((o) => o.id));
    }
  };

  const toggleOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const openSettleModal = () => {
    setActualFeeInput(String(selectionSummary.estFee));
    setPayoutFeeInput('0');
    setNotes('');
    setModalOpen(true);
  };

  const handleSettleSubmit = async (e) => {
    e.preventDefault();
    if (!targetAccountId) {
      toast.error('Pilih rekening tujuan pencairan terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/finance/settlements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderIds: selectedIds,
          targetAccountId,
          actualGatewayFee: Number(actualFeeInput) || 0,
          payoutTransferFee: Number(payoutFeeInput) || 0,
          settledAt: new Date(`${settledDate}T12:00:00`).toISOString(),
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mencatat settlement.');
      toast.success(`Batch pencairan ${data.settlement.batchCode} berhasil dicatat.`);
      setModalOpen(false);
      loadData();
      onGlobalRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const actualFeeNum = Math.max(0, Math.round(Number(actualFeeInput) || 0));
  const payoutFeeNum = Math.max(0, Math.round(Number(payoutFeeInput) || 0));
  const netToBankPreview = selectionSummary.gross - actualFeeNum - payoutFeeNum;
  const variancePreview = selectionSummary.custFee - actualFeeNum - payoutFeeNum;

  return (
    <>
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>Dana Mengendap di DOKU ({unsettledOrders.length} Order)</h2>
            <p className={styles.cardSubtitle}>
              Order lunas tercatat otomatis dan fee di bawah adalah estimasi dari tarif DOKU. Setelah payout masuk ke rekening, pilih order terkait untuk mencatat penerimaannya.
            </p>
          </div>
          {canReconcile && unsettledOrders.length > 0 && (
            <button
              type="button"
              className={`${styles.btnSecondary} ${styles.btnSmall}`}
              onClick={toggleAll}
            >
              {selectedIds.length === unsettledOrders.length ? 'Batal Pilih Semua' : 'Pilih Semua'}
            </button>
          )}
        </div>

        {canReconcile && selectedIds.length > 0 && (
          <div className={styles.stickySelectionBar}>
            <span className={styles.stickySelectionMeta}>
              {selectedIds.length} order dipilih · Bruto {formatIDR(selectionSummary.gross)}
            </span>
            <button type="button" className={styles.btnPrimary} onClick={openSettleModal}>
              Catat Dana Masuk
            </button>
          </div>
        )}

        {loading ? (
          <div className={styles.loadingNote}>Memuat order lunas DOKU...</div>
        ) : unsettledOrders.length === 0 ? (
          <div className={styles.emptyState}>
            <svg className={styles.emptyIcon} width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            <p className={styles.emptyTitle}>Semua order lunas sudah dicairkan</p>
            <p className={styles.emptyDesc}>
              Tidak ada order lunas yang menunggu rekonsiliasi.
            </p>
          </div>
        ) : (
          <>
            <div className={styles.desktopTableWrap}>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th className={styles.topupCheckboxCell}>
                        <input
                          type="checkbox"
                          checked={selectedIds.length === unsettledOrders.length && unsettledOrders.length > 0}
                          onChange={toggleAll}
                          aria-label="Pilih semua order belum cair"
                        />
                      </th>
                      <th>Order</th>
                      <th>Metode</th>
                      <th className={styles.numCell}>Bruto Masuk DOKU</th>
                      <th className={styles.numCell}>Admin Pembeli</th>
                      <th className={styles.numCell}>Est. Potongan DOKU</th>
                      <th className={styles.numCell}>Est. Cair ke Bank</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unsettledOrders.map((o) => (
                      <tr key={o.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedSet.has(o.id)}
                            onChange={() => toggleOne(o.id)}
                            aria-label={`Pilih order ${o.id.slice(0, 8)}`}
                          />
                        </td>
                        <td>
                          <span className={styles.monoText}>#{o.id.slice(0, 8)}</span>
                          <span className={styles.subCellText}>
                            {o.name} • {new Date(o.paidAt || o.createdAt).toLocaleDateString('id-ID')}
                          </span>
                        </td>
                        <td>
                          <span className={`${styles.pill} ${styles.pillInfo}`}>
                            {o.paymentMethod || 'QRIS'}
                          </span>
                        </td>
                        <td className={styles.numCell}>
                          <strong>{formatIDR(o.total)}</strong>
                          <span className={styles.subCellText}>
                            Produk {formatIDR(o.subtotal)} + Ongkir {formatIDR(o.shippingFee)}
                          </span>
                        </td>
                        <td className={styles.numCell}>{formatIDR(o.paymentFee)}</td>
                        <td className={`${styles.numCell} ${styles.balanceNegative}`}>
                          -{formatIDR(o.estimatedDokuFee)}
                        </td>
                        <td className={`${styles.numCell} ${styles.balancePositive}`}>
                          <strong>{formatIDR(o.estimatedNetPayout)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className={styles.mobileCardList}>
              {unsettledOrders.map((o) => {
                const isChecked = selectedSet.has(o.id);
                return (
                  <div
                    key={o.id}
                    className={`${styles.mobileCheckboxCard} ${isChecked ? styles.mobileCheckboxCardActive : ''}`}
                  >
                    <label className={styles.mobileCheckboxLabel}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleOne(o.id)}
                        aria-label={`Pilih order ${o.id.slice(0, 8)}`}
                      />
                      <div className={styles.mobileCardTitleGroup}>
                        <div className={styles.mobileCardHeader}>
                          <span className={styles.mobileCardTitle}>
                            <span className={styles.monoText}>#{o.id.slice(0, 8)}</span> · {o.name}
                          </span>
                          <span className={`${styles.pill} ${styles.pillInfo}`}>
                            {o.paymentMethod || 'QRIS'}
                          </span>
                        </div>
                        <div className={styles.mobileCardMeta}>
                          {new Date(o.paidAt || o.createdAt).toLocaleDateString('id-ID')} • Produk {formatIDR(o.subtotal)} + Ongkir {formatIDR(o.shippingFee)}
                        </div>
                      </div>
                    </label>

                    <div className={styles.mobileCardGrid}>
                      <div className={styles.mobileMetricItem}>
                        <span className={styles.mobileMetricLabel}>Bruto Masuk DOKU</span>
                        <span className={styles.mobileMetricValue}>{formatIDR(o.total)}</span>
                      </div>
                      <div className={styles.mobileMetricItem}>
                        <span className={styles.mobileMetricLabel}>Est. Cair ke Bank</span>
                        <span className={`${styles.mobileMetricValue} ${styles.balancePositive}`}>
                          {formatIDR(o.estimatedNetPayout)}
                        </span>
                      </div>
                      <div className={styles.mobileMetricItem}>
                        <span className={styles.mobileMetricLabel}>Admin Pembeli</span>
                        <span className={styles.mobileMetricValue}>{formatIDR(o.paymentFee)}</span>
                      </div>
                      <div className={styles.mobileMetricItem}>
                        <span className={styles.mobileMetricLabel}>Est. Potongan DOKU</span>
                        <span className={`${styles.mobileMetricValue} ${styles.balanceNegative}`}>
                          -{formatIDR(o.estimatedDokuFee)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Riwayat internal pencatatan payout dan koreksi biaya aktual */}
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>Riwayat Pencatatan Dana Masuk DOKU</h2>
            <p className={styles.cardSubtitle}>Riwayat payout bank yang sudah dicatat dan koreksi biaya aktual, bila ada.</p>
          </div>
        </div>

        {settlements.length === 0 ? (
          <div className={styles.emptyState}>
            <svg className={styles.emptyIcon} width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="3" y1="22" x2="21" y2="22" />
              <line x1="6" y1="18" x2="6" y2="11" />
              <line x1="14" y1="18" x2="14" y2="11" />
              <polygon points="12 2 20 7 4 7" />
            </svg>
            <p className={styles.emptyTitle}>Belum ada pencatatan dana masuk</p>
            <p className={styles.emptyDesc}>
              Setelah dana payout masuk ke rekening, pilih order lunas di atas untuk mencatat penerimaannya.
            </p>
          </div>
        ) : (
          <>
            <div className={styles.desktopTableWrap}>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Batch & Tanggal</th>
                      <th>Rekening Tujuan</th>
                      <th className={styles.numCell}>Jml Order</th>
                      <th className={styles.numCell}>Bruto</th>
                      <th className={styles.numCell}>Potongan DOKU + Payout</th>
                      <th className={styles.numCell}>Net Masuk Bank</th>
                      <th className={styles.numCell}>Selisih Admin</th>
                    </tr>
                  </thead>
                  <tbody>
                    {settlements.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <strong className={styles.monoText}>{s.batchCode}</strong>
                          <span className={styles.subCellText}>
                            {new Date(s.settledAt).toLocaleDateString('id-ID')} • {s.createdByName || '-'}
                          </span>
                        </td>
                        <td>{s.targetAccount?.name || '-'}</td>
                        <td className={styles.numCell}>{s.orderCount}</td>
                        <td className={styles.numCell}>{formatIDR(s.grossAmount)}</td>
                        <td className={`${styles.numCell} ${styles.balanceNegative}`}>
                          -{formatIDR((s.actualGatewayFee || 0) + (s.payoutTransferFee || 0))}
                        </td>
                        <td className={`${styles.numCell} ${styles.balancePositive}`}>
                          <strong>{formatIDR(s.netSettledAmount)}</strong>
                        </td>
                        <td className={`${styles.numCell} ${s.feeVariance < 0 ? styles.balanceNegative : styles.balancePositive}`}>
                          {formatSignedIDR(s.feeVariance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className={styles.mobileCardList}>
              {settlements.map((s) => (
                <div key={s.id} className={styles.mobileCard}>
                  <div className={styles.mobileCardHeader}>
                    <div className={styles.mobileCardTitleGroup}>
                      <h3 className={styles.mobileCardTitle}>
                        <span className={styles.monoText}>{s.batchCode}</span>
                      </h3>
                      <div className={styles.mobileCardMeta}>
                        {new Date(s.settledAt).toLocaleDateString('id-ID')} • {s.targetAccount?.name || '-'} • {s.createdByName || '-'}
                      </div>
                    </div>
                    <span className={`${styles.pill} ${styles.pillNeutral}`}>{s.orderCount} order</span>
                  </div>

                  <div className={styles.mobileCardGrid}>
                    <div className={styles.mobileMetricItem}>
                      <span className={styles.mobileMetricLabel}>Net Masuk Bank</span>
                      <span className={`${styles.mobileMetricValue} ${styles.balancePositive}`}>
                        {formatIDR(s.netSettledAmount)}
                      </span>
                    </div>
                    <div className={styles.mobileMetricItem}>
                      <span className={styles.mobileMetricLabel}>Bruto</span>
                      <span className={styles.mobileMetricValue}>{formatIDR(s.grossAmount)}</span>
                    </div>
                    <div className={styles.mobileMetricItem}>
                      <span className={styles.mobileMetricLabel}>Potongan + Payout</span>
                      <span className={`${styles.mobileMetricValue} ${styles.balanceNegative}`}>
                        -{formatIDR((s.actualGatewayFee || 0) + (s.payoutTransferFee || 0))}
                      </span>
                    </div>
                    <div className={styles.mobileMetricItem}>
                      <span className={styles.mobileMetricLabel}>Selisih Admin</span>
                      <span className={`${styles.mobileMetricValue} ${s.feeVariance < 0 ? styles.balanceNegative : styles.balancePositive}`}>
                        {formatSignedIDR(s.feeVariance)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {modalOpen && (
        <FinanceModal
          title="Catat Dana DOKU Masuk ke Bank"
          onClose={() => !submitting && setModalOpen(false)}
          footer={
            <>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setModalOpen(false)}
                disabled={submitting}
              >
                Batal
              </button>
              <button
                type="submit"
                form="doku-settle-form"
                className={styles.btnPrimary}
                disabled={submitting}
              >
                {submitting ? 'Menyimpan...' : 'Simpan Pencatatan'}
              </button>
            </>
          }
        >
          <form id="doku-settle-form" onSubmit={handleSettleSubmit} className={styles.formGrid}>
            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <div className={styles.calloutBox}>
                <span>{selectedIds.length} order dipilih • Bruto: <strong>{formatIDR(selectionSummary.gross)}</strong></span>
                <span className={styles.fieldHint}>
                  Admin dikutip dari pembeli: {formatIDR(selectionSummary.custFee)} | Estimasi potongan DOKU: {formatIDR(selectionSummary.estFee)}
                </span>
              </div>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="settle-acc">Rekening Tujuan</label>
              <FinanceSelect
                id="settle-acc"
                value={targetAccountId}
                onChange={setTargetAccountId}
                options={targetAccounts.map((acc) => ({
                  value: acc.id,
                  label: acc.name,
                  sublabel: FINANCE_ACCOUNT_TYPES[acc.accountType] || acc.accountType,
                }))}
                ariaLabel="Rekening Tujuan"
              />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="settle-date">Tanggal Masuk Bank</label>
              <input
                id="settle-date"
                type="date"
                className={styles.input}
                value={settledDate}
                onChange={(e) => setSettledDate(e.target.value)}
                required
              />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="settle-fee">
                Total Potongan Aktual DOKU (Rp)
              </label>
              <input
                id="settle-fee"
                type="number"
                min="0"
                className={styles.input}
                value={actualFeeInput}
                onChange={(e) => setActualFeeInput(e.target.value)}
                required
              />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="settle-payout">
                Biaya Transfer Payout (opsional)
              </label>
              <input
                id="settle-payout"
                type="number"
                min="0"
                className={styles.input}
                value={payoutFeeInput}
                onChange={(e) => setPayoutFeeInput(e.target.value)}
              />
            </div>

            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <div className={styles.calloutBox}>
                <span>
                  Net Masuk ke Bank: <strong>{formatIDR(netToBankPreview)}</strong>
                </span>
                <span className={styles.fieldHint}>
                  Selisih Admin vs Tagihan Pembeli:{' '}
                  <strong className={variancePreview < 0 ? styles.balanceNegative : styles.balancePositive}>
                    {formatSignedIDR(variancePreview)}
                  </strong>
                </span>
              </div>
            </div>

            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <label className={styles.label} htmlFor="settle-notes">Catatan Mutasi (opsional)</label>
              <input
                id="settle-notes"
                type="text"
                className={styles.input}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Referensi payout atau mutasi bank (opsional)"
              />
            </div>
          </form>
        </FinanceModal>
      )}
    </>
  );
}
