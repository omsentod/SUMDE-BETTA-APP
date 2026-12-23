'use client';

import { Suspense, useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canUser, getFirstAccessibleAdminRoute } from '@/lib/permission-utils';
import UserAvatar from '@/components/UserAvatar';
import AdminConfirmModal, { useConfirmModal } from '@/components/admin/AdminConfirmModal';
import UserRoleModal from '../UserRoleModal';
import UserOverviewTab from '../tabs/UserOverviewTab';
import UserOrdersTab from '../tabs/UserOrdersTab';
import UserAddressesTab from '../tabs/UserAddressesTab';
import UserChatTab from '../tabs/UserChatTab';
import UserNotificationsTab from '../tabs/UserNotificationsTab';
import UserActivityTab from '../tabs/UserActivityTab';
import { formatPhoneDisplay, getWhatsAppUrl, applyCssVars } from '../userUiHelpers';
import roleStyles from '../roles.module.css';
import usersStyles from '../users.module.css';

const DETAIL_TABS = [
  { id: 'overview', label: 'Profil' },
  { id: 'orders', label: 'Pesanan', countKey: 'orders' },
  { id: 'addresses', label: 'Alamat', countKey: 'addresses' },
  { id: 'chat', label: 'Live Chat', countKey: 'conversations' },
  { id: 'notifications', label: 'Notifikasi', countKey: 'notifications' },
  { id: 'activity', label: 'Aktivitas' },
];

const VALID_TAB_IDS = new Set(DETAIL_TABS.map((t) => t.id));

function TabIcon({ tabId }) {
  if (tabId === 'overview') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
    );
  }
  if (tabId === 'orders') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
        <line x1="3" y1="6" x2="21" y2="6" />
        <path d="M16 10a4 4 0 0 1-8 0" />
      </svg>
    );
  }
  if (tabId === 'addresses') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
        <circle cx="12" cy="10" r="3" />
      </svg>
    );
  }
  if (tabId === 'chat') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    );
  }
  if (tabId === 'notifications') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
    </svg>
  );
}

