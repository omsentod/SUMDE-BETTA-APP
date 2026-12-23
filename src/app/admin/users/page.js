'use client';

import { Suspense, useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import AdminConfirmModal, { useConfirmModal } from '@/components/admin/AdminConfirmModal';
import { useToast } from '@/context/ToastContext';
import UserAvatar from '@/components/UserAvatar';
import { canUser, getFirstAccessibleAdminRoute } from '@/lib/permission-utils';
import UsersSelect from './UsersSelect';
import RoleManagementTab from './RoleManagementTab';
import UserRoleModal from './UserRoleModal';
import {
  formatIDR,
  formatPhoneDisplay,
  getWhatsAppUrl,
  applyCssVars,
} from './userUiHelpers';
import roleStyles from './roles.module.css';
import usersStyles from './users.module.css';

const WA_FILTER_OPTIONS = [
  { value: 'All', label: 'Semua Status WA' },
  { value: 'Verified', label: 'WA Terverifikasi' },
  { value: 'Pending', label: 'Belum Verifikasi WA' },
  { value: 'None', label: 'Tanpa Nomor WA' },
];

const SHOPPING_FILTER_OPTIONS = [
  { value: 'All', label: 'Semua Belanja' },
  { value: 'HasOrders', label: 'Pernah Belanja' },
  { value: 'NoOrders', label: 'Belum Pernah' },
];

const SORT_OPTIONS = [
  { value: 'newest', label: 'Terbaru' },
  { value: 'name', label: 'Nama (A-Z)' },
  { value: 'spend', label: 'Omset Terbanyak' },
  { value: 'orders', label: 'Pesanan Terbanyak' },
];

function AdminUsersPageInner() {
  const { currentUser, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');

  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [systemPermissions, setSystemPermissions] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingRoles, setLoadingRoles] = useState(false);

  // Filters & Sorting
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [waFilter, setWaFilter] = useState('All');
  const [shoppingFilter, setShoppingFilter] = useState('All');
  const [sortBy, setSortBy] = useState('newest');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Modals state
  const [roleModalUser, setRoleModalUser] = useState(null);
  const confirm = useConfirmModal();

  const canViewUsers = canUser(currentUser, 'users:view');
  const canManageUsers = canUser(currentUser, 'users:update');
  const canDeleteUsers = canUser(currentUser, 'users:delete');
  const canViewRoles = canUser(currentUser, 'roles:view');
  const canManageRoles = canUser(currentUser, 'roles:update');

  const [activeTab, setActiveTab] = useState(() => {
    if (tabParam === 'roles' && canViewRoles) return 'roles';
    return !canViewUsers && canViewRoles ? 'roles' : 'users';
  });
  const [prevTabParam, setPrevTabParam] = useState(tabParam);
  if (tabParam !== prevTabParam) {
    setPrevTabParam(tabParam);
    if (tabParam === 'roles' && canViewRoles) {
      setActiveTab('roles');
    } else if (tabParam === 'users' && canViewUsers) {
      setActiveTab('users');
    }
  }

  useEffect(() => {
    if (!authLoading) {
      if (!currentUser) {
        router.push('/login');
      } else if (!canViewUsers && !canViewRoles) {
        const fallback =
          getFirstAccessibleAdminRoute((p) => canUser(currentUser, p)) || '/customer/dashboard';
        router.push(fallback);
      }
    }
  }, [currentUser, authLoading, canViewUsers, canViewRoles, router]);

  const loadUsers = useCallback(async () => {
    if (!canViewUsers) return;
    try {
      const res = await fetch('/api/users');
      if (res.ok) {
        setUsers(await res.json());
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingUsers(false);
    }
  }, [canViewUsers]);

  const loadRoles = useCallback(async () => {
    if (!canViewRoles) return;
    try {
      const res = await fetch('/api/admin/roles');
      if (res.ok) {
        const data = await res.json();
        setRoles(data.roles || []);
        setSystemPermissions(data.systemPermissions || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingRoles(false);
    }
  }, [canViewRoles]);

  useEffect(() => {
    let ignore = false;
    if (!currentUser || (!canViewUsers && !canViewRoles)) return;

    async function initData() {
      if (canViewUsers) {
        try {
          const res = await fetch('/api/users');
          if (res.ok && !ignore) {
            setUsers(await res.json());
          }
        } catch (err) {
          console.error(err);
        } finally {
          if (!ignore) setLoadingUsers(false);
        }
      }
      if (canViewRoles) {
        try {
          const res = await fetch('/api/admin/roles');
          if (res.ok && !ignore) {
            const data = await res.json();
            setRoles(data.roles || []);
            setSystemPermissions(data.systemPermissions || []);
          }
        } catch (err) {
          console.error(err);
        } finally {
          if (!ignore) setLoadingRoles(false);
        }
      }
    }

    initData();
    return () => {
      ignore = true;
    };
  }, [currentUser, canViewUsers, canViewRoles]);

  const roleFilterOptions = useMemo(
    () => [
      { value: 'All', label: 'Semua Role' },
      ...roles.map((r) => ({ value: r.slug, label: r.name })),
    ],
    [roles]
  );

  // Executive KPI stats derived from users (focused on WhatsApp verification)
  const kpiStats = useMemo(() => {
    const total = users.length;
    const waVerified = users.filter((u) => Boolean(u.phoneVerified)).length;
    const waPending = users.filter((u) => Boolean(u.phone) && !u.phoneVerified).length;
    const totalRevenue = users.reduce((acc, u) => acc + (u.totalSpent || 0), 0);
    const shoppersCount = users.filter((u) => (u.ordersCount || 0) > 0).length;

    return {
      total,
      waVerified,
      waPending,
      totalRevenue,
      shoppersCount,
    };
  }, [users]);

  // Filtered and sorted users
  const filteredUsers = useMemo(() => {
    const result = users.filter((u) => {
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        (u.name && u.name.toLowerCase().includes(q)) ||
        (u.email && u.email.toLowerCase().includes(q)) ||
        (u.phone && u.phone.includes(q));

      const matchRole = roleFilter === 'All' || u.role === roleFilter;

      const matchWa =
        waFilter === 'All' ||
        (waFilter === 'Verified' && Boolean(u.phoneVerified)) ||
        (waFilter === 'Pending' && Boolean(u.phone) && !u.phoneVerified) ||
        (waFilter === 'None' && !u.phone);

      const matchShopping =
        shoppingFilter === 'All' ||
        (shoppingFilter === 'HasOrders' && (u.ordersCount || 0) > 0) ||
        (shoppingFilter === 'NoOrders' && (!u.ordersCount || u.ordersCount === 0));

      return matchSearch && matchRole && matchWa && matchShopping;
    });

    result.sort((a, b) => {
      if (sortBy === 'name') {
        return (a.name || '').localeCompare(b.name || '');
      }
      if (sortBy === 'spend') {
        return (b.totalSpent || 0) - (a.totalSpent || 0);
      }
      if (sortBy === 'orders') {
        return (b.ordersCount || 0) - (a.ordersCount || 0);
      }
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });

    return result;
  }, [users, search, roleFilter, waFilter, shoppingFilter, sortBy]);

  const activeSelectFilterCount =
    (roleFilter !== 'All' ? 1 : 0) +
    (waFilter !== 'All' ? 1 : 0) +
    (shoppingFilter !== 'All' ? 1 : 0) +
    (sortBy !== 'newest' ? 1 : 0);

  const hasActiveFilters = search.trim() !== '' || activeSelectFilterCount > 0;

  const handleResetFilters = () => {
    setSearch('');
    setRoleFilter('All');
    setWaFilter('All');
    setShoppingFilter('All');
    setSortBy('newest');
  };

  const askDeleteUser = (user) => {
    if (user.id === currentUser.id) {
      toast.warning('Anda tidak bisa menghapus akun Anda sendiri.');
      return;
    }
    if (user.role === 'admin') {
      const adminCount = users.filter((u) => u.role === 'admin').length;
      if (adminCount <= 1) {
        toast.warning('Tidak dapat menghapus admin terakhir dalam sistem.');
        return;
      }
    }

    confirm.open({
      title: 'Hapus User',
      desc: `Apakah Anda yakin ingin menghapus akun "${user.name}" (${user.email})? Data akan dipindahkan ke Recycle Bin.`,
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/users?id=${user.id}`, { method: 'DELETE' });
          if (res.ok) {
            setUsers((prev) => prev.filter((u) => u.id !== user.id));
            loadRoles();
            toast.success(`Akun "${user.name}" berhasil dipindahkan ke Recycle Bin.`);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('admin:refresh-counts'));
            }
          } else {
            const data = await res.json().catch(() => ({}));
            toast.error(data.error || 'Gagal menghapus user.');
          }
        } catch (err) {
          console.error(err);
          toast.error('Terjadi kesalahan jaringan.');
        }
      },
    });
  };

  const handleUserRoleSaved = (updatedUser) => {
    setUsers((prev) =>
      prev.map((u) => (u.id === updatedUser.id ? { ...u, role: updatedUser.role } : u))
    );
    loadRoles();
    loadUsers();
  };

  if (
    (authLoading && !currentUser) ||
    (!authLoading && (!currentUser || (!canViewUsers && !canViewRoles)))
  ) {
    return (
      <div className={usersStyles.authGateBox}>
        <h2 className={usersStyles.authGateText}>Memverifikasi Otoritas Pengguna...</h2>
      </div>
    );
  }

  return (
    <div className={usersStyles.usersPage}>
      <div className={usersStyles.usersContainer}>
        <div className={usersStyles.pageHeader}>
          <div>
            <span className={usersStyles.headerBadge}>Master Data</span>
            <h1 className={usersStyles.headerTitle}>User &amp; Manajemen Aktivitas</h1>
          </div>
        </div>

        {/* Tab Switcher */}
        {canViewUsers && canViewRoles && (
          <div className={roleStyles.tabNav} role="tablist" aria-label="Kategori Manajemen Pengguna">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'users'}
              className={`${roleStyles.tabBtn} ${activeTab === 'users' ? roleStyles.tabBtnActive : ''}`}
              onClick={() => setActiveTab('users')}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              <span>Daftar Pengguna ({users.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'roles'}
              className={`${roleStyles.tabBtn} ${activeTab === 'roles' ? roleStyles.tabBtnActive : ''}`}
              onClick={() => setActiveTab('roles')}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>Kelola Role &amp; Hak Akses ({roles.length})</span>
            </button>
          </div>
        )}

        {/* TAB 1: DAFTAR USER & KONTROL AKTIVITAS */}
        {activeTab === 'users' && (
          <div>
            {/* KPI Metrics Summary Bar */}
            <div className={usersStyles.kpiGrid}>
              <div className={usersStyles.kpiCard}>
                <div className={usersStyles.kpiHeader}>
                  <span className={usersStyles.kpiLabel}>Total Terdaftar</span>
                  <span className={usersStyles.kpiIconWrap}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                    </svg>
                  </span>
                </div>
                <div className={usersStyles.kpiValue}>{kpiStats.total} User</div>
                <div className={usersStyles.kpiSubtext}>Seluruh basis akun sistem</div>
              </div>

              <div className={usersStyles.kpiCard}>
                <div className={usersStyles.kpiHeader}>
                  <span className={usersStyles.kpiLabel}>WhatsApp Terverifikasi</span>
                  <span className={`${usersStyles.kpiIconWrap} ${usersStyles.kpiIconWrapSuccess}`}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </span>
                </div>
                <div className={`${usersStyles.kpiValue} ${usersStyles.kpiValueSuccess}`}>
                  {kpiStats.waVerified}
                </div>
                <div className={usersStyles.kpiSubtext}>Nomor WA valid &amp; aktif</div>
              </div>

              <div className={usersStyles.kpiCard}>
                <div className={usersStyles.kpiHeader}>
                  <span className={usersStyles.kpiLabel}>Belum Verifikasi WA</span>
                  <span className={`${usersStyles.kpiIconWrap} ${usersStyles.kpiIconWrapWarning}`}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="8" x2="12" y2="12" />
                      <line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                  </span>
                </div>
                <div className={`${usersStyles.kpiValue} ${usersStyles.kpiValueWarning}`}>
                  {kpiStats.waPending}
                </div>
                <div className={usersStyles.kpiSubtext}>Perlu konfirmasi nomor WA</div>
              </div>

              <div className={usersStyles.kpiCard}>
                <div className={usersStyles.kpiHeader}>
                  <span className={usersStyles.kpiLabel}>Total Omset Member</span>
                  <span className={usersStyles.kpiIconWrap}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <line x1="12" y1="1" x2="12" y2="23" />
                      <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                    </svg>
                  </span>
                </div>
                <div className={usersStyles.kpiValue}>{formatIDR(kpiStats.totalRevenue)}</div>
                <div className={usersStyles.kpiSubtext}>{kpiStats.shoppersCount} customer pernah belanja</div>
              </div>
            </div>

            {/* Filter and Search Bar */}
            <div className={usersStyles.toolbarCard}>
              <div className={usersStyles.toolbarRow}>
                <div className={usersStyles.toolbarLeft}>
                  <div className={usersStyles.searchWrapper}>
                    <svg
                      className={usersStyles.searchIcon}
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                    >
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    <input
                      type="search"
                      placeholder="Cari nama, email, atau no. telepon..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className={usersStyles.searchInput}
                    />
                  </div>

                  <button
                    type="button"
                    className={`${usersStyles.btnMobileFilterToggle} ${
                      mobileFiltersOpen || activeSelectFilterCount > 0
                        ? usersStyles.btnMobileFilterToggleActive
                        : ''
                    }`}
                    onClick={() => setMobileFiltersOpen((prev) => !prev)}
                    aria-expanded={mobileFiltersOpen}
                    aria-label="Toggle filter pengguna"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <line x1="4" y1="21" x2="4" y2="14" />
                      <line x1="4" y1="10" x2="4" y2="3" />
                      <line x1="12" y1="21" x2="12" y2="12" />
                      <line x1="12" y1="8" x2="12" y2="3" />
                      <line x1="20" y1="21" x2="20" y2="16" />
                      <line x1="20" y1="12" x2="20" y2="3" />
                      <line x1="1" y1="14" x2="7" y2="14" />
                      <line x1="9" y1="8" x2="15" y2="8" />
                      <line x1="17" y1="16" x2="23" y2="16" />
                    </svg>
                    <span>Filter</span>
                    {activeSelectFilterCount > 0 && (
                      <span className={usersStyles.mobileFilterBadge}>
                        {activeSelectFilterCount}
                      </span>
                    )}
                  </button>
                </div>

                <div
                  className={`${usersStyles.toolbarRight} ${
                    mobileFiltersOpen ? usersStyles.toolbarRightOpen : ''
                  }`}
                >
                  <UsersSelect
                    variant="filter"
                    value={roleFilter}
                    onChange={setRoleFilter}
                    options={roleFilterOptions}
                    ariaLabel="Filter Role"
                    highlightActive={roleFilter !== 'All'}
                    fullWidth
                  />

                  <UsersSelect
                    variant="filter"
                    value={waFilter}
                    onChange={setWaFilter}
                    options={WA_FILTER_OPTIONS}
                    ariaLabel="Filter Status WhatsApp"
                    highlightActive={waFilter !== 'All'}
                    fullWidth
                  />

                  <UsersSelect
                    variant="filter"
                    value={shoppingFilter}
                    onChange={setShoppingFilter}
                    options={SHOPPING_FILTER_OPTIONS}
                    ariaLabel="Filter Aktivitas Belanja"
                    highlightActive={shoppingFilter !== 'All'}
                    fullWidth
                  />

                  <UsersSelect
                    variant="filter"
                    value={sortBy}
                    onChange={setSortBy}
                    options={SORT_OPTIONS}
                    ariaLabel="Urutkan Data"
                    highlightActive={sortBy !== 'newest'}
                    align="right"
                    fullWidth
                  />
                </div>
              </div>

              {hasActiveFilters && (
                <div className={usersStyles.toolbarMetaBar}>
                  <span className={usersStyles.toolbarMetaCount}>
                    Menampilkan <strong>{filteredUsers.length}</strong> dari{' '}
                    <strong>{users.length}</strong> pengguna
                  </span>
                  <button
                    type="button"
                    className={usersStyles.btnResetFilter}
                    onClick={handleResetFilters}
                  >
                    Reset Filter
                  </button>
                </div>
              )}
            </div>

            {/* Users Data List: Proportional Table (Desktop) & Structured Cards (Mobile/Tablet) */}
            {loadingUsers ? (
              <div className={usersStyles.loadingCard}>
                Memuat daftar pengguna...
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className={usersStyles.emptyCard}>
                <div className={usersStyles.tabEmptyState}>
                  <svg className={usersStyles.tabEmptyIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <h4 className={usersStyles.tabEmptyTitle}>Tidak Ada Pengguna yang Sesuai</h4>
                  <p className={usersStyles.tabEmptyDesc}>
                    {search
                      ? `Tidak ditemukan akun yang cocok dengan kata kunci "${search}".`
                      : waFilter !== 'All'
                      ? 'Tidak ada pengguna dengan filter status WhatsApp ini.'
                      : shoppingFilter !== 'All'
                      ? 'Tidak ada pengguna pada kategori riwayat belanja ini.'
                      : roleFilter !== 'All'
                      ? 'Tidak ada pengguna yang terdaftar dengan role ini.'
                      : 'Belum ada pengguna yang terdaftar di sistem.'}
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      className={usersStyles.btnResetFilter}
                      onClick={handleResetFilters}
                    >
                      Reset Semua Filter
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {/* Desktop Proportional Table (>= 960px) */}
                <div className={`${usersStyles.tableContainer} ${usersStyles.usersDesktopWrap}`}>
                  <table className={usersStyles.usersTable}>
                    <thead>
                      <tr>
                        <th className={usersStyles.colIndex}>No.</th>
                        <th className={usersStyles.colUser}>Pengguna</th>
                        <th className={usersStyles.colWhatsapp}>WhatsApp / Kontak</th>
                        <th className={usersStyles.colRole}>Role</th>
                        <th className={usersStyles.colSpend}>Total Belanja</th>
                        <th className={usersStyles.colActions}>Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((user, index) => {
                        const roleObj = roles.find((r) => r.slug === user.role);
                        const roleDisplayName = roleObj ? roleObj.name : user.role.toUpperCase();
                        const isAdminRole = user.role === 'admin';
                        const waUrl = getWhatsAppUrl(user.phone, user.name);
                        const roleColor = roleObj?.color || (isAdminRole ? '#FF6B35' : '#3B82F6');

                        return (
                          <tr key={user.id} className={usersStyles.tableRow}>
                            <td className={usersStyles.colIndex}>{index + 1}</td>
                            <td className={usersStyles.colUser}>
                              <Link
                                href={`/admin/users/${user.id}`}
                                className={usersStyles.userIdentityLink}
                              >
                                <UserAvatar user={user} size="sm" />
                                <div className={usersStyles.userInfo}>
                                  <div className={usersStyles.userName}>{user.name}</div>
                                  <div className={usersStyles.userEmailSub}>{user.email}</div>
                                </div>
                              </Link>
                            </td>

                            <td className={usersStyles.colWhatsapp}>
                              <div className={usersStyles.whatsappCell}>
                                <div className={usersStyles.whatsappInfo}>
                                  {user.phone ? (
                                    <>
                                      <span className={usersStyles.phoneNumText}>
                                        {formatPhoneDisplay(user.phone)}
                                      </span>
                                      {user.phoneVerified ? (
                                        <span className={usersStyles.badgeWaVerified}>
                                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
                                            <polyline points="20 6 9 17 4 12" />
                                          </svg>
                                          WA Terverifikasi
                                        </span>
                                      ) : (
                                        <span className={usersStyles.badgeWaPending}>
                                          Belum Verif
                                        </span>
                                      )}
                                    </>
                                  ) : (
                                    <span className={usersStyles.badgeWaEmpty}>Tanpa No. WA</span>
                                  )}
                                </div>

                                {waUrl && (
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className={usersStyles.btnWaChat}
                                    title="Chat WhatsApp Pengguna"
                                    aria-label={`Chat WhatsApp ${user.name}`}
                                  >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                                    </svg>
                                  </a>
                                )}
                              </div>
                            </td>

                            <td className={usersStyles.colRole}>
                              <span
                                ref={applyCssVars({ '--role-color': roleColor })}
                                className={roleStyles.userRoleBadge}
                              >
                                <span className={roleStyles.userRoleBadgeDot} />
                                {roleDisplayName}
                              </span>
                            </td>

                            <td className={usersStyles.colSpend}>
                              <div className={usersStyles.spendingCell}>
                                <span className={usersStyles.spendAmount}>
                                  {formatIDR(user.totalSpent || 0)}
                                </span>
                                <span className={usersStyles.orderCountTag}>
                                  {user.ordersCount || 0} pesanan
                                </span>
                              </div>
                            </td>

                            <td className={usersStyles.colActions}>
                              <div className={usersStyles.actionGroup}>
                                <Link
                                  href={`/admin/users/${user.id}`}
                                  className={usersStyles.btnControlLink}
                                  title="Buka Detail & Kontrol Aktivitas"
                                >
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                    <circle cx="12" cy="12" r="3" />
                                  </svg>
                                  <span>Detail</span>
                                </Link>

                                {canManageUsers && (
                                  <button
                                    type="button"
                                    onClick={() => setRoleModalUser(user)}
                                    className={usersStyles.btnRoleAction}
                                    title="Ubah Role"
                                  >
                                    Role
                                  </button>
                                )}

                                {canDeleteUsers && (
                                  <button
                                    type="button"
                                    onClick={() => askDeleteUser(user)}
                                    className={usersStyles.btnDeleteAction}
                                    disabled={user.id === currentUser.id}
                                    aria-label={`Hapus user ${user.name}`}
                                    title={
                                      user.id === currentUser.id
                                        ? 'Tidak dapat menghapus akun sendiri'
                                        : 'Hapus User'
                                    }
                                  >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                      <polyline points="3 6 5 6 21 6" />
                                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                    </svg>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* GoFood-Style Compact Mobile User List (< 960px) */}
                <div className={usersStyles.usersMobileList}>
                  <div className={usersStyles.gojekUsersList}>
                    {filteredUsers.map((user) => {
                      const roleObj = roles.find((r) => r.slug === user.role);
                      const roleDisplayName = roleObj ? roleObj.name : user.role.toUpperCase();
                      const contactSub = user.phone
                        ? formatPhoneDisplay(user.phone)
                        : user.email;

                      return (
                        <Link
                          key={user.id}
                          href={`/admin/users/${user.id}`}
                          className={usersStyles.gojekUserRow}
                        >
                          <div className={usersStyles.gojekAvatarBox}>
                            <div className={usersStyles.gojekAvatarInner}>
                              <UserAvatar user={user} size="fill" />
                            </div>
                            {user.phone && (
                              <span
                                className={
                                  user.phoneVerified
                                    ? usersStyles.gojekWaDotVerified
                                    : usersStyles.gojekWaDotPending
                                }
                                aria-hidden="true"
                              />
                            )}
                          </div>

                          <div className={usersStyles.gojekUserBody}>
                            <div className={usersStyles.gojekUserTitle}>{user.name}</div>
                            <div className={usersStyles.gojekUserSub}>
                              {roleDisplayName} &bull; {contactSub}
                            </div>
                            <div className={usersStyles.gojekUserBottom}>
                              <span className={usersStyles.gojekUserMetric}>
                                {formatIDR(user.totalSpent || 0)} &middot; {user.ordersCount || 0}{' '}
                                pesanan
                              </span>
                              {user.phone &&
                                (user.phoneVerified ? (
                                  <span className={usersStyles.badgeWaTinyOk}>WA Aktif</span>
                                ) : (
                                  <span className={usersStyles.badgeWaTinyWarn}>Belum Verif</span>
                                ))}
                            </div>
                          </div>

                          <span className={usersStyles.gojekChevron} aria-hidden="true">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                              <polyline points="9 18 15 12 9 6" />
                            </svg>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: KELOLA ROLE & HAK AKSES */}
        {activeTab === 'roles' && (
          <RoleManagementTab
            roles={roles}
            setRoles={setRoles}
            systemPermissions={systemPermissions}
            loading={loadingRoles}
            loadRoles={loadRoles}
            canManageRoles={canManageRoles}
          />
        )}
      </div>

      {/* MODAL 1: UBAH ROLE CEPAT */}
      {roleModalUser && (
        <UserRoleModal
          key={roleModalUser.id}
          isOpen={Boolean(roleModalUser)}
          onClose={() => setRoleModalUser(null)}
          user={roleModalUser}
          roles={roles}
          onSaved={handleUserRoleSaved}
          currentUserId={currentUser.id}
        />
      )}

      {/* MODAL 2: KONFIRMASI HAPUS */}
      <AdminConfirmModal state={confirm.state} onClose={confirm.close} />
    </div>
  );
}

export default function AdminUsersPage() {
  return (
    <Suspense
      fallback={
        <div className={usersStyles.authGateBox}>
          <span>Memuat manajemen pengguna...</span>
        </div>
      }
    >
      <AdminUsersPageInner />
    </Suspense>
  );
}
