'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import {
  ACTIVE_BREEDING_STATUSES,
  BREEDING_STATUS_LABELS,
  FISH_FORM_OPTIONS,
  summarizeContainerAvailability,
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

function InnerBreedingForm({
  mode,
  programId,
  initialProgram,
  allPrograms,
  liveSpecies,
  ponds,
  capabilities,
  backHref,
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [containerCode, setContainerCode] = useState(() => initialProgram?.containerCode || '');
  const initialSubId = initialProgram?.subCategoryId || liveSpecies?.[0]?.id || '';
  const initialSpeciesObj = liveSpecies?.find((s) => s.id === initialSubId) || liveSpecies?.[0] || null;
  const initialMatchedCat =
    initialSpeciesObj?.categories?.find((c) => c.id === initialProgram?.productCategoryId) ||
    initialSpeciesObj?.categories?.find(
      (c) => c.name.toLowerCase() === String(initialProgram?.formType || '').trim().toLowerCase()
    ) ||
    (!initialProgram ? initialSpeciesObj?.categories?.[0] : null) ||
    null;

  const [subCategoryId, setSubCategoryId] = useState(initialSubId);
  const [speciesName, setSpeciesName] = useState(
    () => initialProgram?.speciesName || initialSpeciesObj?.name || 'Cupang (Betta)'
  );
  const [productCategoryId, setProductCategoryId] = useState(initialMatchedCat?.id || '');
  const [strain, setStrain] = useState(() => initialProgram?.strain || '');
  const [formType, setFormType] = useState(
    () => initialMatchedCat?.name || initialProgram?.formType || FISH_FORM_OPTIONS[0]
  );
  const [sireInfo, setSireInfo] = useState(() => initialProgram?.sireInfo || '');
  const [damInfo, setDamInfo] = useState(() => initialProgram?.damInfo || '');
  const [pairingDate, setPairingDate] = useState(() =>
    toDateInput(initialProgram?.pairingDate, 0)
  );
  const [expectedHatchDate, setExpectedHatchDate] = useState(() =>
    toDateInput(initialProgram?.expectedHatchDate, 3)
  );
  const [status, setStatus] = useState(() => initialProgram?.status || 'PAIRING');
  const [notes, setNotes] = useState(() => initialProgram?.notes || '');

  // Pour-to-pond inline state
  const currentSpeciesLower = (initialProgram?.speciesName || speciesName || '').trim().toLowerCase();
  const currentSubCategoryId = initialProgram?.subCategoryId || subCategoryId || null;
  const availablePonds = (ponds || []).filter((p) => {
    if (!p.hasActiveBatch) return true;
    const sameSpecies =
      p.subCategoryId && currentSubCategoryId
        ? p.subCategoryId === currentSubCategoryId
        : !p.speciesName || p.speciesName.trim().toLowerCase() === currentSpeciesLower;
    if (!sameSpecies) return false;
    return p.capacity == null || (p.remainingCapacity ?? 0) > 0;
  });
  const [showPourSection, setShowPourSection] = useState(false);
  const [pourTargetMode, setPourTargetMode] = useState(() =>
    availablePonds.length > 0 ? 'existing' : 'new'
  );
  const [pourPondId, setPourPondId] = useState(() => availablePonds[0]?.id || '');
  const [newPondCode, setNewPondCode] = useState('');
  const [newPondName, setNewPondName] = useState('');
  const [newPondBlockArea, setNewPondBlockArea] = useState('');
  const [newPondCapacity, setNewPondCapacity] = useState('');
  const [pourQty, setPourQty] = useState('150');
  const [pourHatchDate, setPourHatchDate] = useState(() =>
    toDateInput(initialProgram?.hatchDate || initialProgram?.expectedHatchDate, 0)
  );
  const [targetMoveAgeDays, setTargetMoveAgeDays] = useState('45');
  const [feedStage, setFeedStage] = useState('Artemia / Kutu Air');

  const [isBusy, setIsBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const isPoured = initialProgram?.status === 'POURED_TO_POND';
  const canPour =
    mode === 'edit' &&
    !isPoured &&
    initialProgram?.status !== 'FAILED' &&
    (capabilities?.canManageProgram || capabilities?.canManagePonds);

  const activeSpeciesObj = liveSpecies.find((s) => s.id === subCategoryId) || null;
  const activeCategories = activeSpeciesObj?.categories || [];

  const handleSpeciesChange = (nextSubId) => {
    setSubCategoryId(nextSubId);
    const found = liveSpecies.find((s) => s.id === nextSubId);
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
  };

  const effectiveStatus = mode === 'edit' ? (isPoured ? 'POURED_TO_POND' : status) : 'PAIRING';
  const { activeContainerMap, reusableContainers } = summarizeContainerAvailability(
    (allPrograms || []).filter((p) => p.id !== programId)
  );
  const normalizedContainerCode = containerCode.trim().toLowerCase();
  const conflictingProgram =
    normalizedContainerCode && ACTIVE_BREEDING_STATUSES.includes(effectiveStatus)
      ? activeContainerMap.get(normalizedContainerCode) || null
      : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!containerCode.trim() || !strain.trim() || !sireInfo.trim() || !damInfo.trim()) {
      setErrMsg('Kode ember, strain, indukan jantan, dan indukan betina wajib diisi.');
      return;
    }
    if (conflictingProgram) {
      setErrMsg(
        `Nomor ember ${conflictingProgram.containerCode} sedang dipakai batch aktif ${conflictingProgram.batchCode} (${conflictingProgram.strain}). Gunakan nomor lain atau selesaikan siklus tersebut dulu.`
      );
      return;
    }
    setIsBusy(true);
    setErrMsg('');
    try {
      const url = mode === 'edit' ? `/api/farm/breeding/${programId}` : '/api/farm/breeding';
      const method = mode === 'edit' ? 'PATCH' : 'POST';
      const payload = {
        containerCode: containerCode.trim(),
        subCategoryId: subCategoryId || null,
        speciesName: speciesName.trim() || 'Cupang (Betta)',
        productCategoryId: productCategoryId || null,
        strain: strain.trim(),
        formType,
        sireInfo: sireInfo.trim(),
        damInfo: damInfo.trim(),
        pairingDate,
        expectedHatchDate,
        notes: notes.trim() || null,
      };
      if (mode === 'edit' && !isPoured) {
        payload.status = status;
      }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal menyimpan program breeding.');
        return;
      }
      toast.success(mode === 'edit' ? 'Program breeding diperbarui.' : 'Program ember baru dibuat.');
      router.push(backHref);
      router.refresh();
    } catch {
      setErrMsg('Koneksi ke server bermasalah.');
    } finally {
      setIsBusy(false);
    }
  };

  const selectedAvailablePond =
    availablePonds.find((p) => p.id === pourPondId) || availablePonds[0] || null;
  const parsedPourQty = Number.parseInt(pourQty, 10) || 0;
  const parsedNewPondCapacity = newPondCapacity ? Number.parseInt(newPondCapacity, 10) : null;

  const isExistingOverCapacity =
    pourTargetMode === 'existing' &&
    selectedAvailablePond?.capacity != null &&
    (selectedAvailablePond.totalCurrentQty || 0) + parsedPourQty > selectedAvailablePond.capacity;

  const isNewOverCapacity =
    pourTargetMode === 'new' &&
    parsedNewPondCapacity !== null &&
    parsedNewPondCapacity > 0 &&
    parsedPourQty > parsedNewPondCapacity;

  const handlePourSubmit = async (e) => {
    e.preventDefault();
    if (pourTargetMode === 'existing' && !selectedAvailablePond?.id) {
      setErrMsg('Pilih lubuk tujuan atau buat kartu lubuk baru.');
      return;
    }
    if (pourTargetMode === 'new' && (!newPondCode.trim() || !newPondName.trim())) {
      setErrMsg('Kode dan nama lubukan baru wajib diisi.');
      return;
    }
    if (isExistingOverCapacity) {
      setErrMsg(
        `Kapasitas lubuk ${selectedAvailablePond.code} tidak cukup (sisa ${selectedAvailablePond.remainingCapacity} ekor).`
      );
      return;
    }
    if (isNewOverCapacity) {
      setErrMsg(
        `Kapasitas lubuk baru (${parsedNewPondCapacity} ekor) lebih kecil dari jumlah burayak (${parsedPourQty} ekor).`
      );
      return;
    }
    setIsBusy(true);
    setErrMsg('');
    try {
      const body = {
        initialQty: parsedPourQty || 100,
        hatchDate: pourHatchDate,
        targetMoveAgeDays: Number.parseInt(targetMoveAgeDays, 10) || 45,
        feedStage: feedStage.trim() || 'Artemia / Kutu Air',
      };
      if (pourTargetMode === 'existing') {
        body.pondId = selectedAvailablePond.id;
      } else {
        body.newPondCode = newPondCode.trim();
        body.newPondName = newPondName.trim();
        body.newPondBlockArea = newPondBlockArea.trim() || null;
        if (parsedNewPondCapacity && parsedNewPondCapacity > 0) {
          body.newPondCapacity = parsedNewPondCapacity;
        }
      }

      const res = await fetch(`/api/farm/breeding/${programId}/pour`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal menuang burayak ke lubukan.');
        return;
      }
      toast.success('Burayak berhasil dituang ke lubukan.');
      router.push('/tasks?tab=breeding&subtab=ponds');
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
      const res = await fetch(`/api/farm/breeding/${programId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(data.error || 'Gagal menghapus program breeding.');
        setConfirmDelete(false);
        return;
      }
      toast.success('Program breeding dihapus.');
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
      {mode === 'edit' && initialProgram && (
        <section className={styles.surfaceCard}>
          <div className={styles.badgeRow}>
            <span className={styles.pillNeutral}>Ember {initialProgram.containerCode}</span>
            <span className={styles.pillNeutral}>ID {initialProgram.batchCode}</span>
            <span className={isPoured ? styles.pillSuccess : styles.pillWarning}>
              {BREEDING_STATUS_LABELS[initialProgram.status] || initialProgram.status}
            </span>
          </div>
          <div className={styles.metaGrid2}>
            <div className={styles.metaBox}>
              <span className={styles.metaLabel}>Tanggal Pairing</span>
              <span className={styles.metaValue}>{formatDateID(initialProgram.pairingDate)}</span>
            </div>
            <div className={styles.metaBox}>
              <span className={styles.metaLabel}>Est. Menetas</span>
              <span className={styles.metaValue}>
                {formatDateID(initialProgram.expectedHatchDate)}
              </span>
            </div>
          </div>

          {canPour && (
            <div className={styles.actionBar}>
              <button
                type="button"
                className={showPourSection ? styles.btnSecondary : styles.btnSuccess}
                onClick={() => setShowPourSection((v) => !v)}
              >
                {showPourSection ? 'Tutup Form Tuang' : 'Tuang Anak ke Lubukan'}
              </button>
            </div>
          )}
        </section>
      )}

      {showPourSection && canPour && (
        <form className={styles.surfaceCard} onSubmit={handlePourSubmit}>
          <h2 className={styles.sectionHeading}>Tuang Ember ke Kolam / Lubukan</h2>
          <div className={styles.segmentedRow2}>
            <button
              type="button"
              className={`${styles.segmentedBtn} ${
                pourTargetMode === 'existing' ? styles.segmentedBtnActive : ''
              }`}
              disabled={availablePonds.length === 0}
              onClick={() => setPourTargetMode('existing')}
            >
              Lubuk Tersedia ({availablePonds.length})
            </button>
            <button
              type="button"
              className={`${styles.segmentedBtn} ${
                pourTargetMode === 'new' ? styles.segmentedBtnActive : ''
              }`}
              onClick={() => setPourTargetMode('new')}
            >
              Buat Lubuk Baru
            </button>
          </div>

          {pourTargetMode === 'existing' ? (
            <>
              <div className={styles.formField}>
                <label className={styles.fieldLabel}>Pilih Lubukan Tujuan *</label>
                <select
                  className={styles.selectInput}
                  value={selectedAvailablePond?.id || ''}
                  onChange={(e) => setPourPondId(e.target.value)}
                  required
                >
                  {availablePonds.map((p) => {
                    const summary = !p.hasActiveBatch
                      ? `Kosong${p.capacity ? ` · Kap. ${p.capacity}` : ''}`
                      : `${p.totalCurrentQty}${p.capacity ? `/${p.capacity}` : ''} ekor · ${p.activeBatchCount} batch · ${p.strainSummary || p.speciesName}`;
                    return (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.name} ({summary})
                      </option>
                    );
                  })}
                </select>
              </div>

              {selectedAvailablePond && (
                <div className={styles.pondPreviewBox}>
                  <div className={styles.pondPreviewHeader}>
                    <strong>
                      {selectedAvailablePond.hasActiveBatch
                        ? `Gabung Batch ke ${selectedAvailablePond.code}`
                        : `Lubuk ${selectedAvailablePond.code} Siap Diisi`}
                    </strong>
                    <span className={styles.pondPreviewStat}>
                      {selectedAvailablePond.totalCurrentQty || 0} + {parsedPourQty} ={' '}
                      {(selectedAvailablePond.totalCurrentQty || 0) + parsedPourQty}
                      {selectedAvailablePond.capacity != null
                        ? ` / ${selectedAvailablePond.capacity} ekor`
                        : ' ekor'}
                    </span>
                  </div>

                  {selectedAvailablePond.hasActiveBatch && (
                    <div className={styles.pondPreviewList}>
                      {(selectedAvailablePond.activeBatches || []).map((b) => (
                        <div key={b.id} className={styles.pondPreviewRow}>
                          <span>
                            {b.batchCode} · {b.strain}
                          </span>
                          <span>
                            {b.currentQty} ekor ({b.computedAgeLabel})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {selectedAvailablePond.hasActiveBatch &&
                    strain.trim() &&
                    (selectedAvailablePond.activeBatches || []).some(
                      (b) => (b.strain || '').trim().toLowerCase() !== strain.trim().toLowerCase()
                    ) && (
                      <div className={styles.pondPreviewNote}>
                        Gabung beda strain ({selectedAvailablePond.strainSummary} + {strain.trim()}).
                        Setiap batch tetap tercatat terpisah pada histori lubuk.
                      </div>
                    )}

                  {(() => {
                    const incomingTime = pourHatchDate ? new Date(pourHatchDate).getTime() : NaN;
                    if (!selectedAvailablePond.hasActiveBatch || Number.isNaN(incomingTime)) {
                      return null;
                    }
                    const gaps = (selectedAvailablePond.activeBatches || [])
                      .map((b) => (b.hatchDate ? Math.round(Math.abs(incomingTime - new Date(b.hatchDate).getTime()) / 86400000) : 0));
                    const maxGap = gaps.length > 0 ? Math.max(...gaps) : 0;
                    if (maxGap <= 7) return null;
                    return (
                      <div className={styles.pondPreviewWarn}>
                        Selisih umur tetas sekitar {maxGap} hari dari batch yang sudah ada. Pastikan ukuran burayak seimbang agar aman dari kanibalisme.
                      </div>
                    );
                  })()}

                  {isExistingOverCapacity && (
                    <div className={styles.pondPreviewDanger}>
                      Jumlah melebihi sisa kapasitas lubuk ({selectedAvailablePond.remainingCapacity} ekor).
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className={styles.formGrid2}>
              <div className={styles.formField}>
                <label className={styles.fieldLabel}>Kode Lubuk Baru *</label>
                <input
                  type="text"
                  className={styles.textInput}
                  placeholder="Contoh: LB-05"
                  value={newPondCode}
                  onChange={(e) => setNewPondCode(e.target.value)}
                  required
                />
              </div>
              <div className={styles.formField}>
                <label className={styles.fieldLabel}>Nama Lubukan *</label>
                <input
                  type="text"
                  className={styles.textInput}
                  placeholder="Contoh: Kolam Pembesaran 5"
                  value={newPondName}
                  onChange={(e) => setNewPondName(e.target.value)}
                  required
                />
              </div>
              <div className={styles.formField}>
                <label className={styles.fieldLabel}>Area / Blok</label>
                <input
                  type="text"
                  className={styles.textInput}
                  placeholder="Blok Tengah"
                  value={newPondBlockArea}
                  onChange={(e) => setNewPondBlockArea(e.target.value)}
                />
              </div>
              <div className={styles.formField}>
                <label className={styles.fieldLabel}>Kapasitas Maksimal (ekor)</label>
                <input
                  type="number"
                  min="1"
                  max="50000"
                  className={styles.textInput}
                  placeholder="Opsional, misal: 1000"
                  value={newPondCapacity}
                  onChange={(e) => setNewPondCapacity(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className={styles.formGrid2}>
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Estimasi Burayak (ekor) *</label>
              <input
                type="number"
                min="1"
                max="50000"
                className={styles.textInput}
                value={pourQty}
                onChange={(e) => setPourQty(e.target.value)}
                required
              />
            </div>
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Tanggal Menetas (Umur Hari 0) *</label>
              <input
                type="date"
                className={styles.textInput}
                value={pourHatchDate}
                onChange={(e) => setPourHatchDate(e.target.value)}
                required
              />
            </div>
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Target Umur Masuk Rak (hari)</label>
              <input
                type="number"
                min="14"
                max="180"
                className={styles.textInput}
                value={targetMoveAgeDays}
                onChange={(e) => setTargetMoveAgeDays(e.target.value)}
              />
            </div>
            <div className={styles.formField}>
              <label className={styles.fieldLabel}>Tahap Pakan</label>
              <input
                type="text"
                className={styles.textInput}
                value={feedStage}
                onChange={(e) => setFeedStage(e.target.value)}
              />
            </div>
          </div>

          <div className={styles.actionBar}>
            <button type="submit" className={styles.btnSuccess} disabled={isBusy}>
              {isBusy ? 'Memproses...' : 'Konfirmasi Tuang ke Lubukan'}
            </button>
          </div>
        </form>
      )}

      <form className={styles.surfaceCard} onSubmit={handleSubmit}>
        <h2 className={styles.sectionHeading}>
          {mode === 'edit' ? 'Data Media Ember Breeding' : 'Program Ember Breeding Baru'}
        </h2>

        <div className={styles.formGrid2}>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Nomor / Kode Ember Fisik *</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="Contoh: EMB-01"
              value={containerCode}
              onChange={(e) => setContainerCode(e.target.value)}
              required
            />
            {conflictingProgram && (
              <div className={styles.pondPreviewDanger}>
                Sedang dipakai siklus aktif {conflictingProgram.batchCode} ({conflictingProgram.strain}).
              </div>
            )}
            {reusableContainers.length > 0 && ACTIVE_BREEDING_STATUSES.includes(effectiveStatus) && (
              <div className={styles.containerPickWrap}>
                <span className={styles.containerPickLabel}>Ember kosong siap pakai ulang:</span>
                <div className={styles.containerPickRow}>
                  {reusableContainers.map((codeOption) => {
                    const isPicked =
                      containerCode.trim().toLowerCase() === codeOption.toLowerCase();
                    return (
                      <button
                        key={codeOption}
                        type="button"
                        className={`${styles.containerPickChip} ${
                          isPicked ? styles.containerPickChipActive : ''
                        }`}
                        onClick={() => setContainerCode(codeOption)}
                      >
                        {codeOption}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Jenis Ikan *</label>
            <select
              className={styles.selectInput}
              value={subCategoryId}
              onChange={(e) => handleSpeciesChange(e.target.value)}
            >
              {liveSpecies.length === 0 ? (
                <option value="">Cupang (Betta)</option>
              ) : (
                liveSpecies.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.name}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        <div className={styles.formGrid2}>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Strain / Warna *</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="Contoh: Avatar Copper Gold"
              value={strain}
              onChange={(e) => setStrain(e.target.value)}
              required
            />
          </div>

          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Sub-Kategori / Form Ekor</label>
            {activeCategories.length > 0 ? (
              <select
                className={styles.selectInput}
                value={productCategoryId}
                onChange={(e) => {
                  const cid = e.target.value;
                  setProductCategoryId(cid);
                  const cat = activeCategories.find((c) => c.id === cid);
                  if (cat) setFormType(cat.name);
                }}
              >
                {activeCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            ) : (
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
            )}
          </div>
        </div>

        <div className={styles.formGrid2}>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Indukan Jantan (Sire) *</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="Contoh: Avatar Galaxy F2"
              value={sireInfo}
              onChange={(e) => setSireInfo(e.target.value)}
              required
            />
          </div>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Indukan Betina (Dam) *</label>
            <input
              type="text"
              className={styles.textInput}
              placeholder="Contoh: Copper Strong Female"
              value={damInfo}
              onChange={(e) => setDamInfo(e.target.value)}
              required
            />
          </div>
        </div>

        <div className={styles.formGrid2}>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Tanggal Pasang (Pairing)</label>
            <input
              type="date"
              className={styles.textInput}
              value={pairingDate}
              onChange={(e) => setPairingDate(e.target.value)}
              required
            />
          </div>
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Perkiraan Menetas</label>
            <input
              type="date"
              className={styles.textInput}
              value={expectedHatchDate}
              onChange={(e) => setExpectedHatchDate(e.target.value)}
              required
            />
          </div>
        </div>

        {mode === 'edit' && !isPoured && (
          <div className={styles.formField}>
            <label className={styles.fieldLabel}>Status Tahap Ember</label>
            <select
              className={styles.selectInput}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="PAIRING">{BREEDING_STATUS_LABELS.PAIRING}</option>
              <option value="EGGS_LAID">{BREEDING_STATUS_LABELS.EGGS_LAID}</option>
              <option value="HATCHED">{BREEDING_STATUS_LABELS.HATCHED}</option>
              <option value="FAILED">{BREEDING_STATUS_LABELS.FAILED}</option>
            </select>
          </div>
        )}

        <div className={styles.formField}>
          <label className={styles.fieldLabel}>Catatan</label>
          <textarea
            rows={3}
            className={styles.textareaInput}
            placeholder="Kondisi busa, ketapang, perlakuan..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        {errMsg && <div className={styles.calloutError}>{errMsg}</div>}

        {mode === 'edit' && capabilities?.canManageProgram && !isPoured && (
          confirmDelete ? (
            <div className={styles.confirmInlineBar}>
              <span className={styles.confirmInlineText}>
                Hapus kartu program ember ini secara permanen?
              </span>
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
                Hapus Program
              </button>
            </div>
          )
        )}

        {capabilities?.canManageProgram && (
          <div className={styles.actionBar}>
            <Link href={backHref} className={styles.btnSecondary}>
              Kembali
            </Link>
            <button type="submit" className={styles.btnPrimary} disabled={isBusy}>
              {isBusy
                ? 'Menyimpan...'
                : mode === 'edit'
                ? 'Simpan Perubahan'
                : 'Buat Program Ember'}
            </button>
          </div>
        )}
      </form>
    </>
  );
}

export default function ProgramFormClient({ mode = 'create', programId = null }) {
  const { currentUser, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const backHref = '/tasks?tab=breeding&subtab=program';

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [capabilities, setCapabilities] = useState(null);
  const [liveSpecies, setLiveSpecies] = useState([]);
  const [ponds, setPonds] = useState([]);
  const [allPrograms, setAllPrograms] = useState([]);
  const [program, setProgram] = useState(null);

  useEffect(() => {
    if (!authLoading && (!currentUser || currentUser.role === 'customer')) {
      router.replace('/tasks');
    }
  }, [authLoading, currentUser, router]);

  const loadData = useCallback(async () => {
    if (authLoading || !currentUser || currentUser.role === 'customer') return;
    try {
      const reqs = [fetch('/api/farm/overview')];
      if (mode === 'edit' && programId) {
        reqs.push(fetch(`/api/farm/breeding/${programId}`));
      }
      const [ovRes, oneRes] = await Promise.all(reqs);
      if (ovRes.ok) {
        const ov = await ovRes.json();
        setCapabilities(ov.capabilities || {});
        setLiveSpecies(Array.isArray(ov.liveSpecies) ? ov.liveSpecies : []);
        setPonds(Array.isArray(ov.ponds) ? ov.ponds : []);
        setAllPrograms(Array.isArray(ov.breedingPrograms) ? ov.breedingPrograms : []);
        if (mode === 'create' && ov.capabilities && !ov.capabilities.canManageProgram) {
          setErrorMsg('Anda tidak memiliki izin membuat Program Breeding.');
        }
      }
      if (mode === 'edit') {
        if (!oneRes || !oneRes.ok) {
          const err = await oneRes?.json().catch(() => ({}));
          setErrorMsg(err?.error || 'Program breeding tidak ditemukan.');
        } else {
          const od = await oneRes.json();
          setProgram(od.program || null);
        }
      }
    } catch {
      setErrorMsg('Gagal memuat data breeding.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, currentUser, mode, programId]);

  useEffect(() => {
    if (authLoading || !currentUser || currentUser.role === 'customer') return undefined;
    let cancelled = false;
    async function initData() {
      try {
        const reqs = [fetch('/api/farm/overview')];
        if (mode === 'edit' && programId) {
          reqs.push(fetch(`/api/farm/breeding/${programId}`));
        }
        const [ovRes, oneRes] = await Promise.all(reqs);
        if (cancelled) return;
        if (ovRes.ok) {
          const ov = await ovRes.json();
          if (!cancelled) {
            setCapabilities(ov.capabilities || {});
            setLiveSpecies(Array.isArray(ov.liveSpecies) ? ov.liveSpecies : []);
            setPonds(Array.isArray(ov.ponds) ? ov.ponds : []);
            setAllPrograms(Array.isArray(ov.breedingPrograms) ? ov.breedingPrograms : []);
            if (mode === 'create' && ov.capabilities && !ov.capabilities.canManageProgram) {
              setErrorMsg('Anda tidak memiliki izin membuat Program Breeding.');
            }
          }
        }
        if (mode === 'edit') {
          if (!oneRes || !oneRes.ok) {
            const err = await oneRes?.json().catch(() => ({}));
            if (!cancelled) setErrorMsg(err?.error || 'Program breeding tidak ditemukan.');
          } else {
            const od = await oneRes.json();
            if (!cancelled) setProgram(od.program || null);
          }
        }
      } catch {
        if (!cancelled) setErrorMsg('Gagal memuat data breeding.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    initData();
    return () => {
      cancelled = true;
    };
  }, [authLoading, currentUser, mode, programId]);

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
      eyebrow="Breeder • Program Ember"
      title={
        mode === 'edit'
          ? program
            ? `${program.containerCode} — ${program.strain}`
            : 'Detail Program Ember'
          : 'Buat Program Breeding Baru'
      }
      backHref={backHref}
    >
      {loading ? (
        <div className={styles.surfaceCard}>
          <p className={styles.helperHint}>Memuat data program breeding...</p>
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
        <InnerBreedingForm
          key={`${program?.id || 'create'}-${program?.updatedAt || ''}`}
          mode={mode}
          programId={programId}
          initialProgram={program}
          allPrograms={allPrograms}
          liveSpecies={liveSpecies}
          ponds={ponds}
          capabilities={capabilities}
          backHref={backHref}
        />
      )}
    </SubPageShell>
  );
}
