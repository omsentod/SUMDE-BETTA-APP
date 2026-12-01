'use client';

import { useMemo } from 'react';
import { getNextStepTaskStatus } from '@/lib/taskValidation';
import { applyRoleColorRef } from '@/lib/taskConstants';
import TaskPicStack from './TaskPicStack';
import styles from './tasks.module.css';

function extractHHmm(str) {
  if (!str || typeof str !== 'string') return null;
  const m = str.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (!m) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function toMinutes(hhmm) {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function getBorderClass(color) {
  switch (color) {
    case '#2563EB':
      return styles.shiftBorderBlue;
    case '#059669':
      return styles.shiftBorderEmerald;
    case '#D97706':
      return styles.shiftBorderAmber;
    case '#7C3AED':
      return styles.shiftBorderViolet;
    case '#475569':
      return styles.shiftBorderSlate;
    default:
      return styles.shiftBorderOrange;
  }
}

export default function ScheduleTimelineView({
  tasks,
  shifts,
  resolveDivisionLabel,
  resolveDivisionColor,
  onSelectTask,
  onToggleComplete,
}) {
  const { urgentTasks, shiftGroups, flexibleTasks } = useMemo(() => {
    const sortedShifts = [...shifts].sort((a, b) => {
      if ((a.orderIndex ?? 0) !== (b.orderIndex ?? 0)) {
        return (a.orderIndex ?? 0) - (b.orderIndex ?? 0);
      }
      return (a.startTime || '').localeCompare(b.startTime || '');
    });

    const urgent = [];
    const byShift = new Map(sortedShifts.map((s) => [s.id, []]));
    const flexible = [];

    for (const task of tasks) {
      if ((task.taskType === 'ADHOC' || task.priority === 'URGENT') && task.status !== 'COMPLETED' && !task.shiftId) {
        urgent.push(task);
        continue;
      }

      const taskTime = extractHHmm(task.dueDate) || extractHHmm(task.routineSchedule);
      let targetShiftId = task.shiftId && byShift.has(task.shiftId) ? task.shiftId : null;

      // Jika task belum dikaitkan secara manual ke shiftId, cocokkan otomatis berdasarkan jamnya
      if (!targetShiftId && taskTime) {
        const mins = toMinutes(taskTime);
        for (const s of sortedShifts) {
          const start = toMinutes(s.startTime);
          const end = toMinutes(s.endTime);
          if (start !== null && end !== null && mins !== null && mins >= start && mins <= end) {
            targetShiftId = s.id;
            break;
          }
        }
      }

      if (targetShiftId) {
        byShift.get(targetShiftId).push({ ...task, _timeKey: taskTime || '99:99' });
      } else {
        flexible.push({ ...task, _timeKey: taskTime || '99:99' });
      }
    }

    const groups = sortedShifts.map((s) => {
      const items = (byShift.get(s.id) || []).sort((a, b) =>
        a._timeKey.localeCompare(b._timeKey)
      );
      return {
        shift: s,
        items,
        doneCount: items.filter((t) => t.status === 'COMPLETED').length,
      };
    });

    flexible.sort((a, b) => a._timeKey.localeCompare(b._timeKey));

    return {
      urgentTasks: urgent,
      shiftGroups: groups,
      flexibleTasks: flexible,
    };
  }, [tasks, shifts]);

  const renderTaskRow = (task) => {
    const isDone = task.status === 'COMPLETED';
    const isInProgress = task.status === 'IN_PROGRESS';
    const timeLabel = extractHHmm(task.dueDate) || extractHHmm(task.routineSchedule);
    const stepActionLabel = isDone
      ? 'Ubah ke To Do'
      : isInProgress
      ? 'Ubah ke Complete'
      : 'Ubah ke In Progress';

    return (
      <div
        key={task.id}
        className={`${styles.timelineTaskRow} ${isDone ? styles.timelineTaskRowDone : ''}`}
        onClick={() => onSelectTask(task)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectTask(task);
          }
        }}
      >
        <div
          className={styles.timelineCheckWrap}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className={`${styles.checkboxBtn} ${
              isDone
                ? styles.checkboxBtnChecked
                : isInProgress
                ? styles.checkboxBtnInProgress
                : ''
            }`}
            onClick={() => onToggleComplete(task.id, getNextStepTaskStatus(task.status))}
            aria-label={stepActionLabel}
            title={stepActionLabel}
          >
            {isDone ? (
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            ) : isInProgress ? (
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
                <line x1="6" y1="12" x2="18" y2="12" />
              </svg>
            ) : null}
          </button>
        </div>

        <div className={styles.timelineTimeCol}>
          <span className={styles.timelineTimeBadge}>
            {timeLabel ? `${timeLabel} WIB` : 'Segera'}
          </span>
        </div>

        <div className={styles.timelineBodyCol}>
          <div className={`${styles.timelineTitle} ${isDone ? styles.cardTitleDone : ''}`}>
            {task.title}
          </div>
          <div className={styles.timelineMetaLine}>
            {(() => {
              const divColor = resolveDivisionColor ? resolveDivisionColor(task.division) : null;
              return (
                <span
                  ref={applyRoleColorRef(divColor)}
                  className={`${styles.badgeCategory} ${
                    divColor ? styles.badgeDivisionRole : ''
                  }`}
                >
                  {resolveDivisionLabel(task.division)}
                </span>
              );
            })()}
            {task.taskType === 'ADHOC' ? (
              <span className={styles.badgeAdhoc}>Dadakan</span>
            ) : (
              <span className={styles.badgeRoutine}>Rutin</span>
            )}
            <span className={styles.timelineLocText}>{task.location}</span>
          </div>
        </div>

        <div className={styles.timelineRightCol}>
          <TaskPicStack
            users={task.assignedUsers}
            fallbackUser={task.assignedTo}
            size="xs"
          />
          <span
            className={`${styles.statusPill} ${
              isDone
                ? styles.statusPillDone
                : task.status === 'IN_PROGRESS'
                ? styles.statusPillProgress
                : task.priority === 'URGENT' || task.taskType === 'ADHOC'
                ? styles.statusPillUrgent
                : styles.statusPillTodo
            }`}
          >
            {isDone
              ? 'Complete'
              : task.status === 'IN_PROGRESS'
              ? 'In Progress'
              : task.priority === 'URGENT' || task.taskType === 'ADHOC'
              ? 'Urgent'
              : 'To Do'}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className={styles.workspaceWrapper}>
      <div className={styles.timelineContainer}>
        {/* 1. Urgent / Ad-hoc Highlight Block */}
        {urgentTasks.length > 0 && (
          <section className={`${styles.timelineShiftCard} ${styles.timelineUrgentCard}`}>
            <div className={styles.timelineShiftHeader}>
              <div>
                <h3 className={styles.timelineShiftTitle}>Urgent</h3>
                <p className={styles.timelineShiftSub}>
                  Tugas prioritas tinggi di luar jadwal rutin yang perlu segera dikerjakan.
                </p>
              </div>
              <span className={styles.statusPillUrgent}>{urgentTasks.length} Tugas</span>
            </div>
            <div className={styles.timelineRowsList}>
              {urgentTasks.map(renderTaskRow)}
            </div>
          </section>
        )}

        {/* 2. Shift-grouped chronological timelines */}
        {shiftGroups.map(({ shift, items, doneCount }) => (
          <section
            key={shift.id}
            className={`${styles.timelineShiftCard} ${getBorderClass(shift.color)}`}
          >
            <div className={styles.timelineShiftHeader}>
              <div>
                <div className={styles.timelineShiftTitleRow}>
                  <h3 className={styles.timelineShiftTitle}>
                    {shift.name}
                    {shift.subtitle ? ` — ${shift.subtitle}` : ''}
                  </h3>
                  <span className={styles.shiftHours}>
                    {shift.startTime} - {shift.endTime} WIB
                  </span>
                </div>
                <p className={styles.timelineShiftSub}>
                  {items.length === 0
                    ? 'Belum ada tugas pada rentang jam shift ini'
                    : `${doneCount} / ${items.length} Complete`}
                </p>
              </div>
              <span className={styles.columnBadge}>{items.length}</span>
            </div>

            {items.length > 0 && (
              <div className={styles.timelineRowsList}>
                {items.map(renderTaskRow)}
              </div>
            )}
          </section>
        ))}

        {/* 3. Flexible / Unassigned Shift Tasks */}
        {flexibleTasks.length > 0 && (
          <section className={styles.timelineShiftCard}>
            <div className={styles.timelineShiftHeader}>
              <div>
                <h3 className={styles.timelineShiftTitle}>Jadwal Fleksibel / Lintas Jam</h3>
                <p className={styles.timelineShiftSub}>
                  Tugas berkala atau di luar rentang jam shift utama
                </p>
              </div>
              <span className={styles.columnBadge}>{flexibleTasks.length}</span>
            </div>
            <div className={styles.timelineRowsList}>
              {flexibleTasks.map(renderTaskRow)}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
