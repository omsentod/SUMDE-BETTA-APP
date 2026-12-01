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
} from '@/lib/farmInventory';
import SubPageShell from '../../SubPageShell';
import useTasksRealtime from '../../useTasksRealtime';
import styles from '../../subpage.module.css';

function toDateInput(val) {
  if (val) {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function InnerPondPage({
  mode,
  pondId,
  initialPond,
  liveSpecies,
  racks,
  capabilities,
  backHref,
}) {
  const router = useRouter();
  const { toast } = useToast();

  // Pond master fields
  const [code, setCode] = useState(() => initialPond?.code || '');
  const [name, setName] = useState(() => initialPond?.name || '');
  const [blockArea, setBlockArea] = useState(() => initialPond?.blockArea || '');
  const [capacity, setCapacity] = useState(() =>
    initialPond?.capacity != null ? String(initialPond.capacity) : ''
  );
  const [pondNotes, setPondNotes] = useState(() => initialPond?.notes || '');

  // Active & completed batches in pond (multi-batch Skenario A)
  const activeBatches = initialPond?.activeBatches?.length
    ? initialPond.activeBatches
    : initialPond?.activeBatch
    ? [initialPond.activeBatch]
    : [];
  const completedBatches = (initialPond?.batches || []).filter((b) => b.status === 'COMPLETED');
  const totalCurrentQty =
    initialPond?.totalCurrentQty ??
    activeBatches.reduce((sum, b) => sum + (b.currentQty || 0), 0);
  const totalDeadOrCulledQty =
    initialPond?.totalDeadOrCulledQty ??
    activeBatches.reduce((sum, b) => sum + (b.deadOrCulledQty || 0), 0);
  const remainingCapacity =
    initialPond?.remainingCapacity ??
    (initialPond?.capacity != null ? Math.max(0, initialPond.capacity - totalCurrentQty) : null);

  const [selectedBatchId, setSelectedBatchId] = useState(() => activeBatches[0]?.id || '');
  const selectedBatch =
    activeBatches.find((b) => b.id === selectedBatchId) || activeBatches[0] || null;

  // Direct add / join batch (when pond has remaining capacity)
  const [showAddBatch, setShowAddBatch] = useState(false);
  const existingSpeciesSubId = activeBatches[0]?.subCategoryId || '';
  const firstBatchSpecies =
    liveSpecies?.find((s) => s.id === existingSpeciesSubId) || liveSpecies?.[0] || null;
  const firstBatchCat = firstBatchSpecies?.categories?.[0] || null;
  const [batchSubId, setBatchSubId] = useState(() => firstBatchSpecies?.id || '');
  const [batchSpecies, setBatchSpecies] = useState(
    () => activeBatches[0]?.speciesName || firstBatchSpecies?.name || 'Cupang (Betta)'
  );
  const [batchProductCategoryId, setBatchProductCategoryId] = useState(() => firstBatchCat?.id || '');
  const [batchStrain, setBatchStrain] = useState('');
  const [batchForm, setBatchForm] = useState(() => firstBatchCat?.name || FISH_FORM_OPTIONS[0]);
  const [batchQty, setBatchQty] = useState(() =>
    remainingCapacity !== null && remainingCapacity > 0 && remainingCapacity < 150
      ? String(remainingCapacity)
      : '150'
  );
  const [batchHatchDate, setBatchHatchDate] = useState(() => toDateInput(null));
  const [batchTargetDays, setBatchTargetDays] = useState('45');
  const [batchFeedStage, setBatchFeedStage] = useState('Artemia / Kutu Air');

  // Population update form (for selectedBatch)
  const [showPopForm, setShowPopForm] = useState(false);
  const [addDeadQty, setAddDeadQty] = useState('0');
  const [editFeedStage, setEditFeedStage] = useState(() => selectedBatch?.feedStage || '');
  const [editTargetDays, setEditTargetDays] = useState(() =>
    String(selectedBatch?.targetMoveAgeDays || 45)
  );
  const [editBatchNotes, setEditBatchNotes] = useState(() => selectedBatch?.notes || '');

  // Transfer to rack form (for selectedBatch)
  const [showTransferForm, setShowTransferForm] = useState(false);
  const [transferMode, setTransferMode] = useState('new');
  const [existingRackGroupId, setExistingRackGroupId] = useState(() => racks?.[0]?.id || '');
  const [rackCode, setRackCode] = useState('');
  const [transferQty, setTransferQty] = useState(() =>
    String(selectedBatch?.currentQty || 0)
  );
  const [transferVariant, setTransferVariant] = useState('M');
  const [transferGrade, setTransferGrade] = useState('Grade A');
  const [transferNotes, setTransferNotes] = useState('');

  const [isBusy, setIsBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const canManage = Boolean(capabilities?.canManagePonds);
  const canAddMoreBatch =
    canManage && (remainingCapacity === null || remainingCapacity > 0);

  const openPopulationForm = (batch) => {
    if (!batch) return;
    const isSameOpen = showPopForm && selectedBatch?.id === batch.id;
    setSelectedBatchId(batch.id);
    setEditFeedStage(batch.feedStage || '');
    setEditTargetDays(String(batch.targetMoveAgeDays || 45));
    setEditBatchNotes(batch.notes || '');
    setAddDeadQty('0');
    setShowPopForm(!isSameOpen);
    setShowTransferForm(false);
    setShowAddBatch(false);
    setErrMsg('');
  };

  const openTransferForm = (batch) => {
    if (!batch) return;
    const isSameOpen = showTransferForm && selectedBatch?.id === batch.id;
    setSelectedBatchId(batch.id);
    setTransferQty(String(batch.currentQty || 0));
    setTransferNotes('');
    setShowTransferForm(!isSameOpen);
    setShowPopForm(false);
    setShowAddBatch(false);
    setErrMsg('');
  };

  const handleSavePond = async (e) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) {
      setErrMsg('Kode dan nama lubukan wajib diisi.');
      return;
    }
    setIsBusy(true);
    setErrMsg('');
    try {
      const url = mode === 'edit' ? `/api/farm/ponds/${pondId}` : '/api/farm/ponds';
      const method = mode === 'edit' ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code.trim(),
          name: name.trim(),
          blockArea: blockArea.trim() || null,
          capacity: capacity.trim() ? Number.parseInt(capacity, 10) : null,
          notes: pondNotes.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal menyimpan data lubukan.');
        return;
      }
      toast.success(mode === 'edit' ? 'Kartu lubukan diperbarui.' : 'Kartu lubukan dibuat.');
      router.push(backHref);
      router.refresh();
    } catch {
      setErrMsg('Koneksi ke server bermasalah.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeletePond = async () => {
    setIsBusy(true);
    try {
      const res = await fetch(`/api/farm/ponds/${pondId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal menghapus lubukan.');
        setConfirmDelete(false);
        return;
      }
      toast.success('Kartu lubukan dihapus.');
      router.push(backHref);
      router.refresh();
    } catch {
      setErrMsg('Koneksi ke server bermasalah.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDirectAddBatch = async (e) => {
    e.preventDefault();
    if (!batchStrain.trim()) {
      setErrMsg('Strain / warna wajib diisi.');
      return;
    }
    const parsedBatchQty = Number.parseInt(batchQty, 10) || 0;
    if (parsedBatchQty <= 0) {
      setErrMsg('Jumlah ikan harus lebih dari 0.');
      return;
    }
    if (remainingCapacity !== null && parsedBatchQty > remainingCapacity) {
      setErrMsg(
        `Jumlah melebihi sisa kapasitas lubuk (${remainingCapacity} ekor).`
      );
      return;
    }
    setIsBusy(true);
    setErrMsg('');
    try {
      const res = await fetch(`/api/farm/ponds/${pondId}/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subCategoryId: batchSubId || null,
          speciesName: batchSpecies,
          productCategoryId: batchProductCategoryId || null,
          strain: batchStrain.trim(),
          formType: batchForm,
          initialQty: parsedBatchQty,
          hatchDate: batchHatchDate,
          targetMoveAgeDays: Number.parseInt(batchTargetDays, 10) || 45,
          feedStage: batchFeedStage.trim() || 'Artemia / Kutu Air',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal mengisi batch ikan.');
        return;
      }
      toast.success('Batch ikan ditambahkan ke lubukan.');
      router.refresh();
      window.location.reload();
    } catch {
      setErrMsg('Koneksi ke server bermasalah.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleUpdatePopulation = async (e) => {
    e.preventDefault();
    if (!selectedBatch) return;
    setIsBusy(true);
    setErrMsg('');
    try {
      const res = await fetch(`/api/farm/ponds/batches/${selectedBatch.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          addDeadOrCulledQty: Number.parseInt(addDeadQty, 10) || 0,
          feedStage: editFeedStage.trim() || null,
          targetMoveAgeDays: Number.parseInt(editTargetDays, 10) || 45,
          notes: editBatchNotes.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal memperbarui populasi.');
        return;
      }
      toast.success('Populasi & pakan lubuk diperbarui.');
      setShowPopForm(false);
      setAddDeadQty('0');
      router.refresh();
      window.location.reload();
    } catch {
      setErrMsg('Koneksi ke server bermasalah.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleTransferToRack = async (e) => {
    e.preventDefault();
    if (!selectedBatch) return;
    if (transferMode === 'new' && !rackCode.trim()) {
      setErrMsg('Kode blok rak tujuan (mis. A001) wajib diisi.');
      return;
    }
    if (transferMode === 'existing' && !existingRackGroupId) {
      setErrMsg('Pilih blok rak tujuan yang sudah ada.');
      return;
    }
    setIsBusy(true);
    setErrMsg('');
    try {
      const body = {
        quantity: Number.parseInt(transferQty, 10) || 1,
        variantLabel: transferVariant,
        grade: transferGrade,
        formType: selectedBatch.formType,
        strain: selectedBatch.strain,
        notes: transferNotes.trim() || null,
      };
      if (transferMode === 'existing') {
        body.existingRackGroupId = existingRackGroupId;
      } else {
        body.rackCode = rackCode.trim();
      }
      const res = await fetch(`/api/farm/ponds/batches/${selectedBatch.id}/transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal memindahkan ikan ke rak isolasi.');
        return;
      }
      toast.success('Ikan berhasil dipindahkan ke Rak Groomer.');
      router.push('/tasks?tab=breeding&subtab=racks');
      router.refresh();
    } catch {
      setErrMsg('Koneksi ke server bermasalah.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <>
      {mode === 'edit' && initialPond && (
        <section className={styles.surfaceCard}>
          <div className={styles.badgeRow}>
            <span className={styles.pillNeutral}>{initialPond.code}</span>
            {activeBatches.length > 0 ? (
              <span
                className={
                  initialPond.isReadyToMoveRack ? styles.pillSuccess : styles.pillWarning
                }
              >
                {initialPond.isReadyToMoveRack
                  ? `Siap Pindah ke Rak${activeBatches.length > 1 ? ` (${initialPond.readyMoveCount || 0} batch)` : ''}`
                  : 'Masa Pembesaran'}
              </span>
            ) : (
              <span className={styles.pillNeutral}>Lubukan Kosong</span>
            )}
            {activeBatches.length > 1 && (
              <span className={styles.pillNeutral}>{activeBatches.length} Batch Aktif</span>
            )}
            {initialPond.hasMixedStrains && (
              <span className={styles.pillNeutral}>Campur Strain</span>
            )}
          </div>

          {initialPond.capacity != null && (
            <div className={styles.capacityMeterWrap}>
              <div className={styles.capacityMeterRow}>
                <span className={styles.capacityMeterLabel}>Okupansi Kapasitas Lubuk</span>
                <span className={styles.capacityMeterVal}>
                  {totalCurrentQty.toLocaleString('id-ID')} /{' '}
                  {initialPond.capacity.toLocaleString('id-ID')} ekor (Sisa{' '}
                  {remainingCapacity.toLocaleString('id-ID')})
                </span>
              </div>
              <progress
                className={styles.capacityProgress}
                value={Math.min(totalCurrentQty, initialPond.capacity)}
                max={initialPond.capacity}
              />
            </div>
          )}

          {activeBatches.length > 0 && (
            <div className={styles.metaGrid2}>
              <div className={styles.metaBox}>
                <span className={styles.metaLabel}>Total Populasi Aktif</span>
                <span className={styles.metaValue}>
                  {totalCurrentQty.toLocaleString('id-ID')} ekor
                </span>
              </div>
              <div className={styles.metaBox}>
                <span className={styles.metaLabel}>Ringkasan Batch & Strain</span>
                <span className={styles.metaValue}>
                  {activeBatches.length} batch • {initialPond.strainSummary || activeBatches[0].strain}
                </span>
              </div>
              <div className={styles.metaBox}>
                <span className={styles.metaLabel}>Jenis Ikan</span>
                <span className={styles.metaValue}>
                  {initialPond.speciesName || activeBatches[0].speciesName}
                </span>
              </div>
              <div className={styles.metaBox}>
                <span className={styles.metaLabel}>Total Mati / Afkir</span>
                <span className={styles.metaValue}>
                  {totalDeadOrCulledQty.toLocaleString('id-ID')} ekor
                </span>
              </div>
            </div>
          )}

          {canAddMoreBatch ? (
            <div className={styles.actionBar}>
              <button
                type="button"
                className={showAddBatch ? styles.btnSecondary : styles.btnSuccess}
                onClick={() => {
                  setShowAddBatch((v) => !v);
                  setShowPopForm(false);
                  setShowTransferForm(false);
                  setErrMsg('');
                }}
              >
                {showAddBatch
                  ? 'Tutup Form Isi Ikan'
                  : activeBatches.length > 0
                  ? '+ Tambah / Gabung Batch Ikan'
                  : '+ Isi Batch Ikan Langsung'}
              </button>
            </div>
          ) : (
            canManage &&
            initialPond.capacity != null &&
            remainingCapacity === 0 && (
              <p className={styles.helperHint}>
                Kapasitas lubuk penuh ({totalCurrentQty}/{initialPond.capacity} ekor). Pindahkan sebagian ke rak isolasi sebelum menambah batch baru.
              </p>
            )
          )}
        </section>
      )}

      {mode === 'edit' && activeBatches.length > 0 && (
        <section className={styles.surfaceCard}>
          <div className={styles.batchSectionHeader}>
            <h2 className={styles.sectionHeading}>
              Batch Aktif di {initialPond?.code} ({activeBatches.length})
            </h2>
            {initialPond?.ageSpreadDays > 7 && (
              <span className={styles.pillWarning}>
                Selisih umur {initialPond.ageSpreadDays} hari
              </span>
            )}
          </div>

          <div className={styles.batchCardList}>
            {activeBatches.map((batch) => {
              const isSelected = selectedBatch?.id === batch.id;
              const isReady = (batch.age?.days ?? batch.computedAgeDays ?? 0) >= (batch.targetMoveAgeDays || 45);
              return (
                <div
                  key={batch.id}
                  className={`${styles.batchCard} ${isSelected ? styles.batchCardActive : ''}`}
                  onClick={() => setSelectedBatchId(batch.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedBatchId(batch.id);
                    }
                  }}
                >
                  <div className={styles.batchCardHead}>
                    <div>
                      <div className={styles.badgeRow}>
                        <span className={styles.pillNeutral}>{batch.batchCode}</span>
                        <span className={isReady ? styles.pillSuccess : styles.pillWarning}>
                          {isReady ? 'Siap Rak' : 'Pembesaran'}
                        </span>
                      </div>
                      <h3 className={styles.batchCardTitle}>
                        {batch.strain} {batch.formType ? `• ${batch.formType}` : ''}
                      </h3>
                      {(batch.sireInfo || batch.damInfo) && (
                        <p className={styles.batchCardSub}>
                          Induk: {batch.sireInfo || '-'} × {batch.damInfo || '-'}
                        </p>
                      )}
                    </div>
                    <div className={styles.batchQtyBlock}>
                      <span className={styles.batchQtyNum}>
                        {(batch.currentQty || 0).toLocaleString('id-ID')}
                      </span>
                      <span className={styles.batchQtyLbl}>ekor aktif</span>
                    </div>
                  </div>

                  <div className={styles.batchMetaStrip}>
                    <span>Awal: {batch.initialQty}</span>
                    <span>Mati/Afkir: {batch.deadOrCulledQty}</span>
                    <span>Masuk Rak: {batch.transferredToRackQty}</span>
                    <span>
                      Umur: {batch.age?.label || batch.computedAgeLabel || '-'} (target{' '}
                      {batch.targetMoveAgeDays} hr)
                    </span>
                    <span>Pakan: {batch.feedStage || '-'}</span>
                  </div>

                  {canManage && (
                    <div
                      className={styles.batchCardActions}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        onClick={() => openPopulationForm(batch)}
                      >
                        {showPopForm && isSelected ? 'Tutup Update' : 'Update Populasi'}
                      </button>
                      <button
                        type="button"
                        className={styles.btnPrimary}
                        onClick={() => openTransferForm(batch)}
                      >
                        {showTransferForm && isSelected ? 'Tutup Pindah' : 'Pindah ke Rak'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {showAddBatch && canAddMoreBatch && (
        <form className={styles.surfaceCard} onSubmit={handleDirectAddBatch}>
          <h2 className={styles.sectionHeading}>
            {activeBatches.length > 0
              ? `Gabung Batch Baru ke ${initialPond?.code}`
              : `Isi Batch Ikan ke ${initialPond?.code}`}
          </h2>
          {activeBatches.length > 0 && (
            <div className={styles.calloutInfo}>
              Lubuk sudah berisi {initialPond?.strainSummary} ({totalCurrentQty} ekor). Jenis ikan
              dikunci ke {activeBatches[0].speciesName}; strain baru boleh berbeda dan tercatat terpisah.
            </div>
          )}
          <div className={styles.formGrid2}>
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Jenis Ikan *</label>
              <select
                className={styles.selectInput}
                value={batchSubId}
                disabled={activeBatches.length > 0}
                onChange={(e) => {
                  const id = e.target.value;
                  setBatchSubId(id);
                  const found = liveSpecies.find((s) => s.id === id);
                  if (found) {
                    setBatchSpecies(found.name);
                    const firstCat = found.categories?.[0] || null;
                    if (firstCat) {
                      setBatchProductCategoryId(firstCat.id);
                      setBatchForm(firstCat.name);
                    } else {
                      setBatchProductCategoryId('');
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
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Sub-Kategori / Form Ekor</label>
              {(() => {
                const spObj = liveSpecies.find((s) => s.id === batchSubId);
                const spCats = spObj?.categories || [];
                if (spCats.length > 0) {
                  return (
                    <select
                      className={styles.selectInput}
                      value={batchProductCategoryId}
                      onChange={(e) => {
                        const cid = e.target.value;
                        setBatchProductCategoryId(cid);
                        const cat = spCats.find((c) => c.id === cid);
                        if (cat) setBatchForm(cat.name);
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
                    value={batchForm}
                    onChange={(e) => {
                      setBatchForm(e.target.value);
                      setBatchProductCategoryId('');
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

          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Strain / Warna *</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="Contoh: Koi Galaxy Multicolor"
              value={batchStrain}
              onChange={(e) => setBatchStrain(e.target.value)}
              required
            />
          </div>

          <div className={styles.formGrid2}>
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>
                Jumlah Awal (ekor)
                {remainingCapacity !== null ? ` (maks ${remainingCapacity})` : ''} *
              </label>
              <input
                type="number"
                min="1"
                max={remainingCapacity !== null ? remainingCapacity : 50000}
                className={styles.textInput}
                value={batchQty}
                onChange={(e) => setBatchQty(e.target.value)}
                required
              />
            </div>
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Tanggal Menetas</label>
              <input
                type="date"
                className={styles.textInput}
                value={batchHatchDate}
                onChange={(e) => setBatchHatchDate(e.target.value)}
                required
              />
            </div>
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Target Umur Rak (hari)</label>
              <input
                type="number"
                min="14"
                max="180"
                className={styles.textInput}
                value={batchTargetDays}
                onChange={(e) => setBatchTargetDays(e.target.value)}
              />
            </div>
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Tahap Pakan</label>
              <input
                type="text"
                className={styles.textInput}
                value={batchFeedStage}
                onChange={(e) => setBatchFeedStage(e.target.value)}
              />
            </div>
          </div>

          <div className={styles.actionBar}>
            <button type="submit" className={styles.btnSuccess} disabled={isBusy}>
              {isBusy ? 'Menyimpan...' : 'Simpan Batch ke Lubukan'}
            </button>
          </div>
        </form>
      )}

      {showPopForm && selectedBatch && canManage && (
        <form className={styles.surfaceCard} onSubmit={handleUpdatePopulation}>
          <h2 className={styles.sectionHeading}>
            Update Populasi — {selectedBatch.batchCode} ({selectedBatch.strain})
          </h2>
          <div className={styles.formGrid2}>
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Tambah Mati / Afkir (ekor)</label>
              <input
                type="number"
                min="0"
                max={selectedBatch.currentQty}
                className={styles.textInput}
                value={addDeadQty}
                onChange={(e) => setAddDeadQty(e.target.value)}
              />
            </div>
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Target Umur Rak (hari)</label>
              <input
                type="number"
                min="14"
                max="180"
                className={styles.textInput}
                value={editTargetDays}
                onChange={(e) => setEditTargetDays(e.target.value)}
              />
            </div>
          </div>

          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Tahap Pakan</label>
            <input
              type="text"
              className={styles.textInput}
              value={editFeedStage}
              onChange={(e) => setEditFeedStage(e.target.value)}
            />
          </div>

          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Catatan Batch</label>
            <textarea
              rows={2}
              className={styles.textareaInput}
              value={editBatchNotes}
              onChange={(e) => setEditBatchNotes(e.target.value)}
            />
          </div>

          <div className={styles.actionBar}>
            <button type="submit" className={styles.btnPrimary} disabled={isBusy}>
              {isBusy ? 'Menyimpan...' : 'Simpan Populasi'}
            </button>
          </div>
        </form>
      )}

      {showTransferForm && selectedBatch && canManage && (
        <form className={styles.surfaceCard} onSubmit={handleTransferToRack}>
          <h2 className={styles.sectionHeading}>
            Pindah ke Rak — {selectedBatch.batchCode} ({selectedBatch.strain})
          </h2>
          <div className={styles.segmentedRow2}>
            <button
              type="button"
              className={`${styles.segmentedBtn} ${
                transferMode === 'new' ? styles.segmentedBtnActive : ''
              }`}
              onClick={() => setTransferMode('new')}
            >
              Buat Blok Rak Baru
            </button>
            <button
              type="button"
              className={`${styles.segmentedBtn} ${
                transferMode === 'existing' ? styles.segmentedBtnActive : ''
              }`}
              disabled={racks.length === 0}
              onClick={() => setTransferMode('existing')}
            >
              Gabung Blok Rak ({racks.length})
            </button>
          </div>

          {transferMode === 'new' ? (
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Kode Blok Rak Baru *</label>
              <input
                type="text"
                className={styles.textInput}
                placeholder="Contoh: A001"
                value={rackCode}
                onChange={(e) => setRackCode(e.target.value)}
                required
              />
            </div>
          ) : (
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Pilih Blok Rak Tujuan *</label>
              <select
                className={styles.selectInput}
                value={existingRackGroupId}
                onChange={(e) => setExistingRackGroupId(e.target.value)}
              >
                {racks.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.rackCode} — {r.strain} ({r.currentQty} ekor)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={styles.formGrid2}>
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>
                Jumlah Dipindah (maks {selectedBatch.currentQty}) *
              </label>
              <input
                type="number"
                min="1"
                max={selectedBatch.currentQty}
                className={styles.textInput}
                value={transferQty}
                onChange={(e) => setTransferQty(e.target.value)}
                required
              />
            </div>
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Varian / Ukuran</label>
              <select
                className={styles.selectInput}
                value={transferVariant}
                onChange={(e) => setTransferVariant(e.target.value)}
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
                value={transferGrade}
                onChange={(e) => setTransferGrade(e.target.value)}
              >
                {FISH_GRADE_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Catatan Sortir</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="Soliter botol kaca, progres mutasi..."
              value={transferNotes}
              onChange={(e) => setTransferNotes(e.target.value)}
            />
          </div>

          <div className={styles.actionBar}>
            <button type="submit" className={styles.btnPrimary} disabled={isBusy}>
              {isBusy ? 'Memindah...' : 'Konfirmasi Pindah ke Rak'}
            </button>
          </div>
        </form>
      )}

      <form className={styles.surfaceCard} onSubmit={handleSavePond}>
        <h2 className={styles.sectionHeading}>
          {mode === 'edit' ? 'Identitas Kartu Lubukan' : 'Kartu Lubukan Baru'}
        </h2>

        <div className={styles.formGrid2}>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Kode Lubuk *</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="Contoh: LB-01"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
            />
          </div>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Nama Lubukan *</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="Contoh: Bak Semen Outdoor 1"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
        </div>

        <div className={styles.formGrid2}>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Area / Blok</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="Greenhouse Timur"
              value={blockArea}
              onChange={(e) => setBlockArea(e.target.value)}
            />
          </div>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Kapasitas (ekor)</label>
            <input
              type="number"
              min="1"
              max="100000"
              className={styles.textInput}
              placeholder="400"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Catatan Kolam</label>
          <textarea
            rows={2}
            className={styles.textareaInput}
            placeholder="Catatan kondisi air, aerasi, ukuran kolam..."
            value={pondNotes}
            onChange={(e) => setPondNotes(e.target.value)}
          />
        </div>

        {errMsg && <div className={styles.calloutError}>{errMsg}</div>}

        {mode === 'edit' && canManage && activeBatches.length === 0 && (
          confirmDelete ? (
            <div className={styles.confirmInlineBar}>
              <span className={styles.confirmInlineText}>Hapus kartu lubukan ini permanen?</span>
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
                  onClick={handleDeletePond}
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
                Hapus Lubukan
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
                ? 'Simpan Data Lubuk'
                : 'Buat Kartu Lubukan'}
            </button>
          </div>
        )}
      </form>

      {mode === 'edit' && completedBatches.length > 0 && (
        <section className={styles.surfaceCard}>
          <details className={styles.historyDetails}>
            <summary className={styles.historySummary}>
              Riwayat Batch Selesai ({completedBatches.length})
            </summary>
            <div className={styles.historyList}>
              {completedBatches.map((b) => (
                <div key={b.id} className={styles.historyRow}>
                  <div>
                    <div className={styles.historyTitle}>
                      {b.batchCode} • {b.strain}
                    </div>
                    <div className={styles.historySub}>
                      {b.speciesName} {b.formType ? `(${b.formType})` : ''}
                    </div>
                  </div>
                  <div className={styles.historyMeta}>
                    <span>Awal {b.initialQty}</span>
                    <span>Ke Rak {b.transferredToRackQty}</span>
                    <span>Mati {b.deadOrCulledQty}</span>
                  </div>
                </div>
              ))}
            </div>
          </details>
        </section>
      )}
    </>
  );
}

export default function PondFormClient({ mode = 'create', pondId = null }) {
  const { currentUser, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const backHref = '/tasks?tab=breeding&subtab=ponds';

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [capabilities, setCapabilities] = useState(null);
  const [liveSpecies, setLiveSpecies] = useState([]);
  const [racks, setRacks] = useState([]);
  const [pond, setPond] = useState(null);

  useEffect(() => {
    if (!authLoading && (!currentUser || currentUser.role === 'customer')) {
      router.replace('/tasks');
    }
  }, [authLoading, currentUser, router]);

  const loadData = useCallback(async () => {
    if (authLoading || !currentUser || currentUser.role === 'customer') return;
    try {
      const reqs = [fetch('/api/farm/overview')];
      if (mode === 'edit' && pondId) {
        reqs.push(fetch(`/api/farm/ponds/${pondId}`));
      }
      const [ovRes, oneRes] = await Promise.all(reqs);
      if (ovRes.ok) {
        const ov = await ovRes.json();
        setCapabilities(ov.capabilities || {});
        setLiveSpecies(Array.isArray(ov.liveSpecies) ? ov.liveSpecies : []);
        setRacks(Array.isArray(ov.racks) ? ov.racks : []);
        if (mode === 'create' && ov.capabilities && !ov.capabilities.canManagePonds) {
          setErrorMsg('Anda tidak memiliki izin menambah kartu lubukan.');
        }
      }
      if (mode === 'edit') {
        if (!oneRes || !oneRes.ok) {
          const err = await oneRes?.json().catch(() => ({}));
          setErrorMsg(err?.error || 'Kartu lubukan tidak ditemukan.');
        } else {
          const od = await oneRes.json();
          setPond(od.pond || null);
        }
      }
    } catch {
      setErrorMsg('Gagal memuat data lubukan.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, currentUser, mode, pondId]);

  useEffect(() => {
    if (authLoading || !currentUser || currentUser.role === 'customer') return undefined;
    let cancelled = false;
    async function initData() {
      try {
        const reqs = [fetch('/api/farm/overview')];
        if (mode === 'edit' && pondId) {
          reqs.push(fetch(`/api/farm/ponds/${pondId}`));
        }
        const [ovRes, oneRes] = await Promise.all(reqs);
        if (cancelled) return;
        if (ovRes.ok) {
          const ov = await ovRes.json();
          if (!cancelled) {
            setCapabilities(ov.capabilities || {});
            setLiveSpecies(Array.isArray(ov.liveSpecies) ? ov.liveSpecies : []);
            setRacks(Array.isArray(ov.racks) ? ov.racks : []);
            if (mode === 'create' && ov.capabilities && !ov.capabilities.canManagePonds) {
              setErrorMsg('Anda tidak memiliki izin menambah kartu lubukan.');
            }
          }
        }
        if (mode === 'edit') {
          if (!oneRes || !oneRes.ok) {
            const err = await oneRes?.json().catch(() => ({}));
            if (!cancelled) setErrorMsg(err?.error || 'Kartu lubukan tidak ditemukan.');
          } else {
            const od = await oneRes.json();
            if (!cancelled) setPond(od.pond || null);
          }
        }
      } catch {
        if (!cancelled) setErrorMsg('Gagal memuat data lubukan.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    initData();
    return () => {
      cancelled = true;
    };
  }, [authLoading, currentUser, mode, pondId]);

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
      eyebrow="Breeder • Kolam & Lubuk"
      title={
        mode === 'edit'
          ? pond
            ? `${pond.code} — ${pond.name}`
            : 'Detail Lubukan'
          : 'Tambah Kartu Lubukan Baru'
      }
      backHref={backHref}
    >
      {loading ? (
        <div className={styles.surfaceCard}>
          <p className={styles.helperHint}>Memuat data lubukan...</p>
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
        <InnerPondPage
          key={`${pond?.id || 'create'}-${pond?.updatedAt || ''}-${(pond?.activeBatches || []).map((b) => `${b.id}:${b.currentQty}`).join(',')}`}
          mode={mode}
          pondId={pondId}
          initialPond={pond}
          liveSpecies={liveSpecies}
          racks={racks}
          capabilities={capabilities}
          backHref={backHref}
        />
      )}
    </SubPageShell>
  );
}
