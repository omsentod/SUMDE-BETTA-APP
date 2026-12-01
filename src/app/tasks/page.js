'use client';

import { Suspense, useState, useMemo, useCallback, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams, useRouter } from 'next/navigation';
import { useTheme } from '@/context/ThemeContext';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canUser } from '@/lib/permission-utils';
import { getNextStepTaskStatus, LEGACY_DIVISION_LABELS } from '@/lib/taskValidation';
import { applyRoleColorRef } from '@/lib/taskConstants';
import {
  filterTasksForToday,
  formatWibCompactDate,
  formatWibDisplayDate,
  toWibDateKey,
} from '@/lib/taskDates';
import WorkspaceSwitcher from '@/components/WorkspaceSwitcher';
import {
  INITIAL_TASKS,
  DEFAULT_SHIFTS,
  DEFAULT_SCHEDULES,
  DIVISIONS,
  STAFF_MEMBERS,
  PACKING_MATERIALS,
  PACKING_ACTIVITY_LOGS,
} from '@/data/dummyTasks';
import TasksProfileMenu from './TasksProfileMenu';
import TasksBottomNav from './TasksBottomNav';
import ScheduleTimelineView from './ScheduleTimelineView';
import ManagementModule from './ManagementModule';
import TaskReportsModule from './TaskReportsModule';
import TasksOverviewModule from './TasksOverviewModule';
import PackingModule from './PackingModule';
import BreedingModule from './BreedingModule';
import TaskPicStack from './TaskPicStack';
import useTasksRealtime from './useTasksRealtime';
import styles from './tasks.module.css';

function emitSessionExpired() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('sumde:session-expired'));
  }
}

