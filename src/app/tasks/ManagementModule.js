'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { applyRoleColorRef, LEGACY_DIVISION_LABELS } from '@/lib/taskConstants';
import ConfirmDialog from './ConfirmDialog';
import PicCombobox from './PicCombobox';
import TaskPicStack from './TaskPicStack';
import styles from './tasks.module.css';

const SHIFT_COLOR_SWATCHES = {
  '#EA580C': 'swatchOrange',
  '#2563EB': 'swatchBlue',
  '#059669': 'swatchEmerald',
  '#D97706': 'swatchAmber',
  '#7C3AED': 'swatchViolet',
  '#475569': 'swatchSlate',
  '#E11D48': 'swatchRose',
};

function getShiftSwatchClass(colorHex) {
  const key = SHIFT_COLOR_SWATCHES[colorHex] || 'swatchOrange';
  return styles[key] || '';
}

function pickDefaultStaffIdForDivision(assignees, divisionSlug) {
  if (!Array.isArray(assignees) || assignees.length === 0) return '';
  return (
    assignees.find((a) => a.role === divisionSlug)?.id ||
    assignees.find((a) => a.role === 'admin')?.id ||
    assignees[0]?.id ||
    ''
  );
}

function sanitizeStaffIds(rawIds, rawSingle, assignees, divisionSlug) {
  const candidates = Array.isArray(rawIds) && rawIds.length > 0
    ? rawIds
    : rawSingle
    ? [rawSingle]
    : [];
  const validIds = Array.from(
    new Set(
      candidates.filter(
        (id) => id && !String(id).startsWith('staff-') && assignees.some((a) => a.id === id)
      )
    )
  );
  if (validIds.length > 0) return validIds;
  const fallback = pickDefaultStaffIdForDivision(assignees, divisionSlug);
  return fallback ? [fallback] : [];
}

