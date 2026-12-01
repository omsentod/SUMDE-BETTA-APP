'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { RACK_QC_STATUS_LABELS } from '@/lib/farmInventory';
import FarmFilterMenu from './FarmFilterMenu';
import FarmHierarchyFilter, { matchesFarmHierarchyFilter } from './FarmHierarchyFilter';
import styles from './farm.module.css';

function getQcBadgeClass(qcStatus) {
  switch (qcStatus) {
    case 'READY_FOR_SALE':
      return styles.badgeSuccess;
    case 'QUARANTINE':
      return styles.badgeDanger;
    case 'EMPTY':
      return styles.badgeNeutral;
    default:
      return styles.badgeWarning;
  }
}

export default function FarmRacksTab({
  racks = [],
  liveSpecies = [],
  capabilities = {},
}) {
  const [qcFilter, setQcFilter] = useState('ALL');
  const [speciesFilter, setSpeciesFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const canManageRacks = Boolean(capabilities?.canManageRacks);
  const canInject = Boolean(capabilities?.canInjectCatalog);

  const stats = useMemo(() => {
    const activeRacks = racks.filter((r) => r.currentQty > 0);
    const totalCurrent = activeRacks.reduce((s, r) => s + (r.currentQty || 0), 0);
    const readySaleQty = racks
      .filter((r) => r.qcStatus === 'READY_FOR_SALE')
      .reduce((s, r) => s + (r.currentQty || 0), 0);
    const totalInjected = racks.reduce((s, r) => s + (r.injectedQty || 0), 0);
    return {
      totalBlocks: activeRacks.length,
      totalCurrent,
      readySaleQty,
      totalInjected,
    };
  }, [racks]);

  const filterOptions = useMemo(
    () => [
      { value: 'ALL', label: 'Semua Status QC', count: racks.length },
      {
        value: 'GROOMING_MUTATION',
        label: 'Proses Mutasi',
        count: racks.filter((r) => r.qcStatus === 'GROOMING_MUTATION').length,
      },
      {
        value: 'READY_FOR_SALE',
        label: 'Siap Jual',
        count: racks.filter((r) => r.qcStatus === 'READY_FOR_SALE').length,
      },
      {
        value: 'QUARANTINE',
        label: 'Karantina',
        count: racks.filter((r) => r.qcStatus === 'QUARANTINE').length,
      },
      {
        value: 'EMPTY',
        label: 'Habis / Kosong',
        count: racks.filter((r) => r.qcStatus === 'EMPTY').length,
      },
    ],
    [racks]
  );

  const filteredRacks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return racks.filter((r) => {
      if (qcFilter !== 'ALL' && r.qcStatus !== qcFilter) return false;
      if (!matchesFarmHierarchyFilter(r, speciesFilter, categoryFilter, liveSpecies)) return false;
      if (!q) return true;
      return (
        String(r.rackCode || '').toLowerCase().includes(q) ||
        String(r.strain || '').toLowerCase().includes(q) ||
        String(r.speciesName || '').toLowerCase().includes(q) ||
        String(r.formType || '').toLowerCase().includes(q) ||
        String(r.grade || '').toLowerCase().includes(q) ||
        String(r.sourcePondCode || '').toLowerCase().includes(q)
      );
    });
  }, [racks, qcFilter, speciesFilter, categoryFilter, liveSpecies, search]);

  return (
    <>
      {/* KPI Row — Always at the very top */}
      <div className={styles.kpiRow}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Blok Rak Aktif</span>
          <span className={styles.kpiValue}>{stats.totalBlocks}</span>
          <span className={styles.kpiSub}>Blok berisi ikan</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total di Rak Isolasi</span>
          <span className={styles.kpiValue}>{stats.totalCurrent}</span>
          <span className={styles.kpiSub}>Dalam toples / botol</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Siap Jual (QC Lulus)</span>
          <span className={styles.kpiValue}>{stats.readySaleQty}</span>
          <span className={styles.kpiSub}>Siap disuntik ke katalog</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Sudah Disuntik</span>
          <span className={styles.kpiValue}>{stats.totalInjected}</span>
          <span className={styles.kpiSub}>Masuk stok produk online</span>
        </div>
      </div>

      {/* Compact Toolbar: Search + Icon Filter + Tambah */}
      <div className={styles.sectionToolbar}>
        <div className={styles.filterGroup}>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Cari kode rak A001, strain, form, atau asal..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <FarmFilterMenu
            options={filterOptions}
            value={qcFilter}
            onChange={setQcFilter}
            label="Filter Status QC Rak"
          />
        </div>

        {canManageRacks && (
          <Link href="/tasks/farm/racks/new" className={styles.btnPrimary}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Rak</span>
          </Link>
        )}
      </div>

      <FarmHierarchyFilter
        liveSpecies={liveSpecies}
        selectedSpeciesId={speciesFilter}
        onSpeciesChange={setSpeciesFilter}
        selectedCategoryId={categoryFilter}
        onCategoryChange={setCategoryFilter}
      />

      {filteredRacks.length === 0 ? (
        <div className={styles.emptyStateContainer}>
          <h3 className={styles.emptyStateTitle}>Tidak Ada Grup Blok Rak</h3>
          <p className={styles.emptyStateDesc}>
            Pindahkan ikan dari Kolam &amp; Lubukan atau tambahkan blok rak baru untuk mencatat masa isolasi dan mutasi warna.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Gojek Food-Menu-Style List */}
          <div className={styles.gojekList}>
            {filteredRacks.map((r) => (
              <Link
                key={r.id}
                href={`/tasks/farm/racks/${r.id}`}
                className={styles.gojekRow}
              >
                <div className={styles.gojekTileRack}>
                  <span className={styles.gojekTileCode}>{r.rackCode}</span>
                  <span className={styles.gojekTileSub}>Uk. {r.variantLabel}</span>
                </div>

                <div className={styles.gojekBody}>
                  <h3 className={styles.gojekTitle}>{r.strain}</h3>
                  <p className={styles.gojekDesc}>
                    {r.grade} • {r.formType} • Umur {r.age?.label || '-'}
                  </p>
                  <div className={styles.gojekBottomRow}>
                    <span className={styles.gojekMetric}>
                      {r.currentQty} ekor
                    </span>
                    <span className={getQcBadgeClass(r.qcStatus)}>
                      {RACK_QC_STATUS_LABELS[r.qcStatus] || r.qcStatus}
                    </span>
                  </div>
                </div>

                <span className={styles.gojekChevron} aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </span>
              </Link>
            ))}
          </div>

          {/* Desktop Card Grid */}
          <div className={styles.cardsGrid}>
            {filteredRacks.map((r) => (
              <article
                key={r.id}
                className={`${styles.entityCard} ${
                  r.qcStatus === 'READY_FOR_SALE' ? styles.entityCardHighlight : ''
                }`}
              >
                <div className={styles.entityCardTop}>
                  <div>
                    <div className={styles.codeRow}>
                      <span className={`${styles.codeChip} ${styles.codeChipRack}`}>
                        {r.rackCode}
                      </span>
                      <span className={styles.codeChip}>{r.grade}</span>
                      <span className={styles.codeChip}>Uk. {r.variantLabel}</span>
                    </div>
                    <h3 className={styles.entityTitle}>{r.strain}</h3>
                    <p className={styles.entitySub}>
                      {r.speciesName} • {r.formType}
                    </p>
                  </div>
                  <span className={getQcBadgeClass(r.qcStatus)}>
                    {RACK_QC_STATUS_LABELS[r.qcStatus] || r.qcStatus}
                  </span>
                </div>

                <div className={styles.popStatsRow}>
                  <div className={styles.popCell}>
                    <span className={styles.popNum}>{r.currentQty}</span>
                    <span className={styles.popLbl}>Di Rak</span>
                  </div>
                  <div className={styles.popCell}>
                    <span className={styles.popNum}>{r.injectedQty || 0}</span>
                    <span className={styles.popLbl}>Disuntik</span>
                  </div>
                  <div className={styles.popCell}>
                    <span className={styles.popNum}>{r.age?.label || '-'}</span>
                    <span className={styles.popLbl}>Umur</span>
                  </div>
                </div>

                <div className={styles.cardActionsFooter}>
                  <Link href={`/tasks/farm/racks/${r.id}`} className={styles.btnSecondary}>
                    Detail &amp; QC
                  </Link>
                  {canInject && r.qcStatus === 'READY_FOR_SALE' && r.currentQty > 0 && (
                    <Link
                      href={`/tasks/farm/inject?rackId=${r.id}&from=racks`}
                      className={styles.btnSuccess}
                    >
                      Suntik Katalog
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
}
