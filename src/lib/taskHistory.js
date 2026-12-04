import {
  computeInitials,
  LEGACY_DIVISION_LABELS,
} from './taskConstants.js';
import {
  collectAssigneeUserIdsFromRecords,
  extractAssignedUsersFromRecord,
} from './taskValidation.js';
import {
  classifyReportEntryStatus,
  countDaysInclusive,
  evaluateTaskInRange,
  formatDateKeyLabel,
  getCanonicalTaskStatusKey,
  getWibCurrentMinutes,
  resolveTaskCompletionDateKey,
  resolveTaskCutoffMeta,
  shiftDateKey,
  toWibDateKey,
} from './taskDates.js';

const MAX_REPORT_DAYS = 120;

export function enumerateDateKeys(fromKey, toKey) {
  const days = [];
  if (!fromKey || !toKey || fromKey > toKey) return days;
  const total = Math.min(countDaysInclusive(fromKey, toKey), MAX_REPORT_DAYS);
  for (let i = 0; i < total; i += 1) {
    days.push(shiftDateKey(fromKey, i));
  }
  return days;
}

export function formatShortTrendLabel(dateKey) {
  if (!dateKey || dateKey.length < 10) return dateKey || '';
  return `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`;
}

export function buildLogSnapshotData(task, logDate, actorUserId = null) {
  const shiftName = task.shift?.name || null;
  const cutoffMeta = resolveTaskCutoffMeta(task);
  const assignedUsers = extractAssignedUsersFromRecord(task);
  const primary = assignedUsers[0];
  const assignedName = primary?.name || task.assignedName || task.assignedTo?.name || 'Staf Farm';
  const assignedRole =
    primary?.roleLabel || task.assignedRole || task.assignedTo?.role || 'Staf Farm';
  const assignedInitial =
    primary?.initial ||
    task.assignedInitial ||
    task.assignedTo?.initial ||
    computeInitials(assignedName);
  const rawAvatarUrl =
    primary?.avatarUrl ?? task.assignedAvatarUrl ?? task.assignedTo?.avatarUrl ?? null;
  const assignedAvatarUrl =
    typeof rawAvatarUrl === 'string' && rawAvatarUrl.trim() ? rawAvatarUrl : null;
  const assignedId =
    (primary?.id && primary.id !== 'staff-custom' ? primary.id : null) ??
    task.assignedId ??
    task.assignedTo?.id ??
    null;

  return {
    taskId: task.id,
    logDate,
    title: task.title,
    division: task.division || 'BREEDER',
    taskType: task.taskType || 'ROUTINE',
    priority: task.priority || 'NORMAL',
    status: task.status || 'TODO',
    assignedId,
    assignedName,
    assignedRole,
    assignedInitial,
    assignedAvatarUrl,
    assignedUsersJson: assignedUsers,
    shiftId: task.shiftId || null,
    shiftName,
    shiftEndTime: cutoffMeta.shiftEndTime,
    cutoffTime: cutoffMeta.cutoffTime,
    dueDate: task.dueDate || null,
    location: task.location || null,
    completedAt: task.status === 'COMPLETED' ? task.completedAt || null : null,
    completedTimestamp: task.status === 'COMPLETED' ? task.completedTimestamp || new Date() : null,
    completedById: task.status === 'COMPLETED' ? actorUserId : null,
  };
}

export async function upsertTaskExecutionLog(
  prisma,
  task,
  logDate = toWibDateKey(new Date()),
  actorUserId = null
) {
  if (!task?.id || !logDate) return null;
  const snapshot = buildLogSnapshotData(task, logDate, actorUserId);

  return prisma.farmTaskLog.upsert({
    where: {
      taskId_logDate: {
        taskId: task.id,
        logDate,
      },
    },
    update: {
      title: snapshot.title,
      division: snapshot.division,
      taskType: snapshot.taskType,
      priority: snapshot.priority,
      status: snapshot.status,
      assignedId: snapshot.assignedId,
      assignedName: snapshot.assignedName,
      assignedRole: snapshot.assignedRole,
      assignedInitial: snapshot.assignedInitial,
      assignedAvatarUrl: snapshot.assignedAvatarUrl,
      assignedUsersJson: snapshot.assignedUsersJson,
      shiftId: snapshot.shiftId,
      shiftName: snapshot.shiftName,
      shiftEndTime: snapshot.shiftEndTime,
      cutoffTime: snapshot.cutoffTime,
      dueDate: snapshot.dueDate,
      location: snapshot.location,
      completedAt: snapshot.completedAt,
      completedTimestamp: snapshot.completedTimestamp,
      completedById: snapshot.completedById,
    },
    create: snapshot,
  });
}

