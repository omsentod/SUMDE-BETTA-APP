'use client';

import { useState, useMemo, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canUser } from '@/lib/permission-utils';
import { LEGACY_DIVISION_LABELS } from '@/lib/taskValidation';
import SubPageShell from './SubPageShell';
import PicCombobox from './PicCombobox';
import styles from './subpage.module.css';

const MANUAL_ROUTE_VALUE = '__MANUAL__';

const PRESET_ACTION_ROUTES = [
  {
    value: '/admin/packing',
    label: 'Scanner Packing Resi (/admin/packing)',
    buttonLabel: 'Buka Packing',
  },
  {
    value: '/admin/orders?status=PAID',
    label: 'Pesanan Siap Kirim (/admin/orders?status=PAID)',
    buttonLabel: 'Buka Pesanan',
  },
  {
    value: '/admin/chat',
    label: 'Chat Pelanggan (/admin/chat)',
    buttonLabel: 'Buka Chat',
  },
  {
    value: '/admin/products',
    label: 'Manajemen Stok Produk (/admin/products)',
    buttonLabel: 'Buka Stok',
  },
];

function extractHHmm(str) {
  if (!str || typeof str !== 'string') return '';
  const m = str.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (!m) return '';
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function extractActionLabel(route) {
  if (route === '/admin/packing/scan') return 'Buka Scanner';
  return PRESET_ACTION_ROUTES.find((item) => item.value === route)?.buttonLabel || '';
}

function InnerTaskForm({
  mode,
  initialTask,
  shifts,
  assignees,
  divisions,
  presets,
  backHref,
}) {
  const router = useRouter();
  const { toast } = useToast();

  const divisionOptions = useMemo(() => {
    const base = [...divisions];
    const currentDiv = initialTask?.division || presets?.division;
    if (currentDiv && !base.some((d) => d.id === currentDiv)) {
      base.push({
        id: currentDiv,
        label: LEGACY_DIVISION_LABELS[currentDiv] || currentDiv,
      });
    }
    return base;
  }, [divisions, initialTask?.division, presets?.division]);

  const [formTitle, setFormTitle] = useState(() => initialTask?.title || presets?.title || '');
  const [formDesc, setFormDesc] = useState(
    () => initialTask?.description || presets?.description || ''
  );
  const [formTaskType, setFormTaskType] = useState(
    () => initialTask?.taskType || presets?.taskType || 'ROUTINE'
  );
  const [formRoutineTime, setFormRoutineTime] = useState(() => {
    const parsed =
      extractHHmm(initialTask?.dueDate) ||
      extractHHmm(initialTask?.routineSchedule) ||
      extractHHmm(presets?.routineTime) ||
      '08:00';
    return parsed;
  });
  const [formAdhocTime, setFormAdhocTime] = useState(() =>
    (initialTask?.taskType || presets?.taskType) === 'ADHOC'
      ? extractHHmm(initialTask?.dueDate) || ''
      : ''
  );
  const [formDivision, setFormDivision] = useState(
    () => initialTask?.division || presets?.division || divisionOptions[0]?.id || 'admin'
  );
  const [formPriority, setFormPriority] = useState(
    () => initialTask?.priority || presets?.priority || 'NORMAL'
  );
  const [formStatus, setFormStatus] = useState(
    () => initialTask?.status || presets?.status || 'TODO'
  );
  const [selectedAssigneeIds, setSelectedAssigneeIds] = useState(() => {
    const existingList = Array.isArray(initialTask?.assignedUsers)
      ? initialTask.assignedUsers
      : initialTask?.assignedTo
      ? [initialTask.assignedTo]
      : [];
    const matchedIds = existingList
      .map((u) => {
        const byId = u?.id ? assignees.find((a) => a.id === u.id) : null;
        if (byId) return byId.id;
        const byName = u?.name ? assignees.find((a) => a.name === u.name) : null;
        return byName?.id || null;
      })
      .filter(Boolean);
    if (matchedIds.length > 0) return Array.from(new Set(matchedIds));

    const initialDiv = presets?.division || divisionOptions[0]?.id || 'admin';
    const firstMatch = assignees.find((a) => a.role === initialDiv) || assignees[0] || null;
    return firstMatch ? [firstMatch.id] : [];
  });
  const [formLocation, setFormLocation] = useState(
    () => initialTask?.location || presets?.location || ''
  );
  const [formShiftId, setFormShiftId] = useState(
    () => initialTask?.shiftId || presets?.shiftId || ''
  );
  const [formActionRoute, setFormActionRoute] = useState(
    () => initialTask?.actionRoute || ''
  );
  const [formActionLabel, setFormActionLabel] = useState(
    () => initialTask?.actionLabel || ''
  );
  const [isManualRoute, setIsManualRoute] = useState(() => {
    const initial = initialTask?.actionRoute || '';
    return Boolean(initial && !PRESET_ACTION_ROUTES.some((p) => p.value === initial));
  });
  const [routeError, setRouteError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleDivisionChange = (nextDiv) => {
    setFormDivision(nextDiv);
    const divAssignees = assignees.filter((a) => a.role === nextDiv);
    if (divAssignees.length > 0) {
      const hasAnyInNextDiv = selectedAssigneeIds.some((id) =>
        divAssignees.some((a) => a.id === id)
      );
      if (!hasAnyInNextDiv && selectedAssigneeIds.length <= 1) {
        setSelectedAssigneeIds([divAssignees[0].id]);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formTitle.trim()) return;

    const trimmedRoute = formActionRoute.trim();
    if (trimmedRoute && !trimmedRoute.startsWith('/') && !trimmedRoute.startsWith('#')) {
      setRouteError('Tautan manual harus diawali "/" atau "#".');
      return;
    }
    if (trimmedRoute.startsWith('//')) {
      setRouteError('Path internal tidak boleh diawali "//".');
      return;
    }
    setRouteError('');

    const selectedUsers = selectedAssigneeIds
      .map((id) => assignees.find((a) => a.id === id))
      .filter(Boolean);
    const finalUsers = selectedUsers.length > 0 ? selectedUsers : assignees[0] ? [assignees[0]] : [];
    const assignedStaff = finalUsers[0] || null;
    const finalPriority = formTaskType === 'ADHOC' ? 'URGENT' : formPriority;
    const routineTimeFormatted = formRoutineTime ? `${formRoutineTime} WIB` : '08:00 WIB';
    const adhocDueFormatted = formAdhocTime
      ? `Hari Ini, ${formAdhocTime} WIB`
      : 'Hari Ini, Segera (Mendesak)';

    const body = {
      title: formTitle.trim(),
      description: formDesc.trim() || 'Tugas operasional ditugaskan oleh Administrator.',
      division: formDivision,
      taskType: formTaskType,
      priority: finalPriority,
      status: formStatus,
      routineSchedule:
        formTaskType === 'ROUTINE' ? `Setiap Hari Kerja (${routineTimeFormatted})` : null,
      dueDate:
        formTaskType === 'ROUTINE' ? `Hari Ini, ${routineTimeFormatted}` : adhocDueFormatted,
      assignedIds: finalUsers.map((u) => u.id),
      assignedUsers: finalUsers,
      assignedId: assignedStaff?.id || null,
      assignedName: assignedStaff?.name || 'Staf Farm',
      assignedRole: assignedStaff?.roleLabel || assignedStaff?.role || 'Staf Farm',
      assignedInitial: assignedStaff?.initial || 'SF',
      assignedTo: assignedStaff,
      location: formLocation.trim() || 'Farm & Area Kerja',
      shiftId: formShiftId || null,
      actionRoute: trimmedRoute || null,
      actionLabel: formActionLabel.trim() || (trimmedRoute ? 'Buka Tautan' : null),
    };

    setIsSubmitting(true);
    try {
      const url = mode === 'edit' ? `/api/tasks/${initialTask.id}` : '/api/tasks';
      const method = mode === 'edit' ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Gagal menyimpan kartu tugas.');
        return;
      }
      toast.success(
        mode === 'edit' ? 'Perubahan kartu tugas disimpan.' : 'Kartu tugas baru dibuat.'
      );
      router.push(backHref);
    } catch {
      toast.error('Tidak dapat terhubung ke server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form className={styles.surfaceCard} onSubmit={handleSubmit}>
      <div className={styles.formField}>
        <label className={styles.fieldLabel}>Jenis Tugas</label>
        <div className={styles.segmentedRow2}>
          <button
            type="button"
            className={`${styles.segmentedBtn} ${
              formTaskType === 'ROUTINE' ? styles.segmentedBtnActive : ''
            }`}
            onClick={() => setFormTaskType('ROUTINE')}
          >
            Rutin Harian Kerja
          </button>
          <button
            type="button"
            className={`${styles.segmentedBtn} ${
              formTaskType === 'ADHOC' ? styles.segmentedBtnActive : ''
            }`}
            onClick={() => {
              setFormTaskType('ADHOC');
              setFormPriority('URGENT');
            }}
          >
            Dadakan (Hari Ini Saja)
          </button>
        </div>
      </div>

      <div className={styles.formField}>
        <label className={styles.fieldLabel}>Judul Tugas Operasional</label>
        <input
          type="text"
          className={styles.textInput}
          placeholder="Contoh: Pemberian Artemia Burayak Blok D"
          value={formTitle}
          onChange={(e) => setFormTitle(e.target.value)}
          required
        />
      </div>

      <div className={styles.formField}>
        <label className={styles.fieldLabel}>Instruksi SOP / Deskripsi Tugas</label>
        <textarea
          rows={3}
          className={styles.textareaInput}
          placeholder="Instruksi SOP untuk staf pelaksana..."
          value={formDesc}
          onChange={(e) => setFormDesc(e.target.value)}
        />
      </div>

      <div className={styles.formGrid2}>
        {formTaskType === 'ROUTINE' ? (
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Jam Pelaksanaan</label>
            <input
              type="time"
              className={styles.textInput}
              value={formRoutineTime}
              onChange={(e) => setFormRoutineTime(e.target.value)}
              required
            />
          </div>
        ) : (
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Target Jam (Opsional)</label>
            <input
              type="time"
              className={styles.textInput}
              value={formAdhocTime}
              onChange={(e) => setFormAdhocTime(e.target.value)}
            />
          </div>
        )}

        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Induk Shift (Opsional)</label>
          <select
            className={styles.selectInput}
            value={formShiftId}
            onChange={(e) => setFormShiftId(e.target.value)}
          >
            <option value="">Tanpa Shift Spesifik</option>
            {shifts.map((shift) => (
              <option key={shift.id} value={shift.id}>
                {shift.name} ({shift.startTime} - {shift.endTime})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className={styles.formGrid2}>
        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Divisi</label>
          <select
            className={styles.selectInput}
            value={formDivision}
            onChange={(e) => handleDivisionChange(e.target.value)}
          >
            {divisionOptions.map((div) => (
              <option key={div.id} value={div.id}>
                {div.label}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Prioritas</label>
          <select
            className={styles.selectInput}
            value={formTaskType === 'ADHOC' ? 'URGENT' : formPriority}
            onChange={(e) => setFormPriority(e.target.value)}
            disabled={formTaskType === 'ADHOC'}
          >
            {formTaskType === 'ADHOC' ? (
              <option value="URGENT">Mendesak (Otomatis)</option>
            ) : (
              <>
                <option value="NORMAL">Normal</option>
                <option value="HIGH">Tinggi</option>
                <option value="URGENT">Mendesak</option>
              </>
            )}
          </select>
        </div>
      </div>

      <div className={styles.formGrid2}>
        <div className={styles.formField}>
          <label className={styles.fieldLabel}>PIC Staf (Bisa Lebih dari 1)</label>
          <PicCombobox
            multiple
            assignees={assignees}
            selectedIds={selectedAssigneeIds}
            minSelected={1}
            preferredDivision={formDivision}
            onSelectIds={(ids) => setSelectedAssigneeIds(ids)}
          />
        </div>

        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Lokasi / Kolam</label>
          <input
            type="text"
            className={styles.textInput}
            placeholder="Contoh: Kolam Terpal A-02"
            value={formLocation}
            onChange={(e) => setFormLocation(e.target.value)}
          />
        </div>
      </div>

      {mode === 'edit' && (
        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Status Kolom</label>
          <select
            className={styles.selectInput}
            value={formStatus}
            onChange={(e) => setFormStatus(e.target.value)}
          >
            <option value="TODO">1. Antrean / Mendesak (To-Do)</option>
            <option value="IN_PROGRESS">2. Sedang Berjalan (In Progress)</option>
            <option value="COMPLETED">3. Selesai (Completed)</option>
          </select>
        </div>
      )}

      <div className={styles.formField}>
        <label className={styles.fieldLabel}>Tautan Cepat ke Admin (Opsional)</label>
        <select
          className={styles.selectInput}
          value={isManualRoute ? MANUAL_ROUTE_VALUE : formActionRoute}
          onChange={(e) => {
            const value = e.target.value;
            setRouteError('');
            if (value === MANUAL_ROUTE_VALUE) {
              setIsManualRoute(true);
              if (PRESET_ACTION_ROUTES.some((p) => p.value === formActionRoute)) {
                setFormActionRoute('/admin/');
                setFormActionLabel('Buka Halaman');
              }
              return;
            }
            setIsManualRoute(false);
            setFormActionRoute(value);
            setFormActionLabel(extractActionLabel(value));
          }}
        >
          <option value="">Tanpa Tautan Admin</option>
          {PRESET_ACTION_ROUTES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
          <option value={MANUAL_ROUTE_VALUE}>Input Manual (Path Internal...)</option>
        </select>
      </div>

      {isManualRoute && (
        <div className={styles.formGrid2}>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Path Tautan Internal</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="/admin/orders?status=PROCESSING"
              value={formActionRoute}
              onChange={(e) => {
                setFormActionRoute(e.target.value);
                if (routeError) setRouteError('');
              }}
            />
          </div>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Label Tombol</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="Buka Pesanan"
              value={formActionLabel}
              onChange={(e) => setFormActionLabel(e.target.value)}
            />
          </div>
        </div>
      )}

      {routeError && <div className={styles.calloutError}>{routeError}</div>}

      <div className={styles.actionBar}>
        <Link href={backHref} className={styles.btnSecondary}>
          Batal
        </Link>
        <button type="submit" className={styles.btnPrimary} disabled={isSubmitting}>
          {isSubmitting
            ? 'Menyimpan...'
            : mode === 'edit'
            ? 'Simpan Perubahan'
            : 'Buat Kartu Tugas'}
        </button>
      </div>
    </form>
  );
}

export default function TaskFormPageClient({ mode = 'create', taskId = null }) {
  const { currentUser, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const fromParam = searchParams.get('from');
  const backHref =
    fromParam === 'manage'
      ? '/tasks?tab=manage'
      : mode === 'edit' && taskId
      ? `/tasks/${taskId}`
      : '/tasks?tab=tasks';

  const isAdmin = currentUser?.role === 'admin';
  const allowed =
    isAdmin || canUser(currentUser, mode === 'edit' ? 'tasks:update' : 'tasks:create');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [shifts, setShifts] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [initialTask, setInitialTask] = useState(null);

  useEffect(() => {
    if (!authLoading && (!currentUser || currentUser.role === 'customer' || !allowed)) {
      router.replace('/tasks');
    }
  }, [authLoading, currentUser, allowed, router]);

  useEffect(() => {
    if (authLoading || !currentUser || !allowed) return undefined;
    let cancelled = false;
    async function loadFormDeps() {
      try {
        const reqs = [fetch('/api/schedules'), fetch('/api/tasks/assignees')];
        if (mode === 'edit' && taskId) {
          reqs.push(fetch(`/api/tasks/${taskId}`));
        }
        const [schedRes, assRes, taskRes] = await Promise.all(reqs);
        if (cancelled) return;

        if (schedRes.ok) {
          const sd = await schedRes.json();
          setShifts(Array.isArray(sd.shifts) ? sd.shifts : []);
        }
        if (assRes.ok) {
          const ad = await assRes.json();
          setAssignees(Array.isArray(ad.assignees) ? ad.assignees : []);
          setDivisions(Array.isArray(ad.divisions) ? ad.divisions : []);
        }
        if (mode === 'edit') {
          if (!taskRes || !taskRes.ok) {
            const err = await taskRes?.json().catch(() => ({}));
            setErrorMsg(err?.error || 'Kartu tugas tidak ditemukan.');
          } else {
            const td = await taskRes.json();
            setInitialTask(td.task || null);
          }
        }
      } catch {
        if (!cancelled) setErrorMsg('Gagal memuat data formulir tugas.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadFormDeps();
    return () => {
      cancelled = true;
    };
  }, [authLoading, currentUser, allowed, mode, taskId]);

  const presets = useMemo(
    () => ({
      division: searchParams.get('division') || '',
      priority: searchParams.get('priority') || 'NORMAL',
      taskType: searchParams.get('taskType') || 'ROUTINE',
      status: searchParams.get('status') || 'TODO',
      title: searchParams.get('title') || '',
      description: searchParams.get('description') || '',
      location: searchParams.get('location') || '',
      shiftId: searchParams.get('shiftId') || '',
      routineTime: searchParams.get('routineTime') || '',
    }),
    [searchParams]
  );

  return (
    <SubPageShell
      eyebrow="Kartu Tugas"
      title={mode === 'edit' ? 'Edit Kartu Tugas' : 'Buat Kartu Tugas Baru'}
      backHref={backHref}
    >
      {loading ? (
        <div className={styles.surfaceCard}>
          <p className={styles.helperHint}>Memuat formulir tugas...</p>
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
        <InnerTaskForm
          key={`${mode}-${initialTask?.id || 'new'}`}
          mode={mode}
          initialTask={initialTask}
          shifts={shifts}
          assignees={assignees}
          divisions={divisions}
          presets={presets}
          backHref={backHref}
        />
      )}
    </SubPageShell>
  );
}