function OrderAutomationSettingsPanel({
  initialSetting,
  divisions = [],
  assignees = [],
  canEdit,
  onSave,
}) {
  const divisionOptions = useMemo(() => {
    const map = new Map();
    for (const d of divisions) {
      if (d?.id) map.set(d.id, { id: d.id, label: d.label || d.id });
    }
    if (!map.has('admin')) {
      map.set('admin', { id: 'admin', label: 'Administrator' });
    }
    for (const extraSlug of [initialSetting?.printDivision, initialSetting?.packingDivision]) {
      if (extraSlug && !map.has(extraSlug)) {
        map.set(extraSlug, {
          id: extraSlug,
          label: LEGACY_DIVISION_LABELS[extraSlug] || extraSlug,
        });
      }
    }
    return Array.from(map.values());
  }, [divisions, initialSetting?.printDivision, initialSetting?.packingDivision]);

  const initialPrintDiv = initialSetting?.printDivision || 'admin';
  const initialPackingDiv = initialSetting?.packingDivision || divisionOptions[0]?.id || 'admin';

  const [slots, setSlots] = useState(() =>
    Array.isArray(initialSetting?.packingSlots) && initialSetting.packingSlots.length > 0
      ? initialSetting.packingSlots
      : ['08:00', '15:00']
  );
  const [cutoffTime, setCutoffTime] = useState(() => initialSetting?.dailyCutoffTime || '15:00');
  const [enableRollover, setEnableRollover] = useState(() =>
    initialSetting?.enableCutoffRollover !== undefined
      ? Boolean(initialSetting.enableCutoffRollover)
      : true
  );
  const [printDivision, setPrintDivision] = useState(initialPrintDiv);
  const [printAssigneeIds, setPrintAssigneeIds] = useState(() =>
    sanitizeStaffIds(
      initialSetting?.printAssigneeIds,
      initialSetting?.printAssigneeId,
      assignees,
      initialPrintDiv
    )
  );
  const [packingDivision, setPackingDivision] = useState(initialPackingDiv);
  const [packingAssigneeIds, setPackingAssigneeIds] = useState(() =>
    sanitizeStaffIds(
      initialSetting?.packingAssigneeIds,
      initialSetting?.packingAssigneeId,
      assignees,
      initialPackingDiv
    )
  );
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const sortedValidSlots = useMemo(() => {
    return Array.from(new Set(slots.map((s) => String(s || '').trim()).filter(Boolean))).sort();
  }, [slots]);

  const firstSlot = sortedValidSlots[0] || '08:00';
  const slotsLabel = sortedValidSlots.length > 0 ? sortedValidSlots.join(' & ') : '08:00 & 15:00';

  const handleChangeSlot = (index, nextVal) => {
    setSlots((prev) => prev.map((item, idx) => (idx === index ? nextVal : item)));
  };

  const handleAddSlot = () => {
    if (slots.length >= 6) return;
    setSlots((prev) => [...prev, '16:00']);
  };

  const handleRemoveSlot = (index) => {
    if (slots.length <= 1) return;
    setSlots((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleStageDivisionChange = (nextDiv, currentAssigneeIds, setDiv, setAssigneeIds) => {
    setDiv(nextDiv);
    const hasMatchInNext = (currentAssigneeIds || []).some((id) => {
      const pic = assignees.find((p) => p.id === id);
      return pic && pic.role === nextDiv;
    });
    if (!hasMatchInNext) {
      const def = pickDefaultStaffIdForDivision(assignees, nextDiv);
      if (def) setAssigneeIds([def]);
    }
  };

  const resolvedPrintIds = sanitizeStaffIds(
    printAssigneeIds,
    null,
    assignees,
    printDivision
  );
  const resolvedPackingIds = sanitizeStaffIds(
    packingAssigneeIds,
    null,
    assignees,
    packingDivision
  );

  const selectedPrintPics = useMemo(
    () => resolvedPrintIds.map((id) => assignees.find((p) => p.id === id)).filter(Boolean),
    [assignees, resolvedPrintIds]
  );
  const selectedPackingPics = useMemo(
    () => resolvedPackingIds.map((id) => assignees.find((p) => p.id === id)).filter(Boolean),
    [assignees, resolvedPackingIds]
  );

  const printDivLabel =
    divisionOptions.find((d) => d.id === printDivision)?.label || printDivision;
  const packingDivLabel =
    divisionOptions.find((d) => d.id === packingDivision)?.label || packingDivision;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canEdit || !onSave) return;
    if (resolvedPrintIds.length === 0 || resolvedPackingIds.length === 0) {
      setFormError('Pilih minimal 1 PIC staf untuk masing-masing tahap Cetak Resi dan Packing.');
      return;
    }
    setFormError('');
    setIsSaving(true);
    try {
      await onSave({
        packingSlots: slots,
        dailyCutoffTime: cutoffTime,
        enableCutoffRollover: enableRollover,
        printDivision,
        printAssigneeId: resolvedPrintIds[0],
        printAssigneeIds: resolvedPrintIds,
        packingDivision,
        packingAssigneeId: resolvedPackingIds[0],
        packingAssigneeIds: resolvedPackingIds,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form className={styles.orderRulesCard} onSubmit={handleSubmit}>
      <div className={styles.orderRulesHeader}>
        <h3 className={styles.orderRulesTitle}>Jadwal Kloter Antrean Order &amp; Penanggung Jawab</h3>
        <p className={styles.orderRulesDesc}>
          Mengatur penjadwalan otomatis, batas jam cut-off, serta divisi dan PIC staf (bisa lebih dari 1 orang) untuk task Cetak Resi dan Packing yang dipicu oleh pesanan pelanggan.
        </p>
      </div>

      <div className={styles.orderRulesGrid}>
        <div className={styles.orderRulesSection}>
          <div className={styles.orderRulesSectionHead}>
            <span className={styles.orderRulesLabel}>Jadwal Kloter Pengiriman (WIB)</span>
            {canEdit && slots.length < 6 && (
              <button type="button" className={styles.btnTableMini} onClick={handleAddSlot}>
                + Tambah Kloter
              </button>
            )}
          </div>
          <div className={styles.slotList}>
            {slots.map((slotVal, idx) => (
              <div key={idx} className={styles.slotRow}>
                <span className={styles.slotBadge}>Kloter {idx + 1}</span>
                <input
                  type="time"
                  className={styles.inputTimeCompact}
                  value={slotVal}
                  onChange={(e) => handleChangeSlot(idx, e.target.value)}
                  disabled={!canEdit || isSaving}
                  required
                  aria-label={`Jam kloter pengiriman ${idx + 1}`}
                />
                {canEdit && slots.length > 1 && (
                  <button
                    type="button"
                    className={`${styles.iconActionBtn} ${styles.iconActionBtnDanger}`}
                    onClick={() => handleRemoveSlot(idx)}
                    disabled={isSaving}
                    title={`Hapus Kloter ${idx + 1}`}
                    aria-label={`Hapus Kloter ${idx + 1}`}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className={styles.orderRulesSection}>
          <div className={styles.orderRulesSectionHead}>
            <span className={styles.orderRulesLabel}>Batas Jam Cut-Off Harian</span>
          </div>

          <label className={styles.toggleLabelRow}>
            <input
              type="checkbox"
              checked={enableRollover}
              onChange={(e) => setEnableRollover(e.target.checked)}
              disabled={!canEdit || isSaving}
            />
            <span>Alihkan pesanan lewat batas cut-off ke task besok</span>
          </label>

          <div className={styles.slotRow}>
            <span className={styles.slotBadge}>Batas Cut-Off</span>
            <input
              type="time"
              className={styles.inputTimeCompact}
              value={cutoffTime}
              onChange={(e) => setCutoffTime(e.target.value)}
              disabled={!canEdit || isSaving || !enableRollover}
              required
              aria-label="Batas jam cut-off harian"
            />
          </div>
        </div>

        <div className={styles.orderRulesSection}>
          <div className={styles.orderRulesSectionHead}>
            <span className={styles.orderRulesLabel}>Task Cetak Resi (Order Lunas)</span>
          </div>

          <div className={styles.orderRulesSubField}>
            <label className={styles.orderRulesFieldLabel} htmlFor="order-print-division">
              Divisi Tujuan
            </label>
            <select
              id="order-print-division"
              className={styles.orderRulesSelect}
              value={printDivision}
              onChange={(e) =>
                handleStageDivisionChange(
                  e.target.value,
                  printAssigneeIds,
                  setPrintDivision,
                  setPrintAssigneeIds
                )
              }
              disabled={!canEdit || isSaving}
            >
              {divisionOptions.map((div) => (
                <option key={div.id} value={div.id}>
                  {div.label}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.orderRulesSubField}>
            <span className={styles.orderRulesFieldLabel}>PIC Staf (Bisa Lebih dari 1)</span>
            <PicCombobox
              multiple
              assignees={assignees}
              selectedIds={resolvedPrintIds}
              minSelected={1}
              preferredDivision={printDivision}
              onSelectIds={(ids) => setPrintAssigneeIds(ids)}
              placeholder="Pilih PIC Staf..."
              disabled={!canEdit || isSaving}
            />
          </div>

          <p className={styles.orderRulesHint}>
            Otomatis aktif saat ada pesanan berstatus lunas (PAID) menunggu cetak resi.
          </p>
        </div>

        <div className={styles.orderRulesSection}>
          <div className={styles.orderRulesSectionHead}>
            <span className={styles.orderRulesLabel}>Task Packing &amp; Scan Resi</span>
          </div>

          <div className={styles.orderRulesSubField}>
            <label className={styles.orderRulesFieldLabel} htmlFor="order-packing-division">
              Divisi Tujuan
            </label>
            <select
              id="order-packing-division"
              className={styles.orderRulesSelect}
              value={packingDivision}
              onChange={(e) =>
                handleStageDivisionChange(
                  e.target.value,
                  packingAssigneeIds,
                  setPackingDivision,
                  setPackingAssigneeIds
                )
              }
              disabled={!canEdit || isSaving}
            >
              {divisionOptions.map((div) => (
                <option key={div.id} value={div.id}>
                  {div.label}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.orderRulesSubField}>
            <span className={styles.orderRulesFieldLabel}>PIC Staf (Bisa Lebih dari 1)</span>
            <PicCombobox
              multiple
              assignees={assignees}
              selectedIds={resolvedPackingIds}
              minSelected={1}
              preferredDivision={packingDivision}
              onSelectIds={(ids) => setPackingAssigneeIds(ids)}
              placeholder="Pilih PIC Staf..."
              disabled={!canEdit || isSaving}
            />
          </div>

          <p className={styles.orderRulesHint}>
            Otomatis aktif setelah resi dicetak hingga seluruh paket selesai discan.
          </p>
        </div>
      </div>

      {formError && <div className={styles.orderRulesError}>{formError}</div>}

      <div className={styles.orderRulesPreview}>
        {enableRollover ? (
          <>
            <div>
              <strong>Hingga pukul {cutoffTime} WIB:</strong> Pesanan lunas masuk antrean task{' '}
              <strong>Hari Ini</strong> (Kloter {slotsLabel} WIB).
            </div>
            <div>
              <strong>Lewat pukul {cutoffTime} WIB:</strong> Pesanan masuk antrean{' '}
              <strong>Besok · Kloter {firstSlot} WIB</strong> dan disembunyikan dari Board Hari Ini hingga pergantian hari.
            </div>
          </>
        ) : (
          <div>
            Pengalihan cut-off dinonaktifkan. Seluruh pesanan lunas langsung masuk ke task Hari Ini ({slotsLabel} WIB).
          </div>
        )}
        <div>
          <strong>Penanggung Jawab:</strong> Cetak Resi →{' '}
          <strong>
            {selectedPrintPics.length > 0
              ? selectedPrintPics.map((p) => p.name).join(', ')
              : 'Belum dipilih'}
          </strong>{' '}
          ({printDivLabel}) · Packing &amp; Scan →{' '}
          <strong>
            {selectedPackingPics.length > 0
              ? selectedPackingPics.map((p) => p.name).join(', ')
              : 'Belum dipilih'}
          </strong>{' '}
          ({packingDivLabel}).
        </div>
      </div>

      {canEdit && (
        <div className={styles.orderRulesActions}>
          <button type="submit" className={styles.btnPrimary} disabled={isSaving}>
            {isSaving ? 'Menyimpan...' : 'Simpan Aturan Order'}
          </button>
        </div>
      )}
    </form>
  );
}

export default function ManagementModule({
  activeSubTab = 'tasks', // 'tasks' | 'shifts' | 'schedules' | 'order_rules'
  onChangeSubTab,
  tasks,
  shifts,
  schedules,
  divisions,
  assignees = [],
  todayKey = '',
  orderAutomationSetting,
  onSaveOrderAutomationSetting,
  resolveDivisionLabel,
  resolveDivisionColor,
  canCreateTask,
  canUpdateTask,
  canDeleteTask,
  canCreateSchedule,
  canUpdateSchedule,
  canDeleteSchedule,
  onOpenCreateTask,
  onOpenEditTask,
  onOpenDetailTask,
  onUpdateTaskStatus,
  onDeleteTaskDirect,
  onBulkUpdateTasks,
  onBulkDeleteTasks,
  onDeleteShift,
  onDeleteSchedule,
  onConvertScheduleToTask,
}) {
  // Task Table Filters & Selection
  const [taskSearch, setTaskSearch] = useState('');
  const [taskStatusFilter, setTaskStatusFilter] = useState('ALL');
  const [taskDivisionFilter, setTaskDivisionFilter] = useState('ALL');
  const [taskShiftFilter, setTaskShiftFilter] = useState('ALL');
  const [taskTypeFilter, setTaskTypeFilter] = useState('ALL');
  const [selectedTaskIds, setSelectedTaskIds] = useState(() => new Set());
  const [bulkShiftTarget, setBulkShiftTarget] = useState('');

  // Schedule Table Filters
  const [schedShiftFilter, setSchedShiftFilter] = useState('ALL');
  const [schedDivisionFilter, setSchedDivisionFilter] = useState('ALL');

  const [confirmState, setConfirmState] = useState(null);
  const [isBusy, setIsBusy] = useState(false);

  const sortedShifts = useMemo(() => {
    return [...shifts].sort((a, b) => {
      if ((a.orderIndex ?? 0) !== (b.orderIndex ?? 0)) {
        return (a.orderIndex ?? 0) - (b.orderIndex ?? 0);
      }
      return (a.startTime || '').localeCompare(b.startTime || '');
    });
  }, [shifts]);

  const shiftMap = useMemo(() => {
    const map = new Map();
    for (const s of sortedShifts) map.set(s.id, s);
    return map;
  }, [sortedShifts]);

  const filteredTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return tasks.filter((t) => {
      if (q) {
        const matchTitle = t.title?.toLowerCase().includes(q);
        const matchDesc = t.description?.toLowerCase().includes(q);
        const picList = Array.isArray(t.assignedUsers) && t.assignedUsers.length > 0
          ? t.assignedUsers
          : t.assignedTo
          ? [t.assignedTo]
          : [];
        const matchPic = picList.some((u) => u?.name?.toLowerCase().includes(q));
        const matchLoc = t.location?.toLowerCase().includes(q);
        if (!matchTitle && !matchDesc && !matchPic && !matchLoc) return false;
      }
      if (taskStatusFilter !== 'ALL') {
        const isFutureScheduled = Boolean(
          t.batchInfo?.targetDateKey && todayKey && t.batchInfo.targetDateKey > todayKey
        );
        const isUrgent =
          !isFutureScheduled && (t.priority === 'URGENT' || t.taskType === 'ADHOC');
        if (taskStatusFilter === 'URGENT') {
          if (!isUrgent || t.status === 'COMPLETED') return false;
        } else if (taskStatusFilter === 'TODO') {
          if (t.status !== 'TODO' || isUrgent) return false;
        } else if (t.status !== taskStatusFilter) {
          return false;
        }
      }
      if (taskDivisionFilter !== 'ALL' && t.division !== taskDivisionFilter) return false;
      if (taskShiftFilter !== 'ALL') {
        if (taskShiftFilter === 'NONE' && t.shiftId) return false;
        if (taskShiftFilter !== 'NONE' && t.shiftId !== taskShiftFilter) return false;
      }
      if (taskTypeFilter !== 'ALL' && t.taskType !== taskTypeFilter) return false;
      return true;
    });
  }, [tasks, taskSearch, taskStatusFilter, taskDivisionFilter, taskShiftFilter, taskTypeFilter, todayKey]);

  const filteredSchedules = useMemo(() => {
    return schedules
      .filter((item) => {
        if (schedShiftFilter !== 'ALL' && item.shiftId !== schedShiftFilter) return false;
        if (schedDivisionFilter !== 'ALL' && item.division !== schedDivisionFilter) return false;
        return true;
      })
      .sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  }, [schedules, schedShiftFilter, schedDivisionFilter]);

  const showSelectionColumn = canUpdateTask || canDeleteTask;
  const visibleTaskIds = useMemo(() => filteredTasks.map((t) => t.id), [filteredTasks]);
  const allVisibleSelected =
    visibleTaskIds.length > 0 && visibleTaskIds.every((id) => selectedTaskIds.has(id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedTaskIds(new Set());
    } else {
      setSelectedTaskIds(new Set(visibleTaskIds));
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkStatus = async (status) => {
    const ids = Array.from(selectedTaskIds);
    if (ids.length === 0) return;
    setIsBusy(true);
    try {
      const ok = await onBulkUpdateTasks(ids, { status });
      if (ok) setSelectedTaskIds(new Set());
    } finally {
      setIsBusy(false);
    }
  };

  const handleBulkAssignShift = async (targetShiftId) => {
    const ids = Array.from(selectedTaskIds);
    if (ids.length === 0 || !targetShiftId) return;
    setIsBusy(true);
    try {
      const ok = await onBulkUpdateTasks(ids, {
        shiftId: targetShiftId === 'CLEAR' ? null : targetShiftId,
      });
      if (ok) {
        setSelectedTaskIds(new Set());
        setBulkShiftTarget('');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmState) return;
    setIsBusy(true);
    try {
      if (confirmState.type === 'task') {
        await onDeleteTaskDirect(confirmState.id);
      } else if (confirmState.type === 'bulk_tasks') {
        const ok = await onBulkDeleteTasks(confirmState.ids);
        if (ok) setSelectedTaskIds(new Set());
      } else if (confirmState.type === 'shift') {
        await onDeleteShift(confirmState.id);
      } else if (confirmState.type === 'schedule') {
        await onDeleteSchedule(confirmState.id);
      }
      setConfirmState(null);
    } finally {
      setIsBusy(false);
    }
  };

  const handleDuplicateTask = (task) => {
    onOpenCreateTask({
      title: `${task.title} (Salinan)`,
      description: task.description,
      division: task.division,
      taskType: task.taskType,
      priority: task.priority,
      routineTime: task.dueDate ? task.dueDate.replace('Hari Ini, ', '') : '08:00 WIB',
      location: task.location,
      shiftId: task.shiftId || '',
    });
  };

  const hasTaskFilters = Boolean(
    taskSearch.trim() ||
      taskStatusFilter !== 'ALL' ||
      taskDivisionFilter !== 'ALL' ||
      taskShiftFilter !== 'ALL' ||
      taskTypeFilter !== 'ALL'
  );

  const hasSchedFilters = Boolean(schedShiftFilter !== 'ALL' || schedDivisionFilter !== 'ALL');

  const handleResetTaskFilters = () => {
    setTaskSearch('');
    setTaskStatusFilter('ALL');
    setTaskDivisionFilter('ALL');
    setTaskShiftFilter('ALL');
    setTaskTypeFilter('ALL');
  };

  const handleResetSchedFilters = () => {
    setSchedShiftFilter('ALL');
    setSchedDivisionFilter('ALL');
  };

  const getTaskStatusSelectClass = (status) => {
    if (status === 'COMPLETED') return `${styles.manageStatusSelect} ${styles.manageStatusSelectDone}`;
    if (status === 'IN_PROGRESS')
      return `${styles.manageStatusSelect} ${styles.manageStatusSelectProgress}`;
    return `${styles.manageStatusSelect} ${styles.manageStatusSelectTodo}`;
  };

  const renderTaskStatusBadge = (task) => {
    const isFutureScheduled = Boolean(
      task.batchInfo?.targetDateKey && todayKey && task.batchInfo.targetDateKey > todayKey
    );
    const isUrgent = !isFutureScheduled && (task.priority === 'URGENT' || task.taskType === 'ADHOC');
    return (
      <span
        className={`${styles.statusPill} ${
          task.status === 'COMPLETED'
            ? styles.statusPillDone
            : task.status === 'IN_PROGRESS'
            ? styles.statusPillProgress
            : isUrgent
            ? styles.statusPillUrgent
            : styles.statusPillTodo
        }`}
      >
        {task.status === 'COMPLETED'
          ? 'Complete'
          : task.status === 'IN_PROGRESS'
          ? 'In Progress'
          : isUrgent
          ? 'Urgent'
          : 'To Do'}
      </span>
    );
  };

  const renderTaskActionButtons = (task) => (
    <div className={styles.tableRowActionGroup}>
      <button
        type="button"
        className={styles.iconActionBtn}
        onClick={() => onOpenDetailTask(task)}
        title="Lihat Detail SOP"
        aria-label={`Detail ${task.title}`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      </button>

      {canUpdateTask && (
        <button
          type="button"
          className={styles.iconActionBtn}
          onClick={() => onOpenEditTask(task)}
          title="Edit Tugas"
          aria-label={`Edit ${task.title}`}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
          </svg>
        </button>
      )}

      {canCreateTask && (
        <button
          type="button"
          className={styles.iconActionBtn}
          onClick={() => handleDuplicateTask(task)}
          title="Duplikat Tugas"
          aria-label={`Duplikat ${task.title}`}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        </button>
      )}

      {canDeleteTask && (
        <button
          type="button"
          className={`${styles.iconActionBtn} ${styles.iconActionBtnDanger}`}
          onClick={() =>
            setConfirmState({
              type: 'task',
              id: task.id,
              title: 'Hapus Tugas',
              message: `Hapus tugas "${task.title}" dari database?`,
            })
          }
          title="Hapus Tugas"
          aria-label={`Hapus ${task.title}`}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          </svg>
        </button>
      )}
    </div>
  );

  return (
    <div className={styles.viewContainer}>
      {/* Header Manajemen */}
      <div className={styles.viewHeader}>
        <div className={styles.viewTitleGroup}>
          <h2 className={styles.viewTitle}>Manajemen Task, Shift &amp; Jadwal</h2>
          <p className={styles.viewSubtitle}>
            Kelola daftar tugas, shift kerja, dan jadwal operasional harian yang tersinkron ke Board dan Shift Timeline.
          </p>
        </div>

        <div className={styles.viewActions}>
          {activeSubTab === 'tasks' && canCreateTask && (
            <button type="button" className={`${styles.btnPrimary} ${styles.managePrimaryCta}`} onClick={() => onOpenCreateTask()}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>Buat Task Baru</span>
            </button>
          )}
          {activeSubTab === 'shifts' && canCreateSchedule && (
            <Link href="/tasks/shifts/new" className={`${styles.btnPrimary} ${styles.managePrimaryCta}`}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>Tambah Variabel Shift</span>
            </Link>
          )}
          {activeSubTab === 'schedules' && canCreateSchedule && sortedShifts.length > 0 && (
            <Link
              href={`/tasks/schedules/new?shiftId=${sortedShifts[0].id}`}
              className={`${styles.btnPrimary} ${styles.managePrimaryCta}`}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>Set Jadwal Baru</span>
            </Link>
          )}
        </div>
      </div>

      {/* Unified Sub-Tab Bar (Single Navigation Control for Desktop & Mobile) */}
      <div className={styles.adminSubTabBar} role="tablist" aria-label="Kategori Manajemen">
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'tasks'}
          className={`${styles.adminSubTabBtn} ${
            activeSubTab === 'tasks' ? styles.adminSubTabBtnActive : ''
          }`}
          onClick={() => onChangeSubTab('tasks')}
        >
          <span>Daftar Task</span>
          <span className={styles.adminSubTabCount}>{tasks.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'shifts'}
          className={`${styles.adminSubTabBtn} ${
            activeSubTab === 'shifts' ? styles.adminSubTabBtnActive : ''
          }`}
          onClick={() => onChangeSubTab('shifts')}
        >
          <span>Variabel Shift</span>
          <span className={styles.adminSubTabCount}>{sortedShifts.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'schedules'}
          className={`${styles.adminSubTabBtn} ${
            activeSubTab === 'schedules' ? styles.adminSubTabBtnActive : ''
          }`}
          onClick={() => onChangeSubTab('schedules')}
        >
          <span>Jadwal Per Jam</span>
          <span className={styles.adminSubTabCount}>{schedules.length}</span>
        </button>

        {(canUpdateTask || canUpdateSchedule || canCreateSchedule) && (
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'order_rules'}
            className={`${styles.adminSubTabBtn} ${
              activeSubTab === 'order_rules' ? styles.adminSubTabBtnActive : ''
            }`}
            onClick={() => onChangeSubTab('order_rules')}
          >
            <span>Aturan Order</span>
            <span className={styles.adminSubTabCount}>
              {(orderAutomationSetting?.packingSlots || ['08:00', '15:00']).length} Kloter
            </span>
          </button>
        )}
      </div>

      {/* =====================================================================
          SUB-TAB 1: TABEL & KARTU MANAJEMEN TASK
          ===================================================================== */}
      {activeSubTab === 'tasks' && (
        <div className={styles.tableContainer}>
          <div className={styles.adminTableToolbar}>
            <div className={`${styles.searchBox} ${styles.manageSearchBox}`}>
              <svg className={styles.searchIcon} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                className={`${styles.searchInput} ${styles.manageSearchInput}`}
                placeholder="Cari judul task, SOP, PIC, lokasi..."
                value={taskSearch}
                onChange={(e) => setTaskSearch(e.target.value)}
              />
            </div>

            <div className={`${styles.scheduleTableFilters} ${styles.manageFilterGrid}`}>
              <select
                className={`${styles.filterPillSelectCompact} ${styles.manageFilterSelect}`}
                value={taskStatusFilter}
                onChange={(e) => setTaskStatusFilter(e.target.value)}
                aria-label="Filter Status Task"
              >
                <option value="ALL">Semua Status</option>
                <option value="TODO">To Do</option>
                <option value="URGENT">Urgent</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Complete</option>
              </select>

              <select
                className={`${styles.filterPillSelectCompact} ${styles.manageFilterSelect}`}
                value={taskDivisionFilter}
                onChange={(e) => setTaskDivisionFilter(e.target.value)}
                aria-label="Filter Divisi Task"
              >
                <option value="ALL">Semua Divisi</option>
                {divisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>

              <select
                className={`${styles.filterPillSelectCompact} ${styles.manageFilterSelect}`}
                value={taskShiftFilter}
                onChange={(e) => setTaskShiftFilter(e.target.value)}
                aria-label="Filter Shift Task"
              >
                <option value="ALL">Semua Shift</option>
                <option value="NONE">Tanpa Shift</option>
                {sortedShifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <select
                className={`${styles.filterPillSelectCompact} ${styles.manageFilterSelect}`}
                value={taskTypeFilter}
                onChange={(e) => setTaskTypeFilter(e.target.value)}
                aria-label="Filter Jenis Task"
              >
                <option value="ALL">Semua Jenis</option>
                <option value="ROUTINE">Rutin Harian</option>
                <option value="ADHOC">Dadakan</option>
              </select>
            </div>
          </div>

          <div className={styles.filterMetaBar}>
            <span className={styles.filterResultText}>
              Menampilkan <strong>{filteredTasks.length}</strong> dari {tasks.length} task
            </span>
            {hasTaskFilters && (
              <button
                type="button"
                className={styles.btnFilterReset}
                onClick={handleResetTaskFilters}
              >
                Reset Filter
              </button>
            )}
          </div>

          {/* Sticky Bulk Action Bar */}
          {selectedTaskIds.size > 0 && showSelectionColumn && (
            <div className={styles.bulkActionBar}>
              <span className={styles.bulkSelectedCount}>
                {selectedTaskIds.size} dipilih
              </span>

              <div className={styles.bulkActionButtons}>
                {canUpdateTask && (
                  <>
                    <button
                      type="button"
                      className={styles.btnTableMini}
                      onClick={() => handleBulkStatus('TODO')}
                      disabled={isBusy}
                    >
                      Set To Do
                    </button>
                    <button
                      type="button"
                      className={styles.btnTableMini}
                      onClick={() => handleBulkStatus('IN_PROGRESS')}
                      disabled={isBusy}
                    >
                      Set In Progress
                    </button>
                    <button
                      type="button"
                      className={styles.btnTableMini}
                      onClick={() => handleBulkStatus('COMPLETED')}
                      disabled={isBusy}
                    >
                      Set Complete
                    </button>

                    <select
                      className={styles.filterPillSelectCompact}
                      value={bulkShiftTarget}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBulkShiftTarget(val);
                        if (val) handleBulkAssignShift(val);
                      }}
                      disabled={isBusy}
                      aria-label="Pindah Shift Massal"
                    >
                      <option value="">Pindah ke Shift...</option>
                      {sortedShifts.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                      <option value="CLEAR">Lepas dari Shift</option>
                    </select>
                  </>
                )}

                {canDeleteTask && (
                  <button
                    type="button"
                    className={styles.btnBulkDanger}
                    disabled={isBusy}
                    onClick={() =>
                      setConfirmState({
                        type: 'bulk_tasks',
                        ids: Array.from(selectedTaskIds),
                        title: 'Hapus Tugas Terpilih',
                        message: `Hapus permanen ${selectedTaskIds.size} tugas terpilih dari database?`,
                      })
                    }
                  >
                    Hapus ({selectedTaskIds.size})
                  </button>
                )}

                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setSelectedTaskIds(new Set())}
                  disabled={isBusy}
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          {/* Desktop Table View (>= 768px) */}
          <div className={`${styles.tableResponsive} ${styles.manageDesktopTable}`}>
            <table className={styles.solidTable}>
              <thead>
                <tr>
                  {showSelectionColumn && (
                    <th className={styles.thCheck}>
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                        aria-label="Pilih semua tugas yang tampil"
                      />
                    </th>
                  )}
                  <th>Judul &amp; SOP</th>
                  <th>Jenis</th>
                  <th>Prioritas</th>
                  <th>Shift &amp; Jam</th>
                  <th>Divisi &amp; Lokasi</th>
                  <th>PIC Staf</th>
                  <th>Status</th>
                  <th className={styles.thActions}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={showSelectionColumn ? 9 : 8} className={styles.emptyTableState}>
                      <div className={styles.emptyTableInner}>
                        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M9 11l3 3L22 4" />
                          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                        </svg>
                        <div className={styles.emptyTableTitle}>
                          {tasks.length === 0
                            ? 'Belum ada data tugas'
                            : 'Tidak ada tugas yang sesuai filter'}
                        </div>
                        <div className={styles.emptyTableDesc}>
                          {tasks.length === 0
                            ? 'Tambahkan tugas pertama untuk mulai mengelola jadwal kerja harian tim.'
                            : 'Coba ubah kata kunci pencarian atau reset filter untuk melihat seluruh task.'}
                        </div>
                        {tasks.length === 0 && canCreateTask ? (
                          <button type="button" className={styles.btnPrimary} onClick={() => onOpenCreateTask()}>
                            Buat Task Baru
                          </button>
                        ) : hasTaskFilters ? (
                          <button type="button" className={styles.btnSecondary} onClick={handleResetTaskFilters}>
                            Reset Filter
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task) => {
                    const parentShift = task.shift || (task.shiftId ? shiftMap.get(task.shiftId) : null);
                    const isChecked = selectedTaskIds.has(task.id);
                    const divColor = resolveDivisionColor ? resolveDivisionColor(task.division) : null;

                    return (
                      <tr key={task.id} className={styles.tableRow}>
                        {showSelectionColumn && (
                          <td className={styles.tdCheck} onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSelectOne(task.id)}
                              aria-label={`Pilih ${task.title}`}
                            />
                          </td>
                        )}

                        <td className={styles.manageTaskTitleCol}>
                          <div className={styles.detailBold}>{task.title}</div>
                          <div className={`${styles.tableTaskDesc} ${styles.manageTaskDescClamp}`}>
                            {task.description}
                          </div>
                        </td>

                        <td>
                          {task.taskType === 'ROUTINE' ? (
                            <span className={styles.badgeRoutine}>Rutin</span>
                          ) : (
                            <span className={styles.badgeAdhoc}>Dadakan</span>
                          )}
                        </td>

                        <td>
                          <div className={styles.priorityDotGroup}>
                            <span
                              className={
                                task.priority === 'URGENT'
                                  ? styles.dotUrgent
                                  : task.priority === 'HIGH'
                                  ? styles.dotHigh
                                  : styles.dotNormal
                              }
                            />
                            <span
                              className={
                                task.priority === 'URGENT'
                                  ? styles.priorityTextUrgent
                                  : task.priority === 'HIGH'
                                  ? styles.priorityTextHigh
                                  : styles.priorityTextNormal
                              }
                            >
                              {task.priority === 'URGENT'
                                ? 'Urgent'
                                : task.priority === 'HIGH'
                                ? 'Tinggi'
                                : 'Normal'}
                            </span>
                          </div>
                        </td>

                        <td>
                          {parentShift ? (
                            <span className={styles.shiftTagPill}>{parentShift.name}</span>
                          ) : task.batchInfo?.targetDateKey && todayKey && task.batchInfo.targetDateKey > todayKey ? (
                            <span className={styles.scheduledTomorrowChip}>Terjadwal Besok</span>
                          ) : (
                            <span className={styles.tableTypeMuted}>Tanpa Shift</span>
                          )}
                          <div className={styles.tableSubDesc}>
                            {task.dueDate || 'Fleksibel'}
                          </div>
                        </td>

                        <td>
                          <span
                            ref={applyRoleColorRef(divColor)}
                            className={`${styles.badgeCategory} ${
                              divColor ? styles.badgeDivisionRole : ''
                            }`}
                          >
                            {resolveDivisionLabel(task.division)}
                          </span>
                          <div className={styles.tableLocationMuted}>{task.location}</div>
                        </td>

                        <td>
                          <TaskPicStack
                            users={task.assignedUsers}
                            fallbackUser={task.assignedTo}
                            size="xs"
                          />
                        </td>

                        <td onClick={(e) => e.stopPropagation()}>
                          {canUpdateTask ? (
                            <select
                              className={getTaskStatusSelectClass(task.status)}
                              value={task.status}
                              onChange={(e) => onUpdateTaskStatus(task.id, e.target.value)}
                              aria-label={`Status ${task.title}`}
                            >
                              <option value="TODO">To Do</option>
                              <option value="IN_PROGRESS">In Progress</option>
                              <option value="COMPLETED">Complete</option>
                            </select>
                          ) : (
                            renderTaskStatusBadge(task)
                          )}
                        </td>

                        <td onClick={(e) => e.stopPropagation()}>
                          {renderTaskActionButtons(task)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List View (< 768px) */}
          <div className={styles.mobileCardList}>
            {showSelectionColumn && filteredTasks.length > 0 && (
              <label className={styles.mobileCardSelectBar}>
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  aria-label="Pilih semua tugas yang tampil"
                />
                <span>Pilih semua ({filteredTasks.length} task)</span>
              </label>
            )}

            {filteredTasks.length === 0 ? (
              <div className={styles.mobileEmptyCard}>
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                <div className={styles.emptyTableTitle}>
                  {tasks.length === 0 ? 'Belum ada data tugas' : 'Tidak ada tugas yang sesuai filter'}
                </div>
                <div className={styles.emptyTableDesc}>
                  {tasks.length === 0
                    ? 'Tambahkan tugas pertama untuk mulai mengelola jadwal kerja harian tim.'
                    : 'Coba ubah kata kunci pencarian atau reset filter saat ini.'}
                </div>
                {tasks.length === 0 && canCreateTask ? (
                  <button type="button" className={styles.btnPrimary} onClick={() => onOpenCreateTask()}>
                    Buat Task Baru
                  </button>
                ) : hasTaskFilters ? (
                  <button type="button" className={styles.btnSecondary} onClick={handleResetTaskFilters}>
                    Reset Filter
                  </button>
                ) : null}
              </div>
            ) : (
              filteredTasks.map((task) => {
                const parentShift = task.shift || (task.shiftId ? shiftMap.get(task.shiftId) : null);
                const isChecked = selectedTaskIds.has(task.id);
                const divColor = resolveDivisionColor ? resolveDivisionColor(task.division) : null;

                return (
                  <article
                    key={task.id}
                    className={`${styles.mobileManageCard} ${
                      isChecked ? styles.mobileManageCardSelected : ''
                    }`}
                  >
                    <div className={styles.mobileCardTop}>
                      {showSelectionColumn && (
                        <input
                          type="checkbox"
                          className={styles.mobileCardCheck}
                          checked={isChecked}
                          onChange={() => toggleSelectOne(task.id)}
                          aria-label={`Pilih ${task.title}`}
                        />
                      )}
                      <div className={styles.mobileCardHeadText}>
                        <div className={styles.mobileCardTitle}>{task.title}</div>
                        {task.description && (
                          <div className={`${styles.tableTaskDesc} ${styles.manageTaskDescClamp}`}>
                            {task.description}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className={styles.mobileCardMeta}>
                      <span
                        ref={applyRoleColorRef(divColor)}
                        className={`${styles.badgeCategory} ${
                          divColor ? styles.badgeDivisionRole : ''
                        }`}
                      >
                        {resolveDivisionLabel(task.division)}
                      </span>

                      {task.taskType === 'ROUTINE' ? (
                        <span className={styles.badgeRoutine}>Rutin</span>
                      ) : (
                        <span className={styles.badgeAdhoc}>Dadakan</span>
                      )}

                      <span className={styles.priorityDotGroup}>
                        <span
                          className={
                            task.priority === 'URGENT'
                              ? styles.dotUrgent
                              : task.priority === 'HIGH'
                              ? styles.dotHigh
                              : styles.dotNormal
                          }
                        />
                        <span
                          className={
                            task.priority === 'URGENT'
                              ? styles.priorityTextUrgent
                              : task.priority === 'HIGH'
                              ? styles.priorityTextHigh
                              : styles.priorityTextNormal
                          }
                        >
                          {task.priority === 'URGENT'
                            ? 'Urgent'
                            : task.priority === 'HIGH'
                            ? 'Tinggi'
                            : 'Normal'}
                        </span>
                      </span>

                      {parentShift ? (
                        <span className={styles.shiftTagPill}>{parentShift.name}</span>
                      ) : task.batchInfo?.targetDateKey && todayKey && task.batchInfo.targetDateKey > todayKey ? (
                        <span className={styles.scheduledTomorrowChip}>Terjadwal Besok</span>
                      ) : null}
                    </div>

                    <div className={styles.mobileCardSubInfo}>
                      <span>{task.dueDate || 'Fleksibel'}</span>
                      <span>·</span>
                      <span>{task.location}</span>
                    </div>

                    <div className={styles.mobileCardFooter}>
                      <div className={styles.mobileCardLeftFoot}>
                        <TaskPicStack
                          users={task.assignedUsers}
                          fallbackUser={task.assignedTo}
                          size="xs"
                        />
                        {canUpdateTask ? (
                          <select
                            className={getTaskStatusSelectClass(task.status)}
                            value={task.status}
                            onChange={(e) => onUpdateTaskStatus(task.id, e.target.value)}
                            aria-label={`Status ${task.title}`}
                          >
                            <option value="TODO">To Do</option>
                            <option value="IN_PROGRESS">In Progress</option>
                            <option value="COMPLETED">Complete</option>
                          </select>
                        ) : (
                          renderTaskStatusBadge(task)
                        )}
                      </div>

                      {renderTaskActionButtons(task)}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 2: TABEL & KARTU VARIABEL SHIFT (INDUK SCHEDULE)
          ===================================================================== */}
      {activeSubTab === 'shifts' && (
        <div className={styles.tableContainer}>
          <div className={styles.tableHeaderBar}>
            <h3 className={styles.tableHeaderTitle}>Daftar Variabel Shift Induk</h3>
            <span className={styles.badgeCategory}>{sortedShifts.length} Variabel Shift</span>
          </div>

          <div className={`${styles.tableResponsive} ${styles.manageDesktopTable}`}>
            <table className={styles.solidTable}>
              <thead>
                <tr>
                  <th>Urutan</th>
                  <th>Nama Variabel Shift</th>
                  <th>Rentang Jam</th>
                  <th>Jadwal Terhubung</th>
                  <th>Task Terhubung</th>
                  {(canUpdateSchedule || canDeleteSchedule) && <th className={styles.thActions}>Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {sortedShifts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={styles.emptyTableState}>
                      <div className={styles.emptyTableInner}>
                        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="12" cy="12" r="10" />
                          <polyline points="12 6 12 12 16 14" />
                        </svg>
                        <div className={styles.emptyTableTitle}>Belum ada variabel shift</div>
                        <div className={styles.emptyTableDesc}>
                          Tambahkan variabel shift pertama untuk mengelompokkan jadwal operasional per jam.
                        </div>
                        {canCreateSchedule && (
                          <Link href="/tasks/shifts/new" className={styles.btnPrimary}>
                            Tambah Variabel Shift
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  sortedShifts.map((shift) => {
                    const schCount = schedules.filter((item) => item.shiftId === shift.id).length;
                    const tskCount = tasks.filter((t) => t.shiftId === shift.id).length;
                    return (
                      <tr key={shift.id} className={styles.tableRow}>
                        <td className={`${styles.detailBold} ${styles.tabularCell}`}>#{shift.orderIndex ?? 0}</td>
                        <td>
                          <div className={styles.shiftNameCell}>
                            <span className={`${styles.shiftColorDot} ${getShiftSwatchClass(shift.color)}`} />
                            <div>
                              <div className={styles.detailBold}>{shift.name}</div>
                              {shift.subtitle && (
                                <div className={styles.tableSubDesc}>{shift.subtitle}</div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`${styles.shiftHours} ${styles.tabularCell}`}>
                            {shift.startTime} - {shift.endTime} WIB
                          </span>
                        </td>
                        <td className={styles.tabularCell}>{schCount} jadwal rutin</td>
                        <td className={styles.tabularCell}>{tskCount} tugas aktif</td>
                        {(canUpdateSchedule || canDeleteSchedule) && (
                          <td>
                            <div className={styles.tableRowActionGroup}>
                              {canCreateSchedule && (
                                <Link
                                  href={`/tasks/schedules/new?shiftId=${shift.id}`}
                                  className={styles.btnTableMini}
                                >
                                  + Set Jadwal
                                </Link>
                              )}
                              {canUpdateSchedule && (
                                <Link
                                  href={`/tasks/shifts/${shift.id}`}
                                  className={styles.iconActionBtn}
                                  title="Edit Shift"
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M12 20h9" />
                                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                  </svg>
                                </Link>
                              )}
                              {canDeleteSchedule && (
                                <button
                                  type="button"
                                  className={`${styles.iconActionBtn} ${styles.iconActionBtnDanger}`}
                                  onClick={() =>
                                    setConfirmState({
                                      type: 'shift',
                                      id: shift.id,
                                      title: 'Hapus Variabel Shift',
                                      message: `Hapus "${shift.name}" beserta ${schCount} jadwal per jam di dalamnya?`,
                                    })
                                  }
                                  title="Hapus Shift"
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="3 6 5 6 21 6" />
                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                  </svg>
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className={styles.mobileCardList}>
            {sortedShifts.length === 0 ? (
              <div className={styles.mobileEmptyCard}>
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <div className={styles.emptyTableTitle}>Belum ada variabel shift</div>
                <div className={styles.emptyTableDesc}>
                  Tambahkan shift pertama untuk mengelompokkan jadwal operasional per jam.
                </div>
                {canCreateSchedule && (
                  <Link href="/tasks/shifts/new" className={styles.btnPrimary}>
                    Tambah Variabel Shift
                  </Link>
                )}
              </div>
            ) : (
              sortedShifts.map((shift) => {
                const schCount = schedules.filter((item) => item.shiftId === shift.id).length;
                const tskCount = tasks.filter((t) => t.shiftId === shift.id).length;
                return (
                  <article key={shift.id} className={styles.mobileManageCard}>
                    <div className={styles.mobileCardTop}>
                      <span className={`${styles.shiftColorDot} ${getShiftSwatchClass(shift.color)}`} />
                      <div className={styles.mobileCardHeadText}>
                        <div className={styles.mobileCardTitle}>
                          #{shift.orderIndex ?? 0} {shift.name}
                        </div>
                        {shift.subtitle && <div className={styles.tableSubDesc}>{shift.subtitle}</div>}
                      </div>
                      <span className={`${styles.shiftHours} ${styles.tabularCell}`}>
                        {shift.startTime} - {shift.endTime} WIB
                      </span>
                    </div>

                    <div className={styles.mobileCardSubInfo}>
                      <span>{schCount} jadwal rutin</span>
                      <span>·</span>
                      <span>{tskCount} tugas aktif</span>
                    </div>

                    {(canUpdateSchedule || canDeleteSchedule) && (
                      <div className={styles.mobileCardFooter}>
                        {canCreateSchedule ? (
                          <Link
                            href={`/tasks/schedules/new?shiftId=${shift.id}`}
                            className={styles.btnTableMini}
                          >
                            + Set Jadwal
                          </Link>
                        ) : (
                          <span />
                        )}
                        <div className={styles.tableRowActionGroup}>
                          {canUpdateSchedule && (
                            <Link
                              href={`/tasks/shifts/${shift.id}`}
                              className={styles.iconActionBtn}
                              title="Edit Shift"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M12 20h9" />
                                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                              </svg>
                            </Link>
                          )}
                          {canDeleteSchedule && (
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${styles.iconActionBtnDanger}`}
                              onClick={() =>
                                setConfirmState({
                                  type: 'shift',
                                  id: shift.id,
                                  title: 'Hapus Variabel Shift',
                                  message: `Hapus "${shift.name}" beserta ${schCount} jadwal per jam di dalamnya?`,
                                })
                              }
                              title="Hapus Shift"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="3 6 5 6 21 6" />
                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                              </svg>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 3: TABEL & KARTU MASTER SCHEDULE (JADWAL PER JAM)
          ===================================================================== */}
      {activeSubTab === 'schedules' && (
        <div className={styles.tableContainer}>
          <div className={styles.tableHeaderBar}>
            <h3 className={styles.tableHeaderTitle}>Master Jadwal Operasional Per Jam</h3>
            <div className={`${styles.scheduleTableFilters} ${styles.manageScheduleFilterGrid}`}>
              <select
                className={`${styles.filterPillSelectCompact} ${styles.manageFilterSelect}`}
                value={schedShiftFilter}
                onChange={(e) => setSchedShiftFilter(e.target.value)}
                aria-label="Filter Shift Jadwal"
              >
                <option value="ALL">Semua Shift</option>
                {sortedShifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <select
                className={`${styles.filterPillSelectCompact} ${styles.manageFilterSelect}`}
                value={schedDivisionFilter}
                onChange={(e) => setSchedDivisionFilter(e.target.value)}
                aria-label="Filter Divisi Jadwal"
              >
                <option value="ALL">Semua Divisi</option>
                {divisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>

              {hasSchedFilters && (
                <button
                  type="button"
                  className={styles.btnFilterReset}
                  onClick={handleResetSchedFilters}
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className={`${styles.tableResponsive} ${styles.manageDesktopTable}`}>
            <table className={styles.solidTable}>
              <thead>
                <tr>
                  <th>Jam</th>
                  <th>Induk Shift</th>
                  <th>Aktivitas Jadwal</th>
                  <th>Divisi</th>
                  <th>PIC &amp; Lokasi</th>
                  <th>Status</th>
                  {(canCreateTask || canUpdateSchedule || canDeleteSchedule) && (
                    <th className={styles.thActions}>Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredSchedules.length === 0 ? (
                  <tr>
                    <td colSpan={7} className={styles.emptyTableState}>
                      <div className={styles.emptyTableInner}>
                        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="3" y="4" width="18" height="18" rx="2" />
                          <line x1="16" y1="2" x2="16" y2="6" />
                          <line x1="8" y1="2" x2="8" y2="6" />
                          <line x1="3" y1="10" x2="21" y2="10" />
                        </svg>
                        <div className={styles.emptyTableTitle}>
                          {schedules.length === 0
                            ? 'Belum ada jadwal rutin'
                            : 'Tidak ada jadwal yang sesuai filter'}
                        </div>
                        <div className={styles.emptyTableDesc}>
                          {schedules.length === 0
                            ? 'Tambahkan jadwal rutin per jam agar tim mengikuti rutinitas harian secara terstruktur.'
                            : 'Reset filter shift atau divisi untuk menampilkan seluruh jadwal.'}
                        </div>
                        {schedules.length === 0 && canCreateSchedule && sortedShifts.length > 0 ? (
                          <Link
                            href={`/tasks/schedules/new?shiftId=${sortedShifts[0].id}`}
                            className={styles.btnPrimary}
                          >
                            Set Jadwal Baru
                          </Link>
                        ) : hasSchedFilters ? (
                          <button type="button" className={styles.btnSecondary} onClick={handleResetSchedFilters}>
                            Reset Filter
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredSchedules.map((item) => {
                    const parentShift = item.shift || shiftMap.get(item.shiftId);
                    const divColor = resolveDivisionColor ? resolveDivisionColor(item.division) : null;
                    return (
                      <tr key={item.id} className={styles.tableRow}>
                        <td className={`${styles.detailBold} ${styles.tabularCell}`}>{item.time} WIB</td>
                        <td>
                          {parentShift ? (
                            <span className={styles.shiftTagPill}>{parentShift.name}</span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td>
                          <div className={styles.detailBold}>{item.title}</div>
                          {item.description && (
                            <div className={`${styles.tableSubDesc} ${styles.manageTaskDescClamp}`}>
                              {item.description}
                            </div>
                          )}
                        </td>
                        <td>
                          <span
                            ref={applyRoleColorRef(divColor)}
                            className={`${styles.badgeCategory} ${
                              divColor ? styles.badgeDivisionRole : ''
                            }`}
                          >
                            {resolveDivisionLabel(item.division)}
                          </span>
                        </td>
                        <td>
                          <div>{item.picName || '-'}</div>
                          <div className={styles.tableSubDesc}>{item.location || 'Area Farm'}</div>
                        </td>
                        <td>
                          <span
                            className={`${styles.statusPill} ${
                              item.isActive === false ? styles.statusPillTodo : styles.statusPillDone
                            }`}
                          >
                            {item.isActive === false ? 'Dijeda' : 'Aktif'}
                          </span>
                        </td>
                        {(canCreateTask || canUpdateSchedule || canDeleteSchedule) && (
                          <td>
                            <div className={styles.tableRowActionGroup}>
                              {canCreateTask && (
                                <button
                                  type="button"
                                  className={styles.btnTableMini}
                                  onClick={() => onConvertScheduleToTask(item, parentShift)}
                                  title="Terbitkan sebagai task di Board hari ini"
                                >
                                  + Terbitkan Task
                                </button>
                              )}
                              {canUpdateSchedule && (
                                <Link
                                  href={`/tasks/schedules/${item.id}`}
                                  className={styles.iconActionBtn}
                                  title="Edit Jadwal"
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M12 20h9" />
                                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                  </svg>
                                </Link>
                              )}
                              {canDeleteSchedule && (
                                <button
                                  type="button"
                                  className={`${styles.iconActionBtn} ${styles.iconActionBtnDanger}`}
                                  onClick={() =>
                                    setConfirmState({
                                      type: 'schedule',
                                      id: item.id,
                                      title: 'Hapus Jadwal',
                                      message: `Hapus jadwal "${item.time} — ${item.title}"?`,
                                    })
                                  }
                                  title="Hapus Jadwal"
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="3 6 5 6 21 6" />
                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                  </svg>
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className={styles.mobileCardList}>
            {filteredSchedules.length === 0 ? (
              <div className={styles.mobileEmptyCard}>
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                <div className={styles.emptyTableTitle}>
                  {schedules.length === 0 ? 'Belum ada jadwal rutin' : 'Tidak ada jadwal yang sesuai filter'}
                </div>
                <div className={styles.emptyTableDesc}>
                  {schedules.length === 0
                    ? 'Set jadwal baru untuk menyusun jadwal operasional harian.'
                    : 'Reset filter untuk menampilkan seluruh jadwal.'}
                </div>
                {hasSchedFilters && (
                  <button type="button" className={styles.btnSecondary} onClick={handleResetSchedFilters}>
                    Reset Filter
                  </button>
                )}
              </div>
            ) : (
              filteredSchedules.map((item) => {
                const parentShift = item.shift || shiftMap.get(item.shiftId);
                const divColor = resolveDivisionColor ? resolveDivisionColor(item.division) : null;
                return (
                  <article key={item.id} className={styles.mobileManageCard}>
                    <div className={styles.mobileCardTop}>
                      <span className={`${styles.shiftHours} ${styles.tabularCell}`}>{item.time} WIB</span>
                      <div className={styles.mobileCardHeadText}>
                        <div className={styles.mobileCardTitle}>{item.title}</div>
                        {item.description && (
                          <div className={`${styles.tableSubDesc} ${styles.manageTaskDescClamp}`}>
                            {item.description}
                          </div>
                        )}
                      </div>
                      <span
                        className={`${styles.statusPill} ${
                          item.isActive === false ? styles.statusPillTodo : styles.statusPillDone
                        }`}
                      >
                        {item.isActive === false ? 'Dijeda' : 'Aktif'}
                      </span>
                    </div>

                    <div className={styles.mobileCardMeta}>
                      {parentShift && <span className={styles.shiftTagPill}>{parentShift.name}</span>}
                      <span
                        ref={applyRoleColorRef(divColor)}
                        className={`${styles.badgeCategory} ${
                          divColor ? styles.badgeDivisionRole : ''
                        }`}
                      >
                        {resolveDivisionLabel(item.division)}
                      </span>
                    </div>

                    <div className={styles.mobileCardSubInfo}>
                      <span>{item.picName || '-'}</span>
                      <span>·</span>
                      <span>{item.location || 'Area Farm'}</span>
                    </div>

                    {(canCreateTask || canUpdateSchedule || canDeleteSchedule) && (
                      <div className={styles.mobileCardFooter}>
                        {canCreateTask ? (
                          <button
                            type="button"
                            className={styles.btnTableMini}
                            onClick={() => onConvertScheduleToTask(item, parentShift)}
                          >
                            + Terbitkan Task
                          </button>
                        ) : (
                          <span />
                        )}
                        <div className={styles.tableRowActionGroup}>
                          {canUpdateSchedule && (
                            <Link
                              href={`/tasks/schedules/${item.id}`}
                              className={styles.iconActionBtn}
                              title="Edit Jadwal"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M12 20h9" />
                                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                              </svg>
                            </Link>
                          )}
                          {canDeleteSchedule && (
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${styles.iconActionBtnDanger}`}
                              onClick={() =>
                                setConfirmState({
                                  type: 'schedule',
                                  id: item.id,
                                  title: 'Hapus Jadwal',
                                  message: `Hapus jadwal "${item.time} — ${item.title}"?`,
                                })
                              }
                              title="Hapus Jadwal"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="3 6 5 6 21 6" />
                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                              </svg>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 4: ATURAN ANTREAN ORDER (KLOTER PACKING & CUT-OFF)
          ===================================================================== */}
      {activeSubTab === 'order_rules' && (
        <OrderAutomationSettingsPanel
          key={[
            orderAutomationSetting?.updatedAt || '',
            (orderAutomationSetting?.packingSlots || []).join(','),
            orderAutomationSetting?.printDivision || '',
            orderAutomationSetting?.printAssigneeId || '',
            orderAutomationSetting?.packingDivision || '',
            orderAutomationSetting?.packingAssigneeId || '',
          ].join('|')}
          initialSetting={orderAutomationSetting}
          divisions={divisions}
          assignees={assignees}
          canEdit={canUpdateTask || canUpdateSchedule || canCreateSchedule}
          onSave={onSaveOrderAutomationSetting}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || 'Konfirmasi Hapus'}
        message={confirmState?.message || ''}
        confirmLabel="Hapus"
        isBusy={isBusy}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
