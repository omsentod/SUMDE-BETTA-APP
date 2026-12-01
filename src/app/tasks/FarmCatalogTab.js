'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import FarmFilterMenu from './FarmFilterMenu';
import FarmHierarchyFilter, { matchesFarmHierarchyFilter } from './FarmHierarchyFilter';
import styles from './farm.module.css';

function formatIDR(amount) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(amount || 0);
}

export default function FarmCatalogTab({
  racks = [],
  catalogProducts = [],
  liveSpecies = [],
  capabilities = {},
}) {
  const [filterMode, setFilterMode] = useState('ALL');
  const [speciesFilter, setSpeciesFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const canInject = Boolean(capabilities?.canInjectCatalog);

  const stats = useMemo(() => {
    const readyRacksCount = racks.filter(
      (r) => r.qcStatus === 'READY_FOR_SALE' && r.currentQty > 0
    ).length;
    const totalCatalogStock = catalogProducts.reduce((sum, p) => sum + (p.quantity || 0), 0);
    const totalOrigins = catalogProducts.reduce(
      (sum, p) => sum + (Array.isArray(p.stockInjections) ? p.stockInjections.length : 0),
      0
    );
    return {
      totalProducts: catalogProducts.length,
      totalCatalogStock,
      readyRacksCount,
      totalOrigins,
    };
  }, [catalogProducts, racks]);

  const filterOptions = useMemo(
    () => [
      { value: 'ALL', label: 'Semua Produk', count: catalogProducts.length },
      {
        value: 'IN_STOCK',
        label: 'Stok Tersedia',
        count: catalogProducts.filter((p) => (p.quantity || 0) > 0).length,
      },
      {
        value: 'OUT_OF_STOCK',
        label: 'Stok Habis',
        count: catalogProducts.filter((p) => (p.quantity || 0) === 0).length,
      },
      {
        value: 'WITH_ORIGIN',
        label: 'Punya Riwayat Suntik',
        count: catalogProducts.filter(
          (p) => Array.isArray(p.stockInjections) && p.stockInjections.length > 0
        ).length,
      },
    ],
    [catalogProducts]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalogProducts.filter((p) => {
      if (filterMode === 'IN_STOCK' && (p.quantity || 0) === 0) return false;
      if (filterMode === 'OUT_OF_STOCK' && (p.quantity || 0) > 0) return false;
      if (
        filterMode === 'WITH_ORIGIN' &&
        (!Array.isArray(p.stockInjections) || p.stockInjections.length === 0)
      ) {
        return false;
      }
      if (!matchesFarmHierarchyFilter(p, speciesFilter, categoryFilter, liveSpecies)) return false;
      if (!q) return true;
      return (
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.coloration || '').toLowerCase().includes(q) ||
        String(p.form || '').toLowerCase().includes(q) ||
        String(p.productCategoryName || '').toLowerCase().includes(q) ||
        String(p.subCategoryName || '').toLowerCase().includes(q)
      );
    });
  }, [catalogProducts, filterMode, speciesFilter, categoryFilter, liveSpecies, search]);

  return (
    <>
      {/* KPI Row — Always at the very top */}
      <div className={styles.kpiRow}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Produk Ikan Katalog</span>
          <span className={styles.kpiValue}>{stats.totalProducts}</span>
          <span className={styles.kpiSub}>Listing ikan hias terdaftar</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total Stok Etalase</span>
          <span className={styles.kpiValue}>{stats.totalCatalogStock}</span>
          <span className={styles.kpiSub}>Siap dipesan pelanggan</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Blok Rak Siap Jual</span>
          <span className={styles.kpiValue}>{stats.readyRacksCount}</span>
          <span className={styles.kpiSub}>Siap disuntik ke katalog</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Riwayat Asal Stok</span>
          <span className={styles.kpiValue}>{stats.totalOrigins}</span>
          <span className={styles.kpiSub}>Transfer dari rak tercatat</span>
        </div>
      </div>

      {/* Compact Toolbar: Search + Icon Filter + Suntik */}
      <div className={styles.sectionToolbar}>
        <div className={styles.filterGroup}>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Cari nama produk, varian, atau strain..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <FarmFilterMenu
            options={filterOptions}
            value={filterMode}
            onChange={setFilterMode}
            label="Filter Katalog Produk"
          />
        </div>

        {canInject && (
          <Link href="/tasks/farm/inject?from=catalog" className={styles.btnPrimary}>
            Suntik Stok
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

      {filteredProducts.length === 0 ? (
        <div className={styles.emptyStateContainer}>
          <h3 className={styles.emptyStateTitle}>Tidak Ada Produk Katalog Sesuai Filter</h3>
          <p className={styles.emptyStateDesc}>
            Tambahkan produk ikan terlebih dahulu di sistem katalog agar dapat disuntik stoknya dari blok rak.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Gojek Food-Menu-Style List */}
          <div className={styles.gojekList}>
            {filteredProducts.map((prod) => {
              const originsCount = Array.isArray(prod.stockInjections)
                ? prod.stockInjections.length
                : 0;
              return (
                <Link
                  key={prod.id}
                  href={`/tasks/farm/catalog/${prod.id}`}
                  className={styles.gojekRow}
                >
                  {prod.image ? (
                    <Image
                      src={prod.image}
                      alt={prod.name}
                      width={60}
                      height={60}
                      unoptimized
                      className={styles.gojekTileThumb}
                    />
                  ) : (
                    <div className={styles.gojekTileRack}>
                      <span className={styles.gojekTileCode}>{prod.quantity}</span>
                      <span className={styles.gojekTileSub}>Stok</span>
                    </div>
                  )}

                  <div className={styles.gojekBody}>
                    <h3 className={styles.gojekTitle}>{prod.name}</h3>
                    <p className={styles.gojekDesc}>
                      {prod.subCategoryName || 'Ikan Hias'} • Umur {prod.age || '-'}
                      {originsCount > 0 ? ` • ${originsCount} riwayat asal` : ''}
                    </p>
                    <div className={styles.gojekBottomRow}>
                      <span className={styles.gojekMetric}>{formatIDR(prod.price)}</span>
                      <span
                        className={
                          prod.quantity > 0 ? styles.badgeSuccess : styles.badgeWarning
                        }
                      >
                        Stok: {prod.quantity}
                      </span>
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

          {/* Desktop Catalog Table */}
          <div className={`${styles.catalogTableWrap} ${styles.catalogTableDesktop}`}>
            <table className={styles.catalogTable}>
              <thead>
                <tr>
                  <th>Produk Katalog</th>
                  <th>Spesifikasi &amp; Umur</th>
                  <th>Stok &amp; Varian</th>
                  <th>Asal Ikan (Traceability)</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((prod) => {
                  const hasV = Array.isArray(prod.variants) && prod.variants.length > 0;
                  const hasL =
                    !hasV && Array.isArray(prod.legacySizes) && prod.legacySizes.length > 0;
                  return (
                    <tr key={prod.id}>
                      <td>
                        <div className={styles.productCell}>
                          {prod.image && (
                            <Image
                              src={prod.image}
                              alt={prod.name}
                              width={40}
                              height={40}
                              unoptimized
                              className={styles.productThumb}
                            />
                          )}
                          <div>
                            <Link
                              href={`/tasks/farm/catalog/${prod.id}`}
                              className={styles.productTitle}
                            >
                              {prod.name}
                            </Link>
                            <div className={styles.productSub}>
                              {prod.subCategoryName || 'Ikan Hias'} • {formatIDR(prod.price)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className={styles.productSub}>
                          <div>Sub-Kategori: {prod.productCategoryName || prod.form || '-'}</div>
                          <div>Warna: {prod.coloration || '-'}</div>
                          <div>Umur: {prod.age || '-'}</div>
                        </div>
                      </td>
                      <td>
                        <div className={styles.codeRow}>
                          <span
                            className={
                              prod.quantity > 0 ? styles.badgeSuccess : styles.badgeDanger
                            }
                          >
                            Total: {prod.quantity}
                          </span>
                          {hasV &&
                            prod.variants.map((v) => (
                              <span key={v.id} className={styles.codeChip}>
                                {v.size}: {v.stock}
                              </span>
                            ))}
                          {hasL &&
                            prod.legacySizes.map((s) => (
                              <span key={s.size} className={styles.codeChip}>
                                {s.size}: {s.quantity || 0}
                              </span>
                            ))}
                        </div>
                      </td>
                      <td>
                        {Array.isArray(prod.stockInjections) &&
                        prod.stockInjections.length > 0 ? (
                          <div className={styles.originList}>
                            {prod.stockInjections.slice(0, 3).map((inj) => (
                              <span key={inj.id} className={styles.originItem}>
                                +{inj.quantityInjected} dr Rak {inj.rackCode}
                                {inj.sourcePondCode ? ` (${inj.sourcePondCode})` : ''}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className={styles.inlineHint}>Belum ada riwayat</span>
                        )}
                      </td>
                      <td>
                        {canInject && (
                          <Link
                            href={`/tasks/farm/inject?productId=${prod.id}&from=catalog`}
                            className={styles.btnSuccess}
                          >
                            + Suntik
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
