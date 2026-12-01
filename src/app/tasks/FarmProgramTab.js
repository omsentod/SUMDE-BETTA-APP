'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  ACTIVE_BREEDING_STATUSES,
  ARCHIVE_BREEDING_STATUSES,
  BREEDING_STATUS_LABELS,
} from '@/lib/farmInventory';
import FarmFilterMenu from './FarmFilterMenu';
import FarmHierarchyFilter, { matchesFarmHierarchyFilter } from './FarmHierarchyFilter';
import styles from './farm.module.css';

function formatShortDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

function getStatusBadgeClass(status) {
  switch (status) {
    case 'POURED_TO_POND':
      return styles.badgeSuccess;
    case 'HATCHED':
      return styles.badgeInfo;
    case 'EGGS_LAID':
      return styles.badgeWarning;
    case 'FAILED':
      return styles.badgeDanger;
    default:
      return styles.badgeNeutral;
  }
}

export default function FarmProgramTab({
  programs = [],
  liveSpecies = [],
  capabilities = {},
}) {
  const [statusFilter, setStatusFilter] = useState('ACTIVE');
  const [speciesFilter, setSpeciesFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const canManage = Boolean(capabilities?.canManageProgram);

  const stats = useMemo(() => {
    const activeTotal = programs.filter((p) => ACTIVE_BREEDING_STATUSES.includes(p.status)).length;
    const activePairing = programs.filter(
      (p) => p.status === 'PAIRING' || p.status === 'EGGS_LAID'
    ).length;
    const hatchedReady = programs.filter((p) => p.status === 'HATCHED').length;
    const poured = programs.filter((p) => p.status === 'POURED_TO_POND').length;
    const failed = programs.filter((p) => p.status === 'FAILED').length;
    return {
      total: programs.length,
      activeTotal,
      activePairing,
      hatchedReady,
      poured,
      failed,
      archivedTotal: poured + failed,
    };
  }, [programs]);

  const filterOptions = useMemo(
    () => [
      { value: 'ACTIVE', label: 'Ember Aktif', count: stats.activeTotal },
      {
        value: 'PAIRING',
        label: 'Pairing di Ember',
        count: programs.filter((p) => p.status === 'PAIRING').length,
      },
      {
        value: 'EGGS_LAID',
        label: 'Sudah Bertelur',
        count: programs.filter((p) => p.status === 'EGGS_LAID').length,
      },
      {
        value: 'HATCHED',
        label: 'Menetas (Siap Tuang)',
        count: stats.hatchedReady,
      },
      { value: 'ARCHIVE', label: 'Arsip Selesai & Gagal', count: stats.archivedTotal },
      {
        value: 'POURED_TO_POND',
        label: 'Sudah Dituang ke Lubuk',
        count: stats.poured,
      },
      {
        value: 'FAILED',
        label: 'Gagal Pijah',
        count: stats.failed,
      },
      { value: 'ALL', label: 'Semua Riwayat', count: programs.length },
    ],
    [programs, stats]
  );

  const filteredPrograms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return programs.filter((p) => {
      if (statusFilter === 'ACTIVE' && !ACTIVE_BREEDING_STATUSES.includes(p.status)) {
        return false;
      }
      if (statusFilter === 'ARCHIVE' && !ARCHIVE_BREEDING_STATUSES.includes(p.status)) {
        return false;
      }
      if (
        statusFilter !== 'ALL' &&
        statusFilter !== 'ACTIVE' &&
        statusFilter !== 'ARCHIVE' &&
        p.status !== statusFilter
      ) {
        return false;
      }
      if (!matchesFarmHierarchyFilter(p, speciesFilter, categoryFilter, liveSpecies)) return false;
      if (!q) return true;
      return (
        String(p.containerCode || '').toLowerCase().includes(q) ||
        String(p.batchCode || '').toLowerCase().includes(q) ||
        String(p.strain || '').toLowerCase().includes(q) ||
        String(p.sireInfo || '').toLowerCase().includes(q) ||
        String(p.damInfo || '').toLowerCase().includes(q) ||
        String(p.speciesName || '').toLowerCase().includes(q) ||
        String(p.formType || '').toLowerCase().includes(q)
      );
    });
  }, [programs, statusFilter, speciesFilter, categoryFilter, liveSpecies, search]);

  return (
    <>
      {/* KPI Row — Always at the very top */}
      <div className={styles.kpiRow}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Ember Breeding Aktif</span>
          <span className={styles.kpiValue}>{stats.activeTotal}</span>
          <span className={styles.kpiSub}>Sedang berjalan di media ember</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Pairing / Bertelur</span>
          <span className={styles.kpiValue}>{stats.activePairing}</span>
          <span className={styles.kpiSub}>Menunggu menetas</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Siap Tuang ke Lubuk</span>
          <span className={styles.kpiValue}>{stats.hatchedReady}</span>
          <span className={styles.kpiSub}>Menunggu pindah kolam</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Arsip Riwayat</span>
          <span className={styles.kpiValue}>{stats.archivedTotal}</span>
          <span className={styles.kpiSub}>
            Dituang {stats.poured} · Gagal {stats.failed}
          </span>
        </div>
      </div>

      {/* Compact Toolbar: Search + Icon Filter + Tambah */}
      <div className={styles.sectionToolbar}>
        <div className={styles.filterGroup}>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Cari kode ember, strain, atau indukan..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <FarmFilterMenu
            options={filterOptions}
            value={statusFilter}
            onChange={setStatusFilter}
            label="Filter Status Ember"
          />
        </div>

        {canManage && (
          <Link href="/tasks/farm/breeding/new" className={styles.btnPrimary}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Ember</span>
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

      {filteredPrograms.length === 0 ? (
        <div className={styles.emptyStateContainer}>
          <h3 className={styles.emptyStateTitle}>
            {statusFilter === 'ACTIVE'
              ? 'Belum Ada Ember Breeding Aktif'
              : statusFilter === 'ARCHIVE'
              ? 'Belum Ada Arsip Riwayat Ember'
              : statusFilter === 'ALL'
              ? 'Belum Ada Program Breeding Ember'
              : `Tidak Ada Ember Berstatus "${BREEDING_STATUS_LABELS[statusFilter] || statusFilter}"`}
          </h3>
          <p className={styles.emptyStateDesc}>
            {statusFilter === 'ACTIVE'
              ? 'Buat program breeding baru, atau buka filter Arsip Selesai & Gagal untuk melihat riwayat pijahan terdahulu.'
              : 'Catat pasangan indukan di media ember untuk memantau tanggal pairing, estimasi menetas, dan transfer ke lubukan.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Gojek Food-Menu-Style List */}
          <div className={styles.gojekList}>
            {filteredPrograms.map((p) => (
              <Link
                key={p.id}
                href={`/tasks/farm/breeding/${p.id}`}
                className={styles.gojekRow}
              >
                <div className={styles.gojekTile}>
                  <span className={styles.gojekTileCode}>{p.containerCode}</span>
                  <span className={styles.gojekTileSub}>Ember</span>
                </div>

                <div className={styles.gojekBody}>
                  <h3 className={styles.gojekTitle}>{p.strain}</h3>
                  <p className={styles.gojekDesc}>
                    {p.batchCode} • {p.speciesName} • {p.sireInfo} × {p.damInfo}
                  </p>
                  <div className={styles.gojekBottomRow}>
                    <span className={styles.gojekMetric}>
                      Est. {formatShortDate(p.expectedHatchDate)}
                    </span>
                    <span className={getStatusBadgeClass(p.status)}>
                      {BREEDING_STATUS_LABELS[p.status] || p.status}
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
            {filteredPrograms.map((p) => (
              <article
                key={p.id}
                className={`${styles.entityCard} ${
                  p.status === 'HATCHED' ? styles.entityCardHighlight : ''
                }`}
              >
                <div className={styles.entityCardTop}>
                  <div>
                    <div className={styles.codeRow}>
                      <span className={styles.codeChip}>{p.containerCode}</span>
                      <span className={styles.codeChip}>{p.batchCode}</span>
                    </div>
                    <h3 className={styles.entityTitle}>{p.strain}</h3>
                    <p className={styles.entitySub}>
                      {p.speciesName} • {p.formType}
                    </p>
                  </div>
                  <span className={getStatusBadgeClass(p.status)}>
                    {BREEDING_STATUS_LABELS[p.status] || p.status}
                  </span>
                </div>

                <div className={styles.metaGrid2}>
                  <div className={styles.metaBox}>
                    <span className={styles.metaLabel}>Indukan Jantan (Sire)</span>
                    <span className={styles.metaVal}>{p.sireInfo}</span>
                  </div>
                  <div className={styles.metaBox}>
                    <span className={styles.metaLabel}>Indukan Betina (Dam)</span>
                    <span className={styles.metaVal}>{p.damInfo}</span>
                  </div>
                  <div className={styles.metaBox}>
                    <span className={styles.metaLabel}>Tanggal Pairing</span>
                    <span className={styles.metaVal}>{formatShortDate(p.pairingDate)}</span>
                  </div>
                  <div className={styles.metaBox}>
                    <span className={styles.metaLabel}>Est. Menetas</span>
                    <span className={styles.metaVal}>{formatShortDate(p.expectedHatchDate)}</span>
                  </div>
                </div>

                <div className={styles.cardActionsFooter}>
                  <Link href={`/tasks/farm/breeding/${p.id}`} className={styles.btnSecondary}>
                    {ARCHIVE_BREEDING_STATUSES.includes(p.status)
                      ? 'Lihat Arsip Detail'
                      : 'Kelola / Tuang ke Lubuk'}
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
}
