export const TASK_TIMEZONE = 'Asia/Jakarta';

const WIB_KEY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: TASK_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const WIB_DISPLAY_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  timeZone: TASK_TIMEZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const WIB_SHORT_CHIP_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  timeZone: TASK_TIMEZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const UTC_SHORT_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const UTC_WEEKDAY_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateKey(value) {
  return typeof value === 'string' && DATE_KEY_REGEX.test(value);
}

export function toWibDateKey(input) {
  if (!input) return null;
  if (isValidDateKey(input)) return input;
  const parsed = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(parsed.getTime())) return null;
  return WIB_KEY_FORMATTER.format(parsed);
}

export function formatWibDisplayDate(input = new Date()) {
  const parsed = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(parsed.getTime())) return '';
  return WIB_DISPLAY_FORMATTER.format(parsed);
}

export function formatWibCompactDate(input = new Date()) {
  const parsed = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(parsed.getTime())) return '';
  return WIB_SHORT_CHIP_FORMATTER.format(parsed);
}

export function formatDateKeyLabel(dateKey, includeWeekday = false) {
  if (!isValidDateKey(dateKey)) return '-';
  const dt = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return dateKey;
  return includeWeekday ? UTC_WEEKDAY_FORMATTER.format(dt) : UTC_SHORT_FORMATTER.format(dt);
}

