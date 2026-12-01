'use client';

import { useState, useMemo, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canUser } from '@/lib/permission-utils';
import { LEGACY_DIVISION_LABELS } from '@/lib/taskValidation';
import SubPageShell from '../SubPageShell';
import PicCombobox from '../PicCombobox';
import styles from '../subpage.module.css';

function InnerScheduleForm({
  mode,
  scheduleId,
  initialSchedule,
  shifts,
  divisions,
  assignees,
  defaultShiftId,
  canDelete,
  backHref,
}) {
  const router = useRouter();
  const { toast } = useToast();

  const divisionOptions = useMemo(() => {
    const base = [...divisions];
    const schedDiv = initialSchedule?.division;
    if (schedDiv && !base.some((d) => d.id === schedDiv)) {
      base.push({
        id: schedDiv,
        label: LEGACY_DIVISION_LABELS[schedDiv] || schedDiv,
      });
    }
    return base;
  }, [divisions, initialSchedule?.division]);

  const [shiftId, setShiftId] = useState(
    () => initialSchedule?.shiftId || defaultShiftId || shifts[0]?.id || ''
  );
  const [time, setTime] = useState(() => initialSchedule?.time || '08:00');
  const [title, setTitle] = useState(() => initialSchedule?.title || '');
  const [description, setDescription] = useState(() => initialSchedule?.description || '');
  const [division, setDivision] = useState(
    () => initialSchedule?.division || divisionOptions[0]?.id || 'admin'
  );
  const [selectedAssignee, setSelectedAssignee] = useState(() => {
    if (initialSchedule?.picName) {
      return (
        assignees.find((a) => a.name === initialSchedule.picName) || {
          id: initialSchedule.picName,
          name: initialSchedule.picName,
          roleLabel: 'PIC Terjadwal',
          avatarUrl: null,
        }
      );
    }
    const initDiv = initialSchedule?.division || divisionOptions[0]?.id || 'admin';
    return assignees.find((a) => a.role === initDiv) || assignees[0] || null;
  });
  const [location, setLocation] = useState(() => initialSchedule?.location || '');
  const [isActive, setIsActive] = useState(() =>
    initialSchedule ? initialSchedule.isActive !== false : true
  );
  const [isBusy, setIsBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const handleDivisionChange = (nextDiv) => {
    setDivision(nextDiv);
    const divAssignees = assignees.filter((a) => a.role === nextDiv);
    if (divAssignees.length > 0 && selectedAssignee?.role !== nextDiv) {
      setSelectedAssignee(divAssignees[0]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!shiftId) {
      setErrMsg('Pilih variabel shift induk terlebih dahulu.');
      return;
    }
    if (!title.trim()) {
      setErrMsg('Judul aktivitas jadwal wajib diisi.');
      return;
    }
    setIsBusy(true);
    setErrMsg('');
    try {
      const url = mode === 'edit' ? `/api/schedules/${scheduleId}` : '/api/schedules';
      const method = mode === 'edit' ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shiftId,
          time,
          title: title.trim(),
          description: description.trim() || null,
          division,
          picName: selectedAssignee?.name || null,
          location: location.trim() || null,
          isActive,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal menyimpan jadwal.');
        return;
      }
      toast.success(mode === 'edit' ? 'Jadwal rutin diperbarui.' : 'Jadwal baru ditambahkan.');
      router.push(backHref);
      router.refresh();
    } catch {
      setErrMsg('Koneksi ke server bermasalah.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!scheduleId) return;
    setIsBusy(true);
    try {
      const res = await fetch(`/api/schedules/${scheduleId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal menghapus jadwal.');
        setConfirmDelete(false);
        return;
      }
      toast.success('Jadwal rutin dihapus.');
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
      <div className={styles.formGrid2}>
        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Induk Variabel Shift *</label>
          <select
            className={styles.selectInput}
            value={shiftId}
            onChange={(e) => setShiftId(e.target.value)}
            required
          >
            {shifts.length === 0 ? (
              <option value="">Belum ada variabel shift</option>
            ) : (
              shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.startTime} - {s.endTime})
                </option>
              ))
            )}
          </select>
        </div>

        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Jam Eksekusi *</label>
          <input
            type="time"
            className={styles.textInput}
            value={time}
            onChange={(e) => setTime(e.target.value)}
            required
          />
        </div>
      </div>

      <div className={styles.formField}>
        <label className={styles.fieldLabel}>Judul Aktivitas Jadwal *</label>
        <input
          type="text"
          className={styles.textInput}
          placeholder="Contoh: Pengecekan kualitas air rak A01"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
      </div>

      <div className={styles.formField}>
        <label className={styles.fieldLabel}>Catatan / SOP Singkat</label>
        <textarea
          rows={3}
          className={styles.textareaInput}
          placeholder="Instruksi singkat yang harus dilakukan pada jam tersebut..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      <div className={styles.formGrid2}>
        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Divisi Penanggung Jawab</label>
          <select
            className={styles.selectInput}
            value={division}
            onChange={(e) => handleDivisionChange(e.target.value)}
          >
            {divisionOptions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Lokasi / Rak / Kolam</label>
          <input
            type="text"
            className={styles.textInput}
            placeholder="Contoh: Rak Grooming A"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </div>
      </div>

      <div className={styles.formField}>
        <label className={styles.fieldLabel}>PIC Default Jadwal</label>
        <PicCombobox
          assignees={assignees}
          selectedId={selectedAssignee?.id || null}
          fallbackAssignee={selectedAssignee}
          preferredDivision={division}
          onSelect={setSelectedAssignee}
          placeholder="Pilih PIC jadwal..."
        />
      </div>

      <div className={styles.formField}>
        <label className={styles.fieldLabel}>Status Jadwal</label>
        <div className={styles.segmentedRow2}>
          <button
            type="button"
            className={`${styles.segmentedBtn} ${isActive ? styles.segmentedBtnActive : ''}`}
            onClick={() => setIsActive(true)}
          >
            Aktif
          </button>
          <button
            type="button"
            className={`${styles.segmentedBtn} ${!isActive ? styles.segmentedBtnActive : ''}`}
            onClick={() => setIsActive(false)}
          >
            Nonaktif
          </button>
        </div>
      </div>

      {errMsg && <div className={styles.calloutError}>{errMsg}</div>}

      {mode === 'edit' && canDelete && (
        confirmDelete ? (
          <div className={styles.confirmInlineBar}>
            <span className={styles.confirmInlineText}>
              Hapus jadwal rutin ini secara permanen?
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
                Ya, Hapus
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
              Hapus Jadwal
            </button>
          </div>
        )
      )}

      <div className={styles.actionBar}>
        <Link href={backHref} className={styles.btnSecondary}>
          Batal
        </Link>
        <button type="submit" className={styles.btnPrimary} disabled={isBusy || shifts.length === 0}>
          {isBusy ? 'Menyimpan...' : mode === 'edit' ? 'Simpan Perubahan' : 'Simpan Jadwal Baru'}
        </button>
      </div>
    </form>
  );
}

export default function ScheduleFormClient({ mode = 'create', scheduleId = null }) {
  const { currentUser, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const defaultShiftId = searchParams.get('shiftId') || '';
  const fromParam = searchParams.get('from');
  const backHref =
    fromParam === 'timeline' ? '/tasks?tab=schedule' : '/tasks?tab=manage&subtab=shifts';

  const isAdmin = currentUser?.role === 'admin';
  const perm = mode === 'edit' ? 'schedules:edit' : 'schedules:create';
  const allowed = isAdmin || canUser(currentUser, perm);
  const canDelete = isAdmin || canUser(currentUser, 'schedules:delete');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [shifts, setShifts] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [initialSchedule, setInitialSchedule] = useState(null);

  useEffect(() => {
    if (!authLoading && (!currentUser || currentUser.role === 'customer' || !allowed)) {
      router.replace('/tasks');
    }
  }, [authLoading, currentUser, allowed, router]);

  useEffect(() => {
    if (authLoading || !currentUser || !allowed) return undefined;
    let cancelled = false;
    async function loadDeps() {
      try {
        const reqs = [fetch('/api/schedules'), fetch('/api/tasks/assignees')];
        if (mode === 'edit' && scheduleId) {
          reqs.push(fetch(`/api/schedules/${scheduleId}`));
        }
        const [schedRes, assRes, oneRes] = await Promise.all(reqs);
        if (cancelled) return;
        if (schedRes.ok) {
          const sd = await schedRes.json();
          setShifts(Array.isArray(sd.shifts) ? sd.shifts : []);
        }
        if (assRes.ok) {
          const ad = await assRes.json();
          setDivisions(Array.isArray(ad.divisions) ? ad.divisions : []);
          setAssignees(Array.isArray(ad.assignees) ? ad.assignees : []);
        }
        if (mode === 'edit') {
          if (!oneRes || !oneRes.ok) {
            const err = await oneRes?.json().catch(() => ({}));
            setErrorMsg(err?.error || 'Jadwal tidak ditemukan.');
          } else {
            const od = await oneRes.json();
            setInitialSchedule(od.schedule || null);
          }
        }
      } catch {
        if (!cancelled) setErrorMsg('Gagal memuat data jadwal.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadDeps();
    return () => {
      cancelled = true;
    };
  }, [authLoading, currentUser, allowed, mode, scheduleId]);

  return (
    <SubPageShell
      eyebrow="Jadwal Operasional"
      title={mode === 'edit' ? 'Edit Jadwal Kerja' : 'Tambah Jadwal Kerja Baru'}
      backHref={backHref}
    >
      {loading ? (
        <div className={styles.surfaceCard}>
          <p className={styles.helperHint}>Memuat formulir jadwal...</p>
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
        <InnerScheduleForm
          key={initialSchedule?.id || 'create'}
          mode={mode}
          scheduleId={scheduleId}
          initialSchedule={initialSchedule}
          shifts={shifts}
          divisions={divisions}
          assignees={assignees}
          defaultShiftId={defaultShiftId}
          canDelete={canDelete}
          backHref={backHref}
        />
      )}
    </SubPageShell>
  );
}
