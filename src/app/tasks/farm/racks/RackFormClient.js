'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import {
  FISH_FORM_OPTIONS,
  FISH_GRADE_OPTIONS,
  FISH_VARIANT_OPTIONS,
  RACK_QC_STATUS_LABELS,
} from '@/lib/farmInventory';
import SubPageShell from '../../SubPageShell';
import useTasksRealtime from '../../useTasksRealtime';
import styles from '../../subpage.module.css';

function toDateInput(val, fallbackDays = 0) {
  if (val) {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const d = new Date();
  d.setDate(d.getDate() + fallbackDays);
  return d.toISOString().slice(0, 10);
}

function formatDateID(val) {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function InnerRackForm({
  mode,
  rackId,
  initialRack,
  liveSpecies,
  capabilities,
  backHref,
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [rackCode, setRackCode] = useState(() => initialRack?.rackCode || '');
  const initialSubId = initialRack?.subCategoryId || liveSpecies?.[0]?.id || '';
  const initialSpeciesObj = liveSpecies?.find((s) => s.id === initialSubId) || liveSpecies?.[0] || null;
  const initialMatchedCat =
    initialSpeciesObj?.categories?.find((c) => c.id === initialRack?.productCategoryId) ||
    initialSpeciesObj?.categories?.find(
      (c) => c.name.toLowerCase() === String(initialRack?.formType || '').trim().toLowerCase()
    ) ||
    (!initialRack ? initialSpeciesObj?.categories?.[0] : null) ||
    null;

  const [subCategoryId, setSubCategoryId] = useState(initialSubId);
  const [speciesName, setSpeciesName] = useState(
    () => initialRack?.speciesName || initialSpeciesObj?.name || 'Cupang (Betta)'
  );
  const [productCategoryId, setProductCategoryId] = useState(initialMatchedCat?.id || '');
  const [strain, setStrain] = useState(() => initialRack?.strain || '');
  const [formType, setFormType] = useState(
    () => initialMatchedCat?.name || initialRack?.formType || FISH_FORM_OPTIONS[0]
  );
  const [variantLabel, setVariantLabel] = useState(
    () => initialRack?.variantLabel || 'M'
  );
  const [grade, setGrade] = useState(() => initialRack?.grade || 'Grade A');
  const [hatchDate, setHatchDate] = useState(() =>
    toDateInput(initialRack?.hatchDate, -45)
  );
  const [movedToRackDate, setMovedToRackDate] = useState(() =>
    toDateInput(initialRack?.movedToRackDate, 0)
  );
  const [qcStatus, setQcStatus] = useState(
    () => initialRack?.qcStatus || 'GROOMING_MUTATION'
  );
  const [initialQty, setInitialQty] = useState('40');
  const [addDeadQty, setAddDeadQty] = useState('0');
  const [sourcePondCode, setSourcePondCode] = useState(
    () => initialRack?.sourcePondCode || ''
  );
  const [notes, setNotes] = useState(() => initialRack?.notes || '');

  const [isBusy, setIsBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const canManage = Boolean(capabilities?.canManageRacks);
  const canInject =
    mode === 'edit' &&
    Boolean(capabilities?.canInjectCatalog) &&
    initialRack?.qcStatus === 'READY_FOR_SALE' &&
    (initialRack?.currentQty || 0) > 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!rackCode.trim() || !strain.trim()) {
      setErrMsg('Kode blok rak dan strain wajib diisi.');
      return;
    }
    setIsBusy(true);
    setErrMsg('');
    try {
      const url = mode === 'edit' ? `/api/farm/racks/${rackId}` : '/api/farm/racks';
      const method = mode === 'edit' ? 'PATCH' : 'POST';
      const payload = {
        rackCode: rackCode.trim(),
        subCategoryId: subCategoryId || null,
        speciesName: speciesName.trim() || 'Cupang (Betta)',
        productCategoryId: productCategoryId || null,
        strain: strain.trim(),
        formType,
        variantLabel,
        grade,
        hatchDate,
        movedToRackDate,
        qcStatus,
        notes: notes.trim() || null,
      };
      if (mode === 'create') {
        payload.initialQty = Number.parseInt(initialQty, 10) || 1;
        payload.sourcePondCode = sourcePondCode.trim() || null;
      } else {
        const deadVal = Number.parseInt(addDeadQty, 10) || 0;
        if (deadVal > 0) payload.addDeadQty = deadVal;
      }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal menyimpan data blok rak.');
        return;
      }
      toast.success(mode === 'edit' ? 'Data blok rak diperbarui.' : 'Blok rak baru ditambahkan.');
      router.push(backHref);
      router.refresh();
    } catch {
      setErrMsg('Koneksi ke server bermasalah.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDelete = async () => {
    setIsBusy(true);
    try {
      const res = await fetch(`/api/farm/racks/${rackId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal menghapus blok rak.');
        setConfirmDelete(false);
        return;
      }
      toast.success('Blok rak dihapus.');
      router.push(backHref);
      router.refresh();
    } catch {
      setErrMsg('Koneksi ke server bermasalah.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <>
      {mode === 'edit' && initialRack && (
        <section className={styles.surfaceCard}>
          <div className={styles.badgeRow}>
            <span className={styles.pillNeutral}>{initialRack.rackCode}</span>
            <span className={styles.pillNeutral}>{initialRack.grade}</span>
            <span className={styles.pillNeutral}>Uk. {initialRack.variantLabel}</span>
            <span
              className={
                initialRack.qcStatus === 'READY_FOR_SALE'
                  ? styles.pillSuccess
                  : initialRack.qcStatus === 'QUARANTINE'
                  ? styles.pillDanger
                  : styles.pillWarning
              }
            >
              {RACK_QC_STATUS_LABELS[initialRack.qcStatus] || initialRack.qcStatus}
            </span>
          </div>

          <div className={styles.metaGrid2}>
            <div className={styles.metaBox}>
              <span className={styles.metaLabel}>Sisa di Rak</span>
              <span className={styles.metaValue}>
                {initialRack.currentQty} / {initialRack.initialQty} ekor
              </span>
            </div>
            <div className={styles.metaBox}>
              <span className={styles.metaLabel}>Umur Realtime</span>
              <span className={styles.metaValue}>{initialRack.age?.label || '-'}</span>
            </div>
            <div className={styles.metaBox}>
              <span className={styles.metaLabel}>Sudah Disuntik Katalog</span>
              <span className={styles.metaValue}>{initialRack.injectedQty || 0} ekor</span>
            </div>
            <div className={styles.metaBox}>
              <span className={styles.metaLabel}>Asal Lubuk / Batch</span>
              <span className={styles.metaValue}>
                {initialRack.sourcePondCode || 'Input Langsung'}
                {initialRack.sourceBatchCode ? ` (${initialRack.sourceBatchCode})` : ''}
              </span>
            </div>
          </div>

          {canInject && (
            <div className={styles.actionBar}>
              <Link
                href={`/tasks/farm/inject?rackId=${initialRack.id}&from=racks`}
                className={styles.btnSuccess}
              >
                Suntik ke Katalog Produk
              </Link>
            </div>
          )}
        </section>
      )}

      <form className={styles.surfaceCard} onSubmit={handleSubmit}>
        <h2 className={styles.sectionHeading}>
          {mode === 'edit' ? 'Kelola & Sortir QC Blok Rak' : 'Tambah Blok Rak Baru'}
        </h2>

        <div className={styles.formGrid2}>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Kode Blok Rak *</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="Contoh: A001"
              value={rackCode}
              onChange={(e) => setRackCode(e.target.value)}
              required
            />
          </div>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Jenis Ikan *</label>
            <select
              className={styles.selectInput}
              value={subCategoryId}
              onChange={(e) => {
                const id = e.target.value;
                setSubCategoryId(id);
                const found = liveSpecies.find((s) => s.id === id);
                if (found) {
                  setSpeciesName(found.name);
                  const firstCat = found.categories?.[0] || null;
                  if (firstCat) {
                    setProductCategoryId(firstCat.id);
                    setFormType(firstCat.name);
                  } else {
                    setProductCategoryId('');
                  }
                }
              }}
            >
              {liveSpecies.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.formGrid2}>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Strain / Warna *</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="Contoh: Avatar Copper"
              value={strain}
              onChange={(e) => setStrain(e.target.value)}
              required
            />
          </div>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Sub-Kategori / Form Ekor</label>
            {(() => {
              const spObj = liveSpecies.find((s) => s.id === subCategoryId);
              const spCats = spObj?.categories || [];
              if (spCats.length > 0) {
                return (
                  <select
                    className={styles.selectInput}
                    value={productCategoryId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setProductCategoryId(cid);
                      const cat = spCats.find((c) => c.id === cid);
                      if (cat) setFormType(cat.name);
                    }}
                  >
                    {spCats.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                );
              }
              return (
                <select
                  className={styles.selectInput}
                  value={formType}
                  onChange={(e) => {
                    setFormType(e.target.value);
                    setProductCategoryId('');
                  }}
                >
                  {FISH_FORM_OPTIONS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              );
            })()}
          </div>
        </div>

        <div className={styles.formGrid2}>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Varian / Ukuran</label>
            <select
              className={styles.selectInput}
              value={variantLabel}
              onChange={(e) => setVariantLabel(e.target.value)}
            >
              {FISH_VARIANT_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Grade Sortir</label>
            <select
              className={styles.selectInput}
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
            >
              {FISH_GRADE_OPTIONS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.formGrid2}>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Tanggal Menetas (Dasar Umur Realtime)</label>
            <input
              type="date"
              className={styles.textInput}
              value={hatchDate}
              onChange={(e) => setHatchDate(e.target.value)}
              required
            />
          </div>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Tanggal Masuk Rak</label>
            <input
              type="date"
              className={styles.textInput}
              value={movedToRackDate}
              onChange={(e) => setMovedToRackDate(e.target.value)}
              required
            />
          </div>
        </div>

        <div className={styles.formGrid2}>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Status QC Groomer</label>
            <select
              className={styles.selectInput}
              value={qcStatus}
              onChange={(e) => setQcStatus(e.target.value)}
              disabled={mode === 'edit' && (initialRack?.currentQty || 0) === 0}
            >
              <option value="GROOMING_MUTATION">{RACK_QC_STATUS_LABELS.GROOMING_MUTATION}</option>
              <option value="QUARANTINE">{RACK_QC_STATUS_LABELS.QUARANTINE}</option>
              <option value="READY_FOR_SALE">{RACK_QC_STATUS_LABELS.READY_FOR_SALE}</option>
              {mode === 'edit' && (
                <option value="EMPTY">{RACK_QC_STATUS_LABELS.EMPTY}</option>
              )}
            </select>
          </div>

          {mode === 'create' ? (
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Jumlah Ikan Masuk (ekor) *</label>
              <input
                type="number"
                min="1"
                max="50000"
                className={styles.textInput}
                value={initialQty}
                onChange={(e) => setInitialQty(e.target.value)}
                required
              />
            </div>
          ) : (
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Tambah Mati / Afkir (ekor)</label>
              <input
                type="number"
                min="0"
                max={initialRack?.currentQty || 0}
                className={styles.textInput}
                value={addDeadQty}
                onChange={(e) => setAddDeadQty(e.target.value)}
              />
            </div>
          )}
        </div>

        {mode === 'create' && (
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Kode Lubuk Asal (opsional)</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="Contoh: LB-01 atau Pembelian Luar"
              value={sourcePondCode}
              onChange={(e) => setSourcePondCode(e.target.value)}
            />
          </div>
        )}

        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Catatan Mutasi / Perawatan</label>
          <textarea
            rows={2}
            className={styles.textareaInput}
            placeholder="Progres warna, ukuran aktual, perlakuan..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        {errMsg && <div className={styles.calloutError}>{errMsg}</div>}

        {mode === 'edit' && canManage && (initialRack?.injectedQty || 0) === 0 && (
          confirmDelete ? (
            <div className={styles.confirmInlineBar}>
              <span className={styles.confirmInlineText}>Hapus blok rak ini permanen?</span>
              <div className={styles.badgeRow}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  disabled={isBusy}
                  onClick={() => setConfirmDelete(false)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={isBusy}
                  onClick={handleDelete}
                >
                  Ya, Hapus
                </button>
              </div>
            </div>
          ) : (
            <div>
              <button
                type="button"
                className={styles.btnDangerOutline}
                disabled={isBusy}
                onClick={() => setConfirmDelete(true)}
              >
                Hapus Blok Rak
              </button>
            </div>
          )
        )}

        {canManage && (
          <div className={styles.actionBar}>
            <Link href={backHref} className={styles.btnSecondary}>
              Kembali
            </Link>
            <button type="submit" className={styles.btnPrimary} disabled={isBusy}>
              {isBusy
                ? 'Menyimpan...'
                : mode === 'edit'
                ? 'Simpan Perubahan Rak'
                : 'Simpan Blok Rak'}
            </button>
          </div>
        )}
      </form>

      {mode === 'edit' && Array.isArray(initialRack?.injections) && initialRack.injections.length > 0 && (
        <section className={styles.surfaceCard}>
          <h2 className={styles.sectionHeading}>Riwayat Suntik ke Katalog Produk</h2>
          {initialRack.injections.map((inj) => (
            <div key={inj.id} className={styles.metaBox}>
              <span className={styles.metaValue}>
                +{inj.quantityInjected} ekor → {inj.productName}
                {inj.variantSize ? ` (${inj.variantSize})` : ''}
              </span>
              <span className={styles.metaLabel}>
                Umur saat suntik: {inj.computedAgeLabel || '-'} • {formatDateID(inj.injectedAt)}
                {inj.injectedByName ? ` • oleh ${inj.injectedByName}` : ''}
              </span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

export default function RackFormClient({ mode = 'create', rackId = null }) {
  const { currentUser, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const backHref = '/tasks?tab=breeding&subtab=racks';

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [capabilities, setCapabilities] = useState(null);
  const [liveSpecies, setLiveSpecies] = useState([]);
  const [rack, setRack] = useState(null);

  useEffect(() => {
    if (!authLoading && (!currentUser || currentUser.role === 'customer')) {
      router.replace('/tasks');
    }
  }, [authLoading, currentUser, router]);

  const loadData = useCallback(async () => {
    if (authLoading || !currentUser || currentUser.role === 'customer') return;
    try {
      const reqs = [fetch('/api/farm/overview')];
      if (mode === 'edit' && rackId) {
        reqs.push(fetch(`/api/farm/racks/${rackId}`));
      }
      const [ovRes, oneRes] = await Promise.all(reqs);
      if (ovRes.ok) {
        const ov = await ovRes.json();
        setCapabilities(ov.capabilities || {});
        setLiveSpecies(Array.isArray(ov.liveSpecies) ? ov.liveSpecies : []);
        if (mode === 'create' && ov.capabilities && !ov.capabilities.canManageRacks) {
          setErrorMsg('Anda tidak memiliki izin menambah blok rak ikan.');
        }
      }
      if (mode === 'edit') {
        if (!oneRes || !oneRes.ok) {
          const err = await oneRes?.json().catch(() => ({}));
          setErrorMsg(err?.error || 'Blok rak tidak ditemukan.');
        } else {
          const od = await oneRes.json();
          setRack(od.rackGroup || null);
        }
      }
    } catch {
      setErrorMsg('Gagal memuat data blok rak.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, currentUser, mode, rackId]);

  useEffect(() => {
    if (authLoading || !currentUser || currentUser.role === 'customer') return undefined;
    let cancelled = false;
    async function initData() {
      try {
        const reqs = [fetch('/api/farm/overview')];
        if (mode === 'edit' && rackId) {
          reqs.push(fetch(`/api/farm/racks/${rackId}`));
        }
        const [ovRes, oneRes] = await Promise.all(reqs);
        if (cancelled) return;
        if (ovRes.ok) {
          const ov = await ovRes.json();
          if (!cancelled) {
            setCapabilities(ov.capabilities || {});
            setLiveSpecies(Array.isArray(ov.liveSpecies) ? ov.liveSpecies : []);
            if (mode === 'create' && ov.capabilities && !ov.capabilities.canManageRacks) {
              setErrorMsg('Anda tidak memiliki izin menambah blok rak ikan.');
            }
          }
        }
        if (mode === 'edit') {
          if (!oneRes || !oneRes.ok) {
            const err = await oneRes?.json().catch(() => ({}));
            if (!cancelled) setErrorMsg(err?.error || 'Blok rak tidak ditemukan.');
          } else {
            const od = await oneRes.json();
            if (!cancelled) setRack(od.rackGroup || null);
          }
        }
      } catch {
        if (!cancelled) setErrorMsg('Gagal memuat data blok rak.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    initData();
    return () => {
      cancelled = true;
    };
  }, [authLoading, currentUser, mode, rackId]);

  useTasksRealtime({
    userId: currentUser?.id,
    enabled: Boolean(currentUser && currentUser.role !== 'customer'),
    onSync: (payload) => {
      if (payload?.domain === 'farm' && mode === 'edit') {
        loadData();
      }
    },
  });

  return (
    <SubPageShell
      eyebrow="Groomer • Rak Isolasi"
      title={
        mode === 'edit'
          ? rack
            ? `${rack.rackCode} — ${rack.strain}`
            : 'Detail Blok Rak'
          : 'Tambah Blok Rak Baru'
      }
      backHref={backHref}
    >
      {loading ? (
        <div className={styles.surfaceCard}>
          <p className={styles.helperHint}>Memuat data blok rak...</p>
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
        <InnerRackForm
          key={`${rack?.id || 'create'}-${rack?.updatedAt || ''}-${rack?.currentQty ?? ''}`}
          mode={mode}
          rackId={rackId}
          initialRack={rack}
          liveSpecies={liveSpecies}
          capabilities={capabilities}
          backHref={backHref}
        />
      )}
    </SubPageShell>
  );
}
