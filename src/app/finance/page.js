'use client';

import { Suspense, useState, useMemo, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTheme } from '@/context/ThemeContext';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canUser } from '@/lib/permission-utils';
import WorkspaceSwitcher from '@/components/WorkspaceSwitcher';
import UserAvatar from '@/components/UserAvatar';
import FinanceSidebar from './FinanceSidebar';
import FinanceOverviewTab from './FinanceOverviewTab';
import FinanceTransactionsTab from './FinanceTransactionsTab';
import FinanceDokuTab from './FinanceDokuTab';
import FinanceShippingTab from './FinanceShippingTab';
import FinanceExpensesTab from './FinanceExpensesTab';
import FinanceAccountsTab from './FinanceAccountsTab';
import FinanceSettingsTab from './FinanceSettingsTab';
import styles from './finance.module.css';

const VALID_TABS = new Set([
  'overview',
  'transactions',
  'doku',
  'shipping',
  'expenses',
  'accounts',
  'settings',
]);

const PRESETS = [
  { key: 'today', label: 'Hari Ini' },
  { key: '7d', label: '7 Hari' },
  { key: '30d', label: '30 Hari' },
  { key: 'custom', label: 'Custom' },
];

const TAB_SHORT_LABELS = {
  overview: 'Balancing & Kas',
  transactions: 'Ledger Order',
  doku: 'Rekonsiliasi DOKU',
  shipping: 'Biteship & API',
  expenses: 'Pengeluaran & Kas',
  accounts: 'Rekening & Opname',
  settings: 'Pengaturan Tarif',
};

const toDateInput = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

function computeDateRange(preset, customFrom, customTo) {
  const now = new Date();
  const from = new Date(now);
  const to = new Date(now);

  if (preset === 'today') {
    from.setHours(0, 0, 0, 0);
  } else if (preset === '7d') {
    from.setDate(from.getDate() - 6);
    from.setHours(0, 0, 0, 0);
  } else if (preset === '30d') {
    from.setDate(from.getDate() - 29);
    from.setHours(0, 0, 0, 0);
  } else {
    const parsedFrom = customFrom
      ? new Date(`${customFrom}T00:00:00`)
      : new Date(now.getTime() - 29 * 86400000);
    const parsedTo = customTo ? new Date(`${customTo}T23:59:59`) : new Date(now);

    if (Number.isNaN(parsedFrom.getTime())) parsedFrom.setTime(now.getTime() - 29 * 86400000);
    if (Number.isNaN(parsedTo.getTime())) parsedTo.setTime(now.getTime());

    parsedFrom.setHours(0, 0, 0, 0);
    parsedTo.setHours(23, 59, 59, 999);

    if (parsedFrom > parsedTo) {
      const start = new Date(parsedTo);
      start.setHours(0, 0, 0, 0);
      const end = new Date(parsedFrom);
      end.setHours(23, 59, 59, 999);
      return { fromIso: start.toISOString(), toIso: end.toISOString() };
    }
    return { fromIso: parsedFrom.toISOString(), toIso: parsedTo.toISOString() };
  }
  to.setHours(23, 59, 59, 999);
  return { fromIso: from.toISOString(), toIso: to.toISOString() };
}

