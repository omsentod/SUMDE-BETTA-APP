'use client';

import { useState } from 'react';
import { useToast } from '@/context/ToastContext';
import UsersSelect from '../UsersSelect';
import styles from '../users.module.css';

const NOTIFICATION_TYPE_OPTIONS = [
  { value: 'admin.announcement', label: 'Pengumuman & Info Khusus' },
  { value: 'order.update', label: 'Pembaruan Pesanan' },
  { value: 'promo.special', label: 'Penawaran Eksklusif' },
  { value: 'account.security', label: 'Keamanan & Verifikasi' },
];

export default function UserNotificationsTab({ userId, notifications = [], onNotificationSent }) {
  const { toast } = useToast();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [type, setType] = useState('admin.announcement');
  const [sendEmail, setSendEmail] = useState(false);
  const [sending, setSending] = useState(false);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      toast.warning('Judul dan isi notifikasi wajib diisi.');
      return;
    }

    setSending(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/notification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          body,
          link,
          type,
          sendEmail,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Gagal mengirim notifikasi.');
        return;
      }

      toast.success('Notifikasi berhasil dikirimkan ke pengguna.');
      setTitle('');
      setBody('');
      setLink('');
      setSendEmail(false);
      if (onNotificationSent) onNotificationSent();
    } catch (err) {
      console.error(err);
      toast.error('Terjadi kesalahan jaringan.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      {/* Form Kirim Pesan / Notifikasi Baru */}
      <div className={`${styles.sectionCard} ${styles.sectionCardSpaced}`}>
        <div className={styles.sectionHeader}>
          <h4 className={styles.sectionTitle}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            Kirim Pesan &amp; Notifikasi Khusus
          </h4>
        </div>

        <form onSubmit={handleSend}>
          <div className={styles.formGrid}>
            <div className={styles.inputGroup}>
              <label className={styles.inputLabel}>Judul Pesan *</label>
              <input
                type="text"
                placeholder="Contoh: Pembaruan Pengiriman Pesanan"
                className={styles.formInput}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className={styles.inputGroup}>
              <label className={styles.inputLabel}>Kategori / Tipe Notifikasi</label>
              <UsersSelect
                variant="field"
                value={type}
                onChange={setType}
                options={NOTIFICATION_TYPE_OPTIONS}
                ariaLabel="Kategori Notifikasi"
                searchable={false}
              />
            </div>

            <div className={`${styles.inputGroup} ${styles.formGridFull}`}>
              <label className={styles.inputLabel}>Isi Pesan Notifikasi *</label>
              <textarea
                rows={3}
                placeholder="Tulis pesan yang akan muncul di notification bell dan push notification pengguna..."
                className={styles.formTextarea}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                required
              />
            </div>

            <div className={styles.inputGroup}>
              <label className={styles.inputLabel}>Tautan Tujuan (Opsional)</label>
              <input
                type="text"
                placeholder="Contoh: /customer/orders atau /produk"
                className={styles.formInput}
                value={link}
                onChange={(e) => setLink(e.target.value)}
              />
            </div>

            <div className={`${styles.inputGroup} ${styles.checkboxGroupCentered}`}>
              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  checked={sendEmail}
                  onChange={(e) => setSendEmail(e.target.checked)}
                />
                <span className={styles.checkboxText}>
                  Kirim salinan pesan ini ke email pengguna
                </span>
              </label>
            </div>
          </div>

          <div className={styles.formSubmitRow}>
            <button type="submit" className={styles.btnPrimarySolid} disabled={sending}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
              <span>{sending ? 'Mengirim...' : 'Kirim Notifikasi'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Riwayat Notifikasi */}
      <h4 className={styles.tabSectionHeadingSpaced}>
        Riwayat Notifikasi Terkirim ({notifications.length})
      </h4>

      {notifications.length === 0 ? (
        <div className={styles.tabEmptyState}>
          <svg className={styles.tabEmptyIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          <h4 className={styles.tabEmptyTitle}>Belum Ada Riwayat Notifikasi</h4>
          <p className={styles.tabEmptyDesc}>Pengguna belum pernah menerima notifikasi sistem.</p>
        </div>
      ) : (
        <div className={styles.notifHistoryList}>
          {notifications.map((notif) => (
            <div key={notif.id} className={styles.notifItem}>
              <div className={styles.notifItemHeader}>
                <div className={styles.notifTitleGroup}>
                  <span className={styles.notifItemTitle}>{notif.title}</span>
                  {notif.readAt ? (
                    <span className={styles.statusTagTinySuccess}>
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      Dibaca
                    </span>
                  ) : (
                    <span className={styles.statusTagTinyWarning}>Belum Dibaca</span>
                  )}
                </div>
                <span className={styles.notifItemDate}>
                  {new Date(notif.createdAt).toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  WIB
                </span>
              </div>
              <div className={styles.notifItemBody}>{notif.body}</div>
              {notif.link && (
                <div className={styles.notifLinkWrap}>
                  <a
                    href={notif.link}
                    target="_blank"
                    rel="noreferrer"
                    className={styles.notifLinkAnchor}
                  >
                    <span>Tautan: {notif.link}</span>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                      <line x1="5" y1="12" x2="19" y2="12" />
                      <polyline points="12 5 19 12 12 19" />
                    </svg>
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
