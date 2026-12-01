'use client';

import { useState, useMemo, useEffect, Fragment } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
} from 'recharts';
import UserAvatar from '@/components/UserAvatar';
import {
  classifyReportEntryStatus,
  computeReportDateRange,
  countDaysInclusive,
  evaluateTaskInRange,
  formatDateKeyLabel,
  formatPeriodDescription,
  formatReportTimeProof,
  getCanonicalTaskStatusKey,
  getCanonicalTaskStatusLabel,
  getPreviousMonthRange,
  getPreviousWeekRange,
  getWibCurrentMinutes,
  resolveTaskCutoffMeta,
  shiftDateKey,
  toWibDateKey,
} from '@/lib/taskDates';
import styles from './tasks.module.css';

const PERIOD_PRESETS = [
  { id: 'today', label: 'Hari Ini' },
  { id: 'yesterday', label: 'Kemarin' },
  { id: 'week', label: 'Minggu Ini' },
  { id: 'month', label: 'Bulan Ini' },
  { id: 'custom', label: 'Custom' },
];

const SORT_OPTIONS = [
  { id: 'TOTAL_DESC', label: 'Total Terbanyak' },
  { id: 'URGENT_DESC', label: 'Urgent Terbanyak' },
  { id: 'RATE_ASC', label: 'Progres Terendah' },
  { id: 'RATE_DESC', label: 'Progres Tertinggi' },
];

function getEntryAssignedUsers(entry) {
  if (Array.isArray(entry?.assignedUsers) && entry.assignedUsers.length > 0) {
    return entry.assignedUsers;
  }
  if (entry?.assignedTo) return [entry.assignedTo];
  return [];
}

function sortSummaryRows(rows, sortBy) {
  const list = [...rows];
  list.sort((a, b) => {
    const rateA = a.total > 0 ? a.completed / a.total : 0;
    const rateB = b.total > 0 ? b.completed / b.total : 0;
    if (sortBy === 'RATE_ASC') {
      if (rateA !== rateB) return rateA - rateB;
      return b.total - a.total;
    }
    if (sortBy === 'RATE_DESC') {
      if (rateA !== rateB) return rateB - rateA;
      return b.total - a.total;
    }
    if (sortBy === 'URGENT_DESC') {
      if (b.urgent !== a.urgent) return b.urgent - a.urgent;
      return b.total - a.total;
    }
    if (b.total !== a.total) return b.total - a.total;
    return rateB - rateA;
  });
  return list;
}

function getStatusPillMeta(canonicalStatus) {
  if (canonicalStatus === 'COMPLETED') {
    return { label: 'Complete', className: styles.statusPillDone };
  }
  if (canonicalStatus === 'IN_PROGRESS') {
    return { label: 'In Progress', className: styles.statusPillProgress };
  }
  if (canonicalStatus === 'URGENT') {
    return { label: 'Urgent', className: styles.statusPillUrgent };
  }
  return { label: 'To Do', className: styles.statusPillTodo };
}

function formatDeltaLabel(value, suffix = '') {
  if (value > 0) return `+${value}${suffix}`;
  return `${value}${suffix}`;
}

function ReportChartTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className={styles.chartTooltipCard}>
      <div className={styles.chartTooltipTitle}>{point.fullLabel || point.shortLabel}</div>
      <div className={styles.chartTooltipRow}>
        <span>Complete</span>
        <strong>
          {point.completed} / {point.total} ({point.rate}%)
        </strong>
      </div>
      <div className={styles.chartTooltipRow}>
        <span>In Progress</span>
        <strong>{point.inProgress}</strong>
      </div>
      <div className={styles.chartTooltipRow}>
        <span>Urgent</span>
        <strong>{point.urgent}</strong>
      </div>
      <div className={styles.chartTooltipRow}>
        <span>To Do</span>
        <strong>{point.todo}</strong>
      </div>
    </div>
  );
}