function FinancePageContent() {
  const { theme, toggleTheme } = useTheme();
  const { currentUser, isLoading: authLoading, logout } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();

  const isAdmin = currentUser?.role === 'admin';
  const canView = isAdmin || canUser(currentUser, 'finance:view');
  const canReconcile = isAdmin || canUser(currentUser, 'finance:reconcile');
  const canRecordExpense = isAdmin || canUser(currentUser, 'finance:expenses');
  const canManageAccounts = isAdmin || canUser(currentUser, 'finance:accounts');
  const canManageSettings = isAdmin || canUser(currentUser, 'finance:settings');
  const canExport = isAdmin || canUser(currentUser, 'finance:export');

  useEffect(() => {
    if (authLoading) return;
    if (!currentUser) {
      window.location.replace('/login?next=/finance');
      return;
    }
    if (currentUser.role === 'customer') {
      window.location.replace('/customer/dashboard');
      return;
    }
    if (!canView) {
      window.location.replace('/admin/dashboard');
    }
  }, [authLoading, currentUser, canView]);

  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams.get('tab');
    return VALID_TABS.has(t) ? t : 'overview';
  });

  const [preset, setPreset] = useState('30d');
  const [customFrom, setCustomFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return toDateInput(d);
  });
  const [customTo, setCustomTo] = useState(() => toDateInput(new Date()));

  const { fromIso, toIso } = useMemo(
    () => computeDateRange(preset, customFrom, customTo),
    [preset, customFrom, customTo]
  );

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadedRangeKey, setLoadedRangeKey] = useState('');
  const [exporting, setExporting] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const currentRangeKey = `${fromIso}|${toIso}|${refreshTick}`;
  const isUpdatingOverview = Boolean(overview) && loadedRangeKey !== currentRangeKey;

  useEffect(() => {
    if (!profileOpen) return undefined;
    const onOutside = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [profileOpen]);

  // Lock body scroll & close mobile drawer on Escape or desktop resize
  useEffect(() => {
    if (!isSidebarOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e) => {
      if (e.key === 'Escape') setIsSidebarOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth >= 1024) setIsSidebarOpen(false);
    };

    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [isSidebarOpen]);

  const userId = currentUser?.id || null;

  useEffect(() => {
    if (authLoading || !userId || !canView) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const qs = new URLSearchParams({ from: fromIso, to: toIso });
        const res = await fetch(`/api/finance/overview?${qs.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal memuat dashboard finance.');
        if (!cancelled) {
          setOverview(data);
          setLoadedRangeKey(currentRangeKey);
        }
      } catch (err) {
        if (!cancelled) toast.error(err.message);
      } finally {
        if (!cancelled) setLoadingOverview(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, userId, canView, fromIso, toIso, refreshTick, currentRangeKey, toast]);

  const handleGlobalRefresh = useCallback(() => {
    setRefreshTick((n) => n + 1);
  }, []);

  const handleSelectTab = useCallback((nextTab) => {
    setActiveTab(nextTab);
    setIsSidebarOpen(false);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.set('tab', nextTab);
      window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
    }
  }, []);

  const handleToggleSidebar = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setIsSidebarOpen((prev) => !prev);
    } else {
      setIsSidebarCollapsed((prev) => !prev);
    }
  };

  const handleToggleDesktopCollapse = useCallback(() => {
    setIsSidebarCollapsed((prev) => !prev);
  }, []);

  const handleExport = async () => {
    setExporting(true);
    try {
      const qs = new URLSearchParams({ from: fromIso, to: toIso });
      const res = await fetch(`/api/finance/export?${qs.toString()}`);
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Gagal mengekspor Excel.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `finance-sumde-${toDateInput(new Date(fromIso))}-${toDateInput(new Date(toIso))}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Laporan keuangan Excel berhasil diunduh.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setExporting(false);
    }
  };

  const handleLogout = async () => {
    setProfileOpen(false);
    await logout();
    router.replace('/login');
    router.refresh();
  };

  const unsettledCount = overview?.dokuUnsettled?.orderCount || 0;
  const accounts = overview?.accounts || [];

  const pageHeaders = {
    overview: {
      title: 'Ringkasan Keuangan & Saldo Balancing',
      subtitle: 'Pantau saldo bank real, dana mengendap di DOKU, deposit Biteship, dan laba bersih.',
    },
    transactions: {
      title: 'Breakdown Transaksi & Margin Order',
      subtitle: 'Rincian subtotal produk, ongkir dasar vs surcharge, potongan DOKU, dan biaya API.',
    },
    doku: {
      title: 'Rekonsiliasi Transaksi DOKU',
      subtitle: 'Order lunas dan estimasi fee tercatat otomatis. Catat payout yang benar-benar masuk ke rekening dan koreksi biaya aktual bila diperlukan.',
    },
    shipping: {
      title: 'Wallet Biteship & Log Biaya API',
      subtitle: 'Catat top-up deposit Biteship, potongan ongkir, log hit per request, dan penghematan cache.',
    },
    expenses: {
      title: 'Pengeluaran Operasional & Mutasi Kas',
      subtitle: 'Pembukuan biaya server/API, packing, operasional farm, komisi host, dan transfer internal.',
    },
    accounts: {
      title: 'Rekening Bank, Wallet & Opname Saldo',
      subtitle: 'Kelola saldo awal akun kas dan cocokkan saldo sistem dengan mutasi rekening nyata.',
    },
    settings: {
      title: 'Pengaturan Tarif DOKU & Biteship',
      subtitle: 'Atur paket Biteship, tarif hit API, durasi cache singkat, serta aturan potongan DOKU + PPN.',
    },
  };

  const currentHeader = pageHeaders[activeTab] || pageHeaders.overview;
  const activeTabShort = TAB_SHORT_LABELS[activeTab] || 'Balancing & Kas';
  const showDateFilter = ['overview', 'transactions', 'shipping', 'expenses'].includes(activeTab);
  const showExportAction = canExport && activeTab !== 'settings';
  const roleLabel = currentUser?.role === 'admin' ? 'System Admin' : (currentUser?.role || 'Finance');

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.topbarLeft}>
          <button
            type="button"
            className={styles.menuToggleBtn}
            onClick={handleToggleSidebar}
            aria-label="Toggle navigasi finance"
            aria-expanded={isSidebarOpen}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>

          <Link href="/finance" className={styles.brandLink}>
            <Image src="/img/logo.png" alt="Sumde Betta" width={28} height={28} className={styles.brandLogo} />
            <div className={styles.brandTextGroup}>
              <span className={styles.brandTitle}>
                SUMDE <span className={styles.brandAccent}>FINANCE</span>
              </span>
              <span className={styles.brandContextPill}>{activeTabShort}</span>
            </div>
          </Link>
        </div>

        <div className={styles.topbarRight}>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
            title={theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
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

          <div className={styles.profileWrap} ref={profileRef}>
            {authLoading && !currentUser ? (
              <div className={`skeleton-box ${styles.avatarSkeleton}`} aria-busy="true" />
            ) : (
              <button
                type="button"
                className={styles.profileBtn}
                onClick={() => setProfileOpen((p) => !p)}
                aria-label="Menu profil"
                aria-expanded={profileOpen}
                title={currentUser?.name || 'Profil Pengguna'}
              >
                <UserAvatar user={currentUser} size="fill" fallback="FN" />
              </button>
            )}

            {profileOpen && (
              <div className={styles.profileDropdown} role="menu">
                <div className={styles.profileHeader}>
                  <div className={styles.profileName}>{currentUser?.name || 'Admin'}</div>
                  <div className={styles.profileRole}>{roleLabel}</div>
                </div>
                <Link
                  href="/customer/dashboard"
                  className={styles.profileItem}
                  onClick={() => setProfileOpen(false)}
                  role="menuitem"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  <span>Edit Profil</span>
                </Link>
                {currentUser?.hasPassword !== false && (
                  <Link
                    href="/customer/settings/password"
                    className={styles.profileItem}
                    onClick={() => setProfileOpen(false)}
                    role="menuitem"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    <span>Ubah Password</span>
                  </Link>
                )}
                <div className={styles.profileDivider} />
                <button
                  type="button"
                  className={`${styles.profileItem} ${styles.profileLogout}`}
                  onClick={handleLogout}
                  role="menuitem"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  <span>Keluar</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className={styles.body}>
        <FinanceSidebar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleDesktopCollapse}
          unsettledCount={unsettledCount}
          overview={overview}
        />

        <main className={styles.main}>
          <div className={styles.pageHeader}>
            <div className={styles.pageTitleBlock}>
              <div className={styles.pageTitleRow}>
                <h1 className={styles.pageTitle}>{currentHeader.title}</h1>
                {isUpdatingOverview && (
                  <span className={styles.updatingTag}>Memperbarui...</span>
                )}
              </div>
              <p className={styles.pageSubtitle}>{currentHeader.subtitle}</p>
            </div>

            {(showDateFilter || showExportAction) && (
              <div className={styles.pageActions}>
                {showDateFilter && (
                  <div className={styles.filterBar}>
                    <div className={styles.presetGroup}>
                      {PRESETS.map((p) => (
                        <button
                          key={p.key}
                          type="button"
                          className={`${styles.presetBtn} ${preset === p.key ? styles.presetBtnActive : ''}`}
                          onClick={() => setPreset(p.key)}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    {preset === 'custom' && (
                      <div className={styles.customDateRange}>
                        <input
                          type="date"
                          className={styles.dateInput}
                          value={customFrom}
                          onChange={(e) => setCustomFrom(e.target.value)}
                          aria-label="Dari tanggal"
                        />
                        <span className={styles.dateSeparator} aria-hidden="true">–</span>
                        <input
                          type="date"
                          className={styles.dateInput}
                          value={customTo}
                          onChange={(e) => setCustomTo(e.target.value)}
                          aria-label="Sampai tanggal"
                        />
                      </div>
                    )}
                  </div>
                )}

                {showExportAction && (
                  <button
                    type="button"
                    className={styles.exportBtn}
                    onClick={handleExport}
                    disabled={exporting}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="7 10 12 15 17 10" />
                      <line x1="12" y1="15" x2="12" y2="3" />
                    </svg>
                    <span>{exporting ? 'Mengekspor...' : 'Ekspor Laporan Finance'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {activeTab === 'overview' && (
            <FinanceOverviewTab
              overview={overview}
              loading={loadingOverview}
              canReconcile={canReconcile}
              onRefresh={handleGlobalRefresh}
              onNavigateTab={handleSelectTab}
            />
          )}

          {activeTab === 'transactions' && (
            <FinanceTransactionsTab
              fromIso={fromIso}
              toIso={toIso}
              canReconcile={canReconcile}
              onGlobalRefresh={handleGlobalRefresh}
            />
          )}

          {activeTab === 'doku' && (
            <FinanceDokuTab
              canReconcile={canReconcile}
              onGlobalRefresh={handleGlobalRefresh}
            />
          )}

          {activeTab === 'shipping' && (
            <FinanceShippingTab
              fromIso={fromIso}
              toIso={toIso}
              accounts={accounts}
              biteshipTotals={overview?.biteshipTotals}
              canRecordExpense={canRecordExpense}
              refreshTick={refreshTick}
              onGlobalRefresh={handleGlobalRefresh}
            />
          )}

          {activeTab === 'expenses' && (
            <FinanceExpensesTab
              fromIso={fromIso}
              toIso={toIso}
              accounts={accounts}
              canRecordExpense={canRecordExpense}
              onGlobalRefresh={handleGlobalRefresh}
            />
          )}

          {activeTab === 'accounts' && (
            <FinanceAccountsTab
              accounts={accounts}
              canManageAccounts={canManageAccounts}
              canReconcile={canReconcile}
              onGlobalRefresh={handleGlobalRefresh}
            />
          )}

          {activeTab === 'settings' && (
            <FinanceSettingsTab
              key={overview?.setting?.updatedAt || 'default'}
              setting={overview?.setting}
              canManageSettings={canManageSettings}
              onGlobalRefresh={handleGlobalRefresh}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function FinancePage() {
  return (
    <Suspense fallback={<div className={styles.loadingNote}>Memuat ruang kerja Finance...</div>}>
      <FinancePageContent />
    </Suspense>
  );
}
