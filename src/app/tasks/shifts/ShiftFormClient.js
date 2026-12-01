'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canUser } from '@/lib/permission-utils';
import SubPageShell from '../SubPageShell';
import styles from '../subpage.module.css';

const SHIFT_COLOR_OPTIONS = [
  { hex: '#EA580C', label: 'Oranye', swatchClass: styles.swatchOrange },
  { hex: '#2563EB', label: 'Biru', swatchClass: styles.swatchBlue },
  { hex: '#059669', label: 'Hijau', swatchClass: styles.swatchGreen },
  { hex: '#7C3AED', label: 'Ungu', swatchClass: styles.swatchPurple },
  { hex: '#E11D48', label: 'Rose', swatchClass: styles.swatchRose },
];

function InnerShiftForm({ mode, shiftId, initialShift, canDelete, backHref }) {
  const router = useRouter();
  const { toast } = useToast();

  const [name, setName] = useState(() => initialShift?.name || '');
  const [subtitle, setSubtitle] = useState(() => initialShift?.subtitle || '');
  const [startTime, setStartTime] = useState(() => initialShift?.startTime || '08:00');
  const [endTime, setEndTime] = useState(() => initialShift?.endTime || '12:00');
  const [color, setColor] = useState(() => initialShift?.color || '#EA580C');
  const [orderIndex, setOrderIndex] = useState(() => String(initialShift?.orderIndex ?? 1));
  const [isBusy, setIsBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrMsg('Nama variabel shift wajib diisi.');
      return;
    }
    setIsBusy(true);
    setErrMsg('');
    try {
      const url = mode === 'edit' ? `/api/shifts/${shiftId}` : '/api/shifts';
      const method = mode === 'edit' ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          subtitle: subtitle.trim() || null,
          startTime,
          endTime,
          color,
          orderIndex: Number.parseInt(orderIndex, 10) || 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal menyimpan shift.');
        return;
      }
      toast.success(mode === 'edit' ? 'Variabel shift diperbarui.' : 'Variabel shift ditambahkan.');
      router.push(backHref);
      router.refresh();
    } catch {
      setErrMsg('Koneksi ke server bermasalah.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!shiftId) return;
    setIsBusy(true);
    try {
      const res = await fetch(`/api/shifts/${shiftId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal menghapus shift.');
        setConfirmDelete(false);
        return;
      }
      toast.success('Variabel shift dihapus.');
      router.push(backHref);
      router.refresh();
    } catch {
      setErrMsg('Koneksi ke server bermasalah.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <form className={styles.surfaceCard} onSubmit={handleSubmit}>
      <div className={styles.formField}>
        <label className={styles.fieldLabel}>Nama Variabel Shift *</label>
        <input
          type="text"
          className={styles.textInput}
          placeholder="Contoh: Shift Pagi / Shift Sore"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>

      <div className={styles.formField}>
        <label className={styles.fieldLabel}>Fokus Divisi / Subjudul</label>
        <input
          type="text"
          className={styles.textInput}
          placeholder="Contoh: Breeder & Kebersihan Kolam"
          value={subtitle}
          onChange={(e) => setSubtitle(e.target.value)}
        />
      </div>

      <div className={styles.formGrid2}>
        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Jam Mulai</label>
          <input
            type="time"
            className={styles.textInput}
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            required
          />
        </div>
        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Jam Berakhir</label>
          <input
            type="time"
            className={styles.textInput}
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            required
          />
        </div>
      </div>

      <div className={styles.formGrid2}>
        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Warna Penanda</label>
          <div className={styles.colorSwatches}>
            {SHIFT_COLOR_OPTIONS.map((opt) => (
              <button
                key={opt.hex}
                type="button"
                className={`${styles.colorSwatchBtn} ${opt.swatchClass} ${
                  color === opt.hex ? styles.colorSwatchBtnActive : ''
                }`}
                onClick={() => setColor(opt.hex)}
                aria-label={opt.label}
                title={opt.label}
              />
            ))}
          </div>
        </div>

        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Urutan Tampilan</label>
          <input
            type="number"
            min="0"
            className={styles.textInput}
            value={orderIndex}
            onChange={(e) => setOrderIndex(e.target.value)}
          />
        </div>
      </div>

      {errMsg && <div className={styles.calloutError}>{errMsg}</div>}

      {mode === 'edit' && canDelete && (
        confirmDelete ? (
          <div className={styles.confirmInlineBar}>
            <span className={styles.confirmInlineText}>
              Hapus shift ini beserta seluruh jadwal rutin di dalamnya?
            </span>
            <div className={styles.badgeRow}>
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={isBusy}
                onClick={() => setConfirmDelete(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={isBusy}
                onClick={handleDelete}
              >
                Ya, Hapus Shift
              </button>
            </div>
          </div>
        ) : (
          <div>
            <button
              type="button"
              className={styles.btnDangerOutline}
              disabled={isBusy}
              onClick={() => setConfirmDelete(true)}
            >
              Hapus Shift
            </button>
          </div>
        )
      )}

      <div className={styles.actionBar}>
        <Link href={backHref} className={styles.btnSecondary}>
          Batal
        </Link>
        <button type="submit" className={styles.btnPrimary} disabled={isBusy}>
          {isBusy ? 'Menyimpan...' : mode === 'edit' ? 'Simpan Perubahan' : 'Simpan Variabel Shift'}
        </button>
      </div>
    </form>
  );
}

export default function ShiftFormClient({ mode = 'create', shiftId = null }) {
  const { currentUser, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const backHref = '/tasks?tab=manage&subtab=shifts';

  const isAdmin = currentUser?.role === 'admin';
  const perm = mode === 'edit' ? 'schedules:edit' : 'schedules:create';
  const allowed = isAdmin || canUser(currentUser, perm);
  const canDelete = isAdmin || canUser(currentUser, 'schedules:delete');

  const [loading, setLoading] = useState(() => mode === 'edit');
  const [errorMsg, setErrorMsg] = useState('');
  const [initialShift, setInitialShift] = useState(null);

  useEffect(() => {
    if (!authLoading && (!currentUser || currentUser.role === 'customer' || !allowed)) {
      router.replace('/tasks');
    }
  }, [authLoading, currentUser, allowed, router]);

  useEffect(() => {
    if (mode !== 'edit' || !shiftId) return undefined;
    if (authLoading || !currentUser || !allowed) return undefined;
    let cancelled = false;
    async function loadShift() {
      try {
        const res = await fetch(`/api/shifts/${shiftId}`);
        if (cancelled) return;
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.shift) {
          setErrorMsg(data.error || 'Variabel shift tidak ditemukan.');
        } else {
          setInitialShift(data.shift);
        }
      } catch {
        if (!cancelled) setErrorMsg('Gagal memuat data shift.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadShift();
    return () => {
      cancelled = true;
    };
  }, [authLoading, currentUser, allowed, mode, shiftId]);

  return (
    <SubPageShell
      eyebrow="Pengaturan Shift"
      title={mode === 'edit' ? 'Edit Variabel Shift' : 'Tambah Variabel Shift Baru'}
      backHref={backHref}
    >
      {loading ? (
        <div className={styles.surfaceCard}>
          <p className={styles.helperHint}>Memuat data shift...</p>
        </div>
      ) : errorMsg ? (
        <div className={styles.surfaceCard}>
          <div className={styles.calloutError}>{errorMsg}</div>
          <div className={styles.actionBar}>
            <Link href={backHref} className={styles.btnSecondary}>
              Kembali
            </Link>
          </div>
        </div>
      ) : (
        <InnerShiftForm
          key={initialShift?.id || 'create'}
          mode={mode}
          shiftId={shiftId}
          initialShift={initialShift}
          canDelete={canDelete}
          backHref={backHref}
        />
      )}
    </SubPageShell>
  );
}
