'use client';

import { useState, useEffect, useCallback } from 'react';
import { useToast } from '@/context/ToastContext';
import {
  ENTRY_CATEGORIES,
  ENTRY_TYPES,
  FINANCE_ACCOUNT_TYPES,
  formatIDR,
  getCategoryLabel,
} from '@/lib/financeConstants';
import { FinanceConfirmDialog, FinanceModal } from './FinanceModalShell';
import FinanceSelect from './FinanceSelect';
import styles from './finance.module.css';

const TYPE_FILTER_OPTIONS = [
  { value: 'ALL', label: 'Semua Jenis Kas' },
  { value: 'EXPENSE', label: 'Pengeluaran', dotTone: 'danger' },
  { value: 'INCOME', label: 'Pemasukan Manual', dotTone: 'success' },
  { value: 'TRANSFER', label: 'Transfer Antar Akun', dotTone: 'info' },
  { value: 'ADJUSTMENT', label: 'Penyesuaian Opname', dotTone: 'neutral' },
];

const ENTRY_TYPE_FORM_OPTIONS = [
  { value: 'EXPENSE', label: 'Pengeluaran', dotTone: 'danger' },
  { value: 'INCOME', label: 'Pemasukan Manual', dotTone: 'success' },
  { value: 'TRANSFER', label: 'Transfer Antar Akun', dotTone: 'info' },
];