/**
 * Menjaga konsistensi pergantian hari WIB:
 * Jika ada task ROUTINE yang masih berstatus IN_PROGRESS / COMPLETED dari hari sebelumnya,
 * arsipkan status akhirnya ke FarmTaskLog (untuk tanggal aktivitasnya) lalu reset ke TODO untuk hari ini.
 */
export async function syncDailyRoutineResetAndLogs(prisma, todayKey = toWibDateKey(new Date())) {
  const activeRoutines = await prisma.farmTask.findMany({
    where: {
      taskType: 'ROUTINE',
      status: { not: 'TODO' },
    },
    include: { shift: true },
  });

  const staleTasks = activeRoutines.filter((task) => {
    const activityKey = toWibDateKey(task.completedTimestamp || task.updatedAt);
    return activityKey && activityKey < todayKey;
  });

  if (staleTasks.length === 0) {
    return { resetCount: 0, loggedCount: 0 };
  }

  let loggedCount = 0;
  let resetCount = 0;

  await prisma.$transaction(async (tx) => {
    for (const task of staleTasks) {
      const activityKey = toWibDateKey(task.completedTimestamp || task.updatedAt);
      const existingLog = await tx.farmTaskLog.findUnique({
        where: {
          taskId_logDate: {
            taskId: task.id,
            logDate: activityKey,
          },
        },
        select: { id: true, status: true },
      });

      if (!existingLog) {
        await tx.farmTaskLog.create({
          data: buildLogSnapshotData(task, activityKey, null),
        });
        loggedCount += 1;
      } else if (existingLog.status === 'TODO' && task.status !== 'TODO') {
        const snap = buildLogSnapshotData(task, activityKey, null);
        await tx.farmTaskLog.update({
          where: { id: existingLog.id },
          data: {
            status: snap.status,
            shiftEndTime: snap.shiftEndTime,
            cutoffTime: snap.cutoffTime,
            completedAt: snap.completedAt,
            completedTimestamp: snap.completedTimestamp,
          },
        });
        loggedCount += 1;
      }

      await tx.farmTask.update({
        where: { id: task.id },
        data: {
          status: 'TODO',
          completedAt: null,
          completedTimestamp: null,
        },
      });
      resetCount += 1;
    }
  });

  return { resetCount, loggedCount };
}

function enrichEntryClassification(baseEntry, todayKey, nowWibMinutes) {
  const cls = classifyReportEntryStatus(baseEntry, todayKey, nowWibMinutes);
  const canonicalStatus = getCanonicalTaskStatusKey(baseEntry);
  return {
    ...baseEntry,
    canonicalStatus,
    reportStatus: cls.reportStatus,
    unfinishedReason: cls.unfinishedReason,
  };
}

function makeEntryFromTask(
  task,
  dateKey,
  effectiveStatus,
  avatarMap,
  source,
  todayKey,
  nowWibMinutes,
  isCarryOverPastAdhoc = false
) {
  const assignedUsers = extractAssignedUsersFromRecord(task, avatarMap);
  const primary = assignedUsers[0];
  const cutoffMeta = resolveTaskCutoffMeta(task);
  const createdKey = toWibDateKey(task.createdAt);

  return enrichEntryClassification(
    {
      entryId: `${task.id}::${dateKey}`,
      taskId: task.id,
      logDate: dateKey,
      createdKey,
      isCarryOverPastAdhoc,
      title: task.title,
      division: task.division || 'BREEDER',
      taskType: task.taskType || 'ROUTINE',
      priority: task.priority || 'NORMAL',
      effectiveStatus,
      dueDate: task.dueDate || '',
      routineSchedule: task.routineSchedule || null,
      location: task.location || 'Farm & Area Kerja',
      shiftId: task.shiftId || null,
      shiftName: task.shift?.name || null,
      shiftEndTime: cutoffMeta.shiftEndTime,
      cutoffTime: cutoffMeta.cutoffTime,
      cutoffSource: cutoffMeta.cutoffSource,
      scheduleTime: cutoffMeta.scheduleTime,
      completedAt: effectiveStatus === 'COMPLETED' ? task.completedAt || null : null,
      createdAt: task.createdAt ? new Date(task.createdAt).toISOString() : null,
      assignedTo: primary,
      assignedUsers,
      source,
    },
    todayKey,
    nowWibMinutes
  );
}

