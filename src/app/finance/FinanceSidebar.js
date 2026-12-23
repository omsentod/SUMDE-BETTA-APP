'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import { formatIDR } from '@/lib/financeConstants';
import styles from './finance.module.css';

const emptySubscribe = () => () => {};

function useIsMounted() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function useIsDesktop(breakpoint = 1024) {
  return useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener('resize', onStoreChange);
      return () => window.removeEventListener('resize', onStoreChange);
    },
    () => window.innerWidth >= breakpoint,
    () => true
  );
}

function NavIcon({ id }) {
  const props = {
    width: 17,
    height: 17,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    className: styles.navSvg,
  };

  switch (id) {
    case 'overview':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="7" rx="1.75" />
          <rect x="14" y="3" width="7" height="7" rx="1.75" />
          <rect x="3" y="14" width="7" height="7" rx="1.75" />
          <rect x="14" y="14" width="7" height="7" rx="1.75" />
        </svg>
      );
    case 'transactions':
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="8" y1="13" x2="16" y2="13" />
          <line x1="8" y1="17" x2="13" y2="17" />
        </svg>
      );
    case 'doku':
      return (
        <svg {...props}>
          <line x1="3" y1="22" x2="21" y2="22" />
          <line x1="6" y1="18" x2="6" y2="11" />
          <line x1="10" y1="18" x2="10" y2="11" />
          <line x1="14" y1="18" x2="14" y2="11" />
          <line x1="18" y1="18" x2="18" y2="11" />
          <polygon points="12 2 20 7 4 7" />
        </svg>
      );
    case 'shipping':
      return (
        <svg {...props}>
          <rect x="1" y="3" width="15" height="13" rx="1.5" />
          <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
          <circle cx="5.5" cy="18.5" r="2.5" />
          <circle cx="18.5" cy="18.5" r="2.5" />
        </svg>
      );
    case 'expenses':
      return (
        <svg {...props}>
          <polyline points="17 1 21 5 17 9" />
          <path d="M3 11V9a4 4 0 0 1 4-4h14" />
          <polyline points="7 23 3 19 7 15" />
          <path d="M21 13v2a4 4 0 0 1-4 4H3" />
        </svg>
      );
    case 'accounts':
      return (
        <svg {...props}>
          <rect x="2" y="5" width="20" height="14" rx="2.5" />
          <line x1="2" y1="10" x2="22" y2="10" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...props}>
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
      );
    default:
      return null;
  }
}