function ReportTaskDrilldownList({
  entries,
  activeStatusTab,
  onChangeStatusTab,
  dayCount,
  resolveDivisionLabel,
  onSelectEntry,
  showPicInMeta = true,
  showDivisionInMeta = true,
  emptyLabel = 'Tidak ada tugas pada status ini.',
}) {
  const counts = useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    let urgent = 0;
    let todo = 0;
    for (const e of entries) {
      const canon = e.canonicalStatus || getCanonicalTaskStatusKey(e);
      if (canon === 'COMPLETED') completed += 1;
      else if (canon === 'IN_PROGRESS') inProgress += 1;
      else if (canon === 'URGENT') urgent += 1;
      else todo += 1;
    }
    return { all: entries.length, completed, inProgress, urgent, todo };
  }, [entries]);

  const visibleEntries = useMemo(() => {
    const filtered =
      activeStatusTab === 'ALL'
        ? entries
        : entries.filter((e) => (e.canonicalStatus || getCanonicalTaskStatusKey(e)) === activeStatusTab);
    const weight = { URGENT: 1, IN_PROGRESS: 2, TODO: 3, COMPLETED: 4 };
    return [...filtered].sort((a, b) => {
      const ca = a.canonicalStatus || getCanonicalTaskStatusKey(a);
      const cb = b.canonicalStatus || getCanonicalTaskStatusKey(b);
      const wa = weight[ca] || 5;
      const wb = weight[cb] || 5;
      if (wa !== wb) return wa - wb;
      return (b.logDate || '').localeCompare(a.logDate || '');
    });
  }, [entries, activeStatusTab]);

  const statusTabs = [
    { id: 'ALL', label: `Semua (${counts.all})`, count: counts.all },
    { id: 'TODO', label: `To Do (${counts.todo})`, count: counts.todo },
    { id: 'URGENT', label: `Urgent (${counts.urgent})`, count: counts.urgent },
    { id: 'IN_PROGRESS', label: `In Progress (${counts.inProgress})`, count: counts.inProgress },
    { id: 'COMPLETED', label: `Complete (${counts.completed})`, count: counts.completed },
  ].filter((tab) => tab.id === 'ALL' || tab.count > 0 || tab.id === activeStatusTab);

  return (
    <div className={styles.drilldownWrap}>
      <div className={styles.drilldownTabRow}>
        {statusTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`${styles.drilldownTabBtn} ${
              activeStatusTab === tab.id ? styles.drilldownTabBtnActive : ''
            }`}
            onClick={() => onChangeStatusTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {visibleEntries.length === 0 ? (
        <div className={styles.drilldownEmpty}>{emptyLabel}</div>
      ) : (
        <div className={styles.drilldownListScroll}>
          <div className={styles.expandedTaskList}>
            {visibleEntries.map((t) => {
              const canon = t.canonicalStatus || getCanonicalTaskStatusKey(t);
              const badge = getStatusPillMeta(canon);
              const metaParts = [];
              if (showDivisionInMeta) metaParts.push(resolveDivisionLabel(t.division));
              if (showPicInMeta) {
                const picNames = getEntryAssignedUsers(t)
                  .map((u) => u?.name)
                  .filter(Boolean)
                  .join(', ');
                if (picNames) metaParts.push(picNames);
              }
              if (dayCount > 1 && t.logDate) metaParts.push(formatDateKeyLabel(t.logDate));
              const timeProof = formatReportTimeProof(t);

              return (
                <button
                  key={t.entryId || t.id}
                  type="button"
                  className={styles.expandedTaskItem}
                  onClick={() => onSelectEntry(t)}
                >
                  <div className={styles.drilldownItemMain}>
                    <span className={styles.detailBold}>{t.title}</span>
                    {metaParts.length > 0 && (
                      <span className={styles.tableSubDesc}>{metaParts.join(' • ')}</span>
                    )}
                  </div>
                  <div className={styles.drilldownItemRight}>
                    <span className={styles.drilldownTimeProof}>{timeProof}</span>
                    <span className={`${styles.statusPill} ${badge.className}`}>
                      {badge.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function TaskReportsModule({
  tasks,
  shifts,
  divisions,
  assignees,
  todayKey: propTodayKey,
  resolveDivisionLabel,
  onSelectTask,
}) {
  const todayKey = propTodayKey || toWibDateKey(new Date());
  const searchParams = useSearchParams();

  const [periodPreset, setPeriodPreset] = useState(() => {
    const urlPeriod = searchParams.get('period');
    return urlPeriod && PERIOD_PRESETS.some((p) => p.id === urlPeriod) ? urlPeriod : 'today';
  });
  const [customFrom, setCustomFrom] = useState(
    () => searchParams.get('from') || shiftDateKey(todayKey, -6)
  );
  const [customTo, setCustomTo] = useState(() => searchParams.get('to') || todayKey);
  const [filterDivision, setFilterDivision] = useState(() => searchParams.get('div') || 'ALL');
  const [filterPic, setFilterPic] = useState(() => searchParams.get('pic') || 'ALL');
  const [filterShift, setFilterShift] = useState(() => searchParams.get('shift') || 'ALL');
  const [filterType, setFilterType] = useState(() => {
    const urlType = searchParams.get('type');
    return urlType && ['ALL', 'ROUTINE', 'ADHOC'].includes(urlType) ? urlType : 'ALL';
  });
  const [divisionSortBy, setDivisionSortBy] = useState('TOTAL_DESC');
  const [picSortBy, setPicSortBy] = useState('TOTAL_DESC');

  // Drill-down states: KPI panel, Division row expand, PIC row expand, Single PIC tab
  const [kpiDrilldownStatus, setKpiDrilldownStatus] = useState(null);
  const [expandedDivision, setExpandedDivision] = useState(null); // { key, statusTab }
  const [expandedPic, setExpandedPic] = useState(null); // { key, statusTab }
  const [singlePicStatusTab, setSinglePicStatusTab] = useState('ALL');

  const [serverReport, setServerReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [isReportOfflineFallback, setIsReportOfflineFallback] = useState(false);

  // Sync active filters back to URL without disrupting tab param
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    params.set('tab', 'reports');

    if (periodPreset !== 'today') params.set('period', periodPreset);
    else params.delete('period');

    if (periodPreset === 'custom') {
      params.set('from', customFrom);
      params.set('to', customTo);
    } else {
      params.delete('from');
      params.delete('to');
    }

    if (filterDivision !== 'ALL') params.set('div', filterDivision);
    else params.delete('div');

    if (filterPic !== 'ALL') params.set('pic', filterPic);
    else params.delete('pic');

    if (filterShift !== 'ALL') params.set('shift', filterShift);
    else params.delete('shift');

    if (filterType !== 'ALL') params.set('type', filterType);
    else params.delete('type');

    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [periodPreset, customFrom, customTo, filterDivision, filterPic, filterShift, filterType]);

  const dateRange = useMemo(
    () =>
      computeReportDateRange(
        periodPreset,
        customFrom,
        customTo,
        new Date(`${todayKey}T12:00:00Z`)
      ),
    [periodPreset, customFrom, customTo, todayKey]
  );

  const periodDescription = useMemo(() => formatPeriodDescription(dateRange), [dateRange]);

  const tasksFingerprint = useMemo(
    () =>
      tasks
        .map(
          (t) =>
            `${t.id}:${t.status}:${t.priority}:${t.division}:${t.shiftId || ''}:${getEntryAssignedUsers(t)
              .map((u) => u?.id || u?.name || '')
              .join(',')}:${t.updatedAt || ''}`
        )
        .join('|'),
    [tasks]
  );

  // Fetch historical FarmTaskLog-backed report from API
  useEffect(() => {
    let cancelled = false;

    async function loadReport() {
      setReportLoading(true);
      try {
        const qs = new URLSearchParams({
          from: dateRange.fromKey,
          to: dateRange.toKey,
          division: filterDivision,
          pic: filterPic,
          shift: filterShift,
          taskType: filterType,
        });
        const res = await fetch(`/api/tasks/reports?${qs.toString()}`);
        if (cancelled) return;

        if (res.ok) {
          const data = await res.json();
          if (!cancelled) {
            setServerReport(data);
            setIsReportOfflineFallback(false);
          }
          return;
        }

        if (res.status >= 500) {
          setServerReport(null);
          setIsReportOfflineFallback(true);
        }
      } catch {
        if (!cancelled) {
          setServerReport(null);
          setIsReportOfflineFallback(true);
        }
      } finally {
        if (!cancelled) setReportLoading(false);
      }
    }

    loadReport();
    return () => {
      cancelled = true;
    };
  }, [
    dateRange.fromKey,
    dateRange.toKey,
    filterDivision,
    filterPic,
    filterShift,
    filterType,
    tasksFingerprint,
  ]);

  const shiftMap = useMemo(() => {
    const map = new Map();
    for (const s of shifts) map.set(s.id, s);
    return map;
  }, [shifts]);

  // Client-side fallback when DB/API is offline
  const fallbackEntries = useMemo(() => {
    const list = [];
    const nowMins = getWibCurrentMinutes(new Date());
    for (const t of tasks) {
      const evalRes = evaluateTaskInRange(t, dateRange.fromKey, dateRange.toKey, todayKey);
      if (!evalRes.included) continue;
      if (filterDivision !== 'ALL' && t.division !== filterDivision) continue;
      if (
        filterPic !== 'ALL' &&
        !getEntryAssignedUsers(t).some((u) => (u.id || u.name) === filterPic)
      ) {
        continue;
      }
      if (filterShift !== 'ALL') {
        if (filterShift === 'NONE' && t.shiftId) continue;
        if (filterShift !== 'NONE' && t.shiftId !== filterShift) continue;
      }
      if (filterType !== 'ALL' && t.taskType !== filterType) continue;

      const resolvedShift = t.shift || (t.shiftId ? shiftMap.get(t.shiftId) : null);
      const cutoffMeta = resolveTaskCutoffMeta({ ...t, shift: resolvedShift });
      const createdKey = toWibDateKey(t.createdAt) || todayKey;
      const isCarryOverPastAdhoc =
        t.taskType === 'ADHOC' && t.status !== 'COMPLETED' && createdKey < dateRange.toKey;

      const base = {
        ...t,
        entryId: `${t.id}::${dateRange.toKey}`,
        taskId: t.id,
        logDate: dateRange.toKey,
        createdKey,
        isCarryOverPastAdhoc,
        shiftName: resolvedShift?.name || null,
        shiftEndTime: cutoffMeta.shiftEndTime,
        cutoffTime: cutoffMeta.cutoffTime,
        cutoffSource: cutoffMeta.cutoffSource,
        scheduleTime: cutoffMeta.scheduleTime,
        effectiveStatus: evalRes.effectiveStatus,
      };
      const cls = classifyReportEntryStatus(base, todayKey, nowMins);
      const canonicalStatus = getCanonicalTaskStatusKey(base);
      list.push({
        ...base,
        canonicalStatus,
        reportStatus: cls.reportStatus,
        unfinishedReason: cls.unfinishedReason,
      });
    }
    return list;
  }, [
    tasks,
    shiftMap,
    dateRange.fromKey,
    dateRange.toKey,
    todayKey,
    filterDivision,
    filterPic,
    filterShift,
    filterType,
  ]);

  const activeEntries = useMemo(() => {
    if (serverReport && Array.isArray(serverReport.entries)) {
      return serverReport.entries;
    }
    return fallbackEntries;
  }, [serverReport, fallbackEntries]);

  const liveTaskMap = useMemo(() => {
    const map = new Map();
    for (const t of tasks) map.set(t.id, t);
    return map;
  }, [tasks]);

  const handleOpenTaskItem = (entry) => {
    const target = liveTaskMap.get(entry.taskId || entry.id) || entry;
    onSelectTask(target);
  };

  const summary = useMemo(() => {
    if (serverReport?.summary && serverReport.summary.todo !== undefined) {
      return serverReport.summary;
    }
    const total = activeEntries.length;
    let completed = 0;
    let inProgress = 0;
    let urgent = 0;
    let todo = 0;
    let upcoming = 0;
    let unfinished = 0;
    let unfinishedMissed = 0;
    let unfinishedOverdue = 0;

    for (const e of activeEntries) {
      const canon = e.canonicalStatus || getCanonicalTaskStatusKey(e);
      if (canon === 'COMPLETED') completed += 1;
      else if (canon === 'IN_PROGRESS') inProgress += 1;
      else if (canon === 'URGENT') urgent += 1;
      else todo += 1;

      if (e.reportStatus === 'UNFINISHED') {
        unfinished += 1;
        if (e.unfinishedReason === 'OVERDUE') unfinishedOverdue += 1;
        else unfinishedMissed += 1;
      } else if (e.reportStatus === 'UPCOMING') {
        upcoming += 1;
      }
    }

    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
    return {
      total,
      completed,
      inProgress,
      urgent,
      todo,
      upcoming,
      unfinished,
      unfinishedMissed,
      unfinishedOverdue,
      rate,
    };
  }, [serverReport, activeEntries]);

  const deltas = serverReport?.deltas || null;

  const dailyTrendChartData = useMemo(() => {
    if (serverReport && Array.isArray(serverReport.dailyTrend)) {
      return serverReport.dailyTrend;
    }
    const days = [];
    const totalDays = Math.min(countDaysInclusive(dateRange.fromKey, dateRange.toKey), 60);
    for (let i = 0; i < totalDays; i += 1) {
      const dk = shiftDateKey(dateRange.fromKey, i);
      days.push({
        dateKey: dk,
        shortLabel: `${dk.slice(8, 10)}/${dk.slice(5, 7)}`,
        fullLabel: formatDateKeyLabel(dk, true),
        total: dk === dateRange.toKey ? summary.total : 0,
        completed: dk === dateRange.toKey ? summary.completed : 0,
        inProgress: dk === dateRange.toKey ? summary.inProgress : 0,
        urgent: dk === dateRange.toKey ? summary.urgent : 0,
        todo: dk === dateRange.toKey ? summary.todo : 0,
        rate: dk === dateRange.toKey ? summary.rate : 0,
      });
    }
    return days;
  }, [serverReport, dateRange.fromKey, dateRange.toKey, summary]);

  const shiftBreakdownRows = useMemo(() => {
    if (dateRange.dayCount !== 1) return [];
    const map = new Map();
    for (const s of shifts) {
      map.set(s.id, {
        id: s.id,
        name: s.name,
        endTime: s.endTime,
        total: 0,
        completed: 0,
        unfinished: 0,
      });
    }
    map.set('NONE', {
      id: 'NONE',
      name: 'Tanpa Shift',
      endTime: null,
      total: 0,
      completed: 0,
      unfinished: 0,
    });

    for (const e of activeEntries) {
      const key = e.shiftId && map.has(e.shiftId) ? e.shiftId : 'NONE';
      const item = map.get(key);
      item.total += 1;
      const canon = e.canonicalStatus || getCanonicalTaskStatusKey(e);
      if (canon === 'COMPLETED') item.completed += 1;
      else if (e.reportStatus === 'UNFINISHED') item.unfinished += 1;
    }

    return Array.from(map.values())
      .filter((s) => s.total > 0)
      .map((s) => ({
        ...s,
        rate: s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0,
      }));
  }, [dateRange.dayCount, shifts, activeEntries]);

  const divisionRows = useMemo(() => {
    const map = new Map();

    for (const d of divisions) {
      map.set(d.id, {
        id: d.id,
        label: d.label,
        total: 0,
        todo: 0,
        urgent: 0,
        inProgress: 0,
        completed: 0,
        tasks: [],
      });
    }

    for (const t of activeEntries) {
      const key = t.division || 'internal';
      if (!map.has(key)) {
        map.set(key, {
          id: key,
          label: serverReport?.divisionLabels?.[key] || resolveDivisionLabel(key),
          total: 0,
          todo: 0,
          urgent: 0,
          inProgress: 0,
          completed: 0,
          tasks: [],
        });
      }
      const row = map.get(key);
      row.total += 1;
      row.tasks.push(t);
      const canon = t.canonicalStatus || getCanonicalTaskStatusKey(t);
      if (canon === 'COMPLETED') row.completed += 1;
      else if (canon === 'IN_PROGRESS') row.inProgress += 1;
      else if (canon === 'URGENT') row.urgent += 1;
      else row.todo += 1;
    }

    return sortSummaryRows(
      Array.from(map.values()).filter((r) => r.total > 0),
      divisionSortBy
    );
  }, [activeEntries, divisions, serverReport, resolveDivisionLabel, divisionSortBy]);

  const picRows = useMemo(() => {
    const map = new Map();

    for (const t of activeEntries) {
      const picList = getEntryAssignedUsers(t);
      const targets =
        picList.length > 0
          ? picList
          : [{ id: 'unassigned', name: 'Belum Ditentukan', roleLabel: '-', initial: 'TF' }];

      const seenInTask = new Set();
      for (const person of targets) {
        const picKey = person?.id || person?.name || 'unassigned';
        if (filterPic !== 'ALL' && picKey !== filterPic) continue;
        if (seenInTask.has(picKey)) continue;
        seenInTask.add(picKey);

        if (!map.has(picKey)) {
          map.set(picKey, {
            key: picKey,
            user: person || { name: 'Belum Ditentukan', roleLabel: '-', initial: 'TF' },
            total: 0,
            todo: 0,
            urgent: 0,
            inProgress: 0,
            completed: 0,
            tasks: [],
            divisionSet: new Set(),
          });
        }
        const entry = map.get(picKey);
        entry.total += 1;
        entry.tasks.push(t);
        entry.divisionSet.add(t.division || 'internal');
        const canon = t.canonicalStatus || getCanonicalTaskStatusKey(t);
        if (canon === 'COMPLETED') entry.completed += 1;
        else if (canon === 'IN_PROGRESS') entry.inProgress += 1;
        else if (canon === 'URGENT') entry.urgent += 1;
        else entry.todo += 1;
      }
    }

    return sortSummaryRows(Array.from(map.values()), picSortBy);
  }, [activeEntries, picSortBy, filterPic]);

  const picFilterOptions = useMemo(() => {
    const seen = new Map();
    for (const a of assignees) {
      seen.set(a.id, {
        id: a.id,
        name: a.name,
        matchesDivision: filterDivision === 'ALL' || a.role === filterDivision,
      });
    }
    for (const t of tasks) {
      const taskInDiv = filterDivision === 'ALL' || t.division === filterDivision;
      for (const u of getEntryAssignedUsers(t)) {
        const k = u?.id || u?.name;
        if (!k || k === 'unassigned') continue;
        const existing = seen.get(k);
        if (!existing) {
          seen.set(k, {
            id: k,
            name: u?.name || k,
            matchesDivision: taskInDiv,
          });
        } else if (taskInDiv) {
          existing.matchesDivision = true;
        }
      }
    }
    for (const e of activeEntries) {
      const entryInDiv = filterDivision === 'ALL' || e.division === filterDivision;
      for (const u of getEntryAssignedUsers(e)) {
        const k = u?.id || u?.name;
        if (!k || k === 'unassigned') continue;
        if (!seen.has(k)) {
          seen.set(k, {
            id: k,
            name: u?.name || k,
            matchesDivision: entryInDiv,
          });
        }
      }
    }
    return Array.from(seen.values()).sort((a, b) => {
      if (a.matchesDivision !== b.matchesDivision) return a.matchesDivision ? -1 : 1;
      return a.name.localeCompare(b.name, 'id-ID');
    });
  }, [assignees, tasks, activeEntries, filterDivision]);

  const hasDimensionFilters =
    filterDivision !== 'ALL' ||
    filterPic !== 'ALL' ||
    filterShift !== 'ALL' ||
    filterType !== 'ALL';

  const hasNonDefaultPeriod = periodPreset !== 'today';
  const hasAnyFilter = hasDimensionFilters || hasNonDefaultPeriod;

  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (periodPreset !== 'today') {
      chips.push({
        key: 'period',
        label: `Periode: ${periodDescription}`,
        onRemove: () => setPeriodPreset('today'),
      });
    }
    if (filterDivision !== 'ALL') {
      chips.push({
        key: 'division',
        label: `Divisi: ${resolveDivisionLabel(filterDivision)}`,
        onRemove: () => setFilterDivision('ALL'),
      });
    }
    if (filterPic !== 'ALL') {
      const picObj = picFilterOptions.find((p) => p.id === filterPic);
      chips.push({
        key: 'pic',
        label: `PIC: ${picObj?.name || filterPic}`,
        onRemove: () => setFilterPic('ALL'),
      });
    }
    if (filterShift !== 'ALL') {
      const shiftLabel =
        filterShift === 'NONE'
          ? 'Tanpa Shift'
          : shifts.find((s) => s.id === filterShift)?.name || filterShift;
      chips.push({
        key: 'shift',
        label: `Shift: ${shiftLabel}`,
        onRemove: () => setFilterShift('ALL'),
      });
    }
    if (filterType !== 'ALL') {
      chips.push({
        key: 'type',
        label: `Jenis: ${filterType === 'ROUTINE' ? 'Rutin Harian' : 'Dadakan'}`,
        onRemove: () => setFilterType('ALL'),
      });
    }
    return chips;
  }, [
    periodPreset,
    periodDescription,
    filterDivision,
    filterPic,
    filterShift,
    filterType,
    resolveDivisionLabel,
    picFilterOptions,
    shifts,
  ]);

  const handleResetAllFilters = () => {
    setPeriodPreset('today');
    setFilterDivision('ALL');
    setFilterPic('ALL');
    setFilterShift('ALL');
    setFilterType('ALL');
    setExpandedDivision(null);
    setExpandedPic(null);
    setKpiDrilldownStatus(null);
  };

  const applyCustomShortcut = (fromKey, toKey) => {
    setPeriodPreset('custom');
    setCustomFrom(fromKey);
    setCustomTo(toKey);
  };

  const toggleDivisionDrilldown = (divId, targetTab = 'ALL') => {
    setExpandedDivision((prev) => {
      if (prev && prev.key === divId && prev.statusTab === targetTab) {
        return null;
      }
      return { key: divId, statusTab: targetTab };
    });
  };

  const togglePicDrilldown = (picKey, targetTab = 'ALL') => {
    setExpandedPic((prev) => {
      if (prev && prev.key === picKey && prev.statusTab === targetTab) {
        return null;
      }
      return { key: picKey, statusTab: targetTab };
    });
  };

  const handleToggleKpiDrilldown = (statusKey) => {
    setKpiDrilldownStatus((prev) => (prev === statusKey ? null : statusKey));
  };

  const isSingleDivisionSpotlight = filterDivision !== 'ALL' && divisionRows.length === 1;
  const isSinglePicSpotlight = filterPic !== 'ALL' && picRows.length === 1;
  const singleDivisionRow = isSingleDivisionSpotlight ? divisionRows[0] : null;
  const singlePicRow = isSinglePicSpotlight ? picRows[0] : null;

  const kpiDrilldownEntries = useMemo(() => {
    if (!kpiDrilldownStatus) return [];
    return activeEntries.filter(
      (e) => (e.canonicalStatus || getCanonicalTaskStatusKey(e)) === kpiDrilldownStatus
    );
  }, [activeEntries, kpiDrilldownStatus]);

  const handleExportCsv = () => {
    if (activeEntries.length === 0) return;
    const headers = [
      'Periode Laporan',
      'Tanggal Log',
      'Judul Task',
      'Divisi',
      'PIC',
      'Jenis',
      'Prioritas',
      'Status',
      'Shift',
      'Batas Waktu',
      'Jadwal',
      'Lokasi',
      'Waktu Selesai',
    ];
    const escapeCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = activeEntries.map((t) => {
      const canon = t.canonicalStatus || getCanonicalTaskStatusKey(t);
      const picNamesCsv =
        getEntryAssignedUsers(t)
          .map((u) => u?.name)
          .filter(Boolean)
          .join(', ') || '-';
      return [
        periodDescription,
        t.logDate || dateRange.toKey,
        t.title,
        resolveDivisionLabel(t.division),
        picNamesCsv,
        t.taskType === 'ROUTINE' ? 'Rutin Harian' : 'Dadakan',
        t.priority,
        getCanonicalTaskStatusLabel(canon),
        t.shiftName || t.shift?.name || '-',
        t.cutoffTime && t.cutoffTime !== '23:59' ? `${t.cutoffTime} WIB` : '23:59 WIB',
        t.dueDate || '-',
        t.location || '-',
        canon === 'COMPLETED' ? t.completedAt || 'Hari Ini' : '-',
      ];
    });
    const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join(
      '\n'
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laporan-task-sumde-${dateRange.fromKey}-sd-${dateRange.toKey}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const prevWeek = useMemo(() => getPreviousWeekRange(todayKey), [todayKey]);
  const prevMonth = useMemo(() => getPreviousMonthRange(todayKey), [todayKey]);
  const last7From = useMemo(() => shiftDateKey(todayKey, -6), [todayKey]);
  const last30From = useMemo(() => shiftDateKey(todayKey, -29), [todayKey]);

  const todoContextText = useMemo(() => {
    if (summary.todo === 0) return 'Tidak ada tugas tersisa';
    if (summary.unfinished > 0) return `${summary.unfinished} lewat batas jadwal / hari lalu`;
    return `${summary.upcoming} terjadwal hari ini`;
  }, [summary.todo, summary.unfinished, summary.upcoming]);

  return (
    <div className={styles.viewContainer}>
      <div className={styles.viewHeader}>
        <div className={styles.viewTitleGroup}>
          <div className={styles.reportHeaderTitleRow}>
            <h2 className={styles.viewTitle}>Laporan Divisi & PIC</h2>
            <span className={styles.reportPeriodPill}>
              {periodDescription} • {summary.total} tugas
            </span>
          </div>
          <p className={styles.viewSubtitle}>
            Pantau penyelesaian tugas, waktu selesai, dan progres kerja per divisi maupun PIC.
          </p>
        </div>

        <div className={styles.viewActions}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={handleExportCsv}
            disabled={activeEntries.length === 0}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>
              {hasDimensionFilters
                ? `Ekspor CSV (${activeEntries.length})`
                : 'Ekspor CSV'}
            </span>
          </button>
        </div>
      </div>

      {/* Filters & Time Range Card */}
      <div className={styles.reportFilterCard}>
        <div className={styles.reportPeriodToolbar}>
          <div className={styles.periodSegmentedGroup} role="group" aria-label="Pilih Rentang Waktu Laporan">
            {PERIOD_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`${styles.periodSegmentBtn} ${
                  periodPreset === preset.id ? styles.periodSegmentBtnActive : ''
                }`}
                onClick={() => {
                  setPeriodPreset(preset.id);
                  setKpiDrilldownStatus(null);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className={styles.scheduleTableFilters}>
            <select
              className={styles.filterPillSelectCompact}
              value={filterDivision}
              onChange={(e) => {
                setFilterDivision(e.target.value);
                setExpandedDivision(null);
                setExpandedPic(null);
              }}
              aria-label="Filter Divisi Laporan"
            >
              <option value="ALL">Semua Divisi</option>
              {divisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>

            <select
              className={styles.filterPillSelectCompact}
              value={filterPic}
              onChange={(e) => {
                setFilterPic(e.target.value);
                setExpandedPic(null);
                setSinglePicStatusTab('ALL');
              }}
              aria-label="Filter PIC Laporan"
            >
              <option value="ALL">Semua PIC Staf</option>
              {picFilterOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {filterDivision !== 'ALL' && !p.matchesDivision ? `${p.name} (Divisi lain)` : p.name}
                </option>
              ))}
            </select>

            <select
              className={styles.filterPillSelectCompact}
              value={filterShift}
              onChange={(e) => setFilterShift(e.target.value)}
              aria-label="Filter Shift Laporan"
            >
              <option value="ALL">Semua Shift</option>
              <option value="NONE">Tanpa Shift</option>
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              className={styles.filterPillSelectCompact}
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              aria-label="Filter Jenis Laporan"
            >
              <option value="ALL">Semua Jenis</option>
              <option value="ROUTINE">Rutin Harian</option>
              <option value="ADHOC">Dadakan</option>
            </select>
          </div>
        </div>

        {/* Custom Date Range Panel */}
        {periodPreset === 'custom' && (
          <div className={styles.reportCustomRangeBar}>
            <div className={styles.customDateInputs}>
              <label className={styles.customDateField}>
                <span className={styles.customDateLabel}>Dari</span>
                <input
                  type="date"
                  className={styles.customDateInput}
                  value={dateRange.fromKey}
                  max={todayKey}
                  onChange={(e) => setCustomFrom(e.target.value || todayKey)}
                />
              </label>
              <span className={styles.customDateSep}>s/d</span>
              <label className={styles.customDateField}>
                <span className={styles.customDateLabel}>Sampai</span>
                <input
                  type="date"
                  className={styles.customDateInput}
                  value={dateRange.toKey}
                  max={todayKey}
                  onChange={(e) => setCustomTo(e.target.value || todayKey)}
                />
              </label>
            </div>

            <div className={styles.customShortcutRow}>
              <button
                type="button"
                className={`${styles.customShortcutBtn} ${
                  dateRange.fromKey === last7From && dateRange.toKey === todayKey
                    ? styles.customShortcutBtnActive
                    : ''
                }`}
                onClick={() => applyCustomShortcut(last7From, todayKey)}
              >
                7 Hari Terakhir
              </button>
              <button
                type="button"
                className={`${styles.customShortcutBtn} ${
                  dateRange.fromKey === prevWeek.fromKey && dateRange.toKey === prevWeek.toKey
                    ? styles.customShortcutBtnActive
                    : ''
                }`}
                onClick={() => applyCustomShortcut(prevWeek.fromKey, prevWeek.toKey)}
              >
                Minggu Lalu
              </button>
              <button
                type="button"
                className={`${styles.customShortcutBtn} ${
                  dateRange.fromKey === last30From && dateRange.toKey === todayKey
                    ? styles.customShortcutBtnActive
                    : ''
                }`}
                onClick={() => applyCustomShortcut(last30From, todayKey)}
              >
                30 Hari Terakhir
              </button>
              <button
                type="button"
                className={`${styles.customShortcutBtn} ${
                  dateRange.fromKey === prevMonth.fromKey && dateRange.toKey === prevMonth.toKey
                    ? styles.customShortcutBtnActive
                    : ''
                }`}
                onClick={() => applyCustomShortcut(prevMonth.fromKey, prevMonth.toKey)}
              >
                Bulan Lalu
              </button>
            </div>
          </div>
        )}

        {/* Active Filter Chips Bar */}
        {hasAnyFilter && (
          <div className={styles.activeFilterBar}>
            <span className={styles.activeFilterHeading}>Filter aktif:</span>
            <div className={styles.activeFilterChips}>
              {activeFilterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  className={styles.activeFilterChip}
                  onClick={chip.onRemove}
                  title="Klik untuk hapus filter ini"
                >
                  <span>{chip.label}</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              ))}
            </div>
            <button
              type="button"
              className={styles.btnResetFilters}
              onClick={handleResetAllFilters}
            >
              Reset Filter
            </button>
          </div>
        )}

        {isReportOfflineFallback && (
          <div className={styles.reportScopeHint}>
            Mode sesi lokal: histori log database belum tersedia, menampilkan ringkasan dari data sesi saat ini.
          </div>
        )}
      </div>

      {/* 4 KPI Cards — Strictly aligned to the 4 canonical statuses */}
      <div className={styles.kpiSummaryRow}>
        <button
          type="button"
          className={`${styles.statCard} ${styles.statCardClickable} ${
            kpiDrilldownStatus === 'TODO' ? styles.statCardActiveRing : ''
          }`}
          onClick={() => summary.todo > 0 && handleToggleKpiDrilldown('TODO')}
          disabled={summary.todo === 0}
        >
          <div className={styles.statCardHeader}>
            <span className={styles.statCardLabel}>To Do</span>
            <span className={styles.statusPillTodo}>To Do</span>
          </div>
          <div className={styles.statCardNumber}>{summary.todo}</div>
          <div className={styles.statCardDesc}>{todoContextText}</div>
        </button>

        <button
          type="button"
          className={`${styles.statCard} ${styles.statCardClickable} ${
            kpiDrilldownStatus === 'URGENT' ? styles.statCardActiveRing : ''
          }`}
          onClick={() => summary.urgent > 0 && handleToggleKpiDrilldown('URGENT')}
          disabled={summary.urgent === 0}
        >
          <div className={styles.statCardHeader}>
            <span className={styles.statCardLabel}>Urgent</span>
            <span className={styles.statusPillUrgent}>Urgent</span>
          </div>
          <div className={styles.statCardNumber}>{summary.urgent}</div>
          <div className={styles.statCardDesc}>
            {summary.urgent > 0 ? 'Perlu penanganan segera' : 'Tidak ada tugas urgent'}
          </div>
        </button>

        <button
          type="button"
          className={`${styles.statCard} ${styles.statCardClickable} ${
            kpiDrilldownStatus === 'IN_PROGRESS' ? styles.statCardActiveRing : ''
          }`}
          onClick={() => summary.inProgress > 0 && handleToggleKpiDrilldown('IN_PROGRESS')}
          disabled={summary.inProgress === 0}
        >
          <div className={styles.statCardHeader}>
            <span className={styles.statCardLabel}>In Progress</span>
            <span className={styles.statusPillProgress}>In Progress</span>
          </div>
          <div className={styles.statCardNumber}>{summary.inProgress}</div>
          <div className={styles.statCardDesc}>
            {summary.inProgress > 0 ? 'Sedang dikerjakan' : 'Tidak ada tugas berjalan'}
          </div>
        </button>

        <button
          type="button"
          className={`${styles.statCard} ${styles.statCardClickable} ${
            kpiDrilldownStatus === 'COMPLETED' ? styles.statCardActiveRing : ''
          }`}
          onClick={() => summary.completed > 0 && handleToggleKpiDrilldown('COMPLETED')}
          disabled={summary.completed === 0}
        >
          <div className={styles.statCardHeader}>
            <span className={styles.statCardLabel}>Complete</span>
            <span className={styles.statusPillDone}>{summary.rate}%</span>
          </div>
          <div className={styles.statCardNumber}>{summary.completed}</div>
          <div className={styles.statCardDesc}>
            dari {summary.total} tugas
            {deltas?.hasPreviousBaseline && (
              <span
                className={`${styles.kpiDeltaBadge} ${
                  deltas.rateDelta > 0
                    ? styles.kpiDeltaUp
                    : deltas.rateDelta < 0
                    ? styles.kpiDeltaDown
                    : styles.kpiDeltaFlat
                }`}
              >
                {formatDeltaLabel(deltas.rateDelta, '%')} vs {deltas.prevPeriodLabel}
              </span>
            )}
          </div>
        </button>
      </div>

      {/* KPI Quick Drill-Down Panel */}
      {kpiDrilldownStatus && (
        <div className={styles.tableContainer}>
          <div className={styles.tableHeaderBar}>
            <div className={styles.tableHeaderLeft}>
              <h3 className={styles.tableHeaderTitle}>
                Daftar Tugas {getCanonicalTaskStatusLabel(kpiDrilldownStatus)}
              </h3>
              <span className={styles.badgeCategory}>{kpiDrilldownEntries.length} Item</span>
            </div>
            <button
              type="button"
              className={styles.btnTableMini}
              onClick={() => setKpiDrilldownStatus(null)}
            >
              Tutup
            </button>
          </div>
          <div className={styles.spotlightPicTasksWrap}>
            <ReportTaskDrilldownList
              entries={activeEntries}
              activeStatusTab={kpiDrilldownStatus}
              onChangeStatusTab={(nextTab) => {
                if (nextTab === 'ALL') setKpiDrilldownStatus(null);
                else setKpiDrilldownStatus(nextTab);
              }}
              dayCount={dateRange.dayCount}
              resolveDivisionLabel={resolveDivisionLabel}
              onSelectEntry={handleOpenTaskItem}
            />
          </div>
        </div>
      )}

      {/* 4-Status Daily Trend Chart (> 1 day) OR Shift Breakdown (1 day) */}
      {activeEntries.length > 0 && dateRange.dayCount > 1 && (
        <div className={styles.tableContainer}>
          <div className={styles.tableHeaderBar}>
            <div className={styles.tableHeaderLeft}>
              <h3 className={styles.tableHeaderTitle}>Tren Harian</h3>
              <span className={styles.badgeCategory}>{dailyTrendChartData.length} Hari</span>
            </div>
            <div className={styles.chartLegendRow}>
              <span className={styles.chartLegendItem}>
                <span className={styles.chartDotDone} />
                <span>Complete</span>
              </span>
              <span className={styles.chartLegendItem}>
                <span className={styles.chartDotInProgress} />
                <span>In Progress</span>
              </span>
              <span className={styles.chartLegendItem}>
                <span className={styles.chartDotUrgent} />
                <span>Urgent</span>
              </span>
              <span className={styles.chartLegendItem}>
                <span className={styles.chartDotTodo} />
                <span>To Do</span>
              </span>
            </div>
          </div>
          <div className={styles.reportChartBody}>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={dailyTrendChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.25)" vertical={false} />
                <XAxis
                  dataKey="shortLabel"
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<ReportChartTooltip />} cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }} />
                <Bar dataKey="completed" stackId="tasks" fill="#10B981" maxBarSize={32} />
                <Bar dataKey="inProgress" stackId="tasks" fill="#F59E0B" maxBarSize={32} />
                <Bar dataKey="urgent" stackId="tasks" fill="#EF4444" maxBarSize={32} />
                <Bar dataKey="todo" stackId="tasks" fill="#64748B" radius={[4, 4, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {activeEntries.length > 0 && dateRange.dayCount === 1 && shiftBreakdownRows.length > 0 && (
        <div className={styles.shiftBreakdownStrip}>
          {shiftBreakdownRows.map((sh) => (
            <div key={sh.id} className={styles.shiftBreakdownCard}>
              <div className={styles.shiftBreakdownTop}>
                <span className={styles.shiftBreakdownName}>
                  {sh.name}
                  {sh.endTime ? ` (s/d ${sh.endTime})` : ''}
                </span>
                <span className={styles.shiftBreakdownPct}>{sh.rate}%</span>
              </div>
              <progress
                className={`${styles.progressBar} ${
                  sh.rate === 100 ? styles.progressBarComplete : ''
                }`}
                value={sh.rate}
                max={100}
                aria-label={`Progres ${sh.name} ${sh.rate}%`}
              />
              <div className={styles.shiftBreakdownMeta}>
                {sh.completed} / {sh.total} Complete
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Condition 0: Unified Empty State when combined filters return 0 tasks */}
      {activeEntries.length === 0 && !reportLoading ? (
        <div className={styles.reportEmptyState}>
          <svg
            className={styles.reportEmptyIcon}
            width="44"
            height="44"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
            <line x1="8" y1="11" x2="14" y2="11" />
          </svg>
          <h3 className={styles.reportEmptyTitle}>Tidak ada tugas pada filter ini</h3>
          <p className={styles.reportEmptyDesc}>
            {hasAnyFilter
              ? `Tidak ditemukan data tugas untuk ${activeFilterChips.map((c) => c.label).join(' • ')}.`
              : 'Belum ada data tugas pada periode Hari Ini.'}
          </p>
          <div className={styles.reportEmptyActions}>
            {(periodPreset === 'today' || periodPreset === 'yesterday') && (
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setPeriodPreset('week')}
              >
                Perluas ke Minggu Ini
              </button>
            )}
            {hasAnyFilter && (
              <button
                type="button"
                className={styles.btnPrimaryCompact}
                onClick={handleResetAllFilters}
              >
                Reset Semua Filter
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Condition 1: Single Division Spotlight when Divisi filter is active */}
          {isSingleDivisionSpotlight && singleDivisionRow && (
            <div className={styles.spotlightCard}>
              <div className={styles.spotlightHeader}>
                <div>
                  <div className={styles.spotlightEyebrow}>Divisi Terpilih</div>
                  <h3 className={styles.spotlightTitle}>{singleDivisionRow.label}</h3>
                </div>
                <button
                  type="button"
                  className={styles.btnTableMini}
                  onClick={() => setFilterDivision('ALL')}
                >
                  Lihat Semua Divisi
                </button>
              </div>
              <div className={styles.spotlightBody}>
                <div className={styles.spotlightMetrics}>
                  <span>
                    <strong>{singleDivisionRow.total}</strong> Total
                  </span>
                  <span>
                    <strong>{singleDivisionRow.todo}</strong> To Do
                  </span>
                  <span className={singleDivisionRow.urgent > 0 ? styles.spotlightUrgentText : ''}>
                    <strong>{singleDivisionRow.urgent}</strong> Urgent
                  </span>
                  <span>
                    <strong>{singleDivisionRow.inProgress}</strong> In Progress
                  </span>
                  <span>
                    <strong>{singleDivisionRow.completed}</strong> Complete
                  </span>
                </div>
                <div className={styles.progressCell}>
                  <progress
                    className={`${styles.progressBar} ${
                      summary.rate === 100 ? styles.progressBarComplete : ''
                    }`}
                    value={summary.rate}
                    max={100}
                    aria-label={`Progres divisi ${singleDivisionRow.label}`}
                  />
                  <span className={styles.progressPctLabel}>{summary.rate}%</span>
                </div>
              </div>
            </div>
          )}

          {/* Condition 2: Single PIC Spotlight + Auto-Expanded Drill-Down Task List */}
          {isSinglePicSpotlight && singlePicRow && (
            <div className={styles.tableContainer}>
              <div className={styles.tableHeaderBar}>
                <div className={styles.tablePicWrapper}>
                  <UserAvatar
                    user={singlePicRow.user}
                    size="sm"
                    fallback={singlePicRow.user.initial || 'TF'}
                  />
                  <div>
                    <h3 className={styles.tableHeaderTitle}>
                      {singlePicRow.user.name}
                    </h3>
                    <div className={styles.tableSubDesc}>
                      {singlePicRow.user.roleLabel || singlePicRow.user.role || '-'} •{' '}
                      {singlePicRow.completed}/{singlePicRow.total} Complete ({summary.rate}%)
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.btnTableMini}
                  onClick={() => setFilterPic('ALL')}
                >
                  Lihat Semua PIC
                </button>
              </div>
              <div className={styles.spotlightPicTasksWrap}>
                <ReportTaskDrilldownList
                  entries={singlePicRow.tasks}
                  activeStatusTab={singlePicStatusTab}
                  onChangeStatusTab={setSinglePicStatusTab}
                  dayCount={dateRange.dayCount}
                  resolveDivisionLabel={resolveDivisionLabel}
                  onSelectEntry={handleOpenTaskItem}
                  showPicInMeta={false}
                />
              </div>
            </div>
          )}

          {/* Table 1: Breakdown Per Divisi with Interactive Column & Row Drill-Down */}
          {!isSingleDivisionSpotlight &&
            (!isSinglePicSpotlight || singlePicRow.divisionSet.size > 1) &&
            divisionRows.length > 0 && (
              <div className={styles.tableContainer}>
                <div className={styles.tableHeaderBar}>
                  <div className={styles.tableHeaderLeft}>
                    <h3 className={styles.tableHeaderTitle}>Rekap Per Divisi</h3>
                    <span className={styles.badgeCategory}>{divisionRows.length} Divisi</span>
                  </div>
                  <div className={styles.tableHeaderControls}>
                    <label className={styles.tableSortLabel}>
                      <span>Urutkan:</span>
                      <select
                        className={styles.tableSortSelect}
                        value={divisionSortBy}
                        onChange={(e) => setDivisionSortBy(e.target.value)}
                        aria-label="Urutkan tabel divisi"
                      >
                        {SORT_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                <div className={styles.tableResponsive}>
                  <table className={styles.solidTable}>
                    <thead>
                      <tr>
                        <th>Divisi</th>
                        <th>Total</th>
                        <th>To Do</th>
                        <th>Urgent</th>
                        <th>In Progress</th>
                        <th>Complete</th>
                        <th>Progres</th>
                        <th className={styles.thActions}>Detail</th>
                      </tr>
                    </thead>
                    <tbody>
                      {divisionRows.map((row) => {
                        const pct = row.total > 0 ? Math.round((row.completed / row.total) * 100) : 0;
                        const isExpanded = expandedDivision?.key === row.id;
                        return (
                          <Fragment key={row.id}>
                            <tr
                              className={`${styles.tableRow} ${styles.clickableTableRow}`}
                              onClick={() => toggleDivisionDrilldown(row.id, 'ALL')}
                            >
                              <td onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  className={styles.rowFocusLink}
                                  onClick={() => setFilterDivision(row.id)}
                                  title="Klik untuk memfokuskan laporan ke divisi ini"
                                >
                                  {row.label}
                                </button>
                              </td>
                              <td onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  className={`${styles.countCellBtn} ${
                                    isExpanded && expandedDivision.statusTab === 'ALL'
                                      ? styles.countCellBtnActive
                                      : ''
                                  }`}
                                  onClick={() => toggleDivisionDrilldown(row.id, 'ALL')}
                                >
                                  {row.total}
                                </button>
                              </td>
                              <td onClick={(e) => e.stopPropagation()}>
                                {row.todo > 0 ? (
                                  <button
                                    type="button"
                                    className={`${styles.countCellPillBtn} ${styles.statusPillTodo} ${
                                      isExpanded && expandedDivision.statusTab === 'TODO'
                                        ? styles.countCellBtnActive
                                        : ''
                                    }`}
                                    onClick={() => toggleDivisionDrilldown(row.id, 'TODO')}
                                  >
                                    {row.todo}
                                  </button>
                                ) : (
                                  <span className={styles.mutedZero}>0</span>
                                )}
                              </td>
                              <td onClick={(e) => e.stopPropagation()}>
                                {row.urgent > 0 ? (
                                  <button
                                    type="button"
                                    className={`${styles.countCellPillBtn} ${styles.statusPillUrgent} ${
                                      isExpanded && expandedDivision.statusTab === 'URGENT'
                                        ? styles.countCellBtnActive
                                        : ''
                                    }`}
                                    onClick={() => toggleDivisionDrilldown(row.id, 'URGENT')}
                                  >
                                    {row.urgent}
                                  </button>
                                ) : (
                                  <span className={styles.mutedZero}>0</span>
                                )}
                              </td>
                              <td onClick={(e) => e.stopPropagation()}>
                                {row.inProgress > 0 ? (
                                  <button
                                    type="button"
                                    className={`${styles.countCellPillBtn} ${styles.statusPillProgress} ${
                                      isExpanded && expandedDivision.statusTab === 'IN_PROGRESS'
                                        ? styles.countCellBtnActive
                                        : ''
                                    }`}
                                    onClick={() => toggleDivisionDrilldown(row.id, 'IN_PROGRESS')}
                                  >
                                    {row.inProgress}
                                  </button>
                                ) : (
                                  <span className={styles.mutedZero}>0</span>
                                )}
                              </td>
                              <td onClick={(e) => e.stopPropagation()}>
                                {row.completed > 0 ? (
                                  <button
                                    type="button"
                                    className={`${styles.countCellPillBtn} ${styles.statusPillDone} ${
                                      isExpanded && expandedDivision.statusTab === 'COMPLETED'
                                        ? styles.countCellBtnActive
                                        : ''
                                    }`}
                                    onClick={() => toggleDivisionDrilldown(row.id, 'COMPLETED')}
                                  >
                                    {row.completed}
                                  </button>
                                ) : (
                                  <span className={styles.mutedZero}>0</span>
                                )}
                              </td>
                              <td>
                                <div className={styles.progressCell}>
                                  <progress
                                    className={`${styles.progressBar} ${
                                      pct === 100 ? styles.progressBarComplete : ''
                                    }`}
                                    value={pct}
                                    max={100}
                                    aria-label={`Progres ${row.label} ${pct}%`}
                                  />
                                  <span className={styles.progressPctLabel}>{pct}%</span>
                                </div>
                              </td>
                              <td onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  className={styles.btnTableMini}
                                  onClick={() => toggleDivisionDrilldown(row.id, 'ALL')}
                                >
                                  {isExpanded ? 'Tutup' : 'Lihat Tugas'}
                                </button>
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr className={styles.expandedDetailRow}>
                                <td colSpan={8}>
                                  <ReportTaskDrilldownList
                                    entries={row.tasks}
                                    activeStatusTab={expandedDivision.statusTab}
                                    onChangeStatusTab={(nextTab) =>
                                      setExpandedDivision({ key: row.id, statusTab: nextTab })
                                    }
                                    dayCount={dateRange.dayCount}
                                    resolveDivisionLabel={resolveDivisionLabel}
                                    onSelectEntry={handleOpenTaskItem}
                                    showDivisionInMeta={false}
                                  />
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          {/* Table 2: Breakdown Per PIC with Interactive Column & Row Drill-Down */}
          {!isSinglePicSpotlight && picRows.length > 0 && (
            <div className={styles.tableContainer}>
              <div className={styles.tableHeaderBar}>
                <div className={styles.tableHeaderLeft}>
                  <h3 className={styles.tableHeaderTitle}>Rekap Per PIC</h3>
                  <span className={styles.badgeCategory}>{picRows.length} Personel</span>
                </div>
                <div className={styles.tableHeaderControls}>
                  <label className={styles.tableSortLabel}>
                    <span>Urutkan:</span>
                    <select
                      className={styles.tableSortSelect}
                      value={picSortBy}
                      onChange={(e) => setPicSortBy(e.target.value)}
                      aria-label="Urutkan tabel PIC"
                    >
                      {SORT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div className={styles.tableResponsive}>
                <table className={styles.solidTable}>
                  <thead>
                    <tr>
                      <th>PIC Staf</th>
                      <th>Total</th>
                      <th>To Do</th>
                      <th>Urgent</th>
                      <th>In Progress</th>
                      <th>Complete</th>
                      <th>Progres</th>
                      <th className={styles.thActions}>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {picRows.map((row) => {
                      const pct = row.total > 0 ? Math.round((row.completed / row.total) * 100) : 0;
                      const isExpanded = expandedPic?.key === row.key;
                      return (
                        <Fragment key={row.key}>
                          <tr
                            className={`${styles.tableRow} ${styles.clickableTableRow}`}
                            onClick={() => togglePicDrilldown(row.key, 'ALL')}
                          >
                            <td onClick={(e) => e.stopPropagation()}>
                              <div className={styles.tablePicWrapper}>
                                <UserAvatar
                                  user={row.user}
                                  size="sm"
                                  fallback={row.user.initial || 'TF'}
                                />
                                <div>
                                  <button
                                    type="button"
                                    className={styles.rowFocusLink}
                                    onClick={() => {
                                      setFilterPic(row.key);
                                      setSinglePicStatusTab('ALL');
                                    }}
                                    title="Klik untuk memfokuskan laporan ke PIC ini"
                                  >
                                    {row.user.name}
                                  </button>
                                  <div className={styles.tableSubDesc}>
                                    {row.user.roleLabel || row.user.role || '-'}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                className={`${styles.countCellBtn} ${
                                  isExpanded && expandedPic.statusTab === 'ALL'
                                    ? styles.countCellBtnActive
                                    : ''
                                }`}
                                onClick={() => togglePicDrilldown(row.key, 'ALL')}
                              >
                                {row.total}
                              </button>
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              {row.todo > 0 ? (
                                <button
                                  type="button"
                                  className={`${styles.countCellPillBtn} ${styles.statusPillTodo} ${
                                    isExpanded && expandedPic.statusTab === 'TODO'
                                      ? styles.countCellBtnActive
                                      : ''
                                  }`}
                                  onClick={() => togglePicDrilldown(row.key, 'TODO')}
                                >
                                  {row.todo}
                                </button>
                              ) : (
                                <span className={styles.mutedZero}>0</span>
                              )}
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              {row.urgent > 0 ? (
                                <button
                                  type="button"
                                  className={`${styles.countCellPillBtn} ${styles.statusPillUrgent} ${
                                    isExpanded && expandedPic.statusTab === 'URGENT'
                                      ? styles.countCellBtnActive
                                      : ''
                                  }`}
                                  onClick={() => togglePicDrilldown(row.key, 'URGENT')}
                                >
                                  {row.urgent}
                                </button>
                              ) : (
                                <span className={styles.mutedZero}>0</span>
                              )}
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              {row.inProgress > 0 ? (
                                <button
                                  type="button"
                                  className={`${styles.countCellPillBtn} ${styles.statusPillProgress} ${
                                    isExpanded && expandedPic.statusTab === 'IN_PROGRESS'
                                      ? styles.countCellBtnActive
                                      : ''
                                  }`}
                                  onClick={() => togglePicDrilldown(row.key, 'IN_PROGRESS')}
                                >
                                  {row.inProgress}
                                </button>
                              ) : (
                                <span className={styles.mutedZero}>0</span>
                              )}
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              {row.completed > 0 ? (
                                <button
                                  type="button"
                                  className={`${styles.countCellPillBtn} ${styles.statusPillDone} ${
                                    isExpanded && expandedPic.statusTab === 'COMPLETED'
                                      ? styles.countCellBtnActive
                                      : ''
                                  }`}
                                  onClick={() => togglePicDrilldown(row.key, 'COMPLETED')}
                                >
                                  {row.completed}
                                </button>
                              ) : (
                                <span className={styles.mutedZero}>0</span>
                              )}
                            </td>
                            <td>
                              <div className={styles.progressCell}>
                                <progress
                                  className={`${styles.progressBar} ${
                                    pct === 100 ? styles.progressBarComplete : ''
                                  }`}
                                  value={pct}
                                  max={100}
                                  aria-label={`Progres ${row.user.name} ${pct}%`}
                                />
                                <span className={styles.progressPctLabel}>{pct}%</span>
                              </div>
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                className={styles.btnTableMini}
                                onClick={() => togglePicDrilldown(row.key, 'ALL')}
                              >
                                {isExpanded ? 'Tutup' : 'Lihat Tugas'}
                              </button>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className={styles.expandedDetailRow}>
                              <td colSpan={8}>
                                <ReportTaskDrilldownList
                                  entries={row.tasks}
                                  activeStatusTab={expandedPic.statusTab}
                                  onChangeStatusTab={(nextTab) =>
                                    setExpandedPic({ key: row.key, statusTab: nextTab })
                                  }
                                  dayCount={dateRange.dayCount}
                                  resolveDivisionLabel={resolveDivisionLabel}
                                  onSelectEntry={handleOpenTaskItem}
                                  showPicInMeta={false}
                                />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
