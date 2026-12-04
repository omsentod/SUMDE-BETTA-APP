'use client';

import { Suspense, useState, useEffect, useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canUser } from '@/lib/permission-utils';
import { LEGACY_DIVISION_LABELS } from '@/lib/taskValidation';
import { applyRoleColorRef } from '@/lib/taskConstants';
import SubPageShell from '../SubPageShell';
import TaskPicStack from '../TaskPicStack';
import useTasksRealtime from '../useTasksRealtime';
import styles from '../subpage.module.css';

const STATUS_STEPS = [
  { key: 'TODO', label: 'Antrean' },
  { key: 'IN_PROGRESS', label: 'Berjalan' },
  { key: 'COMPLETED', label: 'Selesai' },
];

function TaskDetailPageInner() {
  const { id } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currentUser, isLoading: authLoading } = useAuth();
  const { toast } = useToast();

  const fromParam = searchParams.get('from');
  const backHref =
    fromParam === 'manage'
      ? '/tasks?tab=manage'
      : fromParam === 'reports'
      ? '/tasks?tab=reports'
      : fromParam === 'board'
      ? '/tasks?tab=tasks'
      : '/tasks?tab=tasks';

  const isAdmin = currentUser?.role === 'admin';
  const canUpdate = isAdmin || canUser(currentUser, 'tasks:update');
  const canDelete = isAdmin || canUser(currentUser, 'tasks:delete');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [task, setTask] = useState(null);
  const [divisions, setDivisions] = useState([]);
  const [isBusy, setIsBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!authLoading && (!currentUser || currentUser.role === 'customer')) {
      router.replace('/login?next=/tasks');
    }
  }, [authLoading, currentUser, router]);

  const loadTask = useCallback(async () => {
    if (!id) return;
    try {
      const [taskRes, assRes] = await Promise.all([
        fetch(`/api/tasks/${id}`, { cache: 'no-store' }),
        fetch('/api/tasks/assignees', { cache: 'no-store' }),
      ]);
      if (taskRes.ok) {
        const td = await taskRes.json();
        setTask(td.task || null);
        setErrorMsg('');
      } else {
        const err = await taskRes.json().catch(() => ({}));
        setErrorMsg(err.error || 'Tugas tidak ditemukan.');
      }
      if (assRes.ok) {
        const ad = await assRes.json();
        setDivisions(Array.isArray(ad.divisions) ? ad.divisions : []);
      }
    } catch {
      setErrorMsg('Gagal memuat detail tugas.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (authLoading || !currentUser || currentUser.role === 'customer' || !id) return undefined;
    let cancelled = false;
    async function initTask() {
      try {
        const [taskRes, assRes] = await Promise.all([
          fetch(`/api/tasks/${id}`, { cache: 'no-store' }),
          fetch('/api/tasks/assignees', { cache: 'no-store' }),
        ]);
        if (cancelled) return;
        if (taskRes.ok) {
          const td = await taskRes.json();
          if (!cancelled) {
            setTask(td.task || null);
            setErrorMsg('');
          }
        } else {
          const err = await taskRes.json().catch(() => ({}));
          if (!cancelled) setErrorMsg(err.error || 'Tugas tidak ditemukan.');
        }
        if (assRes.ok) {
          const ad = await assRes.json();
          if (!cancelled) setDivisions(Array.isArray(ad.divisions) ? ad.divisions : []);
        }
      } catch {
        if (!cancelled) setErrorMsg('Gagal memuat detail tugas.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    initTask();
    return () => {
      cancelled = true;
    };
  }, [authLoading, currentUser, id]);

  useTasksRealtime({
    userId: currentUser?.id,
    enabled: Boolean(currentUser?.id && currentUser.role !== 'customer'),
    onSync: (payload) => {
      if (!payload?.domain || payload.domain === 'tasks') {
        loadTask();
      }
    },
  });

  const handleUpdateStatus = async (nextStatus) => {
    if (!task) return;
    setIsBusy(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Gagal memperbarui status tugas.');
        return;
      }
      setTask(data.task);
    } catch {
      toast.error('Gagal terhubung ke server.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!task || !canDelete) return;
    setIsBusy(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Gagal menghapus tugas.');
        return;
      }
      toast.success('Kartu tugas dihapus.');
      router.push(backHref);
    } catch {
      toast.error('Gagal terhubung ke server.');
    } finally {
      setIsBusy(false);
    }
  };

  const divObj = divisions.find((d) => d.id === task?.division);
  const divLabel =
    divObj?.label ||
    LEGACY_DIVISION_LABELS[task?.division] ||
    task?.division ||
    'Internal';
  const divColor = divObj?.color || null;

  const isDone = task?.status === 'COMPLETED';
  const isInProgress = task?.status === 'IN_PROGRESS';
  const isUrgent = task?.priority === 'URGENT' || task?.taskType === 'ADHOC';

  const statusPillClass = isDone
    ? styles.pillSuccess
    : isInProgress
    ? styles.pillWarning
    : isUrgent
    ? styles.pillDanger
    : styles.pillNeutral;

  const statusText = isDone ? 'Selesai' : isInProgress ? 'Sedang Berjalan' : 'Antrean';

  return (
    <SubPageShell
      eyebrow={`Detail Tugas • ${divLabel}`}
      title={task ? task.title : 'Memuat Detail Tugas'}
      backHref={backHref}
      rightSlot={
        task && (
          <span className={statusPillClass}>{statusText}</span>
        )
      }
    >
      {loading ? (
        <div className={styles.surfaceCard}>
          <p className={styles.helperHint}>Memuat detail kartu tugas...</p>
        </div>
      ) : errorMsg || !task ? (
        <div className={styles.surfaceCard}>
          <div className={styles.calloutError}>{errorMsg || 'Tugas tidak ditemukan.'}</div>
          <div className={styles.actionBar}>
            <Link href={backHref} className={styles.btnSecondary}>
              Kembali
            </Link>
          </div>
        </div>
      ) : (
        <>
          <section className={styles.surfaceCard}>
            <div className={styles.badgeRow}>
              <span
                ref={applyRoleColorRef(divColor)}
                className={divColor ? styles.badgeDivisionRole : styles.pillNeutral}
              >
                {divLabel}
              </span>
              <span className={task.taskType === 'ROUTINE' ? styles.pillNeutral : styles.pillDanger}>
                {task.taskType === 'ROUTINE' ? 'Rutin Harian' : 'Dadakan'}
              </span>
              <span className={isUrgent ? styles.pillDanger : task.priority === 'HIGH' ? styles.pillWarning : styles.pillNeutral}>
                {isUrgent ? 'Prioritas Mendesak' : task.priority === 'HIGH' ? 'Prioritas Tinggi' : 'Prioritas Normal'}
              </span>
              {task.shift && (
                <span className={styles.pillNeutral}>
                  {task.shift.name} ({task.shift.startTime}–{task.shift.endTime})
                </span>
              )}
            </div>

            <div className={styles.formField}>
              <h2 className={styles.sectionHeading}>Instruksi SOP & Deskripsi</h2>
              <div className={styles.descBox}>
                {task.description || 'Tidak ada instruksi SOP khusus untuk tugas ini.'}
              </div>
            </div>

            <div className={styles.metaGrid2}>
              <div className={styles.metaBox}>
                <span className={styles.metaLabel}>Penanggung Jawab</span>
                <TaskPicStack
                  users={task.assignedUsers}
                  fallbackUser={task.assignedTo}
                  size="xs"
                  variant="chips"
                />
              </div>
              <div className={styles.metaBox}>
                <span className={styles.metaLabel}>Waktu Pelaksanaan</span>
                <span className={styles.metaValue}>{task.dueDate || 'Fleksibel'}</span>
              </div>
              <div className={styles.metaBox}>
                <span className={styles.metaLabel}>Lokasi Kerja</span>
                <span className={styles.metaValue}>{task.location || 'Farm & Area Kerja'}</span>
              </div>
              <div className={styles.metaBox}>
                <span className={styles.metaLabel}>Catatan Waktu</span>
                <span className={styles.metaValue}>
                  {isDone
                    ? `Selesai • ${task.completedAt || 'Hari Ini'}`
                    : isInProgress
                    ? 'Sedang dikerjakan'
                    : 'Menunggu eksekusi'}
                </span>
              </div>
            </div>

            {(task.systemMetric || task.batchInfo || task.alertBadge) && (
              <div className={styles.calloutInfo}>
                {task.systemMetric && (
                  <div>
                    <strong>Target:</strong> {task.systemMetric.count} {task.systemMetric.unit}
                  </div>
                )}
                {task.batchInfo && (
                  <div>
                    <strong>{task.batchInfo.code}</strong> ({task.batchInfo.stage}) — {task.batchInfo.strain}
                  </div>
                )}
                {task.alertBadge && <div>{task.alertBadge}</div>}
              </div>
            )}
          </section>

          <section className={styles.surfaceCard}>
            <h2 className={styles.sectionHeading}>Eksekusi & Status Pengerjaan</h2>

            <div className={styles.segmentedRow}>
              {STATUS_STEPS.map((step) => (
                <button
                  key={step.key}
                  type="button"
                  disabled={isBusy}
                  className={`${styles.segmentedBtn} ${
                    task.status === step.key ? styles.segmentedBtnActive : ''
                  }`}
                  onClick={() => handleUpdateStatus(step.key)}
                >
                  {step.label}
                </button>
              ))}
            </div>

            <div className={styles.actionBar}>
              {task.actionRoute && (
                <Link href={task.actionRoute} className={styles.btnLinkBlue}>
                  <span>{task.actionLabel || 'Buka Halaman Modul'}</span>
                </Link>
              )}

              {task.status === 'TODO' && (
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={isBusy}
                  onClick={() => handleUpdateStatus('IN_PROGRESS')}
                >
                  Mulai Kerjakan
                </button>
              )}

              {task.status === 'IN_PROGRESS' && (
                <button
                  type="button"
                  className={styles.btnSuccess}
                  disabled={isBusy}
                  onClick={() => handleUpdateStatus('COMPLETED')}
                >
                  Tandai Selesai
                </button>
              )}

              {task.status === 'COMPLETED' && (
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={isBusy}
                  onClick={() => handleUpdateStatus('IN_PROGRESS')}
                >
                  Buka Kembali
                </button>
              )}
            </div>
          </section>

          {(canUpdate || canDelete) && (
            <section className={styles.surfaceCard}>
              <h2 className={styles.sectionHeading}>Pengaturan Tugas (Administrator)</h2>
              {confirmDelete ? (
                <div className={styles.confirmInlineBar}>
                  <span className={styles.confirmInlineText}>
                    Hapus permanen tugas &quot;{task.title}&quot;?
                  </span>
                  <div className={styles.actionBar}>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={() => setConfirmDelete(false)}
                      disabled={isBusy}
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      className={styles.btnDangerOutline}
                      onClick={handleDelete}
                      disabled={isBusy}
                    >
                      {isBusy ? 'Menghapus...' : 'Ya, Hapus'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className={styles.actionBar}>
                  {canUpdate && (
                    <Link
                      href={`/tasks/${task.id}/edit${fromParam ? `?from=${fromParam}` : ''}`}
                      className={styles.btnSecondary}
                    >
                      Edit Kartu Tugas
                    </Link>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      className={styles.btnDangerOutline}
                      onClick={() => setConfirmDelete(true)}
                    >
                      Hapus Tugas
                    </button>
                  )}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </SubPageShell>
  );
}

export default function TaskDetailPage() {
  return (
    <Suspense fallback={null}>
      <TaskDetailPageInner />
    </Suspense>
  );
}