function TasksPageContent() {
  const { theme, toggleTheme } = useTheme();
  const { currentUser, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();

  // Handshake Logout Lintas Tab & Role Guard Reaktif:
  // Jika tab lain logout atau login sebagai customer, langsung keluarkan halaman /tasks tanpa tunggu refresh.
  useEffect(() => {
    if (authLoading) return;
    if (!currentUser) {
      window.location.replace('/login?next=/tasks');
      return;
    }
    if (currentUser.role === 'customer') {
      window.location.replace('/customer/dashboard');
    }
  }, [authLoading, currentUser]);

  // Granular RBAC checks
  const isAdmin = currentUser?.role === 'admin';
  const canViewBoard =
    isAdmin || canUser(currentUser, 'tasks:view') || canUser(currentUser, 'schedules:view');
  const canViewOverview = isAdmin || canUser(currentUser, 'tasks:overview_view');
  const canCreateTask = isAdmin || canUser(currentUser, 'tasks:create');
  const canUpdateTask = isAdmin || canUser(currentUser, 'tasks:update');
  const canDeleteTask = isAdmin || canUser(currentUser, 'tasks:delete');
  const canCreateSchedule = isAdmin || canUser(currentUser, 'schedules:create');
  const canUpdateSchedule = isAdmin || canUser(currentUser, 'schedules:update');
  const canDeleteSchedule = isAdmin || canUser(currentUser, 'schedules:delete');

  const canAccessManagement =
    canCreateTask ||
    canUpdateTask ||
    canDeleteTask ||
    canCreateSchedule ||
    canUpdateSchedule ||
    canDeleteSchedule;
  const canViewReports = isAdmin || canUser(currentUser, 'tasks:reports');
  const canViewPacking = isAdmin || canUser(currentUser, 'tasks:packing_view');

  const canManageProgram = isAdmin || canUser(currentUser, 'tasks:breeding_program_manage');
  const canViewProgram =
    isAdmin ||
    canUser(currentUser, 'tasks:breeding_view') ||
    canUser(currentUser, 'tasks:breeding_program_view') ||
    canManageProgram;

  const canManagePonds = isAdmin || canUser(currentUser, 'tasks:pond_manage');
  const canViewPonds =
    isAdmin ||
    canUser(currentUser, 'tasks:breeding_view') ||
    canUser(currentUser, 'tasks:pond_view') ||
    canManagePonds;

  const canManageRacks = isAdmin || canUser(currentUser, 'tasks:rack_manage');
  const canInjectCatalog = isAdmin || canUser(currentUser, 'tasks:rack_inject');
  const canViewRacks =
    isAdmin ||
    canUser(currentUser, 'tasks:breeding_view') ||
    canUser(currentUser, 'tasks:rack_view') ||
    canManageRacks ||
    canInjectCatalog;

  const canViewBreederSection = canViewProgram || canViewPonds;
  const canViewGroomerSection = canViewRacks;
  const canViewBreeding = canViewBreederSection || canViewGroomerSection;
  const canManageRoles = isAdmin || canUser(currentUser, 'roles:view');

  // Navigation & Workspace State
  const [requestedTab, setRequestedTab] = useState(() => {
    const tab = searchParams.get('tab');
    return ['overview', 'tasks', 'manage', 'reports', 'packing', 'breeding'].includes(tab)
      ? tab
      : 'tasks';
  }); // 'overview' | 'tasks' | 'manage' | 'reports' | 'packing' | 'breeding'
  const [requestedFarmSection, setRequestedFarmSection] = useState(() => {
    const sec = searchParams.get('section');
    const sub = searchParams.get('subtab');
    if (sec === 'groomer' || sub === 'racks' || sub === 'catalog') return 'groomer';
    return 'breeder';
  });
  const [requestedFarmSubTab, setRequestedFarmSubTab] = useState(() => {
    const sub = searchParams.get('subtab');
    return ['program', 'ponds', 'racks', 'catalog'].includes(sub) ? sub : '';
  });
  const [isFarmMenuOpen, setIsFarmMenuOpen] = useState(
    () => searchParams.get('tab') === 'breeding'
  );
  const [manageSubTab, setManageSubTab] = useState(() => {
    const sub = searchParams.get('subtab');
    return ['tasks', 'shifts', 'schedules', 'order_rules'].includes(sub) ? sub : 'tasks';
  }); // 'tasks' | 'shifts' | 'schedules' | 'order_rules'
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [todayKey, setTodayKey] = useState(() => toWibDateKey(new Date()));

  useEffect(() => {
    const syncToday = () => {
      const nextKey = toWibDateKey(new Date());
      if (nextKey) {
        setTodayKey((prev) => (prev === nextKey ? prev : nextKey));
      }
    };
    window.addEventListener('focus', syncToday);
    return () => window.removeEventListener('focus', syncToday);
  }, []);

  const handleSelectTab = useCallback((nextTab) => {
    setRequestedTab(nextTab);
    setIsSidebarOpen(false);
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (nextTab === 'tasks') {
      params.delete('tab');
    } else {
      params.set('tab', nextTab);
    }
    if (nextTab !== 'reports') {
      params.delete('period');
      params.delete('from');
      params.delete('to');
      params.delete('div');
      params.delete('pic');
      params.delete('shift');
      params.delete('type');
    }
    if (nextTab !== 'breeding') {
      params.delete('section');
      params.delete('subtab');
    }
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, []);

  const handleSelectFarmSection = useCallback((section) => {
    setRequestedTab('breeding');
    setRequestedFarmSection(section);
    setRequestedFarmSubTab((prev) => {
      if (section === 'groomer') return ['racks', 'catalog'].includes(prev) ? prev : 'racks';
      return ['program', 'ponds'].includes(prev) ? prev : 'program';
    });
    setIsFarmMenuOpen(true);
    setIsSidebarOpen(false);
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    params.set('tab', 'breeding');
    params.set('section', section);
    params.delete('subtab');
    params.delete('period');
    params.delete('from');
    params.delete('to');
    params.delete('div');
    params.delete('pic');
    params.delete('shift');
    params.delete('type');
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, []);

  const activeFarmSection = useMemo(() => {
    if (requestedFarmSection === 'groomer' && canViewGroomerSection) return 'groomer';
    if (requestedFarmSection === 'breeder' && canViewBreederSection) return 'breeder';
    return canViewBreederSection ? 'breeder' : 'groomer';
  }, [requestedFarmSection, canViewBreederSection, canViewGroomerSection]);

  const activeFarmSubTab = useMemo(() => {
    if (activeFarmSection === 'groomer') {
      return ['racks', 'catalog'].includes(requestedFarmSubTab) ? requestedFarmSubTab : 'racks';
    }
    if (['program', 'ponds'].includes(requestedFarmSubTab)) {
      if (requestedFarmSubTab === 'program' && canViewProgram) return 'program';
      if (requestedFarmSubTab === 'ponds' && canViewPonds) return 'ponds';
    }
    return canViewProgram ? 'program' : 'ponds';
  }, [activeFarmSection, requestedFarmSubTab, canViewProgram, canViewPonds]);

  const handleSelectFarmSubTab = useCallback(
    (subTabId) => {
      setRequestedTab('breeding');
      setRequestedFarmSubTab(subTabId);
      const nextSection = ['racks', 'catalog'].includes(subTabId) ? 'groomer' : 'breeder';
      setRequestedFarmSection(nextSection);
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      params.set('tab', 'breeding');
      params.set('section', nextSection);
      params.set('subtab', subTabId);
      window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
    },
    []
  );

  const activeTab = useMemo(() => {
    const fallbackTab = canViewBoard
      ? 'tasks'
      : canViewOverview
      ? 'overview'
      : canViewBreeding
      ? 'breeding'
      : canViewPacking
      ? 'packing'
      : canViewReports
      ? 'reports'
      : 'tasks';

    if (requestedTab === 'overview' && !canViewOverview) return fallbackTab;
    if (requestedTab === 'manage' && !canAccessManagement) return fallbackTab;
    if (requestedTab === 'reports' && !canViewReports) return fallbackTab;
    if (requestedTab === 'packing' && !canViewPacking) return fallbackTab;
    if (requestedTab === 'breeding' && !canViewBreeding) return fallbackTab;
    if (requestedTab === 'tasks' && !canViewBoard) return fallbackTab;
    return requestedTab;
  }, [
    requestedTab,
    canViewOverview,
    canViewBoard,
    canAccessManagement,
    canViewReports,
    canViewPacking,
    canViewBreeding,
  ]);

  // Task, Shift, Schedule, & User/Division DB State (start empty to prevent dummy flash on refresh)
  const [tasks, setTasks] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [orderAutomationSetting, setOrderAutomationSetting] = useState({
    packingSlots: ['08:00', '15:00'],
    dailyCutoffTime: '15:00',
    enableCutoffRollover: true,
    printDivision: 'admin',
    printAssigneeId: '',
    printAssigneeIds: [],
    packingDivision: 'admin',
    packingAssigneeId: '',
    packingAssigneeIds: [],
    updatedAt: null,
  });
  const [isWorkspaceLoading, setIsWorkspaceLoading] = useState(true);
  const [isSyncFallback, setIsSyncFallback] = useState(false);

  // View Controls (Board / List / Shift & Jam)
  const [viewMode, setViewMode] = useState('board'); // 'board' | 'list' | 'schedule_view'
  const [kanbanGrouping, setKanbanGrouping] = useState('status'); // 'status' | 'division'
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDivision, setSelectedDivision] = useState('ALL');
  const [taskTypeFilter, setTaskTypeFilter] = useState('ALL');
  const [tableQuickFilter, setTableQuickFilter] = useState('ALL');
  const [tableSortBy, setTableSortBy] = useState('URGENCY');
  const [tableSortDirection, setTableSortDirection] = useState('asc');

  // Drag & Drop State (Trello-style)
  const [draggingTaskId, setDraggingTaskId] = useState(null);
  const [dropTargetColId, setDropTargetColId] = useState(null);

  // Packing State
  const [materials, setMaterials] = useState(PACKING_MATERIALS);
  const [packingLogs] = useState(PACKING_ACTIVITY_LOGS);

  // Load Tasks, Shifts, Schedules, Assignees, and Divisions from DB API
  useEffect(() => {
    if (authLoading) return undefined;
    if (!currentUser || currentUser.role === 'customer') return undefined;
    let cancelled = false;

    const applyDummyFallback = () => {
      setTasks((prev) => (prev.length > 0 ? prev : INITIAL_TASKS));
      setShifts((prev) => (prev.length > 0 ? prev : DEFAULT_SHIFTS));
      setSchedules((prev) => (prev.length > 0 ? prev : DEFAULT_SCHEDULES));
      setAssignees((prev) =>
        prev.length > 0
          ? prev
          : STAFF_MEMBERS.map((s) => ({ ...s, roleLabel: s.role, avatarUrl: null }))
      );
      setDivisions((prev) =>
        prev.length > 0 ? prev : DIVISIONS.filter((d) => d.id !== 'ALL')
      );
      setIsSyncFallback(true);
    };

    async function loadWorkspaceData() {
      try {
        const [tasksRes, schedulesRes, assigneesRes, orderAutoRes] = await Promise.all([
          fetch('/api/tasks', { cache: 'no-store' }),
          fetch('/api/schedules', { cache: 'no-store' }),
          fetch('/api/tasks/assignees', { cache: 'no-store' }),
          fetch('/api/tasks/order-automation', { cache: 'no-store' }),
        ]);

        if (cancelled) return;

        if (tasksRes.status === 401 || schedulesRes.status === 401 || assigneesRes.status === 401) {
          emitSessionExpired();
          return;
        }

        if (orderAutoRes.ok) {
          const data = await orderAutoRes.json();
          if (data?.setting) setOrderAutomationSetting(data.setting);
        }

        if (tasksRes.ok) {
          const data = await tasksRes.json();
          if (Array.isArray(data.tasks)) setTasks(data.tasks);
        } else if (tasksRes.status >= 500) {
          setTasks((prev) => (prev.length > 0 ? prev : INITIAL_TASKS));
          setIsSyncFallback(true);
        }

        if (schedulesRes.ok) {
          const data = await schedulesRes.json();
          if (Array.isArray(data.shifts)) setShifts(data.shifts);
          if (Array.isArray(data.schedules)) setSchedules(data.schedules);
        } else if (schedulesRes.status >= 500) {
          setShifts((prev) => (prev.length > 0 ? prev : DEFAULT_SHIFTS));
          setSchedules((prev) => (prev.length > 0 ? prev : DEFAULT_SCHEDULES));
          setIsSyncFallback(true);
        }

        if (assigneesRes.ok) {
          const data = await assigneesRes.json();
          if (Array.isArray(data.assignees)) setAssignees(data.assignees);
          if (Array.isArray(data.divisions) && data.divisions.length > 0) {
            setDivisions(data.divisions);
          }
        } else {
          setAssignees((prev) =>
            prev.length > 0
              ? prev
              : STAFF_MEMBERS.map((s) => ({ ...s, roleLabel: s.role, avatarUrl: null }))
          );
          setDivisions((prev) =>
            prev.length > 0 ? prev : DIVISIONS.filter((d) => d.id !== 'ALL')
          );
        }
      } catch {
        if (!cancelled) applyDummyFallback();
      } finally {
        if (!cancelled) setIsWorkspaceLoading(false);
      }
    }

    loadWorkspaceData();
    return () => {
      cancelled = true;
    };
  }, [authLoading, currentUser]);

  const currentUserId = currentUser?.id || '';
  const currentUserRole = currentUser?.role || '';

  const refreshWorkspaceRealtime = useCallback(async () => {
    if (!currentUserId || !currentUserRole || currentUserRole === 'customer') return;
    try {
      const [tasksRes, schedulesRes, orderAutoRes] = await Promise.all([
        fetch('/api/tasks', { cache: 'no-store' }),
        fetch('/api/schedules', { cache: 'no-store' }),
        fetch('/api/tasks/order-automation', { cache: 'no-store' }),
      ]);
      if (tasksRes.status === 401 || schedulesRes.status === 401) {
        emitSessionExpired();
        return;
      }
      if (tasksRes.ok) {
        const data = await tasksRes.json();
        if (Array.isArray(data.tasks)) setTasks(data.tasks);
      }
      if (schedulesRes.ok) {
        const data = await schedulesRes.json();
        if (Array.isArray(data.shifts)) setShifts(data.shifts);
        if (Array.isArray(data.schedules)) setSchedules(data.schedules);
      }
      if (orderAutoRes.ok) {
        const data = await orderAutoRes.json();
        if (data?.setting) setOrderAutomationSetting(data.setting);
      }
    } catch {
      // Best-effort realtime sync
    }
  }, [currentUserId, currentUserRole]);

  const handleSaveOrderAutomationSetting = useCallback(
    async (nextSetting) => {
      try {
        const res = await fetch('/api/tasks/order-automation', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextSetting),
        });
        if (res.status === 401) {
          emitSessionExpired();
          return false;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(data.error || 'Gagal menyimpan aturan antrean order.');
          return false;
        }
        if (data?.setting) {
          setOrderAutomationSetting(data.setting);
        }
        await refreshWorkspaceRealtime();
        toast.success('Jadwal packing dan batas cut-off order berhasil diperbarui.');
        return true;
      } catch {
        toast.error('Koneksi ke server bermasalah saat menyimpan pengaturan.');
        return false;
      }
    },
    [refreshWorkspaceRealtime, toast]
  );

  useTasksRealtime({
    userId: currentUserId,
    enabled: Boolean(currentUserId && currentUserRole && currentUserRole !== 'customer'),
    onSync: (payload) => {
      if (payload?.domain === 'tasks' || payload?.domain === 'schedules') {
        refreshWorkspaceRealtime();
      }
    },
  });

  // Tab visibility wake-up sync fallback
  useEffect(() => {
    if (!currentUserId || !currentUserRole || currentUserRole === 'customer') return undefined;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshWorkspaceRealtime();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [currentUserId, currentUserRole, refreshWorkspaceRealtime]);

  const handleToggleSidebar = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setIsSidebarOpen((prev) => !prev);
    } else {
      setIsSidebarCollapsed((prev) => !prev);
    }
  }, []);

  const handleOpenDetailTask = useCallback(
    (task) => {
      if (!task?.id) return;
      const fromParam = activeTab === 'manage' ? '?from=manage' : activeTab === 'reports' ? '?from=reports' : '';
      router.push(`/tasks/${task.id}${fromParam}`);
    },
    [router, activeTab]
  );

  // Navigate to dedicated Create Task page
  const handleOpenCreateTask = useCallback(
    (presets = null) => {
      if (!canCreateTask) {
        toast.warning('Pembuatan task hanya untuk Administrator.');
        return;
      }
      const params = new URLSearchParams();
      if (activeTab === 'manage') params.set('from', 'manage');
      const div = presets?.division || divisions[0]?.id || 'admin';
      if (div) params.set('division', div);
      if (presets?.priority) params.set('priority', presets.priority);
      if (presets?.taskType) params.set('taskType', presets.taskType);
      if (presets?.status) params.set('status', presets.status);
      if (presets?.title) params.set('title', presets.title);
      if (presets?.description) params.set('description', presets.description);
      if (presets?.location) params.set('location', presets.location);
      if (presets?.shiftId) params.set('shiftId', presets.shiftId);
      if (presets?.routineTime) params.set('routineTime', presets.routineTime);
      const qs = params.toString();
      router.push(qs ? `/tasks/new?${qs}` : '/tasks/new');
    },
    [canCreateTask, divisions, activeTab, router, toast]
  );

  // Navigate to dedicated Edit Task page
  const handleOpenEditTask = useCallback(
    (task) => {
      if (!canUpdateTask) {
        toast.warning('Edit detail task hanya untuk Administrator.');
        return;
      }
      if (!task?.id) return;
      const fromParam = activeTab === 'manage' ? '?from=manage' : '';
      router.push(`/tasks/${task.id}/edit${fromParam}`);
    },
    [canUpdateTask, activeTab, router, toast]
  );

  // Update task progress (allowed for all internal staff) or management fields (tasks:update)
  const updateTaskFields = useCallback(
    async (taskId, patch) => {
      const patchKeys = Object.keys(patch || {});
      const isProgressOnly =
        patchKeys.length > 0 && patchKeys.every((k) => k === 'status' || k === 'completedAt');

      if (!isProgressOnly && !canUpdateTask) {
        toast.warning('Perubahan divisi atau metadata task hanya untuk Administrator.');
        return;
      }

      const prevSnapshot = tasks;
      const nowIso = new Date().toISOString();
      const nowTime =
        new Date().toLocaleTimeString('id-ID', {
          timeZone: 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
        }) + ' WIB';

      const applyPatch = (item) => ({
        ...item,
        ...patch,
        completedAt:
          patch.status !== undefined
            ? patch.status === 'COMPLETED'
              ? item.completedAt || nowTime
              : null
            : item.completedAt,
        completedTimestamp:
          patch.status !== undefined
            ? patch.status === 'COMPLETED'
              ? item.status === 'COMPLETED' && toWibDateKey(item.completedTimestamp) === todayKey
                ? item.completedTimestamp
                : nowIso
              : null
            : item.completedTimestamp,
      });

      setTasks((prev) => prev.map((t) => (t.id === taskId ? applyPatch(t) : t)));

      try {
        const res = await fetch(`/api/tasks/${taskId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });

        if (res.status === 401) {
          emitSessionExpired();
          return;
        }

        if (res.ok) {
          const data = await res.json();
          setTasks((prev) => prev.map((t) => (t.id === taskId ? data.task : t)));
          return;
        }

        const errData = await res.json().catch(() => ({}));
        if (res.status < 500) {
          setTasks(prevSnapshot);
          toast.error(errData.error || 'Gagal memperbarui tugas.');
        } else {
          setIsSyncFallback(true);
        }
      } catch {
        setIsSyncFallback(true);
      }
    },
    [canUpdateTask, tasks, todayKey, toast]
  );

  const updateTaskStatus = useCallback(
    (taskId, newStatus) => updateTaskFields(taskId, { status: newStatus }),
    [updateTaskFields]
  );

  // Direct Delete Task (used by ManagementModule ConfirmDialog)
  const deleteTaskById = useCallback(
    async (targetId) => {
      if (!canDeleteTask) {
        toast.error('Izin menghapus task hanya untuk Administrator.');
        return false;
      }
      try {
        const res = await fetch(`/api/tasks/${targetId}`, { method: 'DELETE' });
        if (res.status === 401) {
          emitSessionExpired();
          return false;
        }
        if (res.ok || res.status >= 500) {
          if (!res.ok) setIsSyncFallback(true);
          setTasks((prev) => prev.filter((t) => t.id !== targetId));
          toast.success('Tugas berhasil dihapus.');
          return true;
        }
        const errData = await res.json().catch(() => ({}));
        toast.error(errData.error || 'Gagal menghapus tugas.');
        return false;
      } catch {
        toast.error('Gagal terhubung ke server.');
        return false;
      }
    },
    [canDeleteTask, toast]
  );

  // Bulk Update & Delete Handlers (ManagementModule)
  const handleBulkUpdateTasks = useCallback(
    async (ids, patch) => {
      if (!canUpdateTask) {
        toast.error('Izin aksi massal hanya untuk Administrator.');
        return false;
      }
      try {
        const res = await fetch('/api/tasks/bulk', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids, ...patch }),
        });

        if (res.status === 401) {
          emitSessionExpired();
          return false;
        }

        if (res.ok || res.status >= 500) {
          if (!res.ok) setIsSyncFallback(true);
          const idSet = new Set(ids);
          const nowIso = new Date().toISOString();
          const nowTime =
            new Date().toLocaleTimeString('id-ID', {
              timeZone: 'Asia/Jakarta',
              hour: '2-digit',
              minute: '2-digit',
            }) + ' WIB';
          setTasks((prev) =>
            prev.map((t) => {
              if (!idSet.has(t.id)) return t;
              return {
                ...t,
                ...patch,
                shift:
                  patch.shiftId !== undefined
                    ? shifts.find((s) => s.id === patch.shiftId) || null
                    : t.shift,
                completedAt:
                  patch.status !== undefined
                    ? patch.status === 'COMPLETED'
                      ? t.completedAt || nowTime
                      : null
                    : t.completedAt,
                completedTimestamp:
                  patch.status !== undefined
                    ? patch.status === 'COMPLETED'
                      ? nowIso
                      : null
                    : t.completedTimestamp,
              };
            })
          );
          toast.success(`${ids.length} task berhasil diperbarui.`);
          return true;
        }

        const errData = await res.json().catch(() => ({}));
        toast.error(errData.error || 'Gagal memperbarui task terpilih.');
        return false;
      } catch {
        toast.error('Gagal terhubung ke server.');
        return false;
      }
    },
    [canUpdateTask, shifts, toast]
  );

  const handleBulkDeleteTasks = useCallback(
    async (ids) => {
      if (!canDeleteTask) {
        toast.error('Izin hapus massal hanya untuk Administrator.');
        return false;
      }
      try {
        const res = await fetch('/api/tasks/bulk', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids }),
        });

        if (res.status === 401) {
          emitSessionExpired();
          return false;
        }

        if (res.ok || res.status >= 500) {
          if (!res.ok) setIsSyncFallback(true);
          const idSet = new Set(ids);
          setTasks((prev) => prev.filter((t) => !idSet.has(t.id)));
          toast.success(`${ids.length} task berhasil dihapus.`);
          return true;
        }

        const errData = await res.json().catch(() => ({}));
        toast.error(errData.error || 'Gagal menghapus task terpilih.');
        return false;
      } catch {
        toast.error('Gagal terhubung ke server.');
        return false;
      }
    },
    [canDeleteTask, toast]
  );

  const handleDeleteShift = useCallback(
    async (shiftId) => {
      if (!canDeleteSchedule) {
        toast.error('Izin hapus shift hanya untuk Administrator.');
        return;
      }
      try {
        const res = await fetch(`/api/shifts/${shiftId}`, { method: 'DELETE' });
        if (res.status === 401) {
          emitSessionExpired();
          return;
        }
        if (res.ok || res.status >= 500) {
          if (!res.ok) setIsSyncFallback(true);
          setShifts((prev) => prev.filter((s) => s.id !== shiftId));
          setSchedules((prev) => prev.filter((item) => item.shiftId !== shiftId));
          toast.success('Variabel shift dan jadwal terkait dihapus.');
        } else {
          const errData = await res.json().catch(() => ({}));
          toast.error(errData.error || 'Gagal menghapus shift.');
        }
      } catch {
        toast.error('Gagal terhubung ke server.');
      }
    },
    [canDeleteSchedule, toast]
  );

  const handleDeleteSchedule = useCallback(
    async (scheduleId) => {
      if (!canDeleteSchedule) {
        toast.error('Izin hapus jadwal hanya untuk Administrator.');
        return;
      }
      try {
        const res = await fetch(`/api/schedules/${scheduleId}`, { method: 'DELETE' });
        if (res.status === 401) {
          emitSessionExpired();
          return;
        }
        if (res.ok || res.status >= 500) {
          if (!res.ok) setIsSyncFallback(true);
          setSchedules((prev) => prev.filter((item) => item.id !== scheduleId));
          toast.success('Jadwal berhasil dihapus.');
        } else {
          const errData = await res.json().catch(() => ({}));
          toast.error(errData.error || 'Gagal menghapus jadwal.');
        }
      } catch {
        toast.error('Gagal terhubung ke server.');
      }
    },
    [canDeleteSchedule, toast]
  );

  const handleConvertScheduleToTask = useCallback(
    (scheduleItem, parentShift) => {
      handleOpenCreateTask({
        title: scheduleItem.title,
        description:
          scheduleItem.description || `Jadwal ${parentShift?.name || 'Harian'} (${scheduleItem.time} WIB)`,
        division: scheduleItem.division || divisions[0]?.id || 'admin',
        taskType: 'ROUTINE',
        priority: 'NORMAL',
        routineTime: `${scheduleItem.time} WIB`,
        location: scheduleItem.location || 'Area Farm',
        shiftId: scheduleItem.shiftId || '',
      });
    },
    [divisions, handleOpenCreateTask]
  );

  // Trello Drag & Drop:
  // - Status grouping: seluruh staf internal boleh geser progres (TODO <-> IN_PROGRESS <-> COMPLETED)
  // - Division grouping: pindah divisi hanya untuk role berizin tasks:update
  const canDragInCurrentView =
    kanbanGrouping === 'status' ? true : canUpdateTask;

  const handleDragStartCard = useCallback(
    (e, taskId) => {
      if (!canDragInCurrentView) return;
      setDraggingTaskId(taskId);
      e.dataTransfer.setData('text/plain', taskId);
      e.dataTransfer.effectAllowed = 'move';
    },
    [canDragInCurrentView]
  );

  const handleDropColumn = useCallback(
    (e, col) => {
      e.preventDefault();
      setDropTargetColId(null);
      if (!canDragInCurrentView) return;

      const taskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
      setDraggingTaskId(null);
      if (!taskId) return;

      const draggedTask = tasks.find((t) => t.id === taskId);
      if (!draggedTask) return;

      if (kanbanGrouping === 'status') {
        if (col.id === 'col-todo' || col.id === 'col-urgent') {
          updateTaskFields(taskId, { status: 'TODO' });
        } else if (col.id === 'col-progress') {
          updateTaskFields(taskId, { status: 'IN_PROGRESS' });
        } else if (col.id === 'col-done') {
          updateTaskFields(taskId, { status: 'COMPLETED' });
        }
      } else {
        updateTaskFields(taskId, { division: col.presetDivision });
      }
    },
    [canDragInCurrentView, draggingTaskId, kanbanGrouping, tasks, updateTaskFields]
  );

  const todayDateLabel = useMemo(
    () => formatWibDisplayDate(new Date(`${todayKey}T12:00:00Z`)),
    [todayKey]
  );
  const todayCompactDateLabel = useMemo(
    () => formatWibCompactDate(new Date(`${todayKey}T12:00:00Z`)),
    [todayKey]
  );

  const todayScopedTasks = useMemo(
    () => filterTasksForToday(tasks, todayKey),
    [tasks, todayKey]
  );

  // Filtering & KPI calculations (board/list/timeline stay synchronized with Today scope)
  const filteredTasks = useMemo(() => {
    return todayScopedTasks
      .map((task) => ({ ...task, status: task.effectiveStatus }))
      .filter((task) => {
        if (searchQuery.trim()) {
          const query = searchQuery.toLowerCase();
          const matchTitle = task.title.toLowerCase().includes(query);
          const matchDesc = task.description?.toLowerCase().includes(query);
          const picList =
            Array.isArray(task.assignedUsers) && task.assignedUsers.length > 0
              ? task.assignedUsers
              : task.assignedTo
              ? [task.assignedTo]
              : [];
          const matchStaff = picList.some((u) => u?.name?.toLowerCase().includes(query));
          const matchBatch = task.batchInfo?.code?.toLowerCase().includes(query);
          if (!matchTitle && !matchDesc && !matchStaff && !matchBatch) return false;
        }

        if (selectedDivision !== 'ALL' && task.division !== selectedDivision) return false;
        if (taskTypeFilter !== 'ALL' && task.taskType !== taskTypeFilter) return false;
        return true;
      });
  }, [todayScopedTasks, searchQuery, selectedDivision, taskTypeFilter]);

  const totalCount = todayScopedTasks.length;
  const completedCount = useMemo(
    () => todayScopedTasks.filter((t) => t.effectiveStatus === 'COMPLETED').length,
    [todayScopedTasks]
  );
  const urgentCount = useMemo(
    () =>
      todayScopedTasks.filter(
        (t) =>
          (t.priority === 'URGENT' || t.taskType === 'ADHOC') &&
          t.effectiveStatus !== 'COMPLETED'
      ).length,
    [todayScopedTasks]
  );
  const inProgressCount = useMemo(
    () => todayScopedTasks.filter((t) => t.effectiveStatus !== 'COMPLETED').length,
    [todayScopedTasks]
  );
  const routineCount = useMemo(
    () => todayScopedTasks.filter((t) => t.taskType === 'ROUTINE').length,
    [todayScopedTasks]
  );
  const adhocCount = useMemo(
    () => todayScopedTasks.filter((t) => t.taskType === 'ADHOC').length,
    [todayScopedTasks]
  );
  const percentComplete = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const hasActiveFilters =
    selectedDivision !== 'ALL' ||
    taskTypeFilter !== 'ALL' ||
    searchQuery.trim() !== '';

  const resetFilters = () => {
    setSelectedDivision('ALL');
    setTaskTypeFilter('ALL');
    setSearchQuery('');
    setTableQuickFilter('ALL');
  };

  const handleSortTable = (columnKey) => {
    if (tableSortBy === columnKey) {
      setTableSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setTableSortBy(columnKey);
      setTableSortDirection('asc');
    }
  };

  const tableTasks = useMemo(() => {
    let list = [...filteredTasks];
    if (tableQuickFilter === 'TODO_ONLY') {
      list = list.filter(
        (t) => t.status === 'TODO' && t.priority !== 'URGENT' && t.taskType !== 'ADHOC'
      );
    } else if (tableQuickFilter === 'URGENT_ONLY') {
      list = list.filter(
        (t) => (t.priority === 'URGENT' || t.taskType === 'ADHOC') && t.status !== 'COMPLETED'
      );
    } else if (tableQuickFilter === 'IN_PROGRESS_ONLY') {
      list = list.filter((t) => t.status === 'IN_PROGRESS');
    } else if (tableQuickFilter === 'COMPLETED') {
      list = list.filter((t) => t.status === 'COMPLETED');
    } else if (tableQuickFilter === 'ROUTINE_ONLY') {
      list = list.filter((t) => t.taskType === 'ROUTINE');
    } else if (tableQuickFilter === 'ADHOC_ONLY') {
      list = list.filter((t) => t.taskType === 'ADHOC');
    }

    list.sort((a, b) => {
      let comparison = 0;
      if (tableSortBy === 'URGENCY') {
        const getWeight = (item) => {
          if (item.priority === 'URGENT' || item.taskType === 'ADHOC') return 1;
          if (item.priority === 'HIGH') return 2;
          return 3;
        };
        comparison = getWeight(a) - getWeight(b);
      } else if (tableSortBy === 'TIMELINE') {
        comparison = (a.dueDate || '').localeCompare(b.dueDate || '');
      } else if (tableSortBy === 'STATUS') {
        const statusWeight = { TODO: 1, IN_PROGRESS: 2, COMPLETED: 3 };
        comparison = (statusWeight[a.status] || 4) - (statusWeight[b.status] || 4);
      }
      return tableSortDirection === 'asc' ? comparison : -comparison;
    });

    return list;
  }, [filteredTasks, tableQuickFilter, tableSortBy, tableSortDirection]);

  const kanbanColumns = useMemo(() => {
    if (kanbanGrouping === 'status') {
      return [
        {
          id: 'col-todo',
          title: 'To Do',
          columnClass: styles.colTodo,
          items: filteredTasks.filter(
            (t) => t.status === 'TODO' && t.priority !== 'URGENT' && t.taskType !== 'ADHOC'
          ),
          presetDivision: divisions[0]?.id || 'admin',
          presetPriority: 'NORMAL',
          presetType: 'ROUTINE',
        },
        {
          id: 'col-urgent',
          title: 'Urgent',
          columnClass: styles.colUrgent,
          items: filteredTasks.filter(
            (t) => (t.priority === 'URGENT' || t.taskType === 'ADHOC') && t.status === 'TODO'
          ),
          presetDivision: divisions[0]?.id || 'admin',
          presetPriority: 'URGENT',
          presetType: 'ADHOC',
        },
        {
          id: 'col-progress',
          title: 'In Progress',
          columnClass: styles.colProgress,
          items: filteredTasks.filter((t) => t.status === 'IN_PROGRESS'),
          presetDivision: divisions[0]?.id || 'admin',
          presetPriority: 'NORMAL',
          presetType: 'ROUTINE',
          presetStatus: 'IN_PROGRESS',
        },
        {
          id: 'col-done',
          title: 'Complete',
          columnClass: styles.colDone,
          items: filteredTasks.filter((t) => t.status === 'COMPLETED'),
          presetDivision: divisions[0]?.id || 'admin',
          presetPriority: 'NORMAL',
          presetType: 'ROUTINE',
          presetStatus: 'COMPLETED',
        },
      ];
    }

    const sortUrgentFirst = (list) =>
      [...list].sort((a, b) => {
        const isUrgentA = (a.priority === 'URGENT' || a.taskType === 'ADHOC') && a.status !== 'COMPLETED' ? 0 : 1;
        const isUrgentB = (b.priority === 'URGENT' || b.taskType === 'ADHOC') && b.status !== 'COMPLETED' ? 0 : 1;
        return isUrgentA - isUrgentB;
      });

    const combinedDivisions = [...divisions];
    for (const t of filteredTasks) {
      if (t.division && !combinedDivisions.some((d) => d.id === t.division)) {
        combinedDivisions.push({
          id: t.division,
          label: LEGACY_DIVISION_LABELS[t.division] || t.division,
        });
      }
    }

    const colClasses = [styles.colTodo, styles.colProgress, styles.colUrgent, styles.colDone];
    return combinedDivisions.map((div, idx) => ({
      id: `col-div-${div.id}`,
      title: div.label,
      columnClass: colClasses[idx % colClasses.length],
      items: sortUrgentFirst(filteredTasks.filter((t) => t.division === div.id)),
      presetDivision: div.id,
      presetPriority: 'NORMAL',
      presetType: 'ROUTINE',
    }));
  }, [kanbanGrouping, filteredTasks, divisions]);

  const filterDivisionOptions = useMemo(() => {
    const merged = [...divisions];
    for (const t of tasks) {
      if (t.division && !merged.some((d) => d.id === t.division)) {
        merged.push({
          id: t.division,
          label: LEGACY_DIVISION_LABELS[t.division] || t.division,
        });
      }
    }
    return [{ id: 'ALL', label: 'Semua Divisi' }, ...merged];
  }, [divisions, tasks]);

  const resolveDivisionLabel = useCallback(
    (divCode) => {
      const found = divisions.find((d) => d.id === divCode);
      if (found) return found.label;
      return LEGACY_DIVISION_LABELS[divCode] || divCode || 'Internal';
    },
    [divisions]
  );

  const resolveDivisionColor = useCallback(
    (divCode) => {
      const found = divisions.find((d) => d.id === divCode);
      return found?.color || null;
    },
    [divisions]
  );

  const shiftMap = useMemo(() => {
    const map = new Map();
    for (const s of shifts) map.set(s.id, s);
    return map;
  }, [shifts]);

  const criticalMaterialCount = useMemo(
    () => materials.filter((m) => m.status === 'CRITICAL').length,
    [materials]
  );

  const handleRestockBox = () => {
    setMaterials((prev) =>
      prev.map((m) =>
        m.id === 'mat-02'
          ? {
              ...m,
              currentStock: m.currentStock + 50,
              status: 'SAFE',
              note: 'Stok dipulihkan via restock supplier (+50 pcs)',
            }
          : m
      )
    );
    toast.success('Stok Box Styrofoam M ditambah 50 pcs.');
  };

  const activeTabSubheading = useMemo(() => {
    if (activeTab === 'overview') return 'GRAFIK & RINGKASAN';
    if (activeTab === 'manage') return 'MANAJEMEN TASK & SHIFT';
    if (activeTab === 'reports') return 'LAPORAN DIVISI & PIC';
    if (activeTab === 'packing') return 'KARTU STOK PACKING';
    if (activeTab === 'breeding') {
      return activeFarmSection === 'groomer'
        ? 'GROOMER • RAK & KATALOG'
        : 'BREEDER • EMBER & LUBUK';
    }
    if (viewMode === 'schedule_view') return 'VIEW SHIFT & JAM';
    if (viewMode === 'list') return 'LIST TUGAS HARIAN';
    return 'TRELLO BOARD';
  }, [activeTab, activeFarmSection, viewMode]);

  return (
    <div className={styles.container}>
      {/* 1. Top Navigation Bar */}
      <header className={styles.topBar}>
        <div className={styles.workspaceWrapper}>
          <div className={styles.topBarInner}>
            <div className={styles.brandGroup}>
              <button
                type="button"
                className={styles.btnMenuToggle}
                onClick={handleToggleSidebar}
                aria-label="Toggle Menu Sidebar"
                title="Buka / Tutup Sidebar"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
              </button>

              <Image
                src="/img/logo.png"
                alt="SUMDE BETTA"
                width={32}
                height={32}
                className={styles.brandLogoImg}
                priority
              />

              <div className={styles.brandTextGroup}>
                <div className={styles.boardHeading}>
                  SUMDE <span className={styles.boardHeadingHighlight}>ERP</span>
                </div>
                <span className={styles.boardSubheading}>{activeTabSubheading}</span>
              </div>
            </div>

            <div className={styles.topActions}>
              <button
                type="button"
                onClick={toggleTheme}
                className={styles.btnIconOnly}
                title={theme === 'dark' ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
                aria-label="Ganti Mode Tampilan"
              >
                {theme === 'dark' ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="5" />
                    <line x1="12" y1="1" x2="12" y2="3" />
                    <line x1="12" y1="21" x2="12" y2="23" />
                    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                    <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                    <line x1="1" y1="12" x2="3" y2="12" />
                    <line x1="21" y1="12" x2="23" y2="12" />
                    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                    <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                )}
              </button>
              <WorkspaceSwitcher />
              <TasksProfileMenu />
            </div>
          </div>
        </div>
      </header>

      {/* 2. Workspace Shell: Sidebar + Main Content */}
      <div className={styles.appBody}>
        {isSidebarOpen && (
          <div className={styles.sidebarBackdrop} onClick={() => setIsSidebarOpen(false)} />
        )}

        <aside
          className={`${styles.sidebar} ${isSidebarOpen ? styles.sidebarOpen : ''} ${
            isSidebarCollapsed ? styles.sidebarCollapsed : ''
          }`}
        >
          <div className={styles.sidebarInner}>
            {/* Section 1: Modul Utama */}
            <div className={styles.sidebarSection}>
              <div className={styles.sidebarSectionTitle}>Modul Operasional</div>
              <div className={styles.sidebarNav}>
                {canViewOverview && (
                  <button
                    type="button"
                    className={`${styles.sidebarNavItem} ${
                      activeTab === 'overview' ? styles.sidebarNavItemActive : ''
                    }`}
                    onClick={() => handleSelectTab('overview')}
                  >
                    <div className={styles.sidebarItemLeft}>
                      <span className={styles.sidebarItemIcon}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 3v18h18" />
                          <rect x="7" y="10" width="3" height="7" rx="0.5" />
                          <rect x="12" y="6" width="3" height="11" rx="0.5" />
                          <rect x="17" y="13" width="3" height="4" rx="0.5" />
                        </svg>
                      </span>
                      <span className={styles.sidebarItemLabel}>Grafik &amp; Ringkasan</span>
                    </div>
                  </button>
                )}

                {canViewBoard && (
                  <button
                    type="button"
                    className={`${styles.sidebarNavItem} ${
                      activeTab === 'tasks' ? styles.sidebarNavItemActive : ''
                    }`}
                    onClick={() => handleSelectTab('tasks')}
                  >
                    <div className={styles.sidebarItemLeft}>
                      <span className={styles.sidebarItemIcon}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="3" width="18" height="18" rx="2" />
                          <path d="M8 7v10" />
                          <path d="M16 7v6" />
                        </svg>
                      </span>
                      <span className={styles.sidebarItemLabel}>Board &amp; List Tugas</span>
                    </div>
                    <span
                      className={`${styles.sidebarItemBadge} ${
                        activeTab === 'tasks' ? styles.sidebarItemBadgeActive : ''
                      }`}
                    >
                      {totalCount}
                    </span>
                  </button>
                )}

                {canAccessManagement && (
                  <button
                    type="button"
                    className={`${styles.sidebarNavItem} ${
                      activeTab === 'manage' ? styles.sidebarNavItemActive : ''
                    }`}
                    onClick={() => handleSelectTab('manage')}
                  >
                    <div className={styles.sidebarItemLeft}>
                      <span className={styles.sidebarItemIcon}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                      </span>
                      <span className={styles.sidebarItemLabel}>Manajemen Task & Shift</span>
                    </div>
                  </button>
                )}

                {canViewReports && (
                  <button
                    type="button"
                    className={`${styles.sidebarNavItem} ${
                      activeTab === 'reports' ? styles.sidebarNavItemActive : ''
                    }`}
                    onClick={() => handleSelectTab('reports')}
                  >
                    <div className={styles.sidebarItemLeft}>
                      <span className={styles.sidebarItemIcon}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="18" y1="20" x2="18" y2="10" />
                          <line x1="12" y1="20" x2="12" y2="4" />
                          <line x1="6" y1="20" x2="6" y2="14" />
                        </svg>
                      </span>
                      <span className={styles.sidebarItemLabel}>Laporan Divisi & PIC</span>
                    </div>
                  </button>
                )}

                {canViewPacking && (
                  <button
                    type="button"
                    className={`${styles.sidebarNavItem} ${
                      activeTab === 'packing' ? styles.sidebarNavItemActive : ''
                    }`}
                    onClick={() => handleSelectTab('packing')}
                  >
                    <div className={styles.sidebarItemLeft}>
                      <span className={styles.sidebarItemIcon}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                          <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                          <line x1="12" y1="22.08" x2="12" y2="12" />
                        </svg>
                      </span>
                      <span className={styles.sidebarItemLabel}>Kartu Stok Packing</span>
                    </div>
                  </button>
                )}

                {canViewBreeding && (
                  <div className={styles.sidebarGroupBlock}>
                    <button
                      type="button"
                      className={`${styles.sidebarNavItem} ${
                        activeTab === 'breeding' ? styles.sidebarNavItemActive : ''
                      }`}
                      aria-expanded={isFarmMenuOpen}
                      onClick={() => setIsFarmMenuOpen((prev) => !prev)}
                    >
                      <div className={styles.sidebarItemLeft}>
                        <span className={styles.sidebarItemIcon}>
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10" />
                            <path d="M8 12s1.5-2 4-2 4 2 4 2-1.5 2-4 2-4-2-4-2z" />
                          </svg>
                        </span>
                        <span className={styles.sidebarItemLabel}>Kartu Stok Ikan & Farm</span>
                      </div>
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={`${styles.sidebarChevron} ${
                          isFarmMenuOpen ? styles.sidebarChevronOpen : ''
                        }`}
                        aria-hidden="true"
                      >
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </button>

                    {isFarmMenuOpen && (
                      <div className={styles.sidebarSubNav}>
                        {canViewBreederSection && (
                          <button
                            type="button"
                            className={`${styles.sidebarSubItem} ${
                              activeTab === 'breeding' && activeFarmSection === 'breeder'
                                ? styles.sidebarSubItemActive
                                : ''
                            }`}
                            onClick={() => handleSelectFarmSection('breeder')}
                          >
                            <span className={styles.sidebarItemLabel}>Breeder (Ember & Lubuk)</span>
                          </button>
                        )}
                        {canViewGroomerSection && (
                          <button
                            type="button"
                            className={`${styles.sidebarSubItem} ${
                              activeTab === 'breeding' && activeFarmSection === 'groomer'
                                ? styles.sidebarSubItemActive
                                : ''
                            }`}
                            onClick={() => handleSelectFarmSection('groomer')}
                          >
                            <span className={styles.sidebarItemLabel}>Groomer (Rak & Katalog)</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Section 2: Ringkasan Hari Ini */}
            <div className={styles.sidebarSection}>
              <div className={styles.sidebarSectionHeaderRow}>
                <div className={styles.sidebarSectionTitle}>Ringkasan Hari Ini</div>
              </div>
              <div className={styles.sidebarSummaryCard}>
                <div className={styles.summaryDateBanner}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                  <span>{todayDateLabel}</span>
                </div>
                <div className={styles.summaryItem}>
                  <span className={styles.summaryLabel}>Total Tugas</span>
                  <span className={styles.summaryValue}>{totalCount}</span>
                </div>
                <div className={styles.summaryItem}>
                  <span className={styles.summaryLabel}>Complete</span>
                  <span className={styles.summaryValue}>{completedCount}</span>
                </div>
                {urgentCount > 0 && (
                  <div className={styles.summaryItem}>
                    <span className={styles.summaryLabel}>Urgent</span>
                    <span className={styles.summaryValue}>{urgentCount}</span>
                  </div>
                )}
                <div className={styles.summaryItem}>
                  <span className={styles.summaryLabel}>Progres</span>
                  <span className={styles.summaryValue}>{percentComplete}%</span>
                </div>
                <progress
                  className={styles.summaryProgressBar}
                  value={percentComplete}
                  max={100}
                  aria-label="Progres penyelesaian tugas hari ini"
                />
              </div>
            </div>

            {/* Section 3: Hak Akses (Admin & Role Managers only) */}
            {canManageRoles && (
              <div className={styles.sidebarSection}>
                <div className={styles.sidebarSectionTitle}>Hak Akses</div>
                <Link href="/admin/users?tab=roles" className={styles.sidebarAccessLink}>
                  <span>Kelola Akses Task</span>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                </Link>
              </div>
            )}
          </div>
        </aside>

        {/* Main Content Area */}
        <main
          className={`${styles.mainContent} ${
            activeTab !== 'tasks' ? styles.mainContentNoBottomPadDesktop : ''
          }`}
        >
          {isSyncFallback && (
            <div className={styles.workspaceWrapper}>
              <div className={styles.accessNoticeBar}>
                <span>
                  Database belum tersambung — menampilkan data operasional bawaan. Jalankan <code>npx prisma db push && npm run db:seed-tasks</code> saat MySQL aktif untuk penyimpanan permanen.
                </span>
              </div>
            </div>
          )}

          {/* TAB 1: VIEW BOARD, LIST, & SHIFT TIMELINE (Semua Role) */}
          {activeTab === 'tasks' && (
            <>
              <section className={styles.subBar}>
                <div className={styles.workspaceWrapper}>
                  <div className={styles.subBarInner}>
                    <div className={styles.controlsLeft}>
                      {viewMode === 'board' && (
                        <div className={styles.filterPillWrapper}>
                          <span className={styles.filterPillLabel}>Kolom:</span>
                          <select
                            className={styles.filterPillSelect}
                            value={kanbanGrouping}
                            onChange={(e) => setKanbanGrouping(e.target.value)}
                            aria-label="Pengelompokan Kolom Board"
                          >
                            <option value="status">Status Alur</option>
                            <option value="division">Divisi Farm</option>
                          </select>
                          <svg className={styles.filterPillChevron} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="6 9 12 15 18 9" />
                          </svg>
                        </div>
                      )}

                      <div className={styles.filterPillWrapper}>
                        <span className={styles.filterPillLabel}>Agenda:</span>
                        <select
                          className={styles.filterPillSelect}
                          value={taskTypeFilter}
                          onChange={(e) => setTaskTypeFilter(e.target.value)}
                          aria-label="Filter Tipe Agenda"
                        >
                          <option value="ALL">Semua Agenda</option>
                          <option value="ROUTINE">Rutin Harian Kerja</option>
                          <option value="ADHOC">Dadakan (Hari Ini)</option>
                        </select>
                        <svg className={styles.filterPillChevron} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </div>

                      <div className={styles.filterPillWrapper}>
                        <span className={styles.filterPillLabel}>Divisi:</span>
                        <select
                          className={styles.filterPillSelect}
                          value={selectedDivision}
                          onChange={(e) => setSelectedDivision(e.target.value)}
                          aria-label="Filter Divisi"
                        >
                          {filterDivisionOptions.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.label}
                            </option>
                          ))}
                        </select>
                        <svg className={styles.filterPillChevron} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </div>

                      {hasActiveFilters && (
                        <button
                          type="button"
                          className={styles.btnResetFilter}
                          onClick={resetFilters}
                          title="Kembalikan semua filter ke awal"
                        >
                          <span>Reset</span>
                        </button>
                      )}
                    </div>

                    <div className={styles.controlsRight}>
                      <div className={styles.searchBox}>
                        <svg className={styles.searchIcon} width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="11" cy="11" r="8" />
                          <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        </svg>
                        <input
                          type="text"
                          className={styles.searchInput}
                          placeholder="Cari tugas / kartu..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                        />
                      </div>

                      {canAccessManagement && (
                        <button
                          type="button"
                          className={styles.btnCreateTaskToolbar}
                          onClick={() => setRequestedTab('manage')}
                          title="Buka Halaman Manajemen CRUD Task & Shift"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                          </svg>
                          <span>Kelola Task</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              <section className={styles.workspaceWrapper}>
                <div className={styles.kpiSummaryRow}>
                  <div className={styles.statCard}>
                    <div className={styles.statCardHeader}>
                      <span className={styles.statCardLabel}>Total Tugas</span>
                      <span className={styles.badgeCategory}>Hari Ini</span>
                    </div>
                    <div className={styles.statCardNumber}>{totalCount}</div>
                    <div className={styles.statCardDesc}>{todayCompactDateLabel}</div>
                  </div>

                  <div className={styles.statCard}>
                    <div className={styles.statCardHeader}>
                      <span className={styles.statCardLabel}>Rutin Harian</span>
                    </div>
                    <div className={styles.statCardNumber}>{routineCount}</div>
                    <div className={styles.statCardDesc}>{shifts.length} shift aktif</div>
                  </div>

                  <div className={styles.statCard}>
                    <div className={styles.statCardHeader}>
                      <span className={styles.statCardLabel}>Urgent</span>
                      <span className={styles.statusPillUrgent}>Urgent</span>
                    </div>
                    <div className={styles.statCardNumber}>{urgentCount}</div>
                    <div className={styles.statCardDesc}>{adhocCount} tugas dadakan</div>
                  </div>

                  <div className={styles.statCard}>
                    <div className={styles.statCardHeader}>
                      <span className={styles.statCardLabel}>Complete</span>
                      <span className={styles.statusPillDone}>{percentComplete}%</span>
                    </div>
                    <div className={styles.statCardNumber}>{completedCount}</div>
                    <div className={styles.statCardDesc}>{inProgressCount} tugas tersisa</div>
                  </div>
                </div>
              </section>

              {isWorkspaceLoading ? (
                <div className={styles.workspaceWrapper}>
                  <div className={styles.emptyScheduleBox}>
                    <p className={styles.emptyScheduleText}>Memuat data tugas &amp; jadwal...</p>
                  </div>
                </div>
              ) : viewMode === 'board' && (
                <div className={styles.workspaceWrapper}>
                  <div className={styles.trelloCanvas}>
                    {kanbanColumns.map((col) => (
                      <div
                        key={col.id}
                        className={`${styles.trelloColumn} ${col.columnClass} ${
                          dropTargetColId === col.id ? styles.trelloColumnDropTarget : ''
                        }`}
                        onDragOver={(e) => {
                          if (!canDragInCurrentView) return;
                          e.preventDefault();
                          if (dropTargetColId !== col.id) setDropTargetColId(col.id);
                        }}
                        onDragLeave={() => {
                          if (dropTargetColId === col.id) setDropTargetColId(null);
                        }}
                        onDrop={(e) => handleDropColumn(e, col)}
                      >
                        <div className={styles.trelloColumnHeader}>
                          <h3 className={styles.columnTitle}>{col.title}</h3>
                          <span className={styles.columnBadge}>{col.items.length}</span>
                        </div>

                        <div className={styles.trelloCardContainer}>
                          {col.items.map((task) => {
                            const isDone = task.status === 'COMPLETED';
                            const divName = resolveDivisionLabel(task.division);
                            const divColor = resolveDivisionColor(task.division);

                            const isUrgent = (task.priority === 'URGENT' || task.taskType === 'ADHOC') && !isDone;
                            let statusPillClass = styles.statusPillTodo;
                            let statusLabel = 'To Do';
                            if (isDone) {
                              statusPillClass = styles.statusPillDone;
                              statusLabel = 'Complete';
                            } else if (task.status === 'IN_PROGRESS') {
                              statusPillClass = styles.statusPillProgress;
                              statusLabel = 'In Progress';
                            } else if (task.priority === 'URGENT' || task.taskType === 'ADHOC') {
                              statusPillClass = styles.statusPillUrgent;
                              statusLabel = 'Urgent';
                            }

                            const linkedShift = task.shift || (task.shiftId ? shiftMap.get(task.shiftId) : null);

                            return (
                              <article
                                key={task.id}
                                draggable={canDragInCurrentView}
                                onDragStart={(e) => handleDragStartCard(e, task.id)}
                                onDragEnd={() => {
                                  setDraggingTaskId(null);
                                  setDropTargetColId(null);
                                }}
                                className={`${styles.trelloCard} ${
                                  isUrgent ? styles.trelloCardUrgent : ''
                                } ${draggingTaskId === task.id ? styles.trelloCardDragging : ''}`}
                                onClick={() => handleOpenDetailTask(task)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    handleOpenDetailTask(task);
                                  }
                                }}
                                title={
                                  canDragInCurrentView
                                    ? 'Klik untuk detail atau seret kartu untuk ubah progres'
                                    : 'Klik untuk melihat detail kartu SOP'
                                }
                              >
                                <div className={styles.cardLabelsRow}>
                                  <div className={styles.labelGroupLeft}>
                                    <span
                                      ref={applyRoleColorRef(divColor)}
                                      className={`${styles.badgeCategory} ${
                                        divColor ? styles.badgeDivisionRole : ''
                                      }`}
                                    >
                                      {divName}
                                    </span>
                                    {task.taskType === 'ROUTINE' ? (
                                      <span className={styles.badgeRoutine}>Rutin</span>
                                    ) : (
                                      <span className={styles.badgeAdhoc}>Dadakan</span>
                                    )}
                                  </div>
                                  {kanbanGrouping === 'division' && (
                                    <span className={`${styles.statusPill} ${statusPillClass}`}>
                                      {statusLabel}
                                    </span>
                                  )}
                                </div>

                                {linkedShift && (
                                  <div className={styles.cardShiftChip}>
                                    <span>{linkedShift.name}</span>
                                  </div>
                                )}

                                <h4 className={`${styles.cardTitle} ${isDone ? styles.cardTitleDone : ''}`}>
                                  {task.title}
                                </h4>
                                <p className={styles.cardDesc}>{task.description}</p>

                                {task.systemMetric && (
                                  <div className={styles.solidMetricCallout}>
                                    <span>
                                      {task.systemMetric.count} {task.systemMetric.unit}
                                    </span>
                                  </div>
                                )}

                                {task.batchInfo && (
                                  <div className={styles.solidDetailBlock}>
                                    <div className={styles.detailRow}>
                                      <span className={styles.detailBold}>{task.batchInfo.code}</span>
                                      <span>{task.batchInfo.stage}</span>
                                    </div>
                                    <span className={styles.detailSub}>{task.batchInfo.strain}</span>
                                  </div>
                                )}

                                {task.alertBadge && (
                                  <div className={styles.solidAlertCallout}>
                                    <span>{task.alertBadge}</span>
                                  </div>
                                )}

                                <div className={styles.cardBottomRow}>
                                  <TaskPicStack
                                    users={task.assignedUsers}
                                    fallbackUser={task.assignedTo}
                                    size="xs"
                                  />

                                  {task.dueDate && (
                                    <span
                                      className={`${styles.cardDueDateBadge} ${
                                        isUrgent ? styles.cardDueDateUrgent : ''
                                      } ${isDone ? styles.cardDueDateDone : ''}`}
                                      title={task.dueDate}
                                    >
                                      <span>{task.dueDate.replace(/^Hari Ini\s*[,·]\s*/i, '')}</span>
                                    </span>
                                  )}
                                </div>
                              </article>
                            );
                          })}
                        </div>

                        {canCreateTask && (
                          <div className={styles.columnFooter}>
                            <button
                              type="button"
                              className={styles.btnAddCard}
                              onClick={() =>
                                handleOpenCreateTask({
                                  division: col.presetDivision,
                                  priority: col.presetPriority,
                                  taskType: col.presetType || 'ROUTINE',
                                  status: col.presetStatus || 'TODO',
                                })
                              }
                            >
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="12" y1="5" x2="12" y2="19" />
                                <line x1="5" y1="12" x2="19" y2="12" />
                              </svg>
                              <span>Tambah kartu</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!isWorkspaceLoading && viewMode === 'list' && (
                <div className={styles.workspaceWrapper}>
                  <div className={styles.listTableCard}>
                    <div className={styles.listFilterPillsBar}>
                      {[
                        { key: 'ALL', label: 'Semua', count: filteredTasks.length },
                        {
                          key: 'TODO_ONLY',
                          label: 'To Do',
                          count: filteredTasks.filter(
                            (t) =>
                              t.status === 'TODO' &&
                              t.priority !== 'URGENT' &&
                              t.taskType !== 'ADHOC'
                          ).length,
                        },
                        {
                          key: 'URGENT_ONLY',
                          label: 'Urgent',
                          count: filteredTasks.filter(
                            (t) =>
                              (t.priority === 'URGENT' || t.taskType === 'ADHOC') &&
                              t.status !== 'COMPLETED'
                          ).length,
                        },
                        {
                          key: 'IN_PROGRESS_ONLY',
                          label: 'In Progress',
                          count: filteredTasks.filter((t) => t.status === 'IN_PROGRESS').length,
                        },
                        {
                          key: 'COMPLETED',
                          label: 'Complete',
                          count: filteredTasks.filter((t) => t.status === 'COMPLETED').length,
                        },
                        {
                          key: 'ROUTINE_ONLY',
                          label: 'Rutin',
                          count: filteredTasks.filter((t) => t.taskType === 'ROUTINE').length,
                        },
                        {
                          key: 'ADHOC_ONLY',
                          label: 'Dadakan',
                          count: filteredTasks.filter((t) => t.taskType === 'ADHOC').length,
                        },
                      ].map((pill) => (
                        <button
                          key={pill.key}
                          type="button"
                          className={`${styles.listTabBtn} ${
                            tableQuickFilter === pill.key ? styles.listTabBtnActive : ''
                          }`}
                          onClick={() => setTableQuickFilter(pill.key)}
                        >
                          <span>{pill.label}</span>
                          <span
                            className={`${styles.tabBadge} ${
                              tableQuickFilter === pill.key ? styles.tabBadgeActive : ''
                            }`}
                          >
                            {pill.count}
                          </span>
                        </button>
                      ))}
                    </div>

                    <div className={styles.tableResponsive}>
                      <table className={styles.solidTable}>
                        <thead>
                          <tr>
                            <th className={styles.thCheck}>
                              <span className={styles.srOnly}>Status</span>
                            </th>
                            <th>Jenis</th>
                            <th className={styles.sortableHeader} onClick={() => handleSortTable('URGENCY')}>
                              <div className={styles.sortHeaderInner}>
                                <span>Prioritas</span>
                              </div>
                            </th>
                            <th className={styles.sortableHeader} onClick={() => handleSortTable('TIMELINE')}>
                              <div className={styles.sortHeaderInner}>
                                <span>Timeline / Jam</span>
                              </div>
                            </th>
                            <th>Tugas & SOP</th>
                            <th>Divisi & Lokasi</th>
                            <th>Staf (PIC)</th>
                            <th className={styles.thActions}>Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {tableTasks.length === 0 ? (
                            <tr>
                              <td colSpan={8} className={styles.emptyTableState}>
                                <div className={styles.emptyTableInner}>
                                  <div className={styles.emptyTableTitle}>Tidak Ada Tugas</div>
                                  <div className={styles.emptyTableDesc}>
                                    Tidak ada tugas operasional yang sesuai dengan filter atau kata kunci pencarian.
                                  </div>
                                </div>
                              </td>
                            </tr>
                          ) : (
                            tableTasks.map((task) => {
                              const isDone = task.status === 'COMPLETED';
                              const isInProgress = task.status === 'IN_PROGRESS';
                              const divName = resolveDivisionLabel(task.division);
                              const divColor = resolveDivisionColor(task.division);
                              const isUrgent = (task.priority === 'URGENT' || task.taskType === 'ADHOC') && !isDone;
                              const stepActionLabel = isDone
                                ? 'Ubah ke To Do'
                                : isInProgress
                                ? 'Ubah ke Complete'
                                : 'Ubah ke In Progress';

                              return (
                                <tr
                                  key={task.id}
                                  className={`${styles.tableRow} ${isDone ? styles.tableRowDone : ''}`}
                                  onClick={() => handleOpenDetailTask(task)}
                                >
                                  <td className={styles.tdCheck} onClick={(e) => e.stopPropagation()}>
                                    <button
                                      type="button"
                                      className={`${styles.checkboxBtn} ${
                                        isDone
                                          ? styles.checkboxBtnChecked
                                          : isInProgress
                                          ? styles.checkboxBtnInProgress
                                          : ''
                                      }`}
                                      onClick={() => updateTaskStatus(task.id, getNextStepTaskStatus(task.status))}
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
                                  </td>

                                  <td>
                                    {task.taskType === 'ROUTINE' ? (
                                      <span className={styles.badgeRoutine}>Rutin</span>
                                    ) : (
                                      <span className={styles.badgeAdhoc}>Dadakan</span>
                                    )}
                                  </td>

                                  <td>
                                    {isUrgent ? (
                                      <div className={styles.priorityDotGroup}>
                                        <span className={styles.dotUrgent} />
                                        <span className={styles.priorityTextUrgent}>Urgent</span>
                                      </div>
                                    ) : task.priority === 'HIGH' ? (
                                      <div className={styles.priorityDotGroup}>
                                        <span className={styles.dotHigh} />
                                        <span className={styles.priorityTextHigh}>Tinggi</span>
                                      </div>
                                    ) : (
                                      <div className={styles.priorityDotGroup}>
                                        <span className={styles.dotNormal} />
                                        <span className={styles.priorityTextNormal}>Normal</span>
                                      </div>
                                    )}
                                  </td>

                                  <td>
                                    <div className={styles.tableTimeText}>{task.dueDate || 'Fleksibel'}</div>
                                  </td>

                                  <td>
                                    <div className={styles.tableTitleRow}>
                                      <span className={`${styles.tableTaskTitle} ${isDone ? styles.tableTaskTitleDone : ''}`}>
                                        {task.title}
                                      </span>
                                      <span
                                        className={
                                          isDone
                                            ? styles.statusPillDone
                                            : isInProgress
                                            ? styles.statusPillProgress
                                            : isUrgent
                                            ? styles.statusPillUrgent
                                            : styles.statusPillTodo
                                        }
                                      >
                                        {isDone
                                          ? 'Complete'
                                          : isInProgress
                                          ? 'In Progress'
                                          : isUrgent
                                          ? 'Urgent'
                                          : 'To Do'}
                                      </span>
                                    </div>
                                    {task.description && (
                                      <div className={styles.tableTaskDesc}>{task.description}</div>
                                    )}
                                  </td>

                                  <td>
                                    <span
                                      ref={applyRoleColorRef(divColor)}
                                      className={`${styles.badgeCategory} ${
                                        divColor ? styles.badgeDivisionRole : ''
                                      }`}
                                    >
                                      {divName}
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

                                  <td className={styles.tdActions} onClick={(e) => e.stopPropagation()}>
                                    <div className={styles.cardActionsRightEnd}>
                                      <button
                                        type="button"
                                        className={styles.btnActionLink}
                                        onClick={() => handleOpenDetailTask(task)}
                                      >
                                        <span>Detail</span>
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {!isWorkspaceLoading && viewMode === 'schedule_view' && (
                <ScheduleTimelineView
                  tasks={filteredTasks}
                  shifts={shifts}
                  resolveDivisionLabel={resolveDivisionLabel}
                  resolveDivisionColor={resolveDivisionColor}
                  onSelectTask={handleOpenDetailTask}
                  onToggleComplete={updateTaskStatus}
                />
              )}
            </>
          )}

          {/* TAB 2: HALAMAN MANAJEMEN TASK, SHIFT & SCHEDULE (MODEL ADMINISTRATOR TABEL) */}
          {activeTab === 'manage' && canAccessManagement && (
            isWorkspaceLoading ? (
              <div className={styles.workspaceWrapper}>
                <div className={styles.emptyScheduleBox}>
                  <p className={styles.emptyScheduleText}>Memuat data manajemen tugas &amp; shift...</p>
                </div>
              </div>
            ) : (
            <ManagementModule
              activeSubTab={manageSubTab}
              onChangeSubTab={setManageSubTab}
              tasks={tasks}
              shifts={shifts}
              schedules={schedules}
              divisions={divisions}
              assignees={assignees}
              todayKey={todayKey}
              orderAutomationSetting={orderAutomationSetting}
              onSaveOrderAutomationSetting={handleSaveOrderAutomationSetting}
              resolveDivisionLabel={resolveDivisionLabel}
              resolveDivisionColor={resolveDivisionColor}
              canCreateTask={canCreateTask}
              canUpdateTask={canUpdateTask}
              canDeleteTask={canDeleteTask}
              canCreateSchedule={canCreateSchedule}
              canUpdateSchedule={canUpdateSchedule}
              canDeleteSchedule={canDeleteSchedule}
              onOpenCreateTask={handleOpenCreateTask}
              onOpenEditTask={handleOpenEditTask}
              onOpenDetailTask={handleOpenDetailTask}
              onUpdateTaskStatus={updateTaskStatus}
              onDeleteTaskDirect={deleteTaskById}
              onBulkUpdateTasks={handleBulkUpdateTasks}
              onBulkDeleteTasks={handleBulkDeleteTasks}
              onDeleteShift={handleDeleteShift}
              onDeleteSchedule={handleDeleteSchedule}
              onConvertScheduleToTask={handleConvertScheduleToTask}
            />
            )
          )}

          {/* TAB 3: LAPORAN TASK PER DIVISI & PIC */}
          {activeTab === 'reports' && canViewReports && (
            isWorkspaceLoading ? (
              <div className={styles.workspaceWrapper}>
                <div className={styles.emptyScheduleBox}>
                  <p className={styles.emptyScheduleText}>Memuat laporan kinerja tugas...</p>
                </div>
              </div>
            ) : (
            <TaskReportsModule
              tasks={tasks}
              shifts={shifts}
              divisions={divisions}
              assignees={assignees}
              todayKey={todayKey}
              resolveDivisionLabel={resolveDivisionLabel}
              onSelectTask={handleOpenDetailTask}
            />
            )
          )}

          {/* TAB 4: PACKING */}
          {activeTab === 'packing' && canViewPacking && (
            <PackingModule
              materials={materials}
              packingLogs={packingLogs}
              criticalMaterialCount={criticalMaterialCount}
              onRestockBox={handleRestockBox}
            />
          )}

          {/* TAB 0: GRAFIK & RINGKASAN OPERASIONAL */}
          {activeTab === 'overview' && canViewOverview && (
            <TasksOverviewModule
              currentUserId={currentUserId}
              materials={materials}
              packingLogs={packingLogs}
              criticalMaterialCount={criticalMaterialCount}
              canViewBoard={canViewBoard}
              canViewPacking={canViewPacking}
              canViewBreederSection={canViewBreederSection}
              canViewGroomerSection={canViewGroomerSection}
              onNavigateTab={handleSelectTab}
              onNavigateFarmSection={handleSelectFarmSection}
              onSessionExpired={emitSessionExpired}
            />
          )}

          {/* TAB 5: KARTU STOK IKAN & FARM (BREEDER / GROOMER) */}
          {activeTab === 'breeding' && canViewBreeding && (
            <BreedingModule
              currentUserId={currentUserId}
              activeSection={activeFarmSection}
              activeSubTab={activeFarmSubTab}
              onChangeSubTab={handleSelectFarmSubTab}
              canViewProgram={canViewProgram}
              canManageProgram={canManageProgram}
              canViewPonds={canViewPonds}
              canManagePonds={canManagePonds}
              canViewRacks={canViewRacks}
              canManageRacks={canManageRacks}
              canInjectCatalog={canInjectCatalog}
              onSessionExpired={emitSessionExpired}
            />
          )}
        </main>
      </div>

      {/* Contextual Bottom Nav (3 View Switcher di Board Tugas, Sub-Nav Mobile di Menu Lain) */}
      <TasksBottomNav
        activeTab={activeTab}
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        manageSubTab={manageSubTab}
        onChangeManageSubTab={setManageSubTab}
        farmSection={activeFarmSection}
        farmSubTab={activeFarmSubTab}
        canViewBreederSection={canViewBreederSection}
        canViewGroomerSection={canViewGroomerSection}
        canViewProgram={canViewProgram}
        canViewPonds={canViewPonds}
        canViewRacks={canViewRacks}
        onChangeFarmSection={handleSelectFarmSection}
        onChangeFarmSubTab={handleSelectFarmSubTab}
        onReturnToBoard={() =>
          handleSelectTab(canViewBoard ? 'tasks' : canViewOverview ? 'overview' : 'tasks')
        }
        onOpenSidebar={() => setIsSidebarOpen(true)}
        taskCount={inProgressCount}
        scheduleCount={shifts.length}
      />
    </div>
  );
}

export default function TasksPage() {
  return (
    <Suspense fallback={<div className={styles.container} />}>
      <TasksPageContent />
    </Suspense>
  );
}