function makeEntryFromLog(log, liveTask, avatarMap, todayKey, nowWibMinutes) {
  const logUsers = Array.isArray(log.assignedUsersJson) && log.assignedUsersJson.length > 0
    ? log.assignedUsersJson
    : liveTask?.assignedUsersJson &&
      log.assignedId &&
      liveTask.assignedId === log.assignedId
    ? liveTask.assignedUsersJson
    : null;
  const assignedUsers = extractAssignedUsersFromRecord(
    { ...log, assignedUsersJson: logUsers },
    avatarMap
  );
  const primary = assignedUsers[0];
  const cutoffMeta = resolveTaskCutoffMeta({
    dueDate: log.dueDate || liveTask?.dueDate,
    routineSchedule: liveTask?.routineSchedule,
    shiftEndTime: log.shiftEndTime || liveTask?.shift?.endTime,
    cutoffTime: log.cutoffTime,
  });

  return enrichEntryClassification(
    {
      entryId: `${log.taskId}::${log.logDate}`,
      taskId: log.taskId,
      logDate: log.logDate,
      createdKey: liveTask?.createdAt ? toWibDateKey(liveTask.createdAt) : log.logDate,
      isCarryOverPastAdhoc: false,
      title: log.title,
      division: log.division || 'BREEDER',
      taskType: log.taskType || 'ROUTINE',
      priority: log.priority || 'NORMAL',
      effectiveStatus: log.status || 'TODO',
      dueDate: log.dueDate || '',
      routineSchedule: liveTask?.routineSchedule || null,
      location: log.location || 'Farm & Area Kerja',
      shiftId: log.shiftId || null,
      shiftName: log.shiftName || liveTask?.shift?.name || null,
      shiftEndTime: cutoffMeta.shiftEndTime,
      cutoffTime: cutoffMeta.cutoffTime,
      cutoffSource: cutoffMeta.cutoffSource,
      scheduleTime: cutoffMeta.scheduleTime,
      completedAt: log.status === 'COMPLETED' ? log.completedAt || null : null,
      createdAt: log.createdAt ? new Date(log.createdAt).toISOString() : null,
      assignedTo: primary,
      assignedUsers,
      source: 'LOG',
    },
    todayKey,
    nowWibMinutes
  );
}

function matchesDimensionFilters(entry, { division, pic, shift, taskType }) {
  if (division !== 'ALL' && entry.division !== division) return false;
  if (pic !== 'ALL') {
    const entryUsers =
      Array.isArray(entry.assignedUsers) && entry.assignedUsers.length > 0
        ? entry.assignedUsers
        : entry.assignedTo
        ? [entry.assignedTo]
        : [];
    if (!entryUsers.some((u) => (u.id || u.name) === pic)) {
      return false;
    }
  }
  if (shift !== 'ALL') {
    if (shift === 'NONE' && entry.shiftId) return false;
    if (shift !== 'NONE' && entry.shiftId !== shift) return false;
  }
  if (taskType !== 'ALL' && entry.taskType !== taskType) return false;
  return true;
}

