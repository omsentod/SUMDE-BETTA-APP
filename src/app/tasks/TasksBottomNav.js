'use client';

import { useState, useRef, useEffect } from 'react';
import styles from './tasks.module.css';

const SUB_MODE_LABELS = {
  program: 'Ember',
  ponds: 'Lubuk',
  racks: 'Rak Ikan',
  catalog: 'Katalog',
};

export default function TasksBottomNav({
  activeTab,
  viewMode,
  onChangeViewMode,
  manageSubTab,
  onChangeManageSubTab,
  farmSection = 'breeder',
  farmSubTab = '',
  canViewBreederSection = false,
  canViewGroomerSection = false,
  canViewProgram = false,
  canViewPonds = false,
  canViewRacks = false,
  canViewBoard = true,
  onChangeFarmSection,
  onChangeFarmSubTab,
  onReturnToBoard,
  onOpenSidebar,
  taskCount = 0,
  scheduleCount = 0,
}) {
  const [openMenuFor, setOpenMenuFor] = useState(null); // 'breeder' | 'groomer' | null
  const dockRef = useRef(null);

  useEffect(() => {
    if (!openMenuFor) return undefined;
    const handleOutside = (e) => {
      if (dockRef.current && !dockRef.current.contains(e.target)) {
        setOpenMenuFor(null);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [openMenuFor]);

  // 1. Di halaman utama Board & List Tugas: tampil di semua layar (3 Switch View)
  if (activeTab === 'tasks') {
    const viewItems = [
      {
        id: 'board',
        label: 'Trello Board',
        badge: taskCount > 0 ? taskCount : null,
        icon: (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path d="M8 7v10" />
            <path d="M12 7v5" />
            <path d="M16 7v8" />
          </svg>
        ),
      },
      {
        id: 'list',
        label: 'List Tabel',
        badge: null,
        icon: (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="8" y1="6" x2="21" y2="6" />
            <line x1="8" y1="12" x2="21" y2="12" />
            <line x1="8" y1="18" x2="21" y2="18" />
            <line x1="3" y1="6" x2="3.01" y2="6" />
            <line x1="3" y1="12" x2="3.01" y2="12" />
            <line x1="3" y1="18" x2="3.01" y2="18" />
          </svg>
        ),
      },
      {
        id: 'schedule_view',
        label: 'Shift & Jam',
        badge: scheduleCount > 0 ? scheduleCount : null,
        icon: (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
        ),
      },
    ];

    return (
      <nav className={styles.bottomNavContainer} aria-label="Switch tampilan tugas">
        <div className={`${styles.bottomNavDock} ${styles.bottomNavDock3}`}>
          {viewItems.map((item) => {
            const isActive = viewMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeViewMode(item.id)}
                className={`${styles.bottomNavItem} ${isActive ? styles.bottomNavItemActive : ''}`}
                aria-current={isActive ? 'page' : undefined}
              >
                <span className={styles.bottomNavIconWrap}>
                  {item.icon}
                  {item.badge !== null && (
                    <span className={styles.bottomNavBadge}>
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </span>
                <span className={styles.bottomNavLabel}>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    );
  }

  // 2. Di menu Manajemen (mobile only): switch cepat antar 3 tabel manajemen + kembali ke Board
  if (activeTab === 'manage') {
    const manageItems = [
      {
        id: 'tasks',
        label: 'Tabel Task',
        icon: (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 11l3 3L22 4" />
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
          </svg>
        ),
      },
      {
        id: 'shifts',
        label: 'Shift Induk',
        icon: (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
        ),
      },
      {
        id: 'schedules',
        label: 'Jadwal Jam',
        icon: (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
        ),
      },
    ];

    return (
      <nav
        className={`${styles.bottomNavContainer} ${styles.bottomNavMobileOnly}`}
        aria-label="Navigasi tabel manajemen"
      >
        <div className={`${styles.bottomNavDock} ${styles.bottomNavDock4}`}>
          {manageItems.map((item) => {
            const isActive = manageSubTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeManageSubTab(item.id)}
                className={`${styles.bottomNavItem} ${isActive ? styles.bottomNavItemActive : ''}`}
              >
                <span className={styles.bottomNavIconWrap}>{item.icon}</span>
                <span className={styles.bottomNavLabel}>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={onReturnToBoard}
            className={styles.bottomNavItem}
          >
            <span className={styles.bottomNavIconWrap}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </span>
            <span className={styles.bottomNavLabel}>Ke Board</span>
          </button>
        </div>
      </nav>
    );
  }

  // 3. Di menu Kartu Stok Ikan & Farm: strictly ONLY 2 buttons (no Board/Menu button)
  if (activeTab === 'breeding') {
    const breederModes = [
      ...(canViewProgram ? [{ id: 'program', label: 'Program Breeding (Ember)' }] : []),
      ...(canViewPonds ? [{ id: 'ponds', label: 'Kolam & Lubukan' }] : []),
    ];
    const groomerModes = canViewRacks
      ? [
          { id: 'racks', label: 'Rak Ikan Isolasi' },
          { id: 'catalog', label: 'Katalog & Asal Stok' },
        ]
      : [];

    // Dual-role: Breeder & Groomer buttons, tapping active opens anchored sub-mode popover
    if (canViewBreederSection && canViewGroomerSection) {
      const effectiveBreederMode =
        farmSection === 'breeder'
          ? SUB_MODE_LABELS[farmSubTab] || (canViewProgram ? 'Ember' : 'Lubuk')
          : 'Breeder';
      const effectiveGroomerMode =
        farmSection === 'groomer'
          ? SUB_MODE_LABELS[farmSubTab] || 'Rak Ikan'
          : 'Groomer';

      return (
        <nav
          ref={dockRef}
          className={`${styles.bottomNavContainer} ${styles.bottomNavMobileOnly}`}
          aria-label="Navigasi Kartu Stok Ikan"
        >
          <div className={`${styles.bottomNavDock} ${styles.bottomNavDock2}`}>
            <div className={styles.bottomNavCell}>
              {openMenuFor === 'breeder' && breederModes.length > 1 && (
                <div className={`${styles.bottomNavPopover} ${styles.bottomNavPopoverLeft}`} role="menu">
                  <span className={styles.bottomNavPopoverTitle}>Mode Breeder</span>
                  {breederModes.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`${styles.bottomNavPopoverItem} ${
                        farmSubTab === m.id ? styles.bottomNavPopoverItemActive : ''
                      }`}
                      onClick={() => {
                        onChangeFarmSubTab?.(m.id);
                        setOpenMenuFor(null);
                      }}
                    >
                      <span>{m.label}</span>
                      {farmSubTab === m.id && (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  if (farmSection !== 'breeder') {
                    setOpenMenuFor(null);
                    onChangeFarmSection?.('breeder');
                  } else if (breederModes.length > 1) {
                    setOpenMenuFor((prev) => (prev === 'breeder' ? null : 'breeder'));
                  }
                }}
                className={`${styles.bottomNavItem} ${
                  farmSection === 'breeder' ? styles.bottomNavItemActive : ''
                }`}
              >
                <span className={styles.bottomNavIconWrap}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 2v6" />
                    <path d="M6 8h12l-1.5 11a2 2 0 0 1-2 1.7h-5a2 2 0 0 1-2-1.7L6 8z" />
                  </svg>
                </span>
                <span className={styles.bottomNavLabelRow}>
                  <span>{farmSection === 'breeder' ? `Breeder · ${effectiveBreederMode}` : 'Breeder'}</span>
                  {farmSection === 'breeder' && breederModes.length > 1 && (
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="18 15 12 9 6 15" />
                    </svg>
                  )}
                </span>
              </button>
            </div>

            <div className={styles.bottomNavCell}>
              {openMenuFor === 'groomer' && groomerModes.length > 1 && (
                <div className={`${styles.bottomNavPopover} ${styles.bottomNavPopoverRight}`} role="menu">
                  <span className={styles.bottomNavPopoverTitle}>Mode Groomer</span>
                  {groomerModes.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`${styles.bottomNavPopoverItem} ${
                        farmSubTab === m.id ? styles.bottomNavPopoverItemActive : ''
                      }`}
                      onClick={() => {
                        onChangeFarmSubTab?.(m.id);
                        setOpenMenuFor(null);
                      }}
                    >
                      <span>{m.label}</span>
                      {farmSubTab === m.id && (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  if (farmSection !== 'groomer') {
                    setOpenMenuFor(null);
                    onChangeFarmSection?.('groomer');
                  } else if (groomerModes.length > 1) {
                    setOpenMenuFor((prev) => (prev === 'groomer' ? null : 'groomer'));
                  }
                }}
                className={`${styles.bottomNavItem} ${
                  farmSection === 'groomer' ? styles.bottomNavItemActive : ''
                }`}
              >
                <span className={styles.bottomNavIconWrap}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="16" rx="2" />
                    <line x1="3" y1="12" x2="21" y2="12" />
                    <line x1="12" y1="4" x2="12" y2="20" />
                  </svg>
                </span>
                <span className={styles.bottomNavLabelRow}>
                  <span>{farmSection === 'groomer' ? `Groomer · ${effectiveGroomerMode}` : 'Groomer'}</span>
                  {farmSection === 'groomer' && groomerModes.length > 1 && (
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="18 15 12 9 6 15" />
                    </svg>
                  )}
                </span>
              </button>
            </div>
          </div>
        </nav>
      );
    }

    // Single-role in Farm: 2 buttons directly switch between the two sub-modes of that section
    const singleModes =
      farmSection === 'groomer' || !canViewBreederSection ? groomerModes : breederModes;
    if (singleModes.length >= 2) {
      return (
        <nav
          className={`${styles.bottomNavContainer} ${styles.bottomNavMobileOnly}`}
          aria-label="Navigasi sub-mode Kartu Stok Ikan"
        >
          <div className={`${styles.bottomNavDock} ${styles.bottomNavDock2}`}>
            {singleModes.slice(0, 2).map((m) => {
              const isActive = farmSubTab === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeFarmSubTab?.(m.id)}
                  className={`${styles.bottomNavItem} ${isActive ? styles.bottomNavItemActive : ''}`}
                >
                  <span className={styles.bottomNavLabel}>
                    {SUB_MODE_LABELS[m.id] || m.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      );
    }

    return null;
  }

  // 4. Di menu lain (Ringkasan Home, Grafik, Laporan, Packing, dll.) — mobile only quick actions
  return (
    <nav
      className={`${styles.bottomNavContainer} ${styles.bottomNavMobileOnly}`}
      aria-label="Navigasi cepat mobile"
    >
      <div
        className={`${styles.bottomNavDock} ${
          canViewBoard ? styles.bottomNavDock2 : styles.bottomNavDock1
        }`}
      >
        {canViewBoard && (
          <button
            type="button"
            onClick={onReturnToBoard}
            className={styles.bottomNavItem}
          >
            <span className={styles.bottomNavIconWrap}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <path d="M8 7v10" />
                <path d="M16 7v6" />
              </svg>
            </span>
            <span className={styles.bottomNavLabel}>Board Tugas</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSidebar}
          className={styles.bottomNavItem}
        >
          <span className={styles.bottomNavIconWrap}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </span>
          <span className={styles.bottomNavLabel}>Menu Modul</span>
        </button>
      </div>
    </nav>
  );
}