export default function FinanceSidebar({
  activeTab,
  onSelectTab,
  isOpen,
  onClose,
  isCollapsed,
  onToggleCollapse,
  unsettledCount = 0,
  overview,
}) {
  const isMounted = useIsMounted();
  const isDesktop = useIsDesktop(1024);

  const navTrackRef = useRef(null);
  const pillRef = useRef(null);
  const itemRefs = useRef({});
  const tooltipRef = useRef(null);

  const [tooltip, setTooltip] = useState(null);

  const navGroups = [
    {
      section: 'Ringkasan',
      items: [
        { id: 'overview', label: 'Balancing & Kas', hint: 'Saldo real & laba rugi' },
        { id: 'transactions', label: 'Ledger Order', hint: 'Margin per pesanan' },
      ],
    },
    {
      section: 'Gateway & Kurir',
      items: [
        {
          id: 'doku',
          label: 'Rekonsiliasi DOKU',
          hint: 'Order & estimasi fee otomatis; catat payout bank',
          badge: unsettledCount > 0 ? unsettledCount : null,
        },
        { id: 'shipping', label: 'Biteship & API', hint: 'Wallet & log kuota hit' },
      ],
    },
    {
      section: 'Pembukuan',
      items: [
        { id: 'expenses', label: 'Pengeluaran & Kas', hint: 'Biaya & mutasi internal' },
        { id: 'accounts', label: 'Rekening & Opname', hint: 'Cek saldo rekening nyata' },
        { id: 'settings', label: 'Pengaturan Tarif', hint: 'Fee DOKU & cache Biteship' },
      ],
    },
  ];

  // Gliding active pill positioning (interruptible transition, zero JSX inline style)
  const syncActivePill = useCallback(() => {
    const trackEl = navTrackRef.current;
    const pillEl = pillRef.current;
    const activeEl = itemRefs.current[activeTab];
    if (!trackEl || !pillEl || !activeEl) return;

    const trackRect = trackEl.getBoundingClientRect();
    const activeRect = activeEl.getBoundingClientRect();
    const offsetY = activeRect.top - trackRect.top;

    pillEl.style.setProperty('--pill-y', `${Math.round(offsetY)}px`);
    pillEl.style.setProperty('--pill-h', `${Math.round(activeRect.height)}px`);
    pillEl.dataset.ready = 'true';
  }, [activeTab]);

  useLayoutEffect(() => {
    syncActivePill();
    const rafId = window.requestAnimationFrame(syncActivePill);
    const t1 = window.setTimeout(syncActivePill, 180);
    const t2 = window.setTimeout(syncActivePill, 380);

    window.addEventListener('resize', syncActivePill);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', syncActivePill);
    };
  }, [syncActivePill, isCollapsed, isOpen, unsettledCount]);

  // Keyboard shortcut `[` on desktop to toggle rail mode
  useEffect(() => {
    const handleShortcut = (e) => {
      if (window.innerWidth < 1024) return;
      if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable) {
        return;
      }
      e.preventDefault();
      setTooltip(null);
      onToggleCollapse();
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [onToggleCollapse]);

  // Position portal tooltip when hovering collapsed icon rail items
  useLayoutEffect(() => {
    if (!tooltip || !tooltipRef.current) return;
    tooltipRef.current.style.setProperty('--tt-top', `${Math.round(tooltip.top)}px`);
    tooltipRef.current.style.setProperty('--tt-left', `${Math.round(tooltip.left)}px`);
  }, [tooltip]);

  const showRailTooltip = (targetEl, payload) => {
    if (!isDesktop || !isCollapsed || !targetEl) return;
    const rect = targetEl.getBoundingClientRect();
    setTooltip({
      top: rect.top + rect.height / 2,
      left: rect.right + 12,
      ...payload,
    });
  };

  const hideRailTooltip = () => {
    setTooltip(null);
  };

  const railCollapsed = isDesktop && isCollapsed;
  const totalAssets = overview ? formatIDR(overview.kpis?.totalCombinedAssets || 0) : '—';
  const cashTotal = overview ? formatIDR(overview.kpis?.cashAccountsTotal || 0) : '—';
  const dokuTotal = overview ? formatIDR(overview.dokuUnsettled?.grossAmount || 0) : '—';

  let animIndex = 0;

  return (
    <>
      {isOpen && (
        <div
          className={styles.sidebarBackdrop}
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`${styles.sidebar} ${isOpen ? styles.sidebarOpen : ''} ${
          railCollapsed ? styles.sidebarRail : ''
        }`.trim()}
        aria-label="Navigasi ruang kerja Finance"
      >
        {/* Mobile Drawer Header */}
        <div className={styles.drawerHeader}>
          <div className={styles.drawerBrand}>
            <Image
              src="/img/logo.png"
              alt="Sumde Betta"
              width={28}
              height={28}
              className={styles.brandLogo}
            />
            <span className={styles.drawerBrandTitle}>
              SUMDE <span className={styles.drawerBrandAccent}>FINANCE</span>
            </span>
          </div>
          <button
            type="button"
            className={styles.drawerCloseBtn}
            onClick={onClose}
            aria-label="Tutup menu navigasi"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Desktop Sidebar Top Control Strip */}
        <div className={styles.sidebarRailHeader}>
          <span className={styles.sidebarRailCaption}>Menu Finance</span>
          <button
            type="button"
            className={styles.railCollapseBtn}
            onClick={() => {
              hideRailTooltip();
              onToggleCollapse();
            }}
            onMouseEnter={(e) =>
              showRailTooltip(e.currentTarget, {
                title: railCollapsed ? 'Perluas Sidebar' : 'Ciutkan Sidebar',
                subtitle: 'Pintasan keyboard: [',
              })
            }
            onMouseLeave={hideRailTooltip}
            aria-label={railCollapsed ? 'Perluas sidebar' : 'Ciutkan ke mode ikon'}
            title={railCollapsed ? 'Perluas Sidebar ([)' : 'Mode Ikon ([)'}
          >
            <svg
              className={`${styles.railCollapseChevron} ${
                railCollapsed ? styles.railCollapseChevronFlipped : ''
              }`.trim()}
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
        </div>

        <div className={styles.sidebarInner}>
          {/* Nav Track with Gliding Active Pill */}
          <nav ref={navTrackRef} className={styles.navTrack} aria-label="Menu tab finance">
            <div ref={pillRef} className={styles.sidebarActivePill} aria-hidden="true" />

            {navGroups.map((group, idx) => (
              <div
                key={group.section}
                className={`${styles.navGroup} ${idx === 0 ? styles.navGroupFirst : ''}`.trim()}
              >
                <div className={styles.navSectionLabel}>
                  <span className={styles.navSectionText}>{group.section}</span>
                  <span className={styles.navSectionRule} aria-hidden="true" />
                </div>

                <div className={styles.navList}>
                  {group.items.map((item) => {
                    const isActive = activeTab === item.id;
                    const staggerStep = Math.min(animIndex, 6);
                    animIndex += 1;
                    return (
                      <button
                        key={item.id}
                        ref={(el) => {
                          itemRefs.current[item.id] = el;
                        }}
                        type="button"
                        data-stagger={staggerStep}
                        aria-current={isActive ? 'page' : undefined}
                        aria-label={item.label}
                        className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`.trim()}
                        onClick={() => {
                          hideRailTooltip();
                          onSelectTab(item.id);
                        }}
                        onMouseEnter={(e) =>
                          showRailTooltip(e.currentTarget, {
                            title: item.label,
                            subtitle: item.hint,
                            badge: item.badge,
                          })
                        }
                        onMouseLeave={hideRailTooltip}
                        onFocus={(e) =>
                          showRailTooltip(e.currentTarget, {
                            title: item.label,
                            subtitle: item.hint,
                            badge: item.badge,
                          })
                        }
                        onBlur={hideRailTooltip}
                      >
                        <span className={styles.navItemInner}>
                          <span className={styles.navIconBox}>
                            <NavIcon id={item.id} />
                            {railCollapsed && item.badge != null && (
                              <span className={styles.navRailDot} aria-hidden="true" />
                            )}
                          </span>
                          <span className={styles.navItemLabel}>{item.label}</span>
                        </span>

                        {item.badge != null && (
                          <span className={styles.navBadge}>
                            {item.badge > 99 ? '99+' : item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* Footer Asset Card (Expanded) / Wallet Dock Pill (Collapsed Rail) */}
          <div className={styles.sidebarFooter}>
            {railCollapsed ? (
              <button
                type="button"
                className={styles.railAssetTrigger}
                onClick={() => {
                  hideRailTooltip();
                  onToggleCollapse();
                }}
                onMouseEnter={(e) =>
                  showRailTooltip(e.currentTarget, {
                    title: `Total Aset: ${totalAssets}`,
                    subtitle: `Bank+Kas ${cashTotal} · DOKU ${dokuTotal}`,
                  })
                }
                onMouseLeave={hideRailTooltip}
                aria-label={`Posisi Aset Gabungan ${totalAssets}, klik untuk perluas`}
              >
                <span className={styles.livePulseDot} aria-hidden="true" />
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
                  <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
                </svg>
              </button>
            ) : (
              <div className={styles.sidebarSummaryCard}>
                <div className={styles.sidebarSummaryHead}>
                  <span className={styles.sidebarSummaryTitle}>Posisi Aset</span>
                  <span className={styles.liveStatusBadge}>
                    <span className={styles.livePulseDot} aria-hidden="true" />
                    <span>Live</span>
                  </span>
                </div>
                <div className={styles.sidebarSummaryHero}>{totalAssets}</div>
                <div className={styles.sidebarSummaryGrid}>
                  <div className={styles.sidebarSummaryMetric}>
                    <span className={styles.sidebarSummaryMetaLabel}>Bank + Kas</span>
                    <span className={styles.sidebarSummaryValue}>{cashTotal}</span>
                  </div>
                  <div className={styles.sidebarSummaryMetric}>
                    <span className={styles.sidebarSummaryMetaLabel}>Di DOKU</span>
                    <span className={styles.sidebarSummaryValue}>{dokuTotal}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {isMounted &&
        railCollapsed &&
        tooltip &&
        typeof document !== 'undefined' &&
        createPortal(
          <div ref={tooltipRef} className={styles.railTooltip} role="tooltip">
            <div className={styles.railTooltipHead}>
              <span className={styles.railTooltipTitle}>{tooltip.title}</span>
              {tooltip.badge != null && (
                <span className={styles.railTooltipBadge}>{tooltip.badge}</span>
              )}
            </div>
            {tooltip.subtitle && (
              <div className={styles.railTooltipSub}>{tooltip.subtitle}</div>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
