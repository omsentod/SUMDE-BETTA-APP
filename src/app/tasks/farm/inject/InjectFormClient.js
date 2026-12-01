'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { isBundleVariant } from '@/lib/variants';
import SubPageShell from '../../SubPageShell';
import useTasksRealtime from '../../useTasksRealtime';
import styles from '../../subpage.module.css';

function InnerInjectForm({
  readyRacks,
  catalogProducts,
  presetRackId,
  presetProductId,
  backHref,
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [rackId, setRackId] = useState(
    () =>
      (presetRackId && readyRacks.some((r) => r.id === presetRackId)
        ? presetRackId
        : readyRacks[0]?.id) || ''
  );
  const [productId, setProductId] = useState(
    () =>
      (presetProductId && catalogProducts.some((p) => p.id === presetProductId)
        ? presetProductId
        : catalogProducts[0]?.id) || ''
  );
  const [quantity, setQuantity] = useState('1');
  const [productVariantId, setProductVariantId] = useState('');
  const [legacySizeLabel, setLegacySizeLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const selectedRack = useMemo(
    () => readyRacks.find((r) => r.id === rackId) || null,
    [readyRacks, rackId]
  );

  const selectedProduct = useMemo(
    () => catalogProducts.find((p) => p.id === productId) || null,
    [catalogProducts, productId]
  );

  const hasVariants = Boolean(
    selectedProduct && Array.isArray(selectedProduct.variants) && selectedProduct.variants.length > 0
  );
  const hasLegacySizes = Boolean(
    !hasVariants &&
      selectedProduct &&
      Array.isArray(selectedProduct.legacySizes) &&
      selectedProduct.legacySizes.length > 0
  );

  const standaloneVariants = useMemo(
    () => (hasVariants ? selectedProduct.variants.filter((v) => !isBundleVariant(v)) : []),
    [hasVariants, selectedProduct]
  );

  const effectiveVariantId = hasVariants
    ? standaloneVariants.some((v) => v.id === productVariantId)
      ? productVariantId
      : standaloneVariants[0]?.id || ''
    : '';

  const effectiveLegacySize = hasLegacySizes
    ? selectedProduct.legacySizes.some((s) => s.size === legacySizeLabel)
      ? legacySizeLabel
      : selectedProduct.legacySizes[0]?.size || ''
    : '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!rackId) {
      setErrMsg('Pilih blok rak sumber yang berstatus Siap Jual.');
      return;
    }
    if (!productId) {
      setErrMsg('Pilih produk katalog tujuan terlebih dahulu.');
      return;
    }
    setIsBusy(true);
    setErrMsg('');
    try {
      const res = await fetch(`/api/farm/racks/${rackId}/inject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId,
          productVariantId: effectiveVariantId || null,
          legacySizeLabel: effectiveLegacySize || null,
          quantity: Number.parseInt(quantity, 10) || 1,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal menyuntikkan stok ke katalog produk.');
        return;
      }
      toast.success('Stok katalog & asal ikan berhasil disinkronkan.');
      router.push('/tasks?tab=breeding&subtab=catalog');
      router.refresh();
    } catch {
      setErrMsg('Koneksi ke server bermasalah.');
    } finally {
      setIsBusy(false);
    }
  };

  if (readyRacks.length === 0) {
    return (
      <div className={styles.surfaceCard}>
        <div className={styles.calloutInfo}>
          Belum ada blok rak berstatus <strong>Siap Jual</strong> dengan sisa stok aktif. Ubah status QC blok rak di menu Rak Ikan menjadi &ldquo;Siap Jual&rdquo; terlebih dahulu.
        </div>
        <div className={styles.actionBar}>
          <Link href="/tasks?tab=breeding&subtab=racks" className={styles.btnPrimary}>
            Buka Daftar Rak Ikan
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form className={styles.surfaceCard} onSubmit={handleSubmit}>
      <h2 className={styles.sectionHeading}>Suntik Stok Rak ke Katalog</h2>

      <div className={styles.formField}>
        <label className={styles.fieldLabel}>Sumber Blok Rak (Siap Jual) *</label>
        <select
          className={styles.selectInput}
          value={rackId}
          onChange={(e) => {
            setRackId(e.target.value);
            setQuantity('1');
          }}
          required
        >
          {readyRacks.map((r) => (
            <option key={r.id} value={r.id}>
              {r.rackCode} — {r.strain} ({r.grade}, {r.currentQty} ekor)
            </option>
          ))}
        </select>
      </div>

      {selectedRack && (
        <div className={styles.metaGrid2}>
          <div className={styles.metaBox}>
            <span className={styles.metaLabel}>Stok Tersedia di Rak</span>
            <span className={styles.metaValue}>{selectedRack.currentQty} ekor</span>
          </div>
          <div className={styles.metaBox}>
            <span className={styles.metaLabel}>Umur Realtime Sinkron</span>
            <span className={styles.metaValue}>{selectedRack.age?.label || '-'}</span>
          </div>
        </div>
      )}

      <div className={styles.formField}>
        <label className={styles.fieldLabel}>Produk Katalog Tujuan *</label>
        <select
          className={styles.selectInput}
          value={productId}
          onChange={(e) => setProductId(e.target.value)}
          required
        >
          {catalogProducts.length === 0 ? (
            <option value="">Belum ada produk ikan hias di katalog</option>
          ) : (
            catalogProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (Stok saat ini: {p.quantity})
              </option>
            ))
          )}
        </select>
      </div>

      {hasVariants && (
        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Varian Ukuran Produk *</label>
          <select
            className={styles.selectInput}
            value={effectiveVariantId}
            onChange={(e) => setProductVariantId(e.target.value)}
            required
          >
            {selectedProduct.variants.map((v) => {
              const bundle = isBundleVariant(v);
              return (
                <option key={v.id} value={v.id} disabled={bundle}>
                  Ukuran {v.size} (Stok sekarang: {v.stock}{bundle ? ' • Paket otomatis' : ''})
                </option>
              );
            })}
          </select>
        </div>
      )}

      {hasLegacySizes && (
        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Ukuran Produk *</label>
          <select
            className={styles.selectInput}
            value={effectiveLegacySize}
            onChange={(e) => setLegacySizeLabel(e.target.value)}
            required
          >
            {selectedProduct.legacySizes.map((s) => (
              <option key={s.size} value={s.size}>
                Ukuran {s.size} (Stok sekarang: {s.quantity || 0})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className={styles.formGrid2}>
        <div className={styles.formField}>
          <label className={styles.fieldLabel}>
            Jumlah Disuntik (maks {selectedRack?.currentQty || 0}) *
          </label>
          <input
            type="number"
            min="1"
            max={selectedRack?.currentQty || 1}
            className={styles.textInput}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
          />
        </div>
        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Catatan Transfer</label>
          <input
            type="text"
            className={styles.textInput}
            placeholder="Kualitas final & penyesuaian umur..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </div>

      {errMsg && <div className={styles.calloutError}>{errMsg}</div>}

      <div className={styles.actionBar}>
        <Link href={backHref} className={styles.btnSecondary}>
          Batal
        </Link>
        <button
          type="submit"
          className={styles.btnSuccess}
          disabled={isBusy || catalogProducts.length === 0}
        >
          {isBusy ? 'Menyuntikkan...' : 'Suntik & Sinkronkan Katalog'}
        </button>
      </div>
    </form>
  );
}

export default function InjectFormClient() {
  const { currentUser, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const presetRackId = searchParams.get('rackId') || '';
  const presetProductId = searchParams.get('productId') || '';
  const fromParam = searchParams.get('from');
  const backHref =
    fromParam === 'racks'
      ? presetRackId
        ? `/tasks/farm/racks/${presetRackId}`
        : '/tasks?tab=breeding&subtab=racks'
      : '/tasks?tab=breeding&subtab=catalog';

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [racks, setRacks] = useState([]);
  const [catalogProducts, setCatalogProducts] = useState([]);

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
        setErrorMsg(err?.error || 'Gagal memuat data stok rak & katalog.');
        return;
      }
      const data = await res.json();
      if (!data.capabilities?.canInjectCatalog) {
        setErrorMsg('Anda tidak memiliki izin menyuntikkan stok ke katalog produk.');
        return;
      }
      setRacks(Array.isArray(data.racks) ? data.racks : []);
      setCatalogProducts(Array.isArray(data.catalogProducts) ? data.catalogProducts : []);
    } catch {
      setErrorMsg('Koneksi ke server bermasalah.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, currentUser]);

  useEffect(() => {
    if (authLoading || !currentUser || currentUser.role === 'customer') return undefined;
    let cancelled = false;
    async function initData() {
      try {
        const res = await fetch('/api/farm/overview');
        if (cancelled) return;
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          if (!cancelled) setErrorMsg(err?.error || 'Gagal memuat data stok rak & katalog.');
          return;
        }
        const data = await res.json();
        if (cancelled) return;
        if (!data.capabilities?.canInjectCatalog) {
          setErrorMsg('Anda tidak memiliki izin menyuntikkan stok ke katalog produk.');
          return;
        }
        setRacks(Array.isArray(data.racks) ? data.racks : []);
        setCatalogProducts(Array.isArray(data.catalogProducts) ? data.catalogProducts : []);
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
  }, [authLoading, currentUser]);

  useTasksRealtime({
    userId: currentUser?.id,
    enabled: Boolean(currentUser && currentUser.role !== 'customer'),
    onSync: (payload) => {
      if (payload?.domain === 'farm') loadData();
    },
  });

  const readyRacks = useMemo(
    () => racks.filter((r) => r.qcStatus === 'READY_FOR_SALE' && r.currentQty > 0),
    [racks]
  );

  return (
    <SubPageShell
      eyebrow="Groomer • Sinkron Katalog"
      title="Suntik Stok Rak ke Katalog"
      backHref={backHref}
    >
      {loading ? (
        <div className={styles.surfaceCard}>
          <p className={styles.helperHint}>Memuat daftar rak & katalog...</p>
        </div>
      ) : errorMsg ? (
        <div className={styles.surfaceCard}>
          <div className={styles.calloutError}>{errorMsg}</div>
          <div className={styles.actionBar}>
            <Link href={backHref} className={styles.btnSecondary}>
              Kembali
            </Link>
          </div>
        </div>
      ) : (
        <InnerInjectForm
          readyRacks={readyRacks}
          catalogProducts={catalogProducts}
          presetRackId={presetRackId}
          presetProductId={presetProductId}
          backHref={backHref}
        />
      )}
    </SubPageShell>
  );
}
