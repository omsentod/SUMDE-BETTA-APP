'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import FarmProgramTab from './FarmProgramTab';
import FarmPondsTab from './FarmPondsTab';
import FarmRacksTab from './FarmRacksTab';
import FarmCatalogTab from './FarmCatalogTab';
import useTasksRealtime from './useTasksRealtime';
import styles from './farm.module.css';

export default function BreedingModule({
  currentUserId,
  activeSection = 'breeder', // 'breeder' | 'groomer'
  activeSubTab: controlledSubTab = '',
  onChangeSubTab,
  canViewProgram: initialCanViewProgram = false,
  canViewPonds: initialCanViewPonds = false,
  canViewRacks: initialCanViewRacks = false,
  canManageProgram: initialCanManageProgram = false,
  canManagePonds: initialCanManagePonds = false,
  canManageRacks: initialCanManageRacks = false,
  canInjectCatalog: initialCanInjectCatalog = false,
  onSessionExpired,
}) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [overview, setOverview] = useState(() => ({
    capabilities: {
      canViewProgram: initialCanViewProgram,
      canManageProgram: initialCanManageProgram,
      canViewPonds: initialCanViewPonds,
      canManagePonds: initialCanManagePonds,
      canViewRacks: initialCanViewRacks,
      canManageRacks: initialCanManageRacks,
      canInjectCatalog: initialCanInjectCatalog,
    },
    liveSpecies: [],
    breedingPrograms: [],
    ponds: [],
    racks: [],
    catalogProducts: [],
  }));

  const caps = overview.capabilities;

  const visibleTabs = useMemo(() => {
    const list = [];
    if (activeSection === 'breeder') {
      if (caps.canViewProgram) {
        const hatchedCount = overview.breedingPrograms.filter((p) => p.status === 'HATCHED').length;
        const activePairing = overview.breedingPrograms.filter((p) =>
          ['PAIRING', 'EGGS_LAID'].includes(p.status)
        ).length;
        list.push({
          id: 'program',
          label: 'Program Breeding (Ember)',
          shortLabel: 'Breeding Ember',
          badge: hatchedCount > 0 ? hatchedCount : activePairing,
          accent: hatchedCount > 0,
        });
      }
      if (caps.canViewPonds) {
        const readyMove = overview.ponds.filter((p) => p.isReadyToMoveRack).length;
        const filled = overview.ponds.filter((p) => p.hasActiveBatch || (p.activeBatchCount || 0) > 0).length;
        list.push({
          id: 'ponds',
          label: 'Kolam & Lubukan',
          shortLabel: 'Kolam & Lubuk',
          badge: readyMove > 0 ? readyMove : filled,
          accent: readyMove > 0,
        });
      }
      return list;
    }

    if (caps.canViewRacks) {
      const readySale = overview.racks.filter(
        (r) => r.qcStatus === 'READY_FOR_SALE' && r.currentQty > 0
      ).length;
      const activeRacks = overview.racks.filter((r) => r.currentQty > 0).length;
      list.push({
        id: 'racks',
        label: 'Rak Ikan Isolasi',
        shortLabel: 'Rak Ikan',
        badge: readySale > 0 ? readySale : activeRacks,
        accent: readySale > 0,
      });
      list.push({
        id: 'catalog',
        label: 'Katalog & Asal Stok',
        shortLabel: 'Katalog Stok',
        badge: overview.catalogProducts.length,
        accent: false,
      });
    }
    return list;
  }, [
    activeSection,
    caps.canViewProgram,
    caps.canViewPonds,
    caps.canViewRacks,
    overview.breedingPrograms,
    overview.ponds,
    overview.racks,
    overview.catalogProducts.length,
  ]);

  const [localBreederTab, setLocalBreederTab] = useState(() =>
    initialCanViewProgram ? 'program' : 'ponds'
  );
  const [localGroomerTab, setLocalGroomerTab] = useState('racks');

  const activeTab = useMemo(() => {
    if (controlledSubTab && visibleTabs.some((t) => t.id === controlledSubTab)) {
      return controlledSubTab;
    }
    const candidate = activeSection === 'groomer' ? localGroomerTab : localBreederTab;
    if (visibleTabs.some((t) => t.id === candidate)) return candidate;
    return visibleTabs[0]?.id || (activeSection === 'groomer' ? 'racks' : 'program');
  }, [controlledSubTab, activeSection, localBreederTab, localGroomerTab, visibleTabs]);

  const handleSelectSubTab = (tabId) => {
    if (activeSection === 'groomer') {
      setLocalGroomerTab(tabId);
    } else {
      setLocalBreederTab(tabId);
    }
    onChangeSubTab?.(tabId);
  };

  const fetchOverview = useCallback(async () => {
    setLoadError('');
    try {
      const res = await fetch('/api/farm/overview', { cache: 'no-store' });
      if (res.status === 401) {
        onSessionExpired?.();
        return;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setLoadError(err.error || 'Gagal memuat data Farm & Kartu Stok Ikan.');
        return;
      }
      const data = await res.json();
      setOverview(data);
    } catch {
      setLoadError('Tidak dapat terhubung ke server.');
    } finally {
      setLoading(false);
    }
  }, [onSessionExpired]);

  useEffect(() => {
    let cancelled = false;
    async function loadInitialOverview() {
      try {
        const res = await fetch('/api/farm/overview', { cache: 'no-store' });
        if (cancelled) return;
        if (res.status === 401) {
          onSessionExpired?.();
          return;
        }
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          setLoadError(err.error || 'Gagal memuat data Farm & Kartu Stok Ikan.');
          return;
        }
        const data = await res.json();
        if (!cancelled) {
          setOverview(data);
        }
      } catch {
        if (!cancelled) setLoadError('Tidak dapat terhubung ke server.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadInitialOverview();
    return () => {
      cancelled = true;
    };
  }, [onSessionExpired]);

  useTasksRealtime({
    userId: currentUserId,
    enabled: Boolean(currentUserId),
    onSync: (payload) => {
      if (payload?.domain === 'farm' || payload?.domain === 'tasks') {
        fetchOverview();
      }
    },
  });

  const sectionLabel =
    activeSection === 'groomer' ? 'Groomer — Rak & Katalog' : 'Breeder — Ember & Lubukan';

  return (
    <div className={styles.farmContainer}>
      {loadError && <div className={styles.errorBox}>{loadError}</div>}

      {visibleTabs.length > 1 && (
        <div className={styles.farmTabBar} role="tablist" aria-label="Tab Modul Farm">
          {visibleTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`${styles.farmTabBtn} ${isActive ? styles.farmTabBtnActive : ''}`}
                onClick={() => handleSelectSubTab(tab.id)}
              >
                <span className={styles.tabLabelDesktop}>{tab.label}</span>
                <span className={styles.tabLabelMobile}>{tab.shortLabel}</span>
                {tab.badge > 0 && (
                  <span
                    className={`${styles.farmTabBadge} ${
                      tab.accent ? styles.farmTabBadgeAccent : ''
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <div className={styles.emptyStateContainer}>
          <h4 className={styles.emptyStateTitle}>Memuat data {sectionLabel}...</h4>
          <p className={styles.emptyStateDesc}>Menghubungkan data operasional secara real-time.</p>
        </div>
      ) : activeSection === 'breeder' && activeTab === 'program' && caps.canViewProgram ? (
        <FarmProgramTab
          programs={overview.breedingPrograms}
          liveSpecies={overview.liveSpecies}
          capabilities={caps}
        />
      ) : activeSection === 'breeder' && activeTab === 'ponds' && caps.canViewPonds ? (
        <FarmPondsTab
          ponds={overview.ponds}
          liveSpecies={overview.liveSpecies}
          capabilities={caps}
        />
      ) : activeSection === 'groomer' && activeTab === 'racks' && caps.canViewRacks ? (
        <FarmRacksTab
          racks={overview.racks}
          liveSpecies={overview.liveSpecies}
          capabilities={caps}
        />
      ) : activeSection === 'groomer' && activeTab === 'catalog' && caps.canViewRacks ? (
        <FarmCatalogTab
          racks={overview.racks}
          catalogProducts={overview.catalogProducts}
          liveSpecies={overview.liveSpecies}
          capabilities={caps}
        />
      ) : (
        <div className={styles.emptyStateContainer}>
          <h4 className={styles.emptyStateTitle}>Akses modul belum aktif</h4>
          <p className={styles.emptyStateDesc}>
            Hubungi Administrator untuk mengaktifkan izin Breeder atau Groomer pada Role Anda.
          </p>
        </div>
      )}
    </div>
  );
}