function summarizeEntries(entries) {
  const total = entries.length;
  let completed = 0;
  let inProgress = 0;
  let urgent = 0;
  let todo = 0;
  let upcoming = 0;
  let unfinished = 0;
  let unfinishedMissed = 0;
  let unfinishedOverdue = 0;

  for (const e of entries) {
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
}

export async function buildTaskReportPayload(
  prisma,
  {
    fromKey,
    toKey,
    todayKey = toWibDateKey(new Date()),
    nowWibMinutes = getWibCurrentMinutes(new Date()),
    division = 'ALL',
    pic = 'ALL',
    shift = 'ALL',
    taskType = 'ALL',
    divisions = [],
  }
) {
  const dayCount = Math.min(countDaysInclusive(fromKey, toKey), MAX_REPORT_DAYS);
  const clampedFrom = shiftDateKey(toKey, -(dayCount - 1));
  const prevToKey = shiftDateKey(clampedFrom, -1);
  const prevFromKey = shiftDateKey(prevToKey, -(dayCount - 1));

  const [allTasks, allLogs, roleRows] = await Promise.all([
    prisma.farmTask.findMany({
      include: { shift: true },
      orderBy: [{ orderIndex: 'asc' }, { createdAt: 'desc' }],
    }),
    prisma.farmTaskLog.findMany({
      where: {
        logDate: {
          gte: prevFromKey,
          lte: toKey,
        },
      },
    }),
    prisma.role.findMany({
      select: { slug: true, name: true },
    }),
  ]);

  const liveTaskById = new Map(allTasks.map((t) => [t.id, t]));

  const userIds = collectAssigneeUserIdsFromRecords([...allTasks, ...allLogs]);
  const liveUsers =
    userIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: userIds }, role: { not: 'customer' } },
          select: { id: true, avatarUrl: true },
        })
      : [];
  const avatarMap = new Map(liveUsers.map((u) => [u.id, u.avatarUrl || null]));

  const divisionLabelMap = new Map(Object.entries(LEGACY_DIVISION_LABELS));
  for (const r of roleRows) {
    divisionLabelMap.set(r.slug, r.name);
  }
  for (const d of divisions) {
    if (d?.id && d?.label) divisionLabelMap.set(d.id, d.label);
  }
  const resolveDivisionLabel = (code) => divisionLabelMap.get(code) || code || 'Internal';

  const logByTaskDate = new Map();
  for (const log of allLogs) {
    logByTaskDate.set(`${log.taskId}::${log.logDate}`, log);
  }

  const collectForWindow = (winFrom, winTo) => {
    const dateKeys = enumerateDateKeys(winFrom, winTo);
    const entries = [];

    // 1. ROUTINE tasks: 1 execution slot per day in window (bounded by task creation date and todayKey)
    for (const task of allTasks) {
      if (task.taskType !== 'ROUTINE') continue;
      const createdKey = toWibDateKey(task.createdAt) || todayKey;

      for (const dk of dateKeys) {
        if (dk > todayKey) continue;
        if (createdKey > dk) continue;

        const existingLog = logByTaskDate.get(`${task.id}::${dk}`);
        if (existingLog) {
          entries.push(
            makeEntryFromLog(existingLog, task, avatarMap, todayKey, nowWibMinutes)
          );
        } else if (dk === todayKey) {
          const evalRes = evaluateTaskInRange(task, todayKey, todayKey, todayKey);
          entries.push(
            makeEntryFromTask(
              task,
              dk,
              evalRes.effectiveStatus,
              avatarMap,
              'LIVE_TODAY',
              todayKey,
              nowWibMinutes
            )
          );
        } else {
          entries.push(
            makeEntryFromTask(
              task,
              dk,
              'TODO',
              avatarMap,
              'ROUTINE_UNLOGGED',
              todayKey,
              nowWibMinutes
            )
          );
        }
      }
    }

    // 2. ADHOC tasks: single task slot anchored to completion date (or creation/window end if still open)
    for (const task of allTasks) {
      if (task.taskType !== 'ADHOC') continue;
      const createdKey = toWibDateKey(task.createdAt) || todayKey;
      const compKey = resolveTaskCompletionDateKey(task);

      const isTodayWindow = winFrom === todayKey && winTo === todayKey;
      let includeAdhoc = false;
      let anchorDate = createdKey;
      let effectiveStatus = task.status;
      let isCarryOverPastAdhoc = false;

      if (isTodayWindow) {
        const evalRes = evaluateTaskInRange(task, todayKey, todayKey, todayKey);
        includeAdhoc = evalRes.included;
        effectiveStatus = evalRes.effectiveStatus;
        anchorDate = todayKey;
        isCarryOverPastAdhoc = task.status !== 'COMPLETED' && createdKey < todayKey;
      } else {
        const createdInWin = createdKey >= winFrom && createdKey <= winTo;
        const completedInWin = Boolean(compKey && compKey >= winFrom && compKey <= winTo);
        const openDuringWin = task.status !== 'COMPLETED' && createdKey <= winTo;

        if (createdInWin || completedInWin || openDuringWin) {
          includeAdhoc = true;
          if (completedInWin) {
            effectiveStatus = 'COMPLETED';
            anchorDate = compKey;
          } else if (task.status === 'COMPLETED' && compKey) {
            effectiveStatus = 'TODO';
            anchorDate = createdInWin ? createdKey : winTo;
          } else {
            effectiveStatus = task.status;
            anchorDate = createdInWin ? createdKey : winTo <= todayKey ? winTo : todayKey;
            isCarryOverPastAdhoc = createdKey < anchorDate;
          }
        }
      }

      if (!includeAdhoc) continue;
      const existingLog = logByTaskDate.get(`${task.id}::${anchorDate}`);
      if (existingLog && existingLog.status === effectiveStatus && !isCarryOverPastAdhoc) {
        entries.push(
          makeEntryFromLog(existingLog, liveTaskById.get(task.id), avatarMap, todayKey, nowWibMinutes)
        );
      } else {
        entries.push(
          makeEntryFromTask(
            task,
            anchorDate,
            effectiveStatus,
            avatarMap,
            'ADHOC_LIVE',
            todayKey,
            nowWibMinutes,
            isCarryOverPastAdhoc
          )
        );
      }
    }

    return entries;
  };

  const rawCurrentEntries = collectForWindow(clampedFrom, toKey);
  const rawPrevEntries = collectForWindow(prevFromKey, prevToKey);

  const filterCfg = { division, pic, shift, taskType };
  const filteredEntries = rawCurrentEntries.filter((e) => matchesDimensionFilters(e, filterCfg));
  const filteredPrevEntries = rawPrevEntries.filter((e) => matchesDimensionFilters(e, filterCfg));

  const summary = summarizeEntries(filteredEntries);
  const prevSummary = summarizeEntries(filteredPrevEntries);

  const deltas = {
    hasPreviousBaseline: prevSummary.total > 0,
    prevTotal: prevSummary.total,
    prevCompleted: prevSummary.completed,
    prevUnfinished: prevSummary.unfinished,
    prevRate: prevSummary.rate,
    totalDelta: summary.total - prevSummary.total,
    completedDelta: summary.completed - prevSummary.completed,
    unfinishedDelta: summary.unfinished - prevSummary.unfinished,
    rateDelta: summary.rate - prevSummary.rate,
    prevPeriodLabel:
      prevFromKey === prevToKey
        ? formatDateKeyLabel(prevFromKey)
        : `${formatDateKeyLabel(prevFromKey)} – ${formatDateKeyLabel(prevToKey)}`,
  };

  // Build zero-filled daily trend array with the 4 canonical statuses
  const currentDates = enumerateDateKeys(clampedFrom, toKey);
  const trendMap = new Map();
  for (const dk of currentDates) {
    trendMap.set(dk, {
      dateKey: dk,
      shortLabel: formatShortTrendLabel(dk),
      fullLabel: formatDateKeyLabel(dk, true),
      total: 0,
      completed: 0,
      inProgress: 0,
      urgent: 0,
      todo: 0,
      unfinished: 0,
      upcoming: 0,
      rate: 0,
    });
  }

  for (const e of filteredEntries) {
    const bucket = trendMap.get(e.logDate);
    if (!bucket) continue;
    bucket.total += 1;
    const canon = e.canonicalStatus || getCanonicalTaskStatusKey(e);
    if (canon === 'COMPLETED') bucket.completed += 1;
    else if (canon === 'IN_PROGRESS') bucket.inProgress += 1;
    else if (canon === 'URGENT') bucket.urgent += 1;
    else bucket.todo += 1;

    if (e.reportStatus === 'UNFINISHED') bucket.unfinished += 1;
    else if (e.reportStatus === 'UPCOMING') bucket.upcoming += 1;
  }

  const dailyTrend = Array.from(trendMap.values()).map((b) => ({
    ...b,
    rate: b.total > 0 ? Math.round((b.completed / b.total) * 100) : 0,
  }));

  return {
    fromKey: clampedFrom,
    toKey,
    dayCount,
    hasHistoricalLogs: true,
    summary,
    deltas,
    dailyTrend,
    entries: filteredEntries,
    divisionLabels: Object.fromEntries(
      Array.from(new Set(filteredEntries.map((e) => e.division))).map((code) => [
        code,
        resolveDivisionLabel(code),
      ])
    ),
  };
}
