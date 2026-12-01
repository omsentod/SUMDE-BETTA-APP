'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import { useToast } from '@/context/ToastContext';
import { compressImage } from '@/lib/clientImageCompressor';
import styles from './categories.module.css';

export const DEPT_ICON_PRESETS = [
  { label: 'Ikan Hias', value: '/img/tab-dept-fish.svg' },
  { label: 'Peralatan', value: '/img/tab-dept-equipment.svg' },
  { label: 'Pakan & Obat', value: '/img/tab-dept-feed.svg' },
  { label: 'Semua', value: '/img/tab-dept-all.svg' },
];

export const SUB_ICON_PRESETS = [
  { label: 'Cupang', value: '/img/tab-betta-multicolor.svg' },
  { label: 'Channa', value: '/img/tab-channa.svg' },
  { label: 'Guppy', value: '/img/tab-guppy.svg' },
  { label: 'Molly', value: '/img/tab-molly.svg' },
  { label: 'Soliter', value: '/img/tab-sub-soliter.svg' },
  { label: 'Filter', value: '/img/tab-sub-filter.svg' },
  { label: 'Pakan', value: '/img/tab-sub-feed.svg' },
];

export function getDepartmentIcon(slug, isLiveFish, customIcon) {
  if (customIcon && (customIcon.startsWith('/') || customIcon.startsWith('http'))) return customIcon;
  if (slug === 'ikan-hias' || isLiveFish) return '/img/tab-dept-fish.svg';
  if (slug?.includes('alat') || slug?.includes('aquarium') || slug?.includes('peralatan')) return '/img/tab-dept-equipment.svg';
  if (slug?.includes('pakan') || slug?.includes('obat') || slug?.includes('nutrisi')) return '/img/tab-dept-feed.svg';
  return isLiveFish ? '/img/tab-dept-fish.svg' : '/img/tab-dept-equipment.svg';
}

export function getSubCategoryDefaultIcon(slug = '', name = '', customImage = null) {
  if (customImage && (customImage.startsWith('/') || customImage.startsWith('http'))) return customImage;
  const s = `${slug} ${name}`.toLowerCase();
  if (s.includes('cupang') || s.includes('betta')) return '/img/tab-betta-multicolor.svg';
  if (s.includes('channa') || s.includes('chana') || s.includes('snakehead')) return '/img/tab-channa.svg';
  if (s.includes('guppy') || s.includes('gapi')) return '/img/tab-guppy.svg';
  if (s.includes('molly') || s.includes('moli')) return '/img/tab-molly.svg';
  if (s.includes('filter') || s.includes('aerator') || s.includes('pompa')) return '/img/tab-sub-filter.svg';
  if (s.includes('soliter') || s.includes('aquarium') || s.includes('tank')) return '/img/tab-sub-soliter.svg';
  if (s.includes('pakan') || s.includes('pelet') || s.includes('obat') || s.includes('vitamin')) return '/img/tab-sub-feed.svg';
  return '/img/tab-dept-all.svg';
}

/**
 * Reusable compact Add/Edit modal for Department, Jenis (SubCategory), or Sub-Kategori (ProductCategory).
 */