export default function FinanceExpensesTab({
  fromIso,
  toIso,
  accounts,
  canRecordExpense,
  onGlobalRefresh,
}) {
  const { toast } = useToast();
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadedKey, setLoadedKey] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [accountFilter, setAccountFilter] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [entryType, setEntryType] = useState('EXPENSE');
  const [category, setCategory] = useState('API_INFRA');
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [description, setDescription] = useState('');
  const [occurredDate, setOccurredDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [isRecurring, setIsRecurring] = useState(false);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [reloadTick, setReloadTick] = useState(0);

  const currentKey = `${fromIso}|${toIso}|${typeFilter}|${accountFilter}|${reloadTick}`;
  const isUpdating = !loading && loadedKey !== currentKey;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const qs = new URLSearchParams({
          from: fromIso,
          to: toIso,
          entryType: typeFilter,
          ...(accountFilter ? { accountId: accountFilter } : {}),
        });
        const res = await fetch(`/api/finance/entries?${qs.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal memuat catatan kas.');
        if (!cancelled) {
          setEntries(data.entries || []);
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
  }, [fromIso, toIso, typeFilter, accountFilter, reloadTick, currentKey, toast]);

  const loadEntries = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  const openCreate = (presetType = 'EXPENSE') => {
    const cats = ENTRY_CATEGORIES[presetType] || ENTRY_CATEGORIES.EXPENSE;
    setEntryType(presetType);
    setCategory(cats[0]?.key || 'OTHER_EXPENSE');
    const bankAcc = accounts.find((a) => a.accountType === 'BANK') || accounts[0];
    const secondAcc = accounts.find((a) => a.id !== bankAcc?.id) || accounts[0];
    setAccountId(bankAcc?.id || '');
    setToAccountId(secondAcc?.id || '');
    setAmount('');
    setTitle('');
    setReferenceCode('');
    setDescription('');
    setOccurredDate(new Date().toISOString().slice(0, 10));
    setIsRecurring(false);
    setCreateOpen(true);
  };

  const handleTypeChange = (nextType) => {
    setEntryType(nextType);
    const cats = ENTRY_CATEGORIES[nextType] || [];
    setCategory(cats[0]?.key || '');
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/finance/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entryType,
          category,
          amount: Number(amount),
          accountId,
          toAccountId: entryType === 'TRANSFER' ? toAccountId : null,
          title,
          referenceCode,
          description,
          isRecurring,
          occurredAt: new Date(`${occurredDate}T12:00:00`).toISOString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan catatan kas.');
      toast.success('Catatan kas berhasil disimpan.');
      setCreateOpen(false);
      loadEntries();
      onGlobalRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/finance/entries/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus catatan kas.');
      toast.success('Catatan kas dihapus.');
      setDeleteTarget(null);
      loadEntries();
      onGlobalRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const activeCategoryOptions = ENTRY_CATEGORIES[entryType] || [];
  const accountFilterOptions = [
    { value: '', label: 'Semua Akun Kas' },
    ...accounts.map((a) => ({
      value: a.id,
      label: a.name,
      sublabel: FINANCE_ACCOUNT_TYPES[a.accountType] || a.accountType,
    })),
  ];
  const accountFormOptions = accounts.map((a) => ({
    value: a.id,
    label: a.name,
    sublabel: FINANCE_ACCOUNT_TYPES[a.accountType] || a.accountType,
  }));

  return (
    <div className={`${styles.card} ${isUpdating ? styles.cardUpdating : ''}`}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarGroup}>
          <FinanceSelect
            value={typeFilter}
            onChange={setTypeFilter}
            options={TYPE_FILTER_OPTIONS}
            fullWidth={false}
            isActive={typeFilter !== 'ALL'}
            ariaLabel="Filter jenis transaksi kas"
          />

          <FinanceSelect
            value={accountFilter}
            onChange={setAccountFilter}
            options={accountFilterOptions}
            fullWidth={false}
            isActive={accountFilter !== ''}
            ariaLabel="Filter rekening kas"
          />
        </div>

        {canRecordExpense && (
          <div className={styles.btnGroupWrap}>
            <button type="button" className={styles.btnSecondary} onClick={() => openCreate('TRANSFER')}>
              + Transfer Kas
            </button>
            <button type="button" className={styles.btnPrimary} onClick={() => openCreate('EXPENSE')}>
              + Catat Pengeluaran
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className={styles.loadingNote}>Memuat catatan kas...</div>
      ) : entries.length === 0 ? (
        <div className={styles.emptyState}>
          <svg className={styles.emptyIcon} width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="17 1 21 5 17 9" />
            <path d="M3 11V9a4 4 0 0 1 4-4h14" />
            <polyline points="7 23 3 19 7 15" />
            <path d="M21 13v2a4 4 0 0 1-4 4H3" />
          </svg>
          <p className={styles.emptyTitle}>
            {typeFilter !== 'ALL'
              ? `Belum ada catatan ${ENTRY_TYPES[typeFilter] || typeFilter} pada periode ini`
              : 'Belum ada catatan pengeluaran atau mutasi kas'}
          </p>
          <p className={styles.emptyDesc}>
            Catat biaya bulanan server, pembelian pakan, packing, atau top-up deposit agar saldo rekening selalu sinkron.
          </p>
        </div>
      ) : (
        <>
          <div className={styles.desktopTableWrap}>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th>Jenis & Kategori</th>
                    <th>Keterangan</th>
                    <th>Aliran Akun</th>
                    <th className={styles.numCell}>Nominal</th>
                    {canRecordExpense && <th>Aksi</th>}
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => {
                    const isNeg =
                      entry.entryType === 'EXPENSE' ||
                      (entry.entryType === 'ADJUSTMENT' && entry.category === 'ADJUSTMENT_SUB');
                    const isTransfer = entry.entryType === 'TRANSFER';
                    return (
                      <tr key={entry.id}>
                        <td>
                          {new Date(entry.occurredAt).toLocaleDateString('id-ID')}
                          {entry.isRecurring && (
                            <span className={styles.subCellText}>Rutin Bulanan</span>
                          )}
                        </td>
                        <td>
                          <span
                            className={`${styles.pill} ${
                              isNeg
                                ? styles.pillDanger
                                : isTransfer
                                  ? styles.pillInfo
                                  : styles.pillSuccess
                            }`}
                          >
                            {ENTRY_TYPES[entry.entryType] || entry.entryType}
                          </span>
                          <span className={styles.subCellText}>{getCategoryLabel(entry.category)}</span>
                        </td>
                        <td>
                          <strong>{entry.title}</strong>
                          {(entry.description || entry.referenceCode) && (
                            <span className={styles.subCellText}>
                              {entry.referenceCode ? `Ref: ${entry.referenceCode}` : ''}
                              {entry.referenceCode && entry.description ? ' • ' : ''}
                              {entry.description || ''}
                            </span>
                          )}
                        </td>
                        <td>
                          {entry.account?.name || '-'}
                          {entry.toAccount && (
                            <span className={styles.subCellText}>Ke: {entry.toAccount.name}</span>
                          )}
                        </td>
                        <td
                          className={`${styles.numCell} ${
                            isNeg
                              ? styles.balanceNegative
                              : isTransfer
                                ? ''
                                : styles.balancePositive
                          }`}
                        >
                          <strong>
                            {isNeg ? '-' : isTransfer ? '' : '+'}
                            {formatIDR(entry.amount)}
                          </strong>
                        </td>
                        {canRecordExpense && (
                          <td>
                            <button
                              type="button"
                              className={`${styles.btnIconOnly} ${styles.btnIconDanger}`}
                              onClick={() => setDeleteTarget(entry)}
                              aria-label={`Hapus ${entry.title}`}
                            >
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <polyline points="3 6 5 6 21 6" />
                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                              </svg>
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
            {entries.map((entry) => {
              const isNeg =
                entry.entryType === 'EXPENSE' ||
                (entry.entryType === 'ADJUSTMENT' && entry.category === 'ADJUSTMENT_SUB');
              const isTransfer = entry.entryType === 'TRANSFER';
              return (
                <div key={entry.id} className={styles.mobileCard}>
                  <div className={styles.mobileCardHeader}>
                    <div className={styles.mobileCardTitleGroup}>
                      <h3 className={styles.mobileCardTitle}>{entry.title}</h3>
                      <div className={styles.mobileCardMeta}>
                        {new Date(entry.occurredAt).toLocaleDateString('id-ID')} • {getCategoryLabel(entry.category)}
                        {entry.isRecurring ? ' • Rutin Bulanan' : ''}
                      </div>
                    </div>
                    <span
                      className={`${styles.pill} ${
                        isNeg
                          ? styles.pillDanger
                          : isTransfer
                            ? styles.pillInfo
                            : styles.pillSuccess
                      }`}
                    >
                      {ENTRY_TYPES[entry.entryType] || entry.entryType}
                    </span>
                  </div>

                  {(entry.description || entry.referenceCode) && (
                    <div className={styles.mobileCardMeta}>
                      {entry.referenceCode ? `Ref: ${entry.referenceCode}` : ''}
                      {entry.referenceCode && entry.description ? ' • ' : ''}
                      {entry.description || ''}
                    </div>
                  )}

                  <div className={styles.mobileCardFooter}>
                    <div className={styles.mobileMetricItem}>
                      <span className={styles.mobileMetricLabel}>
                        {entry.account?.name || '-'}
                        {entry.toAccount ? ` → ${entry.toAccount.name}` : ''}
                      </span>
                      <span
                        className={`${styles.mobileMetricValue} ${
                          isNeg
                            ? styles.balanceNegative
                            : isTransfer
                              ? ''
                              : styles.balancePositive
                        }`}
                      >
                        {isNeg ? '-' : isTransfer ? '' : '+'}
                        {formatIDR(entry.amount)}
                      </span>
                    </div>

                    {canRecordExpense && (
                      <button
                        type="button"
                        className={`${styles.btnSecondary} ${styles.btnSmall}`}
                        onClick={() => setDeleteTarget(entry)}
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {createOpen && (
        <FinanceModal
          title="Catat Transaksi Kas"
          onClose={() => !saving && setCreateOpen(false)}
          footer={
            <>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setCreateOpen(false)}
                disabled={saving}
              >
                Batal
              </button>
              <button
                type="submit"
                form="finance-entry-form"
                className={styles.btnPrimary}
                disabled={saving}
              >
                {saving ? 'Menyimpan...' : 'Simpan Catatan'}
              </button>
            </>
          }
        >
          <form id="finance-entry-form" onSubmit={handleCreateSubmit} className={styles.formGrid}>
            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="entry-type">Jenis Transaksi</label>
              <FinanceSelect
                id="entry-type"
                value={entryType}
                onChange={handleTypeChange}
                options={ENTRY_TYPE_FORM_OPTIONS}
                ariaLabel="Jenis Transaksi"
              />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="entry-category">Kategori</label>
              <FinanceSelect
                id="entry-category"
                value={category}
                onChange={setCategory}
                options={activeCategoryOptions.map((c) => ({
                  value: c.key,
                  label: c.label,
                }))}
                ariaLabel="Kategori"
                searchPlaceholder="Cari kategori..."
              />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="entry-account">
                {entryType === 'TRANSFER' ? 'Dari Akun Asal' : 'Akun Kas / Rekening'}
              </label>
              <FinanceSelect
                id="entry-account"
                value={accountId}
                onChange={setAccountId}
                options={accountFormOptions}
                ariaLabel={entryType === 'TRANSFER' ? 'Dari Akun Asal' : 'Akun Kas / Rekening'}
              />
            </div>

            {entryType === 'TRANSFER' ? (
              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="entry-to-account">Ke Akun Tujuan</label>
                <FinanceSelect
                  id="entry-to-account"
                  value={toAccountId}
                  onChange={setToAccountId}
                  options={accountFormOptions}
                  ariaLabel="Ke Akun Tujuan"
                />
              </div>
            ) : (
              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="entry-date">Tanggal</label>
                <input
                  id="entry-date"
                  type="date"
                  className={styles.input}
                  value={occurredDate}
                  onChange={(e) => setOccurredDate(e.target.value)}
                  required
                />
              </div>
            )}

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="entry-amount">Nominal (Rp)</label>
              <input
                id="entry-amount"
                type="number"
                min="1"
                className={styles.input}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Contoh: 150000"
                required
              />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="entry-ref">No Referensi / Nota (opsional)</label>
              <input
                id="entry-ref"
                type="text"
                className={styles.input}
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                placeholder="Invoice Hostinger / Struk"
              />
            </div>

            {entryType === 'TRANSFER' && (
              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="entry-transfer-date">Tanggal Transfer</label>
                <input
                  id="entry-transfer-date"
                  type="date"
                  className={styles.input}
                  value={occurredDate}
                  onChange={(e) => setOccurredDate(e.target.value)}
                  required
                />
              </div>
            )}

            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <label className={styles.label} htmlFor="entry-title">Judul / Keterangan Singkat</label>
              <input
                id="entry-title"
                type="text"
                className={styles.input}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Perpanjangan Hosting Hostinger Desember"
                required
              />
            </div>

            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <label className={styles.label} htmlFor="entry-desc">Catatan Tambahan (opsional)</label>
              <textarea
                id="entry-desc"
                className={styles.textarea}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {entryType === 'EXPENSE' && (
              <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={(e) => setIsRecurring(e.target.checked)}
                  />
                  <span>Tandai sebagai biaya rutin bulanan (server, langganan API, gaji)</span>
                </label>
              </div>
            )}
          </form>
        </FinanceModal>
      )}

      {deleteTarget && (
        <FinanceConfirmDialog
          title="Hapus catatan kas ini?"
          message={`Catatan "${deleteTarget.title}" senilai ${formatIDR(deleteTarget.amount)} akan dihapus dari pembukuan.`}
          busy={deleting}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
