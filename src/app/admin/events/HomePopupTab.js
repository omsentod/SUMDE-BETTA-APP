'use client';

import { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import AdminConfirmModal, { useConfirmModal } from '@/components/admin/AdminConfirmModal';
import { useToast } from '@/context/ToastContext';
import { compressImage } from '@/lib/clientImageCompressor';
import styles from './adminEvents.module.css';

const FREQUENCY_LABELS = {
  SESSION: 'Sekali per sesi',
  DAILY: 'Sekali per 24 jam',
  WEEKLY: 'Sekali per 7 hari',
};

const emptyPopupForm = () => ({
  title: '',
  description: '',
  image: '/img/betta-2.png',
  targetUrl: '/produk',
  buttonText: 'Lihat Penawaran',
  frequency: 'DAILY',
  delaySeconds: 3,
  priority: 0,
  isActive: true,
  startDate: '',
  endDate: '',
});

const formatDateInput = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function HomePopupTab({
  canCreate,
  canUpdate,
  canDelete,
  isAddOpen = false,
  onCloseAdd,
  onCountChange,
}) {
  const { toast } = useToast();
  const confirm = useConfirmModal();

  const [popups, setPopups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [currentEdit, setCurrentEdit] = useState(null);
  const [form, setForm] = useState(emptyPopupForm);
  const [saving, setSaving] = useState(false);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const fetchInitialPopups = async () => {
      try {
        const res = await fetch('/api/home-popups', { cache: 'no-store' });
        if (!cancelled && res.ok) {
          const data = await res.json();
          setPopups(data);
          onCountChange?.(data.length);
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchInitialPopups();
    return () => {
      cancelled = true;
    };
  }, [onCountChange]);

  useEffect(() => {
    onCountChange?.(popups.length);
  }, [popups.length, onCountChange]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return popups;
    return popups.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    );
  }, [popups, search]);

  const handleFileUpload = async (e) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    setIsUploading(true);
    setUploadError('');
    try {
      const file = await compressImage(rawFile, { maxWidth: 1200, maxHeight: 1200, quality: 0.85 });
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengunggah gambar poster.');
      setForm((prev) => ({ ...prev, image: data.url }));
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const openEdit = (popup) => {
    setCurrentEdit(popup);
    setForm({
      title: popup.title,
      description: popup.description,
      image: popup.image,
      targetUrl: popup.targetUrl,
      buttonText: popup.buttonText || 'Lihat Penawaran',
      frequency: popup.frequency || 'DAILY',
      delaySeconds: Number.isFinite(popup.delaySeconds) ? popup.delaySeconds : 3,
      priority: Number.isFinite(popup.priority) ? popup.priority : 0,
      isActive: popup.isActive,
      startDate: formatDateInput(popup.startDate),
      endDate: formatDateInput(popup.endDate),
    });
    setUploadError('');
    if (onCloseAdd) onCloseAdd();
    setIsEditOpen(true);
  };

  const closeModal = () => {
    if (onCloseAdd) onCloseAdd();
    setIsEditOpen(false);
    setCurrentEdit(null);
    setUploadError('');
    setForm(emptyPopupForm());
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        delaySeconds: Number(form.delaySeconds) || 0,
        priority: Number(form.priority) || 0,
      };
      const isEdit = Boolean(isEditOpen && currentEdit);
      const res = await fetch('/api/home-popups', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isEdit ? { id: currentEdit.id, ...payload } : payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan pop-up.');

      if (isEdit) {
        setPopups((prev) => prev.map((p) => (p.id === currentEdit.id ? data : p)));
        toast.success('Pop-up beranda berhasil diperbarui.');
      } else {
        setPopups((prev) => [data, ...prev]);
        toast.success('Pop-up beranda baru berhasil ditambahkan.');
      }
      closeModal();
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan pop-up.');
    } finally {
      setSaving(false);
    }
  };

  const askDelete = (popup) => {
    confirm.open({
      title: 'Hapus Pop-up Beranda',
      desc: `Pindahkan pop-up "${popup.title}" ke Recycle Bin?`,
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/home-popups?id=${popup.id}`, { method: 'DELETE' });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Gagal menghapus pop-up.');
          setPopups((prev) => prev.filter((p) => p.id !== popup.id));
          toast.success(`Pop-up "${popup.title}" berhasil dipindahkan ke Recycle Bin.`);
        } catch (err) {
          toast.error(err.message || 'Gagal menghapus pop-up.');
        }
      },
    });
  };

  const getStatusBadge = (popup) => {
    const now = new Date();
    const start = popup.startDate ? new Date(popup.startDate) : null;
    const end = popup.endDate ? new Date(popup.endDate) : null;
    if (!popup.isActive) return { cls: styles.pillMuted, label: 'Nonaktif' };
    if (start && start > now) return { cls: styles.pillInfo, label: 'Terjadwal' };
    if (end && end < now) return { cls: styles.pillWarning, label: 'Selesai' };
    return { cls: styles.pillSuccess, label: 'Aktif' };
  };

  const isModalOpen = (isAddOpen && canCreate) || isEditOpen;

  return (
    <>
      <div className={styles.toolbar}>
        <div className={styles.searchWrap}>
          <svg className={styles.searchIcon} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            placeholder="Cari judul atau deskripsi pop-up..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={styles.searchInputCompact}
          />
        </div>

        <div className={styles.filterGroup}>
          <span className={styles.resultCountText}>{filtered.length} pop-up</span>
        </div>
      </div>

      {loading ? (
        <div className={styles.loadingWrap}>
          <div className={styles.spinner} />
          <span>Memuat daftar pop-up beranda...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className={styles.emptyCard}>
          <svg className={styles.emptyIcon} width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path d="M7 8h10" />
            <path d="M7 12h6" />
          </svg>
          <h3 className={styles.emptyTitle}>
            {search ? 'Pop-up tidak ditemukan' : 'Belum ada pop-up beranda'}
          </h3>
          <p className={styles.emptyDesc}>
            {search
              ? `Tidak ada pop-up yang cocok dengan "${search}".`
              : 'Tambahkan pop-up untuk pengumuman diskon atau peluncuran produk baru saat pengunjung membuka beranda.'}
          </p>
        </div>
      ) : (
        <>
          <div className={styles.desktopTableWrap}>
            <table className={styles.compactTable}>
              <thead>
                <tr>
                  <th className={styles.thIdx}>No.</th>
                  <th>Poster &amp; Judul</th>
                  <th>Link Tujuan</th>
                  <th>Aturan Tampil</th>
                  <th>Status</th>
                  <th className={styles.thRight}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((popup, index) => {
                  const status = getStatusBadge(popup);
                  return (
                    <tr key={popup.id} className={styles.tableRowHover}>
                      <td className={styles.tdIdx}>{index + 1}</td>
                      <td>
                        <div className={styles.itemIdentity}>
                          <div className={styles.popupThumbCompact}>
                            <Image src={popup.image} alt={popup.title} fill sizes="42px" className={styles.thumbImage} />
                          </div>
                          <div className={styles.itemNameBlock}>
                            <span className={styles.itemName}>{popup.title}</span>
                            <span className={styles.itemSubMeta}>{popup.description}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <a
                          href={popup.targetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.tableLink}
                        >
                          {popup.targetUrl}
                        </a>
                      </td>
                      <td className={styles.scheduleMetaCell}>
                        <div className={styles.scheduleMainText}>
                          {FREQUENCY_LABELS[popup.frequency] || FREQUENCY_LABELS.DAILY}
                        </div>
                        <div>Jeda: {popup.delaySeconds} detik</div>
                      </td>
                      <td>
                        <span className={status.cls}>{status.label}</span>
                      </td>
                      <td>
                        <div className={styles.actionRow}>
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => openEdit(popup)}
                              className={styles.iconBtnCompact}
                              title="Edit Pop-up"
                              aria-label={`Edit ${popup.title}`}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                              </svg>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => askDelete(popup)}
                              className={`${styles.iconBtnCompact} ${styles.iconBtnDanger}`}
                              title="Hapus Pop-up"
                              aria-label={`Hapus ${popup.title}`}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <polyline points="3 6 5 6 21 6" />
                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                              </svg>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className={styles.mobileListWrap}>
            {filtered.map((popup) => {
              const status = getStatusBadge(popup);
              return (
                <div key={popup.id} className={styles.mobileRowCard}>
                  <div className={styles.mobileRowMain}>
                    <div className={styles.popupThumbCompact}>
                      <Image src={popup.image} alt={popup.title} fill sizes="42px" className={styles.thumbImage} />
                    </div>
                    <div className={styles.mobileRowInfo}>
                      <span className={styles.itemName}>{popup.title}</span>
                      <div className={styles.tagRow}>
                        <span className={status.cls}>{status.label}</span>
                        <span className={styles.pillMuted}>
                          {FREQUENCY_LABELS[popup.frequency] || FREQUENCY_LABELS.DAILY}
                        </span>
                      </div>
                      <span className={styles.itemSubMeta}>{popup.targetUrl}</span>
                    </div>
                  </div>
                  <div className={styles.mobileRowRight}>
                    {canUpdate && (
                      <button
                        type="button"
                        onClick={() => openEdit(popup)}
                        className={styles.iconBtnCompact}
                        title="Edit Pop-up"
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => askDelete(popup)}
                        className={`${styles.iconBtnCompact} ${styles.iconBtnDanger}`}
                        title="Hapus Pop-up"
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {isModalOpen && (
        <div className={styles.backdropForm} onClick={closeModal}>
          <div className={styles.formModalContainer} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeaderRow}>
              <div className={styles.modalHeaderLeft}>
                <span className={styles.modalEyebrow}>Pop-up Beranda</span>
                <h3 className={styles.formModalTitle}>
                  {isEditOpen ? 'Edit Pop-up Beranda' : 'Tambah Pop-up Beranda'}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className={styles.modalCloseBtn}
                aria-label="Tutup modal"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSubmit} className={styles.modalForm}>
              <div className={styles.modalFormBody}>
                <div className={`${styles.fieldGroup} ${styles.fieldFull}`}>
                  <label className={styles.compactLabel} htmlFor="popup-title">
                    Judul Pop-up
                  </label>
                  <input
                    id="popup-title"
                    type="text"
                    placeholder="Contoh: Rilis Koleksi Koi Galaxy Terbaru"
                    className={styles.compactInput}
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    required
                  />
                </div>

                <div className={`${styles.fieldGroup} ${styles.fieldFull}`}>
                  <label className={styles.compactLabel} htmlFor="popup-description">
                    Deskripsi Singkat
                  </label>
                  <textarea
                    id="popup-description"
                    placeholder="Tulis info diskon atau produk baru yang diluncurkan..."
                    className={`${styles.compactInput} ${styles.compactTextarea}`}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    required
                  />
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.compactLabel} htmlFor="popup-target-url">
                    Link Tujuan (URL)
                  </label>
                  <input
                    id="popup-target-url"
                    type="text"
                    placeholder="/produk atau https://..."
                    className={styles.compactInput}
                    value={form.targetUrl}
                    onChange={(e) => setForm({ ...form, targetUrl: e.target.value })}
                    required
                  />
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.compactLabel} htmlFor="popup-button-text">
                    Teks Tombol
                  </label>
                  <input
                    id="popup-button-text"
                    type="text"
                    placeholder="Lihat Penawaran"
                    className={styles.compactInput}
                    value={form.buttonText}
                    onChange={(e) => setForm({ ...form, buttonText: e.target.value })}
                    required
                  />
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.compactLabel} htmlFor="popup-frequency">
                    Frekuensi Kemunculan
                  </label>
                  <select
                    id="popup-frequency"
                    className={styles.compactSelect}
                    value={form.frequency}
                    onChange={(e) => setForm({ ...form, frequency: e.target.value })}
                  >
                    <option value="SESSION">Sekali per sesi browser</option>
                    <option value="DAILY">Sekali per 24 jam (Disarankan)</option>
                    <option value="WEEKLY">Sekali per 7 hari</option>
                  </select>
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.compactLabel} htmlFor="popup-delay">
                    Jeda Muncul (Detik)
                  </label>
                  <input
                    id="popup-delay"
                    type="number"
                    min={0}
                    max={30}
                    className={styles.compactInput}
                    value={form.delaySeconds}
                    onChange={(e) => setForm({ ...form, delaySeconds: Number(e.target.value) || 0 })}
                  />
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.compactLabel} htmlFor="popup-start-date">
                    Mulai Tayang (Opsional)
                  </label>
                  <input
                    id="popup-start-date"
                    type="datetime-local"
                    className={styles.compactInput}
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  />
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.compactLabel} htmlFor="popup-end-date">
                    Berakhir Tayang (Opsional)
                  </label>
                  <input
                    id="popup-end-date"
                    type="datetime-local"
                    className={styles.compactInput}
                    value={form.endDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  />
                </div>

                <div className={`${styles.fieldGroup} ${styles.fieldFull}`}>
                  <label className={styles.compactLabel} htmlFor="popup-priority">
                    Prioritas (Jika ada lebih dari 1 pop-up aktif)
                  </label>
                  <input
                    id="popup-priority"
                    type="number"
                    className={styles.compactInput}
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: Number(e.target.value) || 0 })}
                  />
                </div>

                <div className={`${styles.fieldGroup} ${styles.fieldFull}`}>
                  <span className={styles.compactLabel}>Gambar Poster Pop-up</span>
                  <div className={styles.uploadRow}>
                    <div className={styles.uploadPosterThumb}>
                      <Image src={form.image || '/img/betta-2.png'} alt="Preview Poster" fill sizes="84px" className={styles.thumbImage} />
                    </div>
                    <div className={styles.uploadControls}>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileUpload}
                        id="popup-image-upload"
                        className={styles.hiddenInput}
                      />
                      <label htmlFor="popup-image-upload" className={styles.btnOutlineCompact}>
                        {isUploading ? 'Mengunggah...' : 'Pilih Poster dari Komputer'}
                      </label>
                      <p className={styles.uploadHint}>Rasio 4:3 atau 1:1 disarankan (maks. 5MB).</p>
                      {uploadError && <p className={styles.uploadErrorText}>{uploadError}</p>}
                    </div>
                  </div>
                </div>

                <div className={`${styles.fieldFull} ${styles.checkboxRow}`}>
                  <input
                    type="checkbox"
                    id="isPopupActiveCheck"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    className={styles.checkboxInput}
                  />
                  <label htmlFor="isPopupActiveCheck" className={styles.checkboxLabel}>
                    Aktifkan pop-up di beranda (1 pop-up prioritas tertinggi tampil)
                  </label>
                </div>
              </div>

              <div className={styles.modalFooter}>
                <button type="button" onClick={closeModal} className={styles.btnOutlineCompact}>
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || isUploading}
                  className={styles.btnPrimaryCompact}
                >
                  {saving ? 'Menyimpan...' : 'Simpan Pop-up'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AdminConfirmModal state={confirm.state} onClose={confirm.close} />
    </>
  );
}