function AdminUserDetailInner() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currentUser, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const confirm = useConfirmModal();

  const targetUserId = typeof params?.id === 'string' ? params.id : '';
  const tabParam = searchParams.get('tab');

  const [activeTab, setActiveTab] = useState(() =>
    tabParam && VALID_TAB_IDS.has(tabParam) ? tabParam : 'overview'
  );
  const [prevTabParam, setPrevTabParam] = useState(tabParam);
  if (tabParam !== prevTabParam) {
    setPrevTabParam(tabParam);
    if (tabParam && VALID_TAB_IDS.has(tabParam)) {
      setActiveTab(tabParam);
    }
  }

  const [userData, setUserData] = useState(null);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [roleModalOpen, setRoleModalOpen] = useState(false);

  const canViewUsers = canUser(currentUser, 'users:view');
  const canManageUsers = canUser(currentUser, 'users:update');
  const canDeleteUsers = canUser(currentUser, 'users:delete');
  const canViewRoles = canUser(currentUser, 'roles:view');

  useEffect(() => {
    if (!authLoading) {
      if (!currentUser) {
        router.push('/login');
      } else if (!canViewUsers) {
        const fallback =
          getFirstAccessibleAdminRoute((p) => canUser(currentUser, p)) || '/customer/dashboard';
        router.push(fallback);
      }
    }
  }, [currentUser, authLoading, canViewUsers, router]);

  const loadUserDetail = useCallback(async () => {
    if (!targetUserId || !canViewUsers) return;
    try {
      const res = await fetch(`/api/admin/users/${targetUserId}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setUserData(data);
        setErrorMsg('');
      } else {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data.error || 'Data pengguna tidak ditemukan.');
      }
    } catch (err) {
      console.error('Gagal memuat detail user:', err);
      setErrorMsg('Gagal terhubung ke server untuk memuat detail pengguna.');
    } finally {
      setLoading(false);
    }
  }, [targetUserId, canViewUsers]);

  const loadRoles = useCallback(async () => {
    if (!canViewRoles && !canManageUsers) return;
    try {
      const res = await fetch('/api/admin/roles', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setRoles(data.roles || []);
      }
    } catch (err) {
      console.error('Gagal memuat data role:', err);
    }
  }, [canViewRoles, canManageUsers]);

  useEffect(() => {
    let ignore = false;
    if (!currentUser || !canViewUsers || !targetUserId) return undefined;

    async function init() {
      setLoading(true);
      try {
        const userPromise = fetch(`/api/admin/users/${targetUserId}`, { cache: 'no-store' });
        const rolesPromise =
          canViewRoles || canManageUsers
            ? fetch('/api/admin/roles', { cache: 'no-store' })
            : Promise.resolve(null);

        const [userRes, rolesRes] = await Promise.all([userPromise, rolesPromise]);
        if (ignore) return;

        if (userRes.ok) {
          const data = await userRes.json();
          if (!ignore) {
            setUserData(data);
            setErrorMsg('');
          }
        } else {
          const data = await userRes.json().catch(() => ({}));
          if (!ignore) {
            setErrorMsg(data.error || 'Pengguna tidak ditemukan.');
          }
        }

        if (rolesRes && rolesRes.ok) {
          const rData = await rolesRes.json();
          if (!ignore) {
            setRoles(rData.roles || []);
          }
        }
      } catch (err) {
        console.error('Gagal memuat halaman detail pengguna:', err);
        if (!ignore) {
          setErrorMsg('Terjadi kesalahan jaringan saat memuat data pengguna.');
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    }

    init();
    return () => {
      ignore = true;
    };
  }, [currentUser, canViewUsers, canViewRoles, canManageUsers, targetUserId]);

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId);
    if (typeof window !== 'undefined') {
      const nextParams = new URLSearchParams(window.location.search);
      if (tabId === 'overview') {
        nextParams.delete('tab');
      } else {
        nextParams.set('tab', tabId);
      }
      const queryStr = nextParams.toString();
      const nextUrl = `${window.location.pathname}${queryStr ? `?${queryStr}` : ''}`;
      window.history.replaceState(null, '', nextUrl);
    }
  };

  const handleUserUpdated = (updatedUser) => {
    setUserData((prev) => (prev ? { ...prev, user: { ...prev.user, ...updatedUser } } : null));
    loadUserDetail();
  };

  const handleRoleSaved = (updatedUser) => {
    setUserData((prev) =>
      prev ? { ...prev, user: { ...prev.user, role: updatedUser.role } } : null
    );
    loadRoles();
    loadUserDetail();
  };

  const handleAskDelete = () => {
    const targetUser = userData?.user;
    if (!targetUser) return;

    if (targetUser.id === currentUser?.id) {
      toast.warning('Anda tidak bisa menghapus akun Anda sendiri.');
      return;
    }

    confirm.open({
      title: 'Hapus User',
      desc: `Apakah Anda yakin ingin menghapus akun "${targetUser.name}" (${targetUser.email})? Data akan dipindahkan ke Recycle Bin.`,
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/users?id=${targetUser.id}`, { method: 'DELETE' });
          if (res.ok) {
            toast.success(`Akun "${targetUser.name}" berhasil dipindahkan ke Recycle Bin.`);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('admin:refresh-counts'));
            }
            router.push('/admin/users');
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

  if ((authLoading && !currentUser) || (!authLoading && (!currentUser || !canViewUsers))) {
    return (
      <div className={usersStyles.authGateBox}>
        <h2 className={usersStyles.authGateText}>Memverifikasi Otoritas Pengguna...</h2>
      </div>
    );
  }

  const targetUser = userData?.user || null;
  const orders = userData?.orders || [];
  const addresses = userData?.addresses || [];
  const conversations = userData?.conversations || [];
  const notifications = userData?.notifications || [];

  const countsMap = {
    orders: orders.length,
    addresses: addresses.length,
    conversations: conversations.length,
    notifications: notifications.length,
  };

  const roleObj = targetUser ? roles.find((r) => r.slug === targetUser.role) : null;
  const roleDisplayName = targetUser
    ? roleObj
      ? roleObj.name
      : (targetUser.role || 'customer').toUpperCase()
    : '';
  const roleColor =
    roleObj?.color || (targetUser?.role === 'admin' ? '#FF6B35' : '#3B82F6');
  const waUrl = targetUser ? getWhatsAppUrl(targetUser.phone, targetUser.name) : null;

  return (
    <div className={usersStyles.usersPage}>
      <div className={usersStyles.usersContainer}>
        {/* Top Back Navigation & Quick Actions */}
        <div className={usersStyles.detailTopBar}>
          <Link href="/admin/users" className={usersStyles.backLinkBtn}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            <span>Daftar Pengguna</span>
          </Link>

          {targetUser && (
            <div className={usersStyles.detailTopActions}>
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={usersStyles.btnSecondarySmall}
                  title="Hubungi via WhatsApp"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                  </svg>
                  <span>Chat WA</span>
                </a>
              )}

              {canManageUsers && (
                <button
                  type="button"
                  className={usersStyles.btnRoleAction}
                  onClick={() => setRoleModalOpen(true)}
                >
                  Ubah Role
                </button>
              )}

              {canDeleteUsers && (
                <button
                  type="button"
                  className={usersStyles.btnDeleteAction}
                  onClick={handleAskDelete}
                  disabled={targetUser.id === currentUser?.id}
                  aria-label={`Hapus user ${targetUser.name}`}
                  title={
                    targetUser.id === currentUser?.id
                      ? 'Tidak dapat menghapus akun sendiri'
                      : 'Hapus User'
                  }
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  </svg>
                </button>
              )}
            </div>
          )}
        </div>

        {loading ? (
          <div className={usersStyles.loadingCard}>Memuat detail &amp; aktivitas pengguna...</div>
        ) : errorMsg || !targetUser ? (
          <div className={usersStyles.emptyCard}>
            <div className={usersStyles.tabEmptyState}>
              <svg className={usersStyles.tabEmptyIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <h2 className={usersStyles.tabEmptyTitle}>Data Pengguna Tidak Tersedia</h2>
              <p className={usersStyles.tabEmptyDesc}>{errorMsg || 'Akun ini mungkin telah dihapus.'}</p>
              <Link href="/admin/users" className={usersStyles.btnControlLink}>
                Kembali ke Daftar Pengguna
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Compact Identity Card */}
            <section className={usersStyles.detailHeroCard}>
              <div className={usersStyles.detailHeroLeft}>
                <UserAvatar user={targetUser} size="lg" />
                <div className={usersStyles.detailHeroInfo}>
                  <div className={usersStyles.detailHeroTitleRow}>
                    <h1 className={usersStyles.detailHeroTitle}>{targetUser.name}</h1>
                    <span
                      ref={applyCssVars({ '--role-color': roleColor })}
                      className={roleStyles.userRoleBadge}
                    >
                      <span className={roleStyles.userRoleBadgeDot} />
                      {roleDisplayName}
                    </span>
                    {targetUser.phoneVerified ? (
                      <span className={usersStyles.badgeWaVerified}>
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        WA Terverifikasi
                      </span>
                    ) : targetUser.phone ? (
                      <span className={usersStyles.badgeWaPending}>WA Belum Verif</span>
                    ) : (
                      <span className={usersStyles.badgeWaEmpty}>Tanpa WA</span>
                    )}
                    {targetUser.isGoogleLinked && (
                      <span className={usersStyles.badgeGoogle}>Google</span>
                    )}
                  </div>
                  <div className={usersStyles.detailHeroSubtitle}>
                    {targetUser.email}
                    {targetUser.phone ? ` • ${formatPhoneDisplay(targetUser.phone)}` : ''}
                  </div>
                </div>
              </div>
            </section>

            {/* Per-Data Scrollable Subtabs */}
            <div className={usersStyles.detailPanelCard}>
              <nav className={usersStyles.detailTabsNav} role="tablist" aria-label="Kategori Data Pengguna">
                {DETAIL_TABS.map((tab) => {
                  const isActive = activeTab === tab.id;
                  const count = tab.countKey ? countsMap[tab.countKey] : null;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`${usersStyles.drawerTabBtn} ${isActive ? usersStyles.drawerTabBtnActive : ''}`}
                      onClick={() => handleSelectTab(tab.id)}
                    >
                      <TabIcon tabId={tab.id} />
                      <span>{tab.label}</span>
                      {count !== null && <span className={usersStyles.tabBadgeCount}>{count}</span>}
                    </button>
                  );
                })}
              </nav>

              <div className={usersStyles.detailContentArea}>
                {activeTab === 'overview' && (
                  <UserOverviewTab userData={userData} onUserUpdated={handleUserUpdated} />
                )}
                {activeTab === 'orders' && <UserOrdersTab orders={orders} />}
                {activeTab === 'addresses' && (
                  <UserAddressesTab
                    userId={targetUser.id}
                    addresses={addresses}
                    onAddressChanged={loadUserDetail}
                  />
                )}
                {activeTab === 'chat' && <UserChatTab conversations={conversations} />}
                {activeTab === 'notifications' && (
                  <UserNotificationsTab
                    userId={targetUser.id}
                    notifications={notifications}
                    onNotificationSent={loadUserDetail}
                  />
                )}
                {activeTab === 'activity' && <UserActivityTab userData={userData} />}
              </div>
            </div>
          </>
        )}
      </div>

      {roleModalOpen && targetUser && (
        <UserRoleModal
          key={targetUser.id}
          isOpen={roleModalOpen}
          onClose={() => setRoleModalOpen(false)}
          user={targetUser}
          roles={roles}
          onSaved={handleRoleSaved}
          currentUserId={currentUser?.id}
        />
      )}

      <AdminConfirmModal state={confirm.state} onClose={confirm.close} />
    </div>
  );
}

export default function AdminUserDetailPage() {
  return (
    <Suspense
      fallback={
        <div className={usersStyles.authGateBox}>
          <span>Memuat detail pengguna...</span>
        </div>
      }
    >
      <AdminUserDetailInner />
    </Suspense>
  );
}