export function shiftDateKey(dateKey, deltaDays) {
  if (!isValidDateKey(dateKey)) return dateKey;
  const dt = new Date(`${dateKey}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function getWeekStartKey(dateKey) {
  if (!isValidDateKey(dateKey)) return dateKey;
  const dt = new Date(`${dateKey}T12:00:00Z`);
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon, ...
  const diffToMonday = (day + 6) % 7;
  return shiftDateKey(dateKey, -diffToMonday);
}

export function getMonthStartKey(dateKey) {
  if (!isValidDateKey(dateKey)) return dateKey;
  return `${dateKey.slice(0, 7)}-01`;
}

export function getPreviousWeekRange(todayKey) {
  const thisMonday = getWeekStartKey(todayKey);
  const lastSunday = shiftDateKey(thisMonday, -1);
  const lastMonday = shiftDateKey(thisMonday, -7);
  return { fromKey: lastMonday, toKey: lastSunday };
}

export function getPreviousMonthRange(todayKey) {
  if (!isValidDateKey(todayKey)) return { fromKey: todayKey, toKey: todayKey };
  const thisMonthStart = getMonthStartKey(todayKey);
  const lastMonthEnd = shiftDateKey(thisMonthStart, -1);
  const lastMonthStart = getMonthStartKey(lastMonthEnd);
  return { fromKey: lastMonthStart, toKey: lastMonthEnd };
}

export function countDaysInclusive(fromKey, toKey) {
  if (!isValidDateKey(fromKey) || !isValidDateKey(toKey)) return 1;
  const fromMs = new Date(`${fromKey}T12:00:00Z`).getTime();
  const toMs = new Date(`${toKey}T12:00:00Z`).getTime();
  if (toMs < fromMs) return 1;
  return Math.floor((toMs - fromMs) / 86400000) + 1;
}

export function computeReportDateRange(preset, customFrom, customTo, now = new Date()) {
  const todayKey = toWibDateKey(now);

  if (preset === 'today') {
    return {
      preset: 'today',
      label: 'Hari Ini',
      fromKey: todayKey,
      toKey: todayKey,
      todayKey,
      dayCount: 1,
    };
  }

  if (preset === 'yesterday') {
    const yesterdayKey = shiftDateKey(todayKey, -1);
    return {
      preset: 'yesterday',
      label: 'Kemarin',
      fromKey: yesterdayKey,
      toKey: yesterdayKey,
      todayKey,
      dayCount: 1,
    };
  }

  if (preset === 'week') {
    const fromKey = getWeekStartKey(todayKey);
    return {
      preset: 'week',
      label: 'Minggu Ini',
      fromKey,
      toKey: todayKey,
      todayKey,
      dayCount: countDaysInclusive(fromKey, todayKey),
    };
  }

  if (preset === '7d') {
    const fromKey = shiftDateKey(todayKey, -6);
    return {
      preset: '7d',
      label: '7 Hari Terakhir',
      fromKey,
      toKey: todayKey,
      todayKey,
      dayCount: 7,
    };
  }

  if (preset === 'month') {
    const fromKey = getMonthStartKey(todayKey);
    return {
      preset: 'month',
      label: 'Bulan Ini',
      fromKey,
      toKey: todayKey,
      todayKey,
      dayCount: countDaysInclusive(fromKey, todayKey),
    };
  }

  let fromKey = isValidDateKey(customFrom) ? customFrom : shiftDateKey(todayKey, -6);
  let toKey = isValidDateKey(customTo) ? customTo : todayKey;

  if (toKey > todayKey) toKey = todayKey;
  if (fromKey > todayKey) fromKey = todayKey;
  if (fromKey > toKey) {
    const swap = fromKey;
    fromKey = toKey;
    toKey = swap;
  }

  return {
    preset: 'custom',
    label: 'Kustom',
    fromKey,
    toKey,
    todayKey,
    dayCount: countDaysInclusive(fromKey, toKey),
  };
}

export function formatPeriodDescription(range) {
  if (!range) return '';
  if (range.fromKey === range.toKey) {
    const prefix =
      range.fromKey === range.todayKey
        ? 'Hari Ini'
        : range.fromKey === shiftDateKey(range.todayKey, -1)
        ? 'Kemarin'
        : 'Tanggal';
    return `${prefix} • ${formatDateKeyLabel(range.fromKey, true)}`;
  }
  return `${formatDateKeyLabel(range.fromKey)} – ${formatDateKeyLabel(range.toKey)} (${range.dayCount} hari)`;
}

export function resolveTaskCompletionDateKey(task) {
  if (!task || task.status !== 'COMPLETED') return null;
  if (task.completedTimestamp) return toWibDateKey(task.completedTimestamp);
  if (task.updatedAt) return toWibDateKey(task.updatedAt);
  return null;
}

export function evaluateTaskInRange(task, fromKey, toKey, todayKey) {
  if (!task) return { included: false, effectiveStatus: 'TODO', isRoutineHistoryNote: false };

  const compKey = resolveTaskCompletionDateKey(task);
  const createdKey = toWibDateKey(task.createdAt) || todayKey;
  const targetDateKey = isValidDateKey(task.batchInfo?.targetDateKey)
    ? task.batchInfo.targetDateKey
    : null;
  const hasTimestampHistory = Boolean(task.createdAt || task.completedTimestamp || task.updatedAt);
  const isTodayOnly = fromKey === todayKey && toKey === todayKey;

  if (isTodayOnly) {
    if (targetDateKey && targetDateKey > todayKey) {
      return {
        included: false,
        effectiveStatus: task.status,
        isRoutineHistoryNote: false,
      };
    }

    if (task.taskType === 'ROUTINE') {
      const included = !hasTimestampHistory || createdKey <= todayKey;
      const effectiveStatus =
        task.status === 'COMPLETED'
          ? !compKey || compKey === todayKey
            ? 'COMPLETED'
            : 'TODO'
          : task.status;
      return { included, effectiveStatus, isRoutineHistoryNote: false };
    }

    // ADHOC task on today view: active open/overdue, created today, or completed today
    const isCompletedEarlier =
      task.status === 'COMPLETED' && compKey !== null && compKey !== todayKey;
    const included = !isCompletedEarlier;
    return {
      included,
      effectiveStatus: task.status,
      isRoutineHistoryNote: false,
    };
  }

  if (targetDateKey && targetDateKey > toKey) {
    return {
      included: false,
      effectiveStatus: task.status,
      isRoutineHistoryNote: false,
    };
  }

  // Historical / multi-day range
  if (task.taskType === 'ROUTINE') {
    const included = !hasTimestampHistory || createdKey <= toKey;
    let effectiveStatus = task.status;
    if (task.status === 'COMPLETED' && compKey) {
      effectiveStatus = compKey >= fromKey && compKey <= toKey ? 'COMPLETED' : 'TODO';
    }
    return {
      included,
      effectiveStatus,
      isRoutineHistoryNote: true,
    };
  }

  // ADHOC task in historical / multi-day range
  const createdInRange = createdKey >= fromKey && createdKey <= toKey;
  const completedInRange = Boolean(compKey && compKey >= fromKey && compKey <= toKey);
  const openDuringRange = task.status !== 'COMPLETED' && createdKey <= toKey;
  const included = !hasTimestampHistory || createdInRange || completedInRange || openDuringRange;

  let effectiveStatus = task.status;
  if (task.status === 'COMPLETED' && compKey) {
    effectiveStatus = completedInRange ? 'COMPLETED' : 'TODO';
  }

  return {
    included,
    effectiveStatus,
    isRoutineHistoryNote: false,
  };
}

export function filterTasksForToday(tasks, todayKey) {
  const result = [];
  for (const task of tasks) {
    const evalResult = evaluateTaskInRange(task, todayKey, todayKey, todayKey);
    if (evalResult.included) {
      result.push({ ...task, effectiveStatus: evalResult.effectiveStatus });
    }
  }
  return result;
}

export function extractHHmm(str) {
  if (!str || typeof str !== 'string') return null;
  const match = str.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (!match) return null;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export function hhmmToMinutes(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const match = hhmm.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function getWibCurrentMinutes(now = new Date()) {
  const parsed = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(parsed.getTime())) return 0;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TASK_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(parsed);
  const hourStr = parts.find((p) => p.type === 'hour')?.value || '00';
  const minStr = parts.find((p) => p.type === 'minute')?.value || '00';
  const hour = Number(hourStr) === 24 ? 0 : Number(hourStr);
  const min = Number(minStr);
  return hour * 60 + min;
}

export function resolveTaskCutoffMeta(task) {
  if (!task) {
    return {
      cutoffTime: '23:59',
      cutoffSource: 'END_OF_DAY',
      scheduleTime: null,
      shiftEndTime: null,
    };
  }

  const scheduleTime = extractHHmm(task.dueDate) || extractHHmm(task.routineSchedule);
  const shiftEndTime = extractHHmm(task.shiftEndTime) || extractHHmm(task.shift?.endTime);
  const storedCutoff = extractHHmm(task.cutoffTime);

  if (shiftEndTime) {
    return {
      cutoffTime: shiftEndTime,
      cutoffSource: 'SHIFT',
      scheduleTime,
      shiftEndTime,
    };
  }

  if (storedCutoff && storedCutoff !== '23:59') {
    return {
      cutoffTime: storedCutoff,
      cutoffSource: 'DUE',
      scheduleTime: scheduleTime || storedCutoff,
      shiftEndTime: null,
    };
  }

  if (scheduleTime) {
    return {
      cutoffTime: scheduleTime,
      cutoffSource: 'DUE',
      scheduleTime,
      shiftEndTime: null,
    };
  }

  return {
    cutoffTime: '23:59',
    cutoffSource: 'END_OF_DAY',
    scheduleTime: null,
    shiftEndTime: null,
  };
}

export function classifyReportEntryStatus(entry, todayKey, nowWibMinutes) {
  if (!entry) return { reportStatus: 'UPCOMING', unfinishedReason: null };
  if (entry.effectiveStatus === 'COMPLETED') {
    return { reportStatus: 'COMPLETED', unfinishedReason: null };
  }

  const logDate = entry.logDate || todayKey;
  if (logDate < todayKey) {
    return { reportStatus: 'UNFINISHED', unfinishedReason: 'MISSED' };
  }

  if (entry.isCarryOverPastAdhoc) {
    return { reportStatus: 'UNFINISHED', unfinishedReason: 'OVERDUE' };
  }

  if (logDate === todayKey) {
    const cutoffMins = hhmmToMinutes(entry.cutoffTime) ?? 1439;
    if (entry.cutoffSource !== 'END_OF_DAY' && nowWibMinutes > cutoffMins) {
      return { reportStatus: 'UNFINISHED', unfinishedReason: 'OVERDUE' };
    }
    return { reportStatus: 'UPCOMING', unfinishedReason: null };
  }

  return { reportStatus: 'UPCOMING', unfinishedReason: null };
}

export function getCanonicalTaskStatusKey(entry) {
  if (!entry) return 'TODO';
  const status = entry.effectiveStatus || entry.status || 'TODO';
  if (status === 'COMPLETED') return 'COMPLETED';
  if (status === 'IN_PROGRESS') return 'IN_PROGRESS';
  if (entry.priority === 'URGENT' || entry.taskType === 'ADHOC') return 'URGENT';
  return 'TODO';
}

export function getCanonicalTaskStatusLabel(statusKey) {
  if (statusKey === 'COMPLETED') return 'Complete';
  if (statusKey === 'IN_PROGRESS') return 'In Progress';
  if (statusKey === 'URGENT') return 'Urgent';
  return 'To Do';
}

export function formatReportTimeProof(entry) {
  if (!entry) return '';
  const statusKey = getCanonicalTaskStatusKey(entry);

  if (statusKey === 'COMPLETED') {
    const doneAt = entry.completedAt || 'Hari Ini';
    if (entry.scheduleTime) {
      return `${doneAt} (jadwal ${entry.scheduleTime})`;
    }
    if (entry.shiftName && entry.shiftEndTime) {
      return `${doneAt} (${entry.shiftName} s/d ${entry.shiftEndTime})`;
    }
    return doneAt;
  }

  if (entry.reportStatus === 'UNFINISHED') {
    if (entry.isCarryOverPastAdhoc) {
      const created = entry.createdKey ? formatDateKeyLabel(entry.createdKey) : 'hari lalu';
      return `Dibuat ${created}`;
    }
    if (entry.unfinishedReason === 'OVERDUE') {
      if (entry.cutoffSource === 'SHIFT') {
        return `Lewat batas shift ${entry.cutoffTime} WIB`;
      }
      return `Lewat jadwal ${entry.cutoffTime} WIB`;
    }
    if (entry.cutoffSource === 'SHIFT') {
      return `${entry.shiftName || 'Shift'} s/d ${entry.cutoffTime} WIB`;
    }
    if (entry.scheduleTime) {
      return `Jadwal ${entry.scheduleTime} WIB`;
    }
    return entry.dueDate || 'Fleksibel';
  }

  if (entry.cutoffSource === 'SHIFT') {
    return `${entry.shiftName || 'Shift'} s/d ${entry.cutoffTime} WIB`;
  }
  if (entry.cutoffTime && entry.cutoffTime !== '23:59') {
    return `Jadwal ${entry.cutoffTime} WIB`;
  }
  return 'Fleksibel';
}
