'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import SubPageShell from '../../../SubPageShell';
import useTasksRealtime from '../../../useTasksRealtime';
import styles from '../../../subpage.module.css';

function formatIDR(amount) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(amount || 0);
}

function formatDateID(val) {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function CatalogDetailClient({ productId }) {
  const { currentUser, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const backHref = '/tasks?tab=breeding&subtab=catalog';

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [product, setProduct] = useState(null);
  const [capabilities, setCapabilities] = useState(null);
  const [hasReadyRacks, setHasReadyRacks] = useState(false);

  useEffect(() => {
    if (!authLoading && (!currentUser || currentUser.role === 'customer')) {
      router.replace('/tasks');
    }
  }, [authLoading, currentUser, router]);

  const loadData = useCallback(async () => {
    if (authLoading || !currentUser || currentUser.role === 'customer') return;
    try {
      const res = await fetch('/api/farm/overview');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err?.error || 'Gagal memuat detail produk katalog.');
        return;
      }
      const data = await res.json();
      setCapabilities(data.capabilities || {});
      const ready = Array.isArray(data.racks)
        ? data.racks.some((r) => r.qcStatus === 'READY_FOR_SALE' && r.currentQty > 0)
        : false;
      setHasReadyRacks(ready);
      const found = Array.isArray(data.catalogProducts)
        ? data.catalogProducts.find((p) => p.id === productId) || null
        : null;
      if (!found) {
        setErrorMsg('Produk katalog tidak ditemukan.');
      } else {
        setProduct(found);
      }
    } catch {
      setErrorMsg('Koneksi ke server bermasalah.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, currentUser, productId]);

  useEffect(() => {
    if (authLoading || !currentUser || currentUser.role === 'customer') return undefined;
    let cancelled = false;
    async function initData() {
      try {
        const res = await fetch('/api/farm/overview');
        if (cancelled) return;
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          if (!cancelled) setErrorMsg(err?.error || 'Gagal memuat detail produk katalog.');
          return;
        }
        const data = await res.json();
        if (cancelled) return;
        setCapabilities(data.capabilities || {});
        const ready = Array.isArray(data.racks)
          ? data.racks.some((r) => r.qcStatus === 'READY_FOR_SALE' && r.currentQty > 0)
          : false;
        setHasReadyRacks(ready);
        const found = Array.isArray(data.catalogProducts)
          ? data.catalogProducts.find((p) => p.id === productId) || null
          : null;
        if (!found) {
          setErrorMsg('Produk katalog tidak ditemukan.');
        } else {
          setProduct(found);
        }
      } catch {
        if (!cancelled) setErrorMsg('Koneksi ke server bermasalah.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    initData();
    return () => {
      cancelled = true;
    };
  }, [authLoading, currentUser, productId]);

  useTasksRealtime({
    userId: currentUser?.id,
    enabled: Boolean(currentUser && currentUser.role !== 'customer'),
    onSync: (payload) => {
      if (payload?.domain === 'farm') loadData();
    },
  });

  const variantBreakdown = useMemo(() => {
    if (!product) return [];
    if (Array.isArray(product.variants) && product.variants.length > 0) {
      return product.variants.map((v) => ({
        key: v.id,
        label: v.size,
        stock: v.stock || 0,
      }));
    }
    if (Array.isArray(product.legacySizes) && product.legacySizes.length > 0) {
      return product.legacySizes.map((s) => ({
        key: s.size,
        label: s.size,
        stock: parseInt(s.quantity, 10) || 0,
      }));
    }
    return [];
  }, [product]);

  return (
    <SubPageShell
      eyebrow="Groomer • Detail Katalog"
      title={product ? product.name : 'Detail Produk Katalog'}
      backHref={backHref}
    >
      {loading ? (
        <div className={styles.surfaceCard}>
          <p className={styles.helperHint}>Memuat detail katalog...</p>
        </div>
      ) : errorMsg || !product ? (
        <div className={styles.surfaceCard}>
          <div className={styles.calloutError}>{errorMsg || 'Produk tidak ditemukan.'}</div>
          <div className={styles.actionBar}>
            <Link href={backHref} className={styles.btnSecondary}>
              Kembali
            </Link>
          </div>
        </div>
      ) : (
        <>
          <section className={styles.surfaceCard}>
            <div className={styles.badgeRow}>
              <span className={styles.pillNeutral}>{product.subCategoryName || 'Ikan Hias'}</span>
              {product.isArchived ? (
                <span className={styles.pillDanger}>Arsip / Nonaktif</span>
              ) : product.quantity > 0 ? (
                <span className={styles.pillSuccess}>Stok {product.quantity} ekor</span>
              ) : (
                <span className={styles.pillWarning}>Stok Kosong</span>
              )}
              {product.isPremium && <span className={styles.pillWarning}>Galeri VIP</span>}
            </div>

            <div className={styles.metaGrid2}>
              <div className={styles.metaBox}>
                <span className={styles.metaLabel}>Harga Jual</span>
                <span className={styles.metaValue}>{formatIDR(product.price)}</span>
              </div>
              <div className={styles.metaBox}>
                <span className={styles.metaLabel}>Umur Tercatat</span>
                <span className={styles.metaValue}>{product.age || '-'}</span>
              </div>
              <div className={styles.metaBox}>
                <span className={styles.metaLabel}>Form / Tipe</span>
                <span className={styles.metaValue}>{product.form || '-'}</span>
              </div>
              <div className={styles.metaBox}>
                <span className={styles.metaLabel}>Warna / Strain</span>
                <span className={styles.metaValue}>{product.coloration || '-'}</span>
              </div>
            </div>

            {capabilities?.canInjectCatalog && (
              <div className={styles.actionBar}>
                <Link
                  href={`/tasks/farm/inject?productId=${product.id}&from=catalog`}
                  className={hasReadyRacks ? styles.btnSuccess : styles.btnSecondary}
                >
                  Suntik Stok dari Rak
                </Link>
              </div>
            )}
          </section>

          {variantBreakdown.length > 0 && (
            <section className={styles.surfaceCard}>
              <h2 className={styles.sectionHeading}>Rincian Stok per Ukuran / Varian</h2>
              <div className={styles.metaGrid2}>
                {variantBreakdown.map((v) => (
                  <div key={v.key} className={styles.metaBox}>
                    <span className={styles.metaLabel}>Ukuran {v.label}</span>
                    <span className={styles.metaValue}>{v.stock} ekor</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className={styles.surfaceCard}>
            <h2 className={styles.sectionHeading}>Asal Stok & Riwayat Suntik dari Farm</h2>
            {!Array.isArray(product.stockInjections) || product.stockInjections.length === 0 ? (
              <p className={styles.helperHint}>
                Belum ada riwayat suntik stok dari blok rak ke produk ini.
              </p>
            ) : (
              product.stockInjections.map((inj) => (
                <div key={inj.id} className={styles.metaBox}>
                  <span className={styles.metaValue}>
                    +{inj.quantityInjected} ekor dari Rak {inj.rackCode}
                    {inj.variantSize ? ` (${inj.variantSize})` : ''}
                    {inj.grade ? ` • ${inj.grade}` : ''}
                  </span>
                  <span className={styles.metaLabel}>
                    Asal Lubuk: {inj.sourcePondCode || 'Input Langsung'}
                    {inj.sourceBatchCode ? ` (${inj.sourceBatchCode})` : ''}
                    {' • '}Umur saat masuk: {inj.computedAgeLabel || '-'}
                    {' • '}
                    {formatDateID(inj.injectedAt)}
                    {inj.injectedByName ? ` oleh ${inj.injectedByName}` : ''}
                  </span>
                </div>
              ))
            )}
          </section>
        </>
      )}
    </SubPageShell>
  );
}
