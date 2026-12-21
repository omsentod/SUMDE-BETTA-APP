'use client';

import { useState, useEffect, useCallback } from 'react';
import { useToast } from '@/context/ToastContext';
import {
  FINANCE_ACCOUNT_TYPES,
  formatIDR,
  formatSignedIDR,
} from '@/lib/financeConstants';
import { FinanceModal } from './FinanceModalShell';
import FinanceSelect from './FinanceSelect';
import styles from './finance.module.css';

const ACCOUNT_CREATE_TYPES = [
  { value: 'BANK', label: 'Rekening Bank', sublabel: 'BCA, Mandiri, BRI, atau bank operasional' },
  { value: 'CASH', label: 'Kas Tunai', sublabel: 'Uang tunai harian & kas kecil farm' },
];

export default function FinanceAccountsTab({
  accounts,
  canManageAccounts,
  canReconcile,
  onGlobalRefresh,
}) {
  const { toast } = useToast();
  const [opnames, setOpnames] = useState([]);
  const [loadingOpnames, setLoadingOpnames] = useState(true);

  const [editAcc, setEditAcc] = useState(null);
  const [editName, setEditName] = useState('');
  const [editOpening, setEditOpening] = useState('0');
  const [editNotes, setEditNotes] = useState('');
  const [savingAcc, setSavingAcc] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState('BANK');
  const [newOpening, setNewOpening] = useState('0');
  const [newNotes, setNewNotes] = useState('');
  const [creatingAcc, setCreatingAcc] = useState(false);

  const [opnameAcc, setOpnameAcc] = useState(null);
  const [actualBal, setActualBal] = useState('');
  const [opnameNote, setOpnameNote] = useState('');
  const [autoAdjust, setAutoAdjust] = useState(true);
  const [savingOpname, setSavingOpname] = useState(false);

  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/finance/opname');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal memuat riwayat opname.');
        if (!cancelled) setOpnames(data.opnames || []);
      } catch (err) {
        if (!cancelled) toast.error(err.message);
      } finally {
        if (!cancelled) setLoadingOpnames(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadTick, toast]);

  const loadOpnames = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  const openEdit = (acc) => {
    setEditAcc(acc);
    setEditName(acc.name);
    setEditOpening(String(Math.round(acc.openingBalance || 0)));
    setEditNotes(acc.notes || '');
  };

  const handleSaveAcc = async (e) => {
    e.preventDefault();
    if (!editAcc) return;
    setSavingAcc(true);
    try {
      const res = await fetch(`/api/finance/accounts/${editAcc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName,
          openingBalance: Number(editOpening) || 0,
          notes: editNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal memperbarui akun.');
      toast.success('Rekening kas diperbarui.');
      setEditAcc(null);
      onGlobalRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingAcc(false);
    }
  };

  const handleCreateAcc = async (e) => {
    e.preventDefault();
    setCreatingAcc(true);
    try {
      const res = await fetch('/api/finance/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          accountType: newType,
          openingBalance: Number(newOpening) || 0,
          notes: newNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal membuat akun baru.');
      toast.success('Rekening kas baru ditambahkan.');
      setCreateOpen(false);
      setNewName('');
      setNewOpening('0');
      setNewNotes('');
      onGlobalRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCreatingAcc(false);
    }
  };

  const openOpname = (acc) => {
    setOpnameAcc(acc);
    setActualBal(String(acc.expectedBalance ?? 0));
    setOpnameNote('');
    setAutoAdjust(true);
  };

  const handleSaveOpname = async (e) => {
    e.preventDefault();
    if (!opnameAcc) return;
    setSavingOpname(true);
    try {
      const res = await fetch('/api/finance/opname', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: opnameAcc.id,
          actualBalance: Number(actualBal),
          notes: opnameNote,
          autoAdjust,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan opname.');
      toast.success(data.variance === 0 ? 'Opname dicatat; saldo sistem sudah sesuai.' : data.adjustmentEntry ? 'Saldo sistem disesuaikan mengikuti saldo real.' : 'Opname dicatat tanpa mengubah saldo sistem.');
      setOpnameAcc(null);
      loadOpnames();
      onGlobalRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingOpname(false);
    }
  };

  const parsedActualBal = Number(actualBal);
  const previewVariance =
    opnameAcc && Number.isFinite(parsedActualBal)
      ? Math.round(parsedActualBal) - Math.round(opnameAcc.expectedBalance || 0)
      : 0;

  return (
    <>
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>Daftar Rekening, Dompet & Kas ({accounts.length})</h2>
          {canManageAccounts && (
            <button type="button" className={styles.btnPrimary} onClick={() => setCreateOpen(true)}>
              + Tambah Rekening
            </button>
          )}
        </div>

        <div className={styles.desktopTableWrap}>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Nama Akun</th>
                  <th>Tipe</th>
                  <th className={styles.numCell}>Saldo Awal</th>
                  <th className={styles.numCell}>Saldo Sistem (Expected)</th>
                  <th className={styles.numCell}>Opname Terakhir</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => (
                  <tr key={acc.id}>
                    <td>
                      <strong>{acc.name}</strong>
                      {acc.notes && <span className={styles.subCellText}>{acc.notes}</span>}
                    </td>
                    <td>
                      <span className={`${styles.pill} ${styles.pillNeutral}`}>
                        {FINANCE_ACCOUNT_TYPES[acc.accountType] || acc.accountType}
                      </span>
                    </td>
                    <td className={styles.numCell}>{formatIDR(acc.openingBalance)}</td>
                    <td className={styles.numCell}>
                      <strong className={acc.expectedBalance < 0 ? styles.balanceNegative : ''}>
                        {formatIDR(acc.expectedBalance)}
                      </strong>
                    </td>
                    <td className={styles.numCell}>
                      {acc.latestOpname ? (
                        <>
                          {formatIDR(acc.latestOpname.actualBalance)}
                          <span
                            className={`${styles.subCellText} ${
                              acc.latestOpname.variance < 0
                                ? styles.balanceNegative
                                : acc.latestOpname.variance > 0
                                  ? styles.balancePositive
                                  : ''
                            }`}
                          >
                            Selisih: {formatSignedIDR(acc.latestOpname.variance)}
                          </span>
                        </>
                      ) : (
                        <span className={styles.subCellText}>Belum dicek</span>
                      )}
                    </td>
                    <td>
                      <div className={styles.btnGroupWrap}>
                        {canReconcile && (
                          <button
                            type="button"
                            className={`${styles.btnSecondary} ${styles.btnSmall}`}
                            onClick={() => openOpname(acc)}
                          >
                            Opname
                          </button>
                        )}
                        {canManageAccounts && (
                          <button
                            type="button"
                            className={`${styles.btnSecondary} ${styles.btnSmall}`}
                            onClick={() => openEdit(acc)}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className={styles.mobileCardList}>
          {accounts.map((acc) => (
            <div key={acc.id} className={styles.mobileCard}>
              <div className={styles.mobileCardHeader}>
                <div className={styles.mobileCardTitleGroup}>
                  <h3 className={styles.mobileCardTitle}>{acc.name}</h3>
                  {acc.notes && <div className={styles.mobileCardMeta}>{acc.notes}</div>}
                </div>
                <span className={`${styles.pill} ${styles.pillNeutral}`}>
                  {FINANCE_ACCOUNT_TYPES[acc.accountType] || acc.accountType}
                </span>
              </div>

              <div className={styles.mobileCardGrid}>
                <div className={styles.mobileMetricItem}>
                  <span className={styles.mobileMetricLabel}>Saldo Sistem</span>
                  <span className={`${styles.mobileMetricValue} ${acc.expectedBalance < 0 ? styles.balanceNegative : ''}`}>
                    {formatIDR(acc.expectedBalance)}
                  </span>
                </div>
                <div className={styles.mobileMetricItem}>
                  <span className={styles.mobileMetricLabel}>Saldo Awal</span>
                  <span className={styles.mobileMetricValue}>{formatIDR(acc.openingBalance)}</span>
                </div>
                <div className={styles.mobileMetricItem}>
                  <span className={styles.mobileMetricLabel}>Opname Terakhir</span>
                  <span className={styles.mobileMetricValue}>
                    {acc.latestOpname ? formatIDR(acc.latestOpname.actualBalance) : 'Belum dicek'}
                  </span>
                </div>
                {acc.latestOpname && (
                  <div className={styles.mobileMetricItem}>
                    <span className={styles.mobileMetricLabel}>Selisih Opname</span>
                    <span
                      className={`${styles.mobileMetricValue} ${
                        acc.latestOpname.variance < 0
                          ? styles.balanceNegative
                          : acc.latestOpname.variance > 0
                            ? styles.balancePositive
                            : ''
                      }`}
                    >
                      {formatSignedIDR(acc.latestOpname.variance)}
                    </span>
                  </div>
                )}
              </div>

              {(canReconcile || canManageAccounts) && (
                <div className={styles.mobileCardFooter}>
                  <div className={styles.btnGroupWrap}>
                    {canReconcile && (
                      <button
                        type="button"
                        className={`${styles.btnSecondary} ${styles.btnSmall}`}
                        onClick={() => openOpname(acc)}
                      >
                        Opname
                      </button>
                    )}
                    {canManageAccounts && (
                      <button
                        type="button"
                        className={`${styles.btnSecondary} ${styles.btnSmall}`}
                        onClick={() => openEdit(acc)}
                      >
                        Edit
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Riwayat Opname */}
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>Riwayat Rekonsiliasi / Opname Saldo Real</h2>
        </div>

        {loadingOpnames ? (
          <div className={styles.loadingNote}>Memuat riwayat opname...</div>
        ) : opnames.length === 0 ? (
          <div className={styles.emptyState}>
            <svg className={styles.emptyIcon} width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="2" y="5" width="20" height="14" rx="2" />
              <line x1="2" y1="10" x2="22" y2="10" />
            </svg>
            <p className={styles.emptyTitle}>Belum ada riwayat cek saldo</p>
            <p className={styles.emptyDesc}>
              Klik tombol Opname di tabel akun atas setelah membandingkan angka sistem dengan m-Banking atau dashboard Biteship/DOKU.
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
                      <th>Akun</th>
                      <th className={styles.numCell}>Hitungan Sistem</th>
                      <th className={styles.numCell}>Saldo Real</th>
                      <th className={styles.numCell}>Selisih</th>
                      <th>Catatan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {opnames.map((op) => (
                      <tr key={op.id}>
                        <td>
                          {new Date(op.checkedAt).toLocaleString('id-ID')}
                          <span className={styles.subCellText}>{op.checkedByName || '-'}</span>
                        </td>
                        <td><strong>{op.account?.name || '-'}</strong></td>
                        <td className={styles.numCell}>{formatIDR(op.expectedBalance)}</td>
                        <td className={styles.numCell}><strong>{formatIDR(op.actualBalance)}</strong></td>
                        <td
                          className={`${styles.numCell} ${
                            op.variance < 0
                              ? styles.balanceNegative
                              : op.variance > 0
                                ? styles.balancePositive
                                : ''
                          }`}
                        >
                          {formatSignedIDR(op.variance)}
                        </td>
                        <td className={styles.wrapCell}>{op.notes || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className={styles.mobileCardList}>
              {opnames.map((op) => (
                <div key={op.id} className={styles.mobileCard}>
                  <div className={styles.mobileCardHeader}>
                    <div className={styles.mobileCardTitleGroup}>
                      <h3 className={styles.mobileCardTitle}>{op.account?.name || '-'}</h3>
                      <div className={styles.mobileCardMeta}>
                        {new Date(op.checkedAt).toLocaleString('id-ID')} • {op.checkedByName || '-'}
                      </div>
                    </div>
                    <span
                      className={`${styles.pill} ${
                        op.variance < 0
                          ? styles.pillDanger
                          : op.variance > 0
                            ? styles.pillSuccess
                            : styles.pillNeutral
                      }`}
                    >
                      {formatSignedIDR(op.variance)}
                    </span>
                  </div>

                  <div className={styles.mobileCardGrid}>
                    <div className={styles.mobileMetricItem}>
                      <span className={styles.mobileMetricLabel}>Hitungan Sistem</span>
                      <span className={styles.mobileMetricValue}>{formatIDR(op.expectedBalance)}</span>
                    </div>
                    <div className={styles.mobileMetricItem}>
                      <span className={styles.mobileMetricLabel}>Saldo Real</span>
                      <span className={styles.mobileMetricValue}>{formatIDR(op.actualBalance)}</span>
                    </div>
                  </div>

                  {op.notes && (
                    <div className={styles.mobileCardFooter}>
                      <span className={styles.mobileCardMeta}>{op.notes}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {editAcc && (
        <FinanceModal
          title={`Edit Akun: ${editAcc.name}`}
          onClose={() => !savingAcc && setEditAcc(null)}
          footer={
            <>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setEditAcc(null)}
                disabled={savingAcc}
              >
                Batal
              </button>
              <button
                type="submit"
                form="edit-account-form"
                className={styles.btnPrimary}
                disabled={savingAcc}
              >
                {savingAcc ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </>
          }
        >
          <form id="edit-account-form" onSubmit={handleSaveAcc} className={styles.formGrid}>
            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="edit-acc-name">Nama Akun</label>
              <input
                id="edit-acc-name"
                type="text"
                className={styles.input}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="edit-acc-open">Saldo Awal (Rp)</label>
              <input
                id="edit-acc-open"
                type="number"
                className={styles.input}
                value={editOpening}
                onChange={(e) => setEditOpening(e.target.value)}
                required
              />
            </div>

            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <label className={styles.label} htmlFor="edit-acc-notes">Keterangan</label>
              <textarea
                id="edit-acc-notes"
                className={styles.textarea}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />
            </div>
          </form>
        </FinanceModal>
      )}

      {createOpen && (
        <FinanceModal
          title="Tambah Rekening / Kantong Kas Baru"
          onClose={() => !creatingAcc && setCreateOpen(false)}
          footer={
            <>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setCreateOpen(false)}
                disabled={creatingAcc}
              >
                Batal
              </button>
              <button
                type="submit"
                form="create-account-form"
                className={styles.btnPrimary}
                disabled={creatingAcc}
              >
                {creatingAcc ? 'Menyimpan...' : 'Buat Akun'}
              </button>
            </>
          }
        >
          <form id="create-account-form" onSubmit={handleCreateAcc} className={styles.formGrid}>
            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="new-acc-name">Nama Rekening / Kas</label>
              <input
                id="new-acc-name"
                type="text"
                className={styles.input}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contoh: Bank Mandiri Tabungan"
                required
              />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="new-acc-type">Tipe</label>
              <FinanceSelect
                id="new-acc-type"
                value={newType}
                onChange={setNewType}
                options={ACCOUNT_CREATE_TYPES}
                ariaLabel="Tipe Akun"
              />
            </div>

            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <label className={styles.label} htmlFor="new-acc-open">Saldo Awal Saat Ini (Rp)</label>
              <input
                id="new-acc-open"
                type="number"
                className={styles.input}
                value={newOpening}
                onChange={(e) => setNewOpening(e.target.value)}
              />
            </div>

            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <label className={styles.label} htmlFor="new-acc-notes">Catatan (opsional)</label>
              <textarea
                id="new-acc-notes"
                className={styles.textarea}
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
              />
            </div>
          </form>
        </FinanceModal>
      )}

      {opnameAcc && (
        <FinanceModal
          title={`Opname Saldo: ${opnameAcc.name}`}
          onClose={() => !savingOpname && setOpnameAcc(null)}
          footer={
            <>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setOpnameAcc(null)}
                disabled={savingOpname}
              >
                Batal
              </button>
              <button
                type="submit"
                form="opname-form"
                className={styles.btnPrimary}
                disabled={savingOpname}
              >
                {savingOpname ? 'Menyimpan...' : 'Simpan Opname'}
              </button>
            </>
          }
        >
          <form id="opname-form" onSubmit={handleSaveOpname} className={styles.formGrid}>
            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <div className={styles.calloutBox}>
                <span>Saldo Hitungan Sistem: <strong>{formatIDR(opnameAcc.expectedBalance)}</strong></span>
              </div>
            </div>

            <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
              <label className={styles.label} htmlFor="opname-actual">Saldo Real Sekarang (Rp)</label>
              <input
                id="opname-actual"
                type="number"
                className={styles.input}
                value={actualBal}
                onChange={(e) => setActualBal(e.target.value)}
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
              <label className={styles.label} htmlFor="opname-note">Catatan (opsional)</label>
              <textarea
                id="opname-note"
                className={styles.textarea}
                value={opnameNote}
                onChange={(e) => setOpnameNote(e.target.value)}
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
