'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import FarmFilterMenu from './FarmFilterMenu';
import FarmHierarchyFilter, { matchesFarmHierarchyFilter } from './FarmHierarchyFilter';
import styles from './farm.module.css';

export default function FarmPondsTab({
  ponds = [],
  liveSpecies = [],
  capabilities = {},
}) {
  const [filterMode, setFilterMode] = useState('ALL');
  const [speciesFilter, setSpeciesFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const canManage = Boolean(capabilities?.canManagePonds);

  const stats = useMemo(() => {
    const filled = ponds.filter(
      (p) => (p.activeBatchCount ?? (p.activeBatch ? 1 : 0)) > 0
    );
    const readyMove = filled.filter((p) => {
      if (p.isReadyToMoveRack !== undefined) return Boolean(p.isReadyToMoveRack);
      return (p.activeBatch?.age?.days || 0) >= (p.activeBatch?.targetMoveAgeDays || 45);
    }).length;
    const totalFish = filled.reduce(
      (sum, p) => sum + (p.totalCurrentQty ?? p.activeBatch?.currentQty ?? 0),
      0
    );
    return {
      totalPonds: ponds.length,
      filledCount: filled.length,
      readyMove,
      totalFish,
    };
  }, [ponds]);

  const filterOptions = useMemo(
    () => [
      { value: 'ALL', label: 'Semua Lubukan', count: ponds.length },
      {
        value: 'ACTIVE',
        label: 'Terisi Ikan',
        count: stats.filledCount,
      },
      {
        value: 'READY_FOR_RACK',
        label: 'Siap Pindah ke Rak',
        count: stats.readyMove,
      },
      {
        value: 'EMPTY',
        label: 'Lubuk Kosong',
        count: ponds.length - stats.filledCount,
      },
    ],
    [ponds.length, stats.filledCount, stats.readyMove]
  );

  const filteredPonds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ponds.filter((p) => {
      const batches =
        p.activeBatches?.length > 0
          ? p.activeBatches
          : p.activeBatch
          ? [p.activeBatch]
          : [];
      const hasActive = batches.length > 0;
      const isReady =
        Boolean(p.isReadyToMoveRack) ||
        batches.some((b) => (b.age?.days ?? b.computedAgeDays ?? 0) >= (b.targetMoveAgeDays || 45));
      if (filterMode === 'ACTIVE' && !hasActive) return false;
      if (filterMode === 'EMPTY' && hasActive) return false;
      if (filterMode === 'READY_FOR_RACK' && !isReady) return false;

      if (speciesFilter !== 'ALL' || categoryFilter !== 'ALL') {
        if (!hasActive) return false;
        const anyMatch = batches.some((b) =>
          matchesFarmHierarchyFilter(b, speciesFilter, categoryFilter, liveSpecies)
        );
        if (!anyMatch) return false;
      }

      if (!q) return true;
      return (
        String(p.code || '').toLowerCase().includes(q) ||
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.blockArea || '').toLowerCase().includes(q) ||
        String(p.strainSummary || '').toLowerCase().includes(q) ||
        batches.some(
          (b) =>
            String(b.strain || '').toLowerCase().includes(q) ||
            String(b.batchCode || '').toLowerCase().includes(q) ||
            String(b.speciesName || '').toLowerCase().includes(q) ||
            String(b.formType || '').toLowerCase().includes(q)
        )
      );
    });
  }, [ponds, filterMode, speciesFilter, categoryFilter, liveSpecies, search]);

  return (
    <>
      {/* KPI Row — Always at the very top */}
      <div className={styles.kpiRow}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total Kartu Lubuk</span>
          <span className={styles.kpiValue}>{stats.totalPonds}</span>
          <span className={styles.kpiSub}>Unit kolam pembesaran</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Lubuk Terisi</span>
          <span className={styles.kpiValue}>{stats.filledCount}</span>
          <span className={styles.kpiSub}>Sedang aktif berisi batch</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total Populasi Lubuk</span>
          <span className={styles.kpiValue}>{stats.totalFish.toLocaleString('id-ID')}</span>
          <span className={styles.kpiSub}>Estimasi ekor burayak/ikan</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Siap Pindah ke Rak</span>
          <span className={styles.kpiValue}>{stats.readyMove}</span>
          <span className={styles.kpiSub}>Mencapai target umur isolasi</span>
        </div>
      </div>

      {/* Compact Toolbar: Search + Icon Filter + Tambah */}
      <div className={styles.sectionToolbar}>
        <div className={styles.filterGroup}>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Cari kode lubuk, nama kolam, atau strain..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <FarmFilterMenu
            options={filterOptions}
            value={filterMode}
            onChange={setFilterMode}
            label="Filter Status Lubuk"
          />
        </div>

        {canManage && (
          <Link href="/tasks/farm/ponds/new" className={styles.btnPrimary}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Lubuk</span>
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

      {filteredPonds.length === 0 ? (
        <div className={styles.emptyStateContainer}>
          <h3 className={styles.emptyStateTitle}>Tidak Ada Kartu Lubukan Sesuai Filter</h3>
          <p className={styles.emptyStateDesc}>
            Buat kartu lubuk baru untuk kolam pembesaran, atau tuangkan burayak yang sudah menetas dari program ember.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Gojek Food-Menu-Style List */}
          <div className={styles.gojekList}>
            {filteredPonds.map((pond) => {
              const batches =
                pond.activeBatches?.length > 0
                  ? pond.activeBatches
                  : pond.activeBatch
                  ? [pond.activeBatch]
                  : [];
              const hasActive = batches.length > 0;
              const batch = batches[0] || null;
              const totalQty = pond.totalCurrentQty ?? batch?.currentQty ?? 0;
              const isReady =
                Boolean(pond.isReadyToMoveRack) ||
                batches.some((b) => (b.age?.days ?? b.computedAgeDays ?? 0) >= (b.targetMoveAgeDays || 45));
              const ageSummary =
                batches.length > 1
                  ? pond.minAgeDays === pond.maxAgeDays
                    ? `${pond.minAgeDays} hr`
                    : `${pond.minAgeDays}–${pond.maxAgeDays} hr`
                  : batch?.age?.label || batch?.computedAgeLabel || '-';

              return (
                <Link
                  key={pond.id}
                  href={`/tasks/farm/ponds/${pond.id}`}
                  className={styles.gojekRow}
                >
                  <div className={styles.gojekTilePond}>
                    <span className={styles.gojekTileCode}>{pond.code}</span>
                    <span className={styles.gojekTileSub}>
                      {pond.blockArea || 'Lubuk'}
                    </span>
                  </div>

                  <div className={styles.gojekBody}>
                    <h3 className={styles.gojekTitle}>
                      {hasActive
                        ? batches.length > 1
                          ? `${pond.strainSummary || batch.strain} (${batches.length} batch)`
                          : batch.strain
                        : pond.name}
                    </h3>
                    <p className={styles.gojekDesc}>
                      {hasActive
                        ? `${pond.name} • ${pond.speciesName || batch.speciesName}${
                            pond.capacity != null ? ` • Kap. ${totalQty}/${pond.capacity}` : ''
                          }`
                        : `Kosong${pond.capacity ? ` • Kapasitas ${pond.capacity} ekor` : ''}`}
                    </p>
                    <div className={styles.gojekBottomRow}>
                      <span className={styles.gojekMetric}>
                        {hasActive
                          ? `${totalQty.toLocaleString('id-ID')} ekor • ${ageSummary}`
                          : 'Siap diisi batch'}
                      </span>
                      {hasActive ? (
                        <span className={isReady ? styles.badgeSuccess : styles.badgeWarning}>
                          {isReady ? 'Siap Rak' : 'Pembesaran'}
                        </span>
                      ) : (
                        <span className={styles.badgeNeutral}>Kosong</span>
                      )}
                    </div>
                  </div>

                  <span className={styles.gojekChevron} aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </span>
                </Link>
              );
            })}
          </div>

          {/* Desktop Card Grid */}
          <div className={styles.cardsGrid}>
            {filteredPonds.map((pond) => {
              const batches =
                pond.activeBatches?.length > 0
                  ? pond.activeBatches
                  : pond.activeBatch
                  ? [pond.activeBatch]
                  : [];
              const hasActive = batches.length > 0;
              const batch = batches[0] || null;
              const totalQty = pond.totalCurrentQty ?? batch?.currentQty ?? 0;
              const totalDead = pond.totalDeadOrCulledQty ?? batch?.deadOrCulledQty ?? 0;
              const readyCount =
                pond.readyMoveCount ??
                batches.filter((b) => (b.age?.days ?? b.computedAgeDays ?? 0) >= (b.targetMoveAgeDays || 45)).length;
              const isReady = readyCount > 0;
              const ageSummary =
                batches.length > 1
                  ? pond.minAgeDays === pond.maxAgeDays
                    ? `${pond.minAgeDays} hr`
                    : `${pond.minAgeDays}-${pond.maxAgeDays} hr`
                  : batch?.age?.label || batch?.computedAgeLabel || '-';

              return (
                <article
                  key={pond.id}
                  className={`${styles.entityCard} ${
                    isReady ? styles.entityCardHighlight : ''
                  }`}
                >
                  <div className={styles.entityCardTop}>
                    <div>
                      <div className={styles.codeRow}>
                        <span className={styles.codeChip}>{pond.code}</span>
                        {pond.blockArea && (
                          <span className={styles.codeChip}>{pond.blockArea}</span>
                        )}
                        {batches.length > 1 && (
                          <span className={styles.codeChipAccent}>
                            {batches.length} Batch
                          </span>
                        )}
                        {pond.hasMixedStrains && (
                          <span className={styles.codeChipMuted}>Campur Strain</span>
                        )}
                      </div>
                      <h3 className={styles.entityTitle}>{pond.name}</h3>
                      <p className={styles.entitySub}>
                        {hasActive
                          ? `${pond.speciesName || batch.speciesName} • ${pond.strainSummary || batch.strain}`
                          : pond.capacity
                          ? `Kapasitas ${pond.capacity} ekor • Kosong`
                          : 'Lubuk kosong siap pakai'}
                      </p>
                    </div>
                    {hasActive ? (
                      <span className={isReady ? styles.badgeSuccess : styles.badgeWarning}>
                        {isReady
                          ? batches.length > 1
                            ? `Siap Rak (${readyCount})`
                            : 'Siap Pindah Rak'
                          : 'Masa Pembesaran'}
                      </span>
                    ) : (
                      <span className={styles.badgeNeutral}>Kosong</span>
                    )}
                  </div>

                  {pond.capacity != null && (
                    <div className={styles.capacityMeterWrap}>
                      <div className={styles.capacityMeterRow}>
                        <span className={styles.capacityMeterLabel}>Okupansi Lubuk</span>
                        <span className={styles.capacityMeterVal}>
                          {totalQty.toLocaleString('id-ID')} / {pond.capacity.toLocaleString('id-ID')} ekor
                        </span>
                      </div>
                      <progress
                        className={styles.capacityProgress}
                        value={Math.min(totalQty, pond.capacity)}
                        max={pond.capacity}
                      />
                    </div>
                  )}

                  {hasActive ? (
                    <>
                      <div className={styles.popStatsRow}>
                        <div className={styles.popCell}>
                          <span className={styles.popNum}>{totalQty.toLocaleString('id-ID')}</span>
                          <span className={styles.popLbl}>Aktif</span>
                        </div>
                        <div className={styles.popCell}>
                          <span className={styles.popNum}>{totalDead.toLocaleString('id-ID')}</span>
                          <span className={styles.popLbl}>Mati/Afkir</span>
                        </div>
                        <div className={styles.popCell}>
                          <span className={styles.popNum}>{ageSummary}</span>
                          <span className={styles.popLbl}>Umur</span>
                        </div>
                      </div>

                      {batches.length > 1 ? (
                        <div className={styles.miniBatchList}>
                          {batches.slice(0, 3).map((b) => (
                            <div key={b.id} className={styles.miniBatchRow}>
                              <span className={styles.miniBatchStrain}>
                                {b.batchCode} · {b.strain}
                              </span>
                              <span className={styles.miniBatchMeta}>
                                {b.currentQty} ekor · {b.age?.label || b.computedAgeLabel || '-'}
                              </span>
                            </div>
                          ))}
                          {batches.length > 3 && (
                            <div className={styles.miniBatchMore}>
                              +{batches.length - 3} batch lain di lubuk ini
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className={styles.metaGrid2}>
                          <div className={styles.metaBox}>
                            <span className={styles.metaLabel}>Tahap Pakan</span>
                            <span className={styles.metaVal}>{batch.feedStage || '-'}</span>
                          </div>
                          <div className={styles.metaBox}>
                            <span className={styles.metaLabel}>Target Pindah Rak</span>
                            <span className={styles.metaVal}>Hari ke-{batch.targetMoveAgeDays}</span>
                          </div>
                        </div>
                      )}
                    </>
                  ) : null}

                  <div className={styles.cardActionsFooter}>
                    <Link href={`/tasks/farm/ponds/${pond.id}`} className={styles.btnSecondary}>
                      {hasActive ? 'Kelola Batch & Pindah Rak' : 'Detail / Isi Batch'}
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
