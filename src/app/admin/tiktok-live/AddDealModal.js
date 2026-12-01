'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@/context/ToastContext';
import { compressImage } from '@/lib/clientImageCompressor';
import { formatWhatsAppDisplay } from '@/lib/tiktokLive';
import { getTikTokLiveTheme } from '@/lib/tiktokLiveThemes';
import LiveSelect from './LiveSelect';
import UsernameAutocomplete from './UsernameAutocomplete';
import styles from './tiktokLive.module.css';

function formatRupiah(amount) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(Number(amount) || 0);
}

// Memformat angka string mentah menjadi format ribuan dengan titik (misal 100000 -> 100.000, 0 -> 0)
function formatThousands(val) {
  if (val === null || val === undefined || val === '') return '';
  const clean = String(val).replace(/\D/g, '');
  if (!clean) return '';
  const normalized = clean.length > 1 && clean.startsWith('0') ? String(Number(clean)) : clean;
  return normalized.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

// Mengambil nilai angka integer murni dari string berformat ribuan
function parseThousands(val) {
  if (val === null || val === undefined || val === '') return 0;
  const clean = String(val).replace(/\D/g, '');
  return clean ? Number(clean) : 0;
}

export default function AddDealModal({
  accounts,
  selectedAccountId,
  onAccountChange,
  catalogProducts,
  initialUsername = '',
  existingBaskets = [],
  onClose,
  onSaved,
}) {
  const { toast } = useToast();
  const fileInputRef = useRef(null);

  const selectableAccounts = useMemo(() => {
    const active = accounts.filter((a) => a.isActive);
    return active.length > 0 ? active : accounts;
  }, [accounts]);

  const accountOptions = useMemo(
    () =>
      selectableAccounts.map((acc) => ({
        value: acc.id,
        label: acc.name,
        sublabel: acc.handle,
        themePreset: acc.themePreset || null,
      })),
    [selectableAccounts],
  );

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) || null,
    [accounts, selectedAccountId],
  );

  const activeAccountTheme = useMemo(
    () => getTikTokLiveTheme(selectedAccount?.themePreset),
    [selectedAccount],
  );

  const productOptions = useMemo(
    () =>
      catalogProducts.map((p) => ({
        value: p.id,
        label: p.name,
        sublabel: `${formatRupiah(p.price)} • Stok ${p.quantity}`,
      })),
    [catalogProducts],
  );

  const [tiktokUsername, setTiktokUsername] = useState(initialUsername);
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [entryMode, setEntryMode] = useState('custom'); // 'custom' | 'catalog'
  const [selectedProductId, setSelectedProductId] = useState('');
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [itemNote, setItemNote] = useState('');
  const [itemImage, setItemImage] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(null);
  const [remoteSavedWa, setRemoteSavedWa] = useState(null);

  const cleanUsername = tiktokUsername.trim().replace(/^@+/, '').toLowerCase();

  // 1. Cek di baskets lokal dulu (0ms latency, derived state)
  const localSavedWa = useMemo(() => {
    if (!cleanUsername || !Array.isArray(existingBaskets)) return null;
    const match = existingBaskets.find(
      (b) =>
        b?.tiktokUsername?.toLowerCase() === cleanUsername &&
        (b.whatsappNumber || b.order?.phone)
    );
    if (!match) return null;
    return {
      phone: match.whatsappNumber || match.order?.phone,
      owner: match.tiktokUsername,
    };
  }, [cleanUsername, existingBaskets]);

  // 2. Jika tidak ada di lokal, fetch ke API buyers secara asinkron
  useEffect(() => {
    if (!cleanUsername || localSavedWa) {
      return undefined;
    }

    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/tiktok-live/buyers?username=${encodeURIComponent(cleanUsername)}`);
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
  }, [cleanUsername, localSavedWa]);

  const effectiveSavedWa = cleanUsername ? (localSavedWa || remoteSavedWa) : null;
  const savedWaCandidate = effectiveSavedWa?.phone || null;
  const savedWaOwner = effectiveSavedWa?.owner || '';

  const selectedProduct = catalogProducts.find((p) => p.id === selectedProductId) || null;
  const variants = useMemo(() => selectedProduct?.variants || [], [selectedProduct]);

  const variantOptions = useMemo(
    () =>
      variants.map((v) => ({
        value: v.id,
        label: v.size,
        sublabel: `Stok ${v.stock} • ${formatRupiah(v.price ?? selectedProduct?.price)}`,
      })),
    [variants, selectedProduct],
  );

  const handleSelectProduct = (productId) => {
    setSelectedProductId(productId);
    setSelectedVariantId('');
    const prod = catalogProducts.find((p) => p.id === productId);
    if (!prod) {
      setItemName('');
      setItemPrice('');
      setItemImage('');
      return;
    }
    setItemName(prod.name);
    setItemImage(prod.image || '');
    if (prod.variants && prod.variants.length > 0) {
      const firstVar = prod.variants[0];
      setSelectedVariantId(firstVar.id);
      setItemPrice(formatThousands(firstVar.price ?? prod.price));
      if (firstVar.imageUrl) setItemImage(firstVar.imageUrl);
    } else {
      setItemPrice(formatThousands(prod.price));
    }
  };

  const handleSelectVariant = (variantId) => {
    setSelectedVariantId(variantId);
    const variant = variants.find((v) => v.id === variantId);
    if (!variant || !selectedProduct) return;
    setItemName(`${selectedProduct.name} (${variant.size})`);
    setItemPrice(formatThousands(variant.price ?? selectedProduct.price));
    if (variant.imageUrl) setItemImage(variant.imageUrl);
  };

  const handleUploadImage = async (e) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    setUploading(true);
    try {
      const file = await compressImage(rawFile, { maxWidth: 1000, maxHeight: 1000, quality: 0.82 });
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal upload foto');
      setItemImage(data.url);
    } catch (err) {
      toast.error(err.message || 'Gagal upload foto');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const resetItemFields = (keepUsername) => {
    if (!keepUsername) setTiktokUsername('');
    setSelectedProductId('');
    setSelectedVariantId('');
    setItemName('');
    setItemPrice('');
    setItemQty('1');
    setItemNote('');
    setItemImage('');
  };

  const submitDeal = async (keepOpenAfterSave) => {
    if (!selectedAccountId) {
      toast.warning('Pilih akun TikTok Live terlebih dahulu');
      return;
    }
    const cleanUser = tiktokUsername.trim().replace(/^@+/, '');
    if (!cleanUser) {
      toast.warning('Masukkan username TikTok pembeli');
      return;
    }
    if (!itemName.trim()) {
      toast.warning('Nama ikan atau item wajib diisi');
      return;
    }
    if (itemPrice === '' || itemPrice === null || itemPrice === undefined) {
      toast.warning('Harga deal wajib diisi');
      return;
    }
    const numericPrice = parseThousands(itemPrice);
    if (!Number.isFinite(numericPrice) || numericPrice < 0) {
      toast.warning('Harga tidak boleh negatif');
      return;
    }
    const numericQty = Math.max(1, parseInt(itemQty, 10) || 1);

    const activeVariant = variants.find((v) => v.id === selectedVariantId);

    setSubmitting(true);
    setSavedFeedback(null);
    try {
      const res = await fetch('/api/admin/tiktok-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tiktokUsername: cleanUser,
          tiktokAccountId: selectedAccountId,
          whatsappNumber: whatsappNumber.trim() || null,
          productId: entryMode === 'catalog' && selectedProductId ? selectedProductId : null,
          variantId: entryMode === 'catalog' && selectedVariantId ? selectedVariantId : null,
          selectedSize: activeVariant?.size || null,
          name: itemName.trim(),
          price: numericPrice,
          quantity: numericQty,
          image: itemImage || null,
          note: itemNote.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan deal');

      await onSaved?.(data);

      if (keepOpenAfterSave) {
        resetItemFields(true);
        setSavedFeedback({
          text: `Tersimpan ke @${data.tiktokUsername} (${data.claimCode}). Akun TikTok tetap dipilih.`,
          claimToken: data.claimToken || '',
          tiktokUsername: data.tiktokUsername,
        });
      } else {
        toast.success(`Deal disimpan ke @${data.tiktokUsername} (${data.claimCode})`);
        onClose();
      }
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan deal');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div
        className={`${styles.modalCardWide} ${activeAccountTheme ? styles.modalCardThemed : ''}`}
        data-live-theme={activeAccountTheme?.key || undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.modalHead}>
          <div className={styles.modalHeadText}>
            <div className={styles.modalTitleRow}>
              <h2 className={styles.modalTitle}>Input Deal Live TikTok</h2>
              {selectedAccount && (
                <span className={styles.modalAccountPill}>
                  {activeAccountTheme && (
                    <span
                      className={styles.themeDot}
                      data-theme-swatch={activeAccountTheme.key}
                      aria-hidden="true"
                    />
                  )}
                  <span>{selectedAccount.name}</span>
                </span>
              )}
            </div>
            <p className={styles.cardDesc}>Catat ikan deal untuk pembeli live. Akun TikTok tidak akan reset saat simpan.</p>
          </div>
          <button type="button" className={styles.btnGhost} onClick={onClose}>
            Tutup
          </button>
        </div>

        <form
          className={styles.formStack}
          onSubmit={(e) => {
            e.preventDefault();
            submitDeal(false);
          }}
        >
          <div className={styles.fieldRow}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="deal-account">
                Akun TikTok Live
              </label>
              <LiveSelect
                id="deal-account"
                value={selectedAccountId}
                onChange={onAccountChange}
                options={accountOptions}
                placeholder="Pilih Akun TikTok Live"
                ariaLabel="Pilih Akun TikTok Live"
                isActive={Boolean(activeAccountTheme)}
                themePreset={activeAccountTheme?.key || null}
              />
              <p className={styles.fieldHint}>Tetap tersimpan setelah simpan deal.</p>
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="deal-username">
                Username Pembeli TikTok
              </label>
              <UsernameAutocomplete
                id="deal-username"
                value={tiktokUsername}
                onChange={(val) => setTiktokUsername(val)}
                onSelectBuyer={(buyer) => {
                  if (buyer.whatsappNumber) {
                    setRemoteSavedWa({
                      phone: buyer.whatsappNumber,
                      owner: buyer.username,
                    });
                    if (!whatsappNumber.trim()) {
                      setWhatsappNumber(buyer.whatsappNumber);
                    }
                  }
                }}
                existingBaskets={existingBaskets}
                placeholder="contoh: @budi_betta"
                autoFocus={!initialUsername}
                required
              />
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="deal-wa">
              No. WhatsApp Pembeli <span className={styles.labelOptional}>(Opsional — untuk follow-up langsung via WA)</span>
            </label>
            <input
              id="deal-wa"
              type="tel"
              inputMode="tel"
              className={styles.input}
              placeholder="contoh: 081234567890 (bisa diisi nanti saat pembeli chat)"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
            />

            {/* Tombol Add-on: Gunakan No. WA tersimpan milik username */}
            {savedWaCandidate && whatsappNumber.trim() !== savedWaCandidate && (
              <button
                type="button"
                className={styles.btnUseSavedWa}
                onClick={() => setWhatsappNumber(savedWaCandidate)}
                title={`Isi otomatis dengan nomor WhatsApp tersimpan milik @${savedWaOwner}`}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347zM12.05 21.785h-.005a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884zm8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                </svg>
                <span>Gunakan No. WA tersimpan: <strong>{formatWhatsAppDisplay(savedWaCandidate)}</strong> (milik @{savedWaOwner})</span>
              </button>
            )}

            {savedWaCandidate && whatsappNumber.trim() === savedWaCandidate && (
              <div className={styles.savedWaConnectedBadge}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>Tersambung dengan No. WA tersimpan @{savedWaOwner}</span>
              </div>
            )}
          </div>

          <div className={styles.modeSwitch}>
            <button
              type="button"
              className={`${styles.modeBtn} ${entryMode === 'custom' ? styles.modeBtnActive : ''}`}
              onClick={() => setEntryMode('custom')}
            >
              Input Bebas (Live)
            </button>
            <button
              type="button"
              className={`${styles.modeBtn} ${entryMode === 'catalog' ? styles.modeBtnActive : ''}`}
              onClick={() => setEntryMode('catalog')}
            >
              Ambil dari Katalog
            </button>
          </div>

          {entryMode === 'catalog' && (
            <div className={variants.length > 0 ? styles.fieldRow : styles.field}>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="deal-catalog">
                  Produk Katalog
                </label>
                <LiveSelect
                  id="deal-catalog"
                  value={selectedProductId}
                  onChange={handleSelectProduct}
                  options={productOptions}
                  placeholder="Pilih produk dari katalog..."
                  searchable
                  searchPlaceholder="Cari nama ikan atau produk..."
                  ariaLabel="Pilih produk dari katalog"
                />
              </div>

              {variants.length > 0 && (
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="deal-variant">
                    Varian / Ukuran
                  </label>
                  <LiveSelect
                    id="deal-variant"
                    value={selectedVariantId}
                    onChange={handleSelectVariant}
                    options={variantOptions}
                    placeholder="Pilih ukuran..."
                    ariaLabel="Pilih varian atau ukuran"
                  />
                </div>
              )}
            </div>
          )}

          <div className={styles.field}>
            <label className={styles.label} htmlFor="deal-name">
              Nama Ikan / Item
            </label>
            <input
              id="deal-name"
              type="text"
              className={styles.input}
              placeholder="Contoh: HMPK Koi Galaxy Copper #12"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              autoFocus={Boolean(initialUsername)}
              required
            />
          </div>

          <div className={styles.fieldRow}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="deal-price">
                Harga Deal (Rp)
              </label>
              <input
                id="deal-price"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                className={styles.input}
                placeholder="Contoh: 150.000 (bisa 0 untuk bonus/giveaway)"
                value={itemPrice}
                onChange={(e) => setItemPrice(formatThousands(e.target.value))}
                required
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="deal-qty">
                Qty
              </label>
              <input
                id="deal-qty"
                type="number"
                min="1"
                className={styles.input}
                value={itemQty}
                onChange={(e) => setItemQty(e.target.value)}
                required
              />
            </div>
          </div>

          <div className={styles.fieldRow}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="deal-note">
                Catatan (Opsional)
              </label>
              <input
                id="deal-note"
                type="text"
                className={styles.input}
                placeholder="Bonus ketapang / video DM"
                value={itemNote}
                onChange={(e) => setItemNote(e.target.value)}
              />
            </div>

            <div className={styles.field}>
              <span className={styles.label}>Foto Singkat (Opsional)</span>
              <div className={styles.uploadRow}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className={styles.fileInputHidden}
                  onChange={handleUploadImage}
                />
                <button
                  type="button"
                  className={styles.btnOutline}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading ? 'Mengunggah...' : itemImage ? 'Ganti Foto' : 'Upload Foto'}
                </button>
                {itemImage && (
                  <>
                    <img src={itemImage} alt="Preview" className={styles.uploadPreview} />
                    <button
                      type="button"
                      className={styles.btnGhost}
                      onClick={() => setItemImage('')}
                    >
                      Hapus
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {savedFeedback && (
            <div className={styles.inlineFeedback}>
              <span>{savedFeedback.text}</span>
              {savedFeedback.claimToken && (
                <button
                  type="button"
                  className={styles.btnSmall}
                  onClick={async () => {
                    const url = `${window.location.origin}/live/${savedFeedback.claimToken}`;
                    const dmText = [
                      `Halo kak @${savedFeedback.tiktokUsername}!`,
                      ``,
                      `Terima kasih sudah ikutan sesi TikTok Live Sumde Betta.`,
                      `Berikut link rekap order & keep ikan kamu:`,
                      url,
                      ``,
                      `Silakan buka link di atas untuk cek rincian ikan, lengkapi alamat kirim, dan selesaikan pembayaran ya kak.`,
                      `Terima kasih & salam satu air!`,
                    ].join('\n');
                    try {
                      await navigator.clipboard.writeText(dmText);
                      toast.success(`Pesan DM untuk @${savedFeedback.tiktokUsername} disalin ke clipboard`);
                    } catch {
                      toast.info(`Link live: ${url}`);
                    }
                  }}
                >
                  Salin Pesan DM
                </button>
              )}
            </div>
          )}

          <div className={styles.modalFooter}>
            <button type="button" className={styles.btnOutline} onClick={onClose} disabled={submitting}>
              Batal
            </button>
            <button
              type="button"
              className={styles.btnOutline}
              disabled={submitting}
              onClick={() => submitDeal(true)}
            >
              {submitting ? 'Menyimpan...' : 'Simpan & Tambah Lagi'}
            </button>
            <button type="submit" className={styles.btnPrimary} disabled={submitting}>
              {submitting ? 'Menyimpan...' : 'Simpan Deal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