export default function CategoryFormModal({
  open,
  tier, // 'department' | 'jenis' | 'subcategory'
  mode, // 'create' | 'edit'
  item,
  departments = [],
  jenisOptions = [],
  defaultDeptId = '',
  defaultSubId = '',
  onClose,
  onSaved,
}) {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('');
  const [image, setImage] = useState('');
  const [isLiveFish, setIsLiveFish] = useState(true);
  const [departmentId, setDepartmentId] = useState('');
  const [subCategoryId, setSubCategoryId] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Reset form state whenever modal opens
  const [prevKey, setPrevKey] = useState('');
  const currentKey = open ? `${tier}-${mode}-${item?.id || 'new'}-${defaultDeptId}-${defaultSubId}` : '';
  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    if (open) {
      if (mode === 'edit' && item) {
        setName(item.name || '');
        setDescription(item.description || '');
        setIcon(item.icon || '/img/tab-dept-fish.svg');
        setImage(item.image || '');
        setIsLiveFish(Boolean(item.isLiveFish));
        setDepartmentId(item.departmentId || defaultDeptId || '');
        setSubCategoryId(item.subCategoryId || defaultSubId || '');
      } else {
        setName('');
        setDescription('');
        setIcon('/img/tab-dept-fish.svg');
        setImage('');
        setIsLiveFish(true);
        setDepartmentId(defaultDeptId || departments[0]?.id || '');
        setSubCategoryId(defaultSubId || jenisOptions[0]?.id || '');
      }
    }
  }

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleUploadAsset = async (rawFile) => {
    if (!rawFile) return;
    setIsUploading(true);
    try {
      const file = await compressImage(rawFile, { maxWidth: 600, maxHeight: 600, quality: 0.82 });
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengunggah gambar.');
      const uploadedUrl = data.url || (data.files && data.files[0]?.url);
      if (!uploadedUrl) throw new Error('Respon unggah tidak valid.');

      if (tier === 'department') setIcon(uploadedUrl);
      else setImage(uploadedUrl);
      toast.success('Gambar berhasil diunggah.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Nama wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    try {
      let url = '';
      const method = mode === 'create' ? 'POST' : 'PUT';
      let payload = {};

      if (tier === 'department') {
        url = mode === 'create' ? '/api/admin/departments' : `/api/admin/departments/${item.id}`;
        payload = { name, description, icon, isLiveFish };
      } else if (tier === 'jenis') {
        if (!departmentId) {
          toast.error('Departemen induk wajib dipilih.');
          setIsSubmitting(false);
          return;
        }
        url = mode === 'create' ? '/api/admin/subcategories' : `/api/admin/subcategories/${item.id}`;
        payload = { departmentId, name, description, image };
      } else {
        if (!subCategoryId) {
          toast.error('Jenis induk wajib dipilih.');
          setIsSubmitting(false);
          return;
        }
        url = mode === 'create' ? '/api/admin/product-categories' : `/api/admin/product-categories/${item.id}`;
        payload = { subCategoryId, name, description, image };
      }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan data.');

      const label = tier === 'department' ? 'Departemen' : tier === 'jenis' ? 'Jenis produk' : 'Sub-kategori';
      toast.success(mode === 'create' ? `${label} berhasil ditambahkan.` : `${label} berhasil diperbarui.`);
      onClose();
      onSaved?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentAsset = tier === 'department' ? icon : image;

  return (
    <div className={styles.backdropForm} onClick={onClose}>
      <div className={styles.formModalContainer} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className={styles.modalHeaderRow}>
          <div>
            <span className={styles.modalEyebrow}>
              {tier === 'department'
                ? 'Tingkat 1 • Departemen'
                : tier === 'jenis'
                ? 'Tingkat 2 • Jenis / Kategori'
                : 'Tingkat 3 • Sub-Kategori'}
            </span>
            <h3 className={styles.formModalTitle}>
              {mode === 'create'
                ? tier === 'department'
                  ? 'Tambah Departemen'
                  : tier === 'jenis'
                  ? 'Tambah Jenis Baru'
                  : 'Tambah Sub-Kategori'
                : `Edit ${item?.name || ''}`}
            </h3>
          </div>
          <button type="button" className={styles.modalCloseBtn} onClick={onClose} aria-label="Tutup form">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className={styles.modalFormBody}>
          {tier === 'jenis' && departments.length > 0 && (
            <div className={styles.fieldGroup}>
              <label className={styles.compactLabel}>Departemen Induk *</label>
              <select
                className={styles.compactInput}
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                required
              >
                <option value="" disabled>-- Pilih Departemen --</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {tier === 'subcategory' && jenisOptions.length > 0 && (
            <div className={styles.fieldGroup}>
              <label className={styles.compactLabel}>Jenis Induk *</label>
              <select
                className={styles.compactInput}
                value={subCategoryId}
                onChange={(e) => setSubCategoryId(e.target.value)}
                required
              >
                <option value="" disabled>-- Pilih Jenis --</option>
                {jenisOptions.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={styles.fieldGroup}>
            <label className={styles.compactLabel}>
              {tier === 'department'
                ? 'Nama Departemen *'
                : tier === 'jenis'
                ? 'Nama Jenis / Kategori *'
                : 'Nama Sub-Kategori *'}
            </label>
            <input
              type="text"
              className={styles.compactInput}
              placeholder={
                tier === 'department'
                  ? 'Cth: Ikan Hias, Peralatan & Aquarium'
                  : tier === 'jenis'
                  ? 'Cth: Cupang (Betta), Channa, Filter'
                  : 'Cth: Plakat, Halfmoon, Crowntail, Giant'
              }
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              required
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.compactLabel}>Deskripsi (Opsional)</label>
            <input
              type="text"
              className={styles.compactInput}
              placeholder="Keterangan singkat produk"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.compactLabel}>
              {tier === 'department' ? 'Ikon Tab Departemen' : 'Ikon / Gambar (Opsional)'}
            </label>

            {tier !== 'subcategory' && (
              <div className={styles.presetChipsList}>
                {(tier === 'department' ? DEPT_ICON_PRESETS : SUB_ICON_PRESETS).map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    className={`${styles.presetChip} ${currentAsset === preset.value ? styles.presetChipActive : ''}`}
                    onClick={() => (tier === 'department' ? setIcon(preset.value) : setImage(preset.value))}
                  >
                    <Image src={preset.value} width={14} height={14} unoptimized alt="" />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            )}

            <div className={styles.iconUploadRow}>
              {currentAsset && (
                <div className={styles.previewBox}>
                  <Image src={currentAsset} width={20} height={20} unoptimized alt="" className={styles.itemThumbImg} />
                  <button
                    type="button"
                    className={styles.clearIconBtn}
                    onClick={() => (tier === 'department' ? setIcon('') : setImage(''))}
                    aria-label="Hapus gambar"
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>
              )}
              <label className={styles.uploadBtn}>
                <input type="file" accept="image/*" onChange={(e) => handleUploadAsset(e.target.files[0])} hidden />
                <span>{isUploading ? 'Mengunggah...' : 'Upload'}</span>
              </label>
              <input
                type="text"
                placeholder="Path / URL..."
                value={currentAsset}
                onChange={(e) => (tier === 'department' ? setIcon(e.target.value) : setImage(e.target.value))}
                className={`${styles.compactInput} ${styles.compactInputFlex}`}
              />
            </div>
          </div>

          {tier === 'department' && (
            <label className={styles.toggleRow}>
              <span>Kategori Ikan Hidup (Live Fish)</span>
              <input
                type="checkbox"
                checked={isLiveFish}
                onChange={(e) => setIsLiveFish(e.target.checked)}
              />
            </label>
          )}

          <div className={styles.modalFooterActions}>
            <button type="button" onClick={onClose} className={styles.btnOutlineCompact}>
              Batal
            </button>
            <button type="submit" disabled={isSubmitting} className={styles.btnPrimaryCompact}>
              {isSubmitting ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
