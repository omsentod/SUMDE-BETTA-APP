'use client';

import { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import AdminConfirmModal, { useConfirmModal } from '@/components/admin/AdminConfirmModal';
import { useToast } from '@/context/ToastContext';
import { compressImage } from '@/lib/clientImageCompressor';
import {
  DAY_SHORT_ID,
  DEFAULT_ACTIVE_DAYS,
  DEFAULT_SHIFTS,
  formatActiveDaysSummary,
  resolveEventStatus,
} from '@/lib/eventSchedule';
import styles from './adminEvents.module.css';

const emptyEventForm = () => ({
  title: '',
  subtitle: '',
  description: '',
  image: '/img/betta-2.png',
  targetUrl: '',
  buttonText: 'Lihat Event',
  eventType: 'PROMO',
  scheduleMode: 'ONCE',
  activeDays: [...DEFAULT_ACTIVE_DAYS],
  shifts: DEFAULT_SHIFTS.map((s) => ({ ...s })),
  tiktokAccountId: '',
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

export default function EventsManagerTab({
  canCreate,
  canUpdate,
  canDelete,
  isAddOpen = false,
  onCloseAdd,
  onCountChange,
}) {
  const { toast } = useToast();
  const confirm = useConfirmModal();

  const [events, setEvents] = useState([]);
  const [tiktokAccounts, setTiktokAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState('ALL'); // ALL | DAILY_SHIFT | ONCE

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [currentEdit, setCurrentEdit] = useState(null);
  const [form, setForm] = useState(emptyEventForm);
  const [saving, setSaving] = useState(false);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const fetchInitialData = async () => {
      try {
        const [eventsRes, accountsRes] = await Promise.all([
          fetch('/api/events', { cache: 'no-store' }),
          fetch('/api/admin/tiktok-live/accounts', { cache: 'no-store' }).catch(() => null),
        ]);
        if (cancelled) return;
        if (eventsRes.ok) {
          const data = await eventsRes.json();
          setEvents(data);
          onCountChange?.(data.length);
        }
        if (accountsRes && accountsRes.ok) {
          const accData = await accountsRes.json();
          setTiktokAccounts(Array.isArray(accData.accounts) ? accData.accounts : []);
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchInitialData();
    return () => {
      cancelled = true;
    };
  }, [onCountChange]);

  useEffect(() => {
    onCountChange?.(events.length);
  }, [events.length, onCountChange]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((e) => {
      if (modeFilter !== 'ALL' && (e.scheduleMode || 'ONCE') !== modeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        (e.subtitle || '').toLowerCase().includes(q) ||
        (e.tiktokAccount?.handle || '').toLowerCase().includes(q)
      );
    });
  }, [events, search, modeFilter]);

  const handleFileUpload = async (e) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    setIsUploading(true);
    setUploadError('');
    try {
      const file = await compressImage(rawFile, { maxWidth: 1600, maxHeight: 900, quality: 0.84 });
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengunggah gambar.');
      setForm((prev) => ({ ...prev, image: data.url }));
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const openEdit = (event) => {
    setCurrentEdit(event);
    const parsedDays = Array.isArray(event.activeDays) && event.activeDays.length > 0
      ? event.activeDays
      : [...DEFAULT_ACTIVE_DAYS];
    const parsedShifts = Array.isArray(event.shifts) && event.shifts.length > 0
      ? event.shifts.map((s) => ({
          label: s.label || '',
          startTime: s.startTime || '11:00',
          endTime: s.endTime || '13:00',
        }))
      : DEFAULT_SHIFTS.map((s) => ({ ...s }));

    setForm({
      title: event.title,
      subtitle: event.subtitle || '',
      description: event.description,
      image: event.image,
      targetUrl: event.targetUrl,
      buttonText: event.buttonText || 'Lihat Event',
      eventType: event.eventType || 'PROMO',
      scheduleMode: event.scheduleMode || 'ONCE',
      activeDays: parsedDays,
      shifts: parsedShifts,
      tiktokAccountId: event.tiktokAccountId || '',
      priority: Number.isFinite(event.priority) ? event.priority : 0,
      isActive: event.isActive,
      startDate: formatDateInput(event.startDate),
      endDate: formatDateInput(event.endDate),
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
    setForm(emptyEventForm());
  };

  const handleModeSwitch = (mode) => {
    setForm((prev) => ({
      ...prev,
      scheduleMode: mode,
      eventType: mode === 'DAILY_SHIFT' ? 'DAILY_LIVE' : 'PROMO',
      buttonText:
        mode === 'DAILY_SHIFT' && prev.buttonText === 'Lihat Event'
          ? 'Tonton Live Sekarang'
          : mode === 'ONCE' && prev.buttonText === 'Tonton Live Sekarang'
            ? 'Lihat Event'
            : prev.buttonText,
    }));
  };

  const handleSelectTiktokAccount = (accountId) => {
    const selected = tiktokAccounts.find((a) => a.id === accountId);
    setForm((prev) => {
      if (!selected) {
        return { ...prev, tiktokAccountId: '' };
      }
      const cleanHandle = selected.handle?.startsWith('@')
        ? selected.handle
        : `@${selected.handle}`;
      return {
        ...prev,
        tiktokAccountId: selected.id,
        title: prev.title || `Live Streaming ${selected.name}`,
        targetUrl: prev.targetUrl || `https://www.tiktok.com/${cleanHandle}/live`,
        subtitle: prev.subtitle || `Host ${selected.hostName || selected.name}`,
      };
    });
  };

  const toggleDay = (dayIndex) => {
    setForm((prev) => {
      const exists = prev.activeDays.includes(dayIndex);
      const nextDays = exists
        ? prev.activeDays.filter((d) => d !== dayIndex)
        : [...prev.activeDays, dayIndex].sort((a, b) => a - b);
      return { ...prev, activeDays: nextDays };
    });
  };

  const updateShiftField = (index, field, value) => {
    setForm((prev) => ({
      ...prev,
      shifts: prev.shifts.map((s, idx) => (idx === index ? { ...s, [field]: value } : s)),
    }));
  };

  const addShiftRow = () => {
    setForm((prev) => {
      if (prev.shifts.length >= 6) return prev;
      return {
        ...prev,
        shifts: [...prev.shifts, { label: `Shift ${prev.shifts.length + 1}`, startTime: '13:00', endTime: '15:00' }],
      };
    });
  };

  const removeShiftRow = (index) => {
    setForm((prev) => {
      if (prev.shifts.length <= 1) return prev;
      return {
        ...prev,
        shifts: prev.shifts.filter((_, idx) => idx !== index),
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        tiktokAccountId: form.tiktokAccountId || null,
        priority: Number(form.priority) || 0,
      };
      const isEdit = Boolean(isEditOpen && currentEdit);
      const res = await fetch('/api/events', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isEdit ? { id: currentEdit.id, ...payload } : payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan event.');

      if (isEdit) {
        setEvents((prev) => prev.map((ev) => (ev.id === currentEdit.id ? data : ev)));
        toast.success('Event berhasil diperbarui.');
      } else {
        setEvents((prev) => [data, ...prev]);
        toast.success('Event baru berhasil ditambahkan.');
      }
      closeModal();
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan event.');
    } finally {
      setSaving(false);
    }
  };

  const askDelete = (event) => {
    confirm.open({
      title: 'Hapus Event Banner',
      desc: `Pindahkan event "${event.title}" ke Recycle Bin?`,
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/events?id=${event.id}`, { method: 'DELETE' });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Gagal menghapus event.');
          setEvents((prev) => prev.filter((ev) => ev.id !== event.id));
          toast.success(`Event "${event.title}" berhasil dipindahkan ke Recycle Bin.`);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('admin:refresh-counts'));
          }
        } catch (err) {
          toast.error(err.message || 'Gagal menghapus event.');
        }
      },
    });
  };

  const previewResolved = useMemo(() => {
    if (form.scheduleMode !== 'DAILY_SHIFT') return null;
    return resolveEventStatus({
      ...form,
      isActive: true,
    });
  }, [form]);

  const getBadgeProps = (event, resolved) => {
    if (!event.isActive) return { cls: styles.pillMuted, label: 'Nonaktif', live: false };
    if (resolved.state === 'ENDED') return { cls: styles.pillWarning, label: 'Selesai', live: false };
    if (resolved.isLive) return { cls: styles.pillLive, label: resolved.badgeLabel, live: true };
    if (resolved.state === 'ACTIVE') return { cls: styles.pillSuccess, label: 'Aktif', live: false };
    return { cls: styles.pillInfo, label: resolved.badgeLabel, live: false };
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
            placeholder="Cari judul event atau @handle TikTok..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={styles.searchInputCompact}
          />
        </div>

        <div className={styles.filterGroup}>
          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className={styles.filterSelectCompact}
            aria-label="Filter tipe jadwal event"
          >
            <option value="ALL">Semua Tipe</option>
            <option value="DAILY_SHIFT">Live Harian</option>
            <option value="ONCE">Event Promo</option>
          </select>
          <span className={styles.resultCountText}>{filtered.length} event</span>
        </div>
      </div>

      {loading ? (
        <div className={styles.loadingWrap}>
          <div className={styles.spinner} />
          <span>Memuat daftar event...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className={styles.emptyCard}>
          <svg className={styles.emptyIcon} width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
          <h3 className={styles.emptyTitle}>
            {search || modeFilter !== 'ALL' ? 'Event tidak ditemukan' : 'Belum ada event terdaftar'}
          </h3>
          <p className={styles.emptyDesc}>
            {search || modeFilter !== 'ALL'
              ? 'Coba ubah kata kunci pencarian atau filter tipe jadwal.'
              : 'Buat banner promo atau jadwal live harian multi-shift untuk ditampilkan di Hero beranda.'}
          </p>
        </div>
      ) : (
        <>
          <div className={styles.desktopTableWrap}>
            <table className={styles.compactTable}>
              <thead>
                <tr>
                  <th className={styles.thIdx}>No.</th>
                  <th>Event &amp; Akun</th>
                  <th>Tipe &amp; Link</th>
                  <th>Jadwal Tayang</th>
                  <th>Status</th>
                  <th className={styles.thRight}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((event, index) => {
                  const resolved = resolveEventStatus(event);
                  const badge = getBadgeProps(event, resolved);

                  return (
                    <tr key={event.id} className={styles.tableRowHover}>
                      <td className={styles.tdIdx}>{index + 1}</td>
                      <td>
                        <div className={styles.itemIdentity}>
                          <div className={styles.eventThumbCompact}>
                            <Image src={event.image} alt={event.title} fill sizes="56px" className={styles.thumbImage} />
                          </div>
                          <div className={styles.itemNameBlock}>
                            <span className={styles.itemName}>{event.title}</span>
                            {(event.tiktokAccount?.handle || event.subtitle) && (
                              <span className={styles.itemSubMeta}>
                                {[event.tiktokAccount?.handle, event.subtitle].filter(Boolean).join(' • ')}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className={styles.itemNameBlock}>
                          <div className={styles.tagRow}>
                            <span className={event.scheduleMode === 'DAILY_SHIFT' ? styles.pillInfo : styles.pillMuted}>
                              {event.scheduleMode === 'DAILY_SHIFT' ? 'Live Harian' : 'Promo'}
                            </span>
                          </div>
                          <a
                            href={event.targetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.tableLink}
                          >
                            {event.targetUrl}
                          </a>
                        </div>
                      </td>
                      <td className={styles.scheduleMetaCell}>
                        {event.scheduleMode === 'DAILY_SHIFT' ? (
                          <div>
                            <div className={styles.scheduleMainText}>
                              {formatActiveDaysSummary(event.activeDays)}
                            </div>
                            <div className={styles.shiftSummaryChips}>
                              {(Array.isArray(event.shifts) ? event.shifts : []).map((s, idx) => (
                                <span key={`${s.label}-${idx}`} className={styles.shiftSummaryChip}>
                                  {s.label} {s.startTime}–{s.endTime}
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <>
                            <div>Mulai: {event.startDate ? new Date(event.startDate).toLocaleString('id-ID') : 'Langsung'}</div>
                            <div>Selesai: {event.endDate ? new Date(event.endDate).toLocaleString('id-ID') : 'Selamanya'}</div>
                          </>
                        )}
                      </td>
                      <td>
                        <span className={badge.cls}>
                          {badge.live && <span className={styles.liveDotSmall} />}
                          {badge.label}
                        </span>
                      </td>
                      <td>
                        <div className={styles.actionRow}>
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => openEdit(event)}
                              className={styles.iconBtnCompact}
                              title="Edit Event"
                              aria-label={`Edit ${event.title}`}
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
                              onClick={() => askDelete(event)}
                              className={`${styles.iconBtnCompact} ${styles.iconBtnDanger}`}
                              title="Hapus Event"
                              aria-label={`Hapus ${event.title}`}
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
            {filtered.map((event) => {
              const resolved = resolveEventStatus(event);
              const badge = getBadgeProps(event, resolved);

              return (
                <div key={event.id} className={styles.mobileRowCard}>
                  <div className={styles.mobileRowMain}>
                    <div className={styles.eventThumbCompact}>
                      <Image src={event.image} alt={event.title} fill sizes="56px" className={styles.thumbImage} />
                    </div>
                    <div className={styles.mobileRowInfo}>
                      <span className={styles.itemName}>{event.title}</span>
                      <div className={styles.tagRow}>
                        <span className={badge.cls}>
                          {badge.live && <span className={styles.liveDotSmall} />}
                          {badge.label}
                        </span>
                        <span className={event.scheduleMode === 'DAILY_SHIFT' ? styles.pillInfo : styles.pillMuted}>
                          {event.scheduleMode === 'DAILY_SHIFT' ? 'Live Harian' : 'Promo'}
                        </span>
                      </div>
                      <span className={styles.itemSubMeta}>
                        {event.scheduleMode === 'DAILY_SHIFT'
                          ? resolved.scheduleInfo
                          : (event.subtitle || event.targetUrl)}
                      </span>
                    </div>
                  </div>
                  <div className={styles.mobileRowRight}>
                    {canUpdate && (
                      <button
                        type="button"
                        onClick={() => openEdit(event)}
                        className={styles.iconBtnCompact}
                        title="Edit Event"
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
                        onClick={() => askDelete(event)}
                        className={`${styles.iconBtnCompact} ${styles.iconBtnDanger}`}
                        title="Hapus Event"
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
                <span className={styles.modalEyebrow}>Banner &amp; Jadwal Live</span>
                <h3 className={styles.formModalTitle}>
                  {isEditOpen ? 'Edit Event' : 'Tambah Event Baru'}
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
                  <span className={styles.compactLabel}>Tipe Jadwal Event</span>
                  <div className={styles.modeSelector}>
                    <button
                      type="button"
                      onClick={() => handleModeSwitch('ONCE')}
                      className={`${styles.modeCard} ${
                        form.scheduleMode === 'ONCE' ? styles.modeCardActive : ''
                      }`}
                    >
                      <span className={styles.modeCardTitle}>Event Promo / Tanggal</span>
                      <span className={styles.modeCardDesc}>
                        Banner promo sekali jalan atau aktif terus-menerus.
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModeSwitch('DAILY_SHIFT')}
                      className={`${styles.modeCard} ${
                        form.scheduleMode === 'DAILY_SHIFT' ? styles.modeCardActive : ''
                      }`}
                    >
                      <span className={styles.modeCardTitle}>Jadwal Live Harian</span>
                      <span className={styles.modeCardDesc}>
                        1 akun dengan 3 shift (Siang, Sore, Malam) &amp; hari libur.
                      </span>
                    </button>
                  </div>
                </div>

                {form.scheduleMode === 'DAILY_SHIFT' && tiktokAccounts.length > 0 && (
                  <div className={`${styles.fieldGroup} ${styles.fieldFull}`}>
                    <label className={styles.compactLabel} htmlFor="event-tiktok-account">
                      Hubungkan Akun TikTok (Opsional)
                    </label>
                    <select
                      id="event-tiktok-account"
                      className={styles.compactSelect}
                      value={form.tiktokAccountId}
                      onChange={(e) => handleSelectTiktokAccount(e.target.value)}
                    >
                      <option value="">-- Tidak dihubungkan (isi manual) --</option>
                      {tiktokAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.handle}){acc.hostName ? ` • Host: ${acc.hostName}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className={`${styles.fieldGroup} ${styles.fieldFull}`}>
                  <label className={styles.compactLabel} htmlFor="event-title">
                    Judul Event / Akun Live
                  </label>
                  <input
                    id="event-title"
                    type="text"
                    placeholder="Contoh: Live TikTok @sumdebetta.official"
                    className={styles.compactInput}
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    required
                  />
                </div>

                <div className={`${styles.fieldGroup} ${styles.fieldFull}`}>
                  <label className={styles.compactLabel} htmlFor="event-subtitle">
                    Subjudul (Opsional)
                  </label>
                  <input
                    id="event-subtitle"
                    type="text"
                    placeholder="Contoh: Kurasi Ikan Cupang Pilihan Setiap Hari"
                    className={styles.compactInput}
                    value={form.subtitle}
                    onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                  />
                </div>

                <div className={`${styles.fieldGroup} ${styles.fieldFull}`}>
                  <label className={styles.compactLabel} htmlFor="event-description">
                    Deskripsi Event
                  </label>
                  <textarea
                    id="event-description"
                    placeholder="Jelaskan detail acara atau koleksi yang ditawarkan..."
                    className={`${styles.compactInput} ${styles.compactTextarea}`}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    required
                  />
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.compactLabel} htmlFor="event-target-url">
                    Link Target (URL)
                  </label>
                  <input
                    id="event-target-url"
                    type="text"
                    placeholder="https://tiktok.com/@sumdebetta/live"
                    className={styles.compactInput}
                    value={form.targetUrl}
                    onChange={(e) => setForm({ ...form, targetUrl: e.target.value })}
                    required
                  />
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.compactLabel} htmlFor="event-button-text">
                    Teks Tombol Utama
                  </label>
                  <input
                    id="event-button-text"
                    type="text"
                    placeholder="Tonton Live Sekarang"
                    className={styles.compactInput}
                    value={form.buttonText}
                    onChange={(e) => setForm({ ...form, buttonText: e.target.value })}
                    required
                  />
                </div>

                {form.scheduleMode === 'DAILY_SHIFT' ? (
                  <div className={`${styles.fieldFull} ${styles.scheduleSection}`}>
                    <div className={styles.sectionHeaderRow}>
                      <h4 className={styles.sectionTitle}>Hari Aktif Live (WIB)</h4>
                      <div className={styles.presetGroup}>
                        <button
                          type="button"
                          className={styles.presetBtn}
                          onClick={() => setForm((prev) => ({ ...prev, activeDays: [1, 2, 3, 4, 5, 6] }))}
                        >
                          Sen–Sab (Minggu Libur)
                        </button>
                        <button
                          type="button"
                          className={styles.presetBtn}
                          onClick={() => setForm((prev) => ({ ...prev, activeDays: [0, 1, 2, 3, 4, 5, 6] }))}
                        >
                          Setiap Hari
                        </button>
                      </div>
                    </div>

                    <div className={styles.daysRow}>
                      {[1, 2, 3, 4, 5, 6, 0].map((dayIdx) => {
                        const active = form.activeDays.includes(dayIdx);
                        return (
                          <button
                            key={dayIdx}
                            type="button"
                            onClick={() => toggleDay(dayIdx)}
                            className={`${styles.dayBtn} ${active ? styles.dayBtnActive : ''}`}
                          >
                            {DAY_SHORT_ID[dayIdx]}
                          </button>
                        );
                      })}
                    </div>

                    <div className={styles.sectionHeaderRow}>
                      <h4 className={styles.sectionTitle}>Daftar Shift Jam Tayang (WIB)</h4>
                      <button
                        type="button"
                        className={styles.presetBtn}
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            shifts: DEFAULT_SHIFTS.map((s) => ({ ...s })),
                          }))
                        }
                      >
                        Preset 3 Shift
                      </button>
                    </div>

                    <div className={styles.shiftsList}>
                      {form.shifts.map((shift, idx) => (
                        <div key={idx} className={styles.shiftRow}>
                          <input
                            type="text"
                            placeholder="Nama Shift"
                            value={shift.label}
                            onChange={(e) => updateShiftField(idx, 'label', e.target.value)}
                            className={styles.shiftInput}
                            required
                          />
                          <input
                            type="time"
                            value={shift.startTime}
                            onChange={(e) => updateShiftField(idx, 'startTime', e.target.value)}
                            className={styles.shiftInput}
                            required
                          />
                          <input
                            type="time"
                            value={shift.endTime}
                            onChange={(e) => updateShiftField(idx, 'endTime', e.target.value)}
                            className={styles.shiftInput}
                            required
                          />
                          <button
                            type="button"
                            onClick={() => removeShiftRow(idx)}
                            className={styles.removeShiftBtn}
                            title="Hapus Shift"
                            disabled={form.shifts.length <= 1}
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <line x1="18" y1="6" x2="6" y2="18" />
                              <line x1="6" y1="6" x2="18" y2="18" />
                            </svg>
                          </button>
                        </div>
                      ))}
                    </div>

                    {form.shifts.length < 6 && (
                      <button type="button" onClick={addShiftRow} className={styles.addShiftBtn}>
                        + Tambah Shift
                      </button>
                    )}

                    {previewResolved && (
                      <div className={styles.previewBox}>
                        <span className={styles.previewLabel}>Pratinjau Status Hero Sekarang (WIB)</span>
                        <span className={styles.previewValue}>{previewResolved.badgeLabel}</span>
                        <span className={styles.previewSub}>{previewResolved.scheduleInfo}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className={styles.fieldGroup}>
                      <label className={styles.compactLabel} htmlFor="event-start-date">
                        Waktu Mulai (Opsional)
                      </label>
                      <input
                        id="event-start-date"
                        type="datetime-local"
                        className={styles.compactInput}
                        value={form.startDate}
                        onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                      />
                    </div>
                    <div className={styles.fieldGroup}>
                      <label className={styles.compactLabel} htmlFor="event-end-date">
                        Waktu Selesai (Opsional)
                      </label>
                      <input
                        id="event-end-date"
                        type="datetime-local"
                        className={styles.compactInput}
                        value={form.endDate}
                        onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                      />
                    </div>
                  </>
                )}

                <div className={`${styles.fieldGroup} ${styles.fieldFull}`}>
                  <label className={styles.compactLabel} htmlFor="event-priority">
                    Urutan Prioritas (Angka lebih besar tampil lebih dulu)
                  </label>
                  <input
                    id="event-priority"
                    type="number"
                    className={styles.compactInput}
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: Number(e.target.value) || 0 })}
                  />
                </div>

                <div className={`${styles.fieldGroup} ${styles.fieldFull}`}>
                  <span className={styles.compactLabel}>Banner Promosi (16:9)</span>
                  <div className={styles.uploadRow}>
                    <div className={styles.uploadBannerThumb}>
                      <Image src={form.image || '/img/betta-2.png'} alt="Preview Banner" fill sizes="112px" className={styles.thumbImage} />
                    </div>
                    <div className={styles.uploadControls}>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileUpload}
                        id="event-image-upload"
                        className={styles.hiddenInput}
                      />
                      <label htmlFor="event-image-upload" className={styles.btnOutlineCompact}>
                        {isUploading ? 'Mengunggah...' : 'Pilih Gambar Banner'}
                      </label>
                      <p className={styles.uploadHint}>Format JPG, PNG, WebP (maks. 5MB).</p>
                      {uploadError && <p className={styles.uploadErrorText}>{uploadError}</p>}
                    </div>
                  </div>
                </div>

                <div className={`${styles.fieldFull} ${styles.checkboxRow}`}>
                  <input
                    type="checkbox"
                    id="isEventActiveCheck"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    className={styles.checkboxInput}
                  />
                  <label htmlFor="isEventActiveCheck" className={styles.checkboxLabel}>
                    Event aktif (ditampilkan di Hero beranda &amp; halaman Event)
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
                  {saving ? 'Menyimpan...' : 'Simpan Event'}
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
