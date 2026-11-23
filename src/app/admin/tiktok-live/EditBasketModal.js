'use client';

import { useEffect, useMemo, useState } from 'react';
import { useToast } from '@/context/ToastContext';
import { formatWhatsAppDisplay } from '@/lib/tiktokLive';
import UsernameAutocomplete from './UsernameAutocomplete';
import styles from './tiktokLive.module.css';

export default function EditBasketModal({
  basket,
  accounts = [],
  existingBaskets = [],
  onClose,
  onSaved,
}) {
  const { toast } = useToast();

  const [username, setUsername] = useState(basket?.tiktokUsername || '');
  const [whatsapp, setWhatsapp] = useState(basket?.whatsappNumber || '');
  const [selectedAccountId, setSelectedAccountId] = useState(basket?.tiktokAccountId || '');
  const [notes, setNotes] = useState(basket?.notes || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [remoteSavedWa, setRemoteSavedWa] = useState(null);

  const cleanUser = username.trim().replace(/^@+/, '').toLowerCase();

  // 1. Cek di baskets lokal dulu (0ms latency, derived state)
  const localSavedWa = useMemo(() => {
    if (!cleanUser || !Array.isArray(existingBaskets)) return null;
    const match = existingBaskets.find(
      (b) =>
        b?.id !== basket?.id &&
        b?.tiktokUsername?.toLowerCase() === cleanUser &&
        (b.whatsappNumber || b.order?.phone)
    );
    if (!match) return null;
    return {
      phone: match.whatsappNumber || match.order?.phone,
      owner: match.tiktokUsername,
    };
  }, [cleanUser, existingBaskets, basket?.id]);

  // 2. Jika tidak ada di lokal, fetch ke API buyers secara asinkron
  useEffect(() => {
    if (!cleanUser || localSavedWa) {
      return undefined;
    }

    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/tiktok-live/buyers?username=${encodeURIComponent(cleanUser)}`);
        const data = await res.json();
        if (active) {
          if (data?.buyer?.whatsappNumber) {
            setRemoteSavedWa({
              phone: data.buyer.whatsappNumber,
              owner: data.buyer.username,
            });
          } else {
            setRemoteSavedWa(null);
          }
        }
      } catch {
        if (active) setRemoteSavedWa(null);
      }
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [cleanUser, localSavedWa]);

  const effectiveSavedWa = cleanUser ? (localSavedWa || remoteSavedWa) : null;
  const savedWaCandidate = effectiveSavedWa?.phone || null;
  const savedWaOwner = effectiveSavedWa?.owner || '';

  if (!basket) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanUser = username.trim().replace(/^@+/, '');
    if (!cleanUser) {
      setError('Username TikTok wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/tiktok-live/baskets/${basket.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tiktokUsername: cleanUser,
          whatsappNumber: whatsapp.trim() || null,
          tiktokAccountId: selectedAccountId || null,
          notes: notes.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memperbarui data pembeli.');
      }

      if (data.merged) {
        toast.success(data.message || 'Keranjang berhasil digabungkan.');
      } else {
        toast.success(`Data pembeli @${data.basket?.tiktokUsername || cleanUser} diperbarui.`);
      }

      if (onSaved) {
        await onSaved(data.basket, Boolean(data.merged));
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Terjadi kesalahan saat menyimpan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.modalBackdrop} onClick={() => !submitting && onClose()}>
      <div
        className={styles.modalCardSmall}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-basket-title"
      >
        <div className={styles.modalHead}>
          <div className={styles.modalHeadText}>
            <h3 id="edit-basket-title" className={styles.modalTitle}>
              Edit Info Pembeli
            </h3>
            <p className={styles.cardDesc}>
              Kode: <strong>{basket.claimCode}</strong> • {basket.items?.length || 0} item deal
            </p>
          </div>
          <button
            type="button"
            className={styles.modalClose}
            onClick={() => !submitting && onClose()}
            aria-label="Tutup modal"
          >
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} className={styles.formStack}>
          {/* Username TikTok dengan Autocomplete */}
          <div className={styles.field}>
            <label className={styles.label} htmlFor="edit-username">
              Username TikTok Pembeli <span className={styles.requiredStar}>*</span>
            </label>
            <UsernameAutocomplete
              id="edit-username"
              value={username ? (username.startsWith('@') ? username : `@${username}`) : ''}
              onChange={(val) => {
                setUsername(val.replace(/^@+/, ''));
                setError('');
              }}
              onSelectBuyer={(buyer) => {
                setUsername(buyer.username);
                if (buyer.whatsappNumber) {
                  setRemoteSavedWa({
                    phone: buyer.whatsappNumber,
                    owner: buyer.username,
                  });
                  if (!whatsapp.trim()) {
                    setWhatsapp(buyer.whatsappNumber);
                  }
                }
              }}
              existingBaskets={existingBaskets}
              placeholder="username_tiktok"
              autoFocus
              required
            />
            <p className={styles.fieldHint}>
              Jika diganti ke username yang sudah memiliki keranjang live terbuka, item akan otomatis digabung ke keranjang tersebut.
            </p>
          </div>

          {/* Nomor WhatsApp */}
          <div className={styles.field}>
            <label className={styles.label} htmlFor="edit-wa">
              Nomor WhatsApp
            </label>
            <input
              id="edit-wa"
              type="tel"
              inputMode="tel"
              className={styles.input}
              placeholder="Contoh: 081234567890 atau 6281234567890"
              value={whatsapp}
              onChange={(e) => {
                setWhatsapp(e.target.value);
                setError('');
              }}
            />

            {/* Tombol Add-on: Gunakan No. WA tersimpan milik username */}
            {savedWaCandidate && whatsapp.trim() !== savedWaCandidate && (
              <button
                type="button"
                className={styles.btnUseSavedWa}
                onClick={() => setWhatsapp(savedWaCandidate)}
                title={`Isi otomatis dengan nomor WhatsApp tersimpan milik @${savedWaOwner}`}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347zM12.05 21.785h-.005a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884zm8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                </svg>
                <span>Gunakan No. WA tersimpan: <strong>{formatWhatsAppDisplay(savedWaCandidate)}</strong> (milik @{savedWaOwner})</span>
              </button>
            )}

            {savedWaCandidate && whatsapp.trim() === savedWaCandidate && (
              <div className={styles.savedWaConnectedBadge}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>Tersambung dengan No. WA tersimpan @{savedWaOwner}</span>
              </div>
            )}

            <p className={styles.fieldHint}>
              Format 08xx atau 628xx. Digunakan untuk kirim link rekap live via WhatsApp.
            </p>
          </div>

          {/* Akun TikTok Live Asal */}
          {accounts.length > 0 && (
            <div className={styles.field}>
              <label className={styles.label} htmlFor="edit-account">
                Akun TikTok Live (Host)
              </label>
              <select
                id="edit-account"
                className={styles.input}
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
              >
                <option value="">— Pilih Akun Live —</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.handle})
                  </option>
                ))}
              </select>
              <p className={styles.fieldHint}>
                Akun live tempat transaksi berlangsung (berguna jika admin salah memilih akun saat input deal).
              </p>
            </div>
          )}

          {/* Catatan Keranjang */}
          <div className={styles.field}>
            <label className={styles.label} htmlFor="edit-notes">
              Catatan Keranjang (Opsional)
            </label>
            <input
              id="edit-notes"
              type="text"
              className={styles.input}
              placeholder="Contoh: Titip keep sampai live besok / request packing gabung"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {error && (
            <div className={styles.errorBanner} role="alert">
              {error}
            </div>
          )}

          <div className={styles.modalFooterClean}>
            <button
              type="button"
              className={styles.btnGhost}
              disabled={submitting}
              onClick={onClose}
            >
              Batal
            </button>
            <button
              type="submit"
              className={styles.btnPrimary}
              disabled={submitting}
            >
              {submitting ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
