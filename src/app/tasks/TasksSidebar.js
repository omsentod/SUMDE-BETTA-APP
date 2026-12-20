'use client';

import { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import Image from 'next/image';
import styles from './tasksSidebar.module.css';

const ICON_PROPS = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

function NavIcon({ id }) {
  switch (id) {
    case 'home':
      return (
        <svg {...ICON_PROPS}>
          <path d="M9 11l3 3L22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      );
    case 'tasks':
      return (
        <svg {...ICON_PROPS}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M8 7v10" />
          <path d="M16 7v6" />
        </svg>
      );
    case 'manage':
      return (
        <svg {...ICON_PROPS}>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
        </svg>
      );
    case 'reports':
      return (
        <svg {...ICON_PROPS}>
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      );
    case 'overview':
      return (
        <svg {...ICON_PROPS}>
          <path d="M3 3v18h18" />
          <rect x="7" y="10" width="3" height="7" rx="0.5" />
          <rect x="12" y="6" width="3" height="11" rx="0.5" />
          <rect x="17" y="13" width="3" height="4" rx="0.5" />
        </svg>
      );
    case 'packing':
      return (
        <svg {...ICON_PROPS}>
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
          <line x1="12" y1="22.08" x2="12" y2="12" />
        </svg>
      );
    case 'breeding':
      return (
        <svg {...ICON_PROPS}>
          <circle cx="12" cy="12" r="10" />
          <path d="M8 12s1.5-2 4-2 4 2 4 2-1.5 2-4 2-4-2-4-2z" />
        </svg>
      );
    default:
      return null;
  }
}

export default function TasksSidebar({
  activeTab,
  activeFarmSection,
  onSelectTab,
  onSelectFarmSection,
  isOpen,
  onClose,
  isCollapsed,
  onToggleCollapse,
  isFarmMenuOpen,
  onToggleFarmMenu,
  totalCount = 0,
  canViewBoard = false,
  canAccessManagement = false,
  canViewReports = false,
  canViewOverview = false,
  canViewPacking = false,
  canViewBreeding = false,
  canViewBreederSection = false,
  canViewGroomerSection = false,
  canManageRoles = false,
}) {
  const navTrackRef = useRef(null);
  const pillRef = useRef(null);
  const itemRefs = useRef({});
  const tooltipRef = useRef(null);

  const [tooltip, setTooltip] = useState(null);
  const [isDesktop, setIsDesktop] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  const groups = [
    {
      section: 'Manajemen Tugas',
      items: [
        { id: 'home', label: 'Ringkasan Task', hint: 'Progres tugas per periode', show: true },
        {
          id: 'tasks',
          label: 'Board & List Tugas',
          hint: 'Trello, tabel, dan timeline shift',
          badge: totalCount > 0 ? totalCount : null,
          show: canViewBoard,
        },
        { id: 'manage', label: 'Manajemen Task & Shift', hint: 'Kelola tugas, shift, jadwal', show: canAccessManagement },
        { id: 'reports', label: 'Laporan Divisi & PIC', hint: 'Kinerja per divisi dan staf', show: canViewReports },
        { id: 'overview', label: 'Grafik & Ringkasan', hint: 'Statistik operasional', show: canViewOverview },
      ],
    },
    {
      section: 'Inventaris & Kartu Stok',
      items: [
        { id: 'packing', label: 'Kartu Stok Packing', hint: 'Material dan biaya kemasan', show: canViewPacking },
        { id: 'breeding', label: 'Kartu Stok Ikan & Farm', hint: 'Breeder dan Groomer', show: canViewBreeding },
      ],
    },
  ]
    .map((g) => ({ ...g, items: g.items.filter((i) => i.show) }))
    .filter((g) => g.items.length > 0);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => {
      setIsDesktop(mq.matches);
      setIsMounted(true);
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const railCollapsed = isDesktop && isCollapsed;

  const syncActivePill = useCallback(() => {
    const trackEl = navTrackRef.current;
    const pillEl = pillRef.current;
    const activeEl = itemRefs.current[activeTab];
    if (!trackEl || !pillEl) return;
    if (!activeEl) {
      pillEl.dataset.ready = 'false';
      return;
    }
    const trackRect = trackEl.getBoundingClientRect();
    const activeRect = activeEl.getBoundingClientRect();
    pillEl.style.setProperty('--pill-y', `${Math.round(activeRect.top - trackRect.top)}px`);
    pillEl.style.setProperty('--pill-h', `${Math.round(activeRect.height)}px`);
    pillEl.dataset.ready = 'true';
  }, [activeTab]);

  useLayoutEffect(() => {
    syncActivePill();
    const rafId = window.requestAnimationFrame(syncActivePill);
    const t1 = window.setTimeout(syncActivePill, 200);
    const t2 = window.setTimeout(syncActivePill, 400);
    window.addEventListener('resize', syncActivePill);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', syncActivePill);
    };
  }, [syncActivePill, isCollapsed, isOpen, isDesktop, isFarmMenuOpen, totalCount, canViewBoard, canAccessManagement, canViewReports, canViewOverview, canViewPacking, canViewBreeding]);

  // Shortcut `[` toggles icon rail on desktop
  useEffect(() => {
    const handleShortcut = (e) => {
      if (window.innerWidth < 1024) return;
      if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement;
      const tag = el?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || el?.isContentEditable) return;
      e.preventDefault();
      setTooltip(null);
      onToggleCollapse();
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [onToggleCollapse]);

  // Mobile drawer: Escape + body scroll lock
  useEffect(() => {
    if (!isOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    const onResize = () => {
      if (window.innerWidth >= 1024) onClose();
    };
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [isOpen, onClose]);

  useLayoutEffect(() => {
    if (!tooltip || !tooltipRef.current) return;
    tooltipRef.current.style.setProperty('--tt-top', `${Math.round(tooltip.top)}px`);
    tooltipRef.current.style.setProperty('--tt-left', `${Math.round(tooltip.left)}px`);
  }, [tooltip]);

  const showRailTooltip = (targetEl, payload) => {
    if (!railCollapsed || !targetEl) return;
    const rect = targetEl.getBoundingClientRect();
    setTooltip({ top: rect.top + rect.height / 2, left: rect.right + 12, ...payload });
  };
  const hideRailTooltip = () => setTooltip(null);

  let animIndex = 0;

  return (
    <>
      {isOpen && <div className={styles.backdrop} onClick={onClose} aria-hidden="true" />}

      <aside
        className={`${styles.sidebar} ${isOpen ? styles.sidebarOpen : ''} ${
          railCollapsed ? styles.sidebarRail : ''
        }`.trim()}
        aria-label="Navigasi ruang kerja Tasks"
      >
        <div className={styles.drawerHeader}>
          <div className={styles.drawerBrand}>
            <Image src="/img/logo.png" alt="Sumde Betta" width={28} height={28} className={styles.brandLogo} />
            <span className={styles.drawerBrandTitle}>
              SUMDE <span className={styles.drawerBrandAccent}>ERP</span>
            </span>
          </div>
          <button type="button" className={styles.drawerCloseBtn} onClick={onClose} aria-label="Tutup menu navigasi">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className={styles.railHeader}>
          <span className={styles.railCaption}>Menu Tasks</span>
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
          >
            <svg
              className={`${styles.railChevron} ${railCollapsed ? styles.railChevronFlipped : ''}`.trim()}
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

        <div className={styles.inner}>
          <nav ref={navTrackRef} className={styles.navTrack} aria-label="Menu halaman tasks">
            <div ref={pillRef} className={styles.activePill} aria-hidden="true" />

            {groups.map((group, gIdx) => (
              <div key={group.section} className={`${styles.navGroup} ${gIdx === 0 ? styles.navGroupFirst : ''}`.trim()}>
                <div className={styles.sectionLabel}>
                  <span className={styles.sectionText}>{group.section}</span>
                  <span className={styles.sectionRule} aria-hidden="true" />
                </div>

                <div className={styles.navList}>
                  {group.items.map((item) => {
                    const isActive = activeTab === item.id;
                    const isFarm = item.id === 'breeding';
                    const step = Math.min(animIndex, 6);
                    animIndex += 1;
                    const handleClick = () => {
                      hideRailTooltip();
                      if (isFarm) {
                        if (railCollapsed) {
                          onSelectFarmSection(canViewBreederSection ? 'breeder' : 'groomer');
                        } else {
                          onToggleFarmMenu();
                        }
                      } else {
                        onSelectTab(item.id);
                      }
                    };
                    return (
                      <div key={item.id} className={styles.navEntry}>
                        <button
                          ref={(el) => {
                            itemRefs.current[item.id] = el;
                          }}
                          type="button"
                          data-stagger={step}
                          aria-current={isActive ? 'page' : undefined}
                          aria-expanded={isFarm ? isFarmMenuOpen : undefined}
                          aria-label={item.label}
                          className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`.trim()}
                          onClick={handleClick}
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
                            </span>
                            <span className={styles.navLabel}>{item.label}</span>
                          </span>
                          {item.badge != null && (
                            <span className={styles.navBadge}>{item.badge > 99 ? '99+' : item.badge}</span>
                          )}
                          {isFarm && (
                            <svg
                              className={`${styles.navChevron} ${isFarmMenuOpen ? styles.navChevronOpen : ''}`.trim()}
                              width="13"
                              height="13"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <polyline points="6 9 12 15 18 9" />
                            </svg>
                          )}
                        </button>

                        {isFarm && isFarmMenuOpen && !railCollapsed && (
                          <div className={styles.subNav}>
                            {canViewBreederSection && (
                              <button
                                type="button"
                                className={`${styles.subItem} ${
                                  activeTab === 'breeding' && activeFarmSection === 'breeder' ? styles.subItemActive : ''
                                }`.trim()}
                                onClick={() => onSelectFarmSection('breeder')}
                              >
                                Breeder (Ember & Lubuk)
                              </button>
                            )}
                            {canViewGroomerSection && (
                              <button
                                type="button"
                                className={`${styles.subItem} ${
                                  activeTab === 'breeding' && activeFarmSection === 'groomer' ? styles.subItemActive : ''
                                }`.trim()}
                                onClick={() => onSelectFarmSection('groomer')}
                              >
                                Groomer (Rak & Katalog)
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {canManageRoles && (
            <div className={styles.footer}>
              <Link
                href="/admin/users?tab=roles"
                className={styles.accessLink}
                onMouseEnter={(e) =>
                  showRailTooltip(e.currentTarget, { title: 'Kelola Akses Task', subtitle: 'Atur hak akses role' })
                }
                onMouseLeave={hideRailTooltip}
                aria-label="Kelola Akses Task"
              >
                <span className={styles.navIconBox}>
                  <svg {...ICON_PROPS}>
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                </span>
                <span className={styles.navLabel}>Kelola Akses Task</span>
              </Link>
            </div>
          )}
        </div>
      </aside>

      {isMounted &&
        railCollapsed &&
        tooltip &&
        createPortal(
          <div ref={tooltipRef} className={styles.railTooltip} role="tooltip">
            <div className={styles.tooltipHead}>
              <span className={styles.tooltipTitle}>{tooltip.title}</span>
              {tooltip.badge != null && <span className={styles.tooltipBadge}>{tooltip.badge}</span>}
            </div>
            {tooltip.subtitle && <div className={styles.tooltipSub}>{tooltip.subtitle}</div>}
          </div>,
          document.body
        )}
    </>
  );
}
