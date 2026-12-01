'use client';

import {
  parseBundleItems,
  isBundleVariant,
  computeBundleStock,
  computeBundleUnitCount,
  getVariantUnitCount,
} from '@/lib/variants';
import styles from './VariantEditor.module.css';

function syncVariantArray(nextList) {
  return nextList.map((v) => {
    const bundleItems = parseBundleItems(v.bundleItems);
    if (bundleItems.length === 0) {
      return {
        ...v,
        bundleItems: null,
      };
    }
    return {
      ...v,
      bundleItems,
      stock: computeBundleStock(bundleItems, nextList),
      unitCount: computeBundleUnitCount(bundleItems, nextList),
    };
  });
}

function findPairCandidates(variants, currentIndex) {
  const standalone = variants.filter((v, idx) => idx !== currentIndex && !isBundleVariant(v) && v.size?.trim());
  const male = standalone.find((v) => /^(male|jantan)$/i.test(v.size.trim()));
  const female = standalone.find((v) => /^(female|betina)$/i.test(v.size.trim()));
  if (male && female) return [male, female];
  return null;
}

export default function VariantEditor({ variants = [], basePrice, media = [], onChange }) {
  const hasVariants = Array.isArray(variants) && variants.length > 0;
  const imageOptions = Array.isArray(media) ? media.filter((m) => m.type === 'image') : [];

  const updateAt = (index, patch) => {
    const next = [...variants];
    next[index] = { ...next[index], ...patch };
    onChange(syncVariantArray(next));
  };

  const handleAddVariant = () => {
    const next = [
      ...variants,
      { size: '', stock: 1, unitCount: 1, price: '', imageUrl: '', bundleItems: null },
    ];
    onChange(syncVariantArray(next));
  };

  const handleRemoveVariant = (index) => {
    const removed = variants[index];
    const removedKey = String(removed?.size || '').trim().toLowerCase();
    const filtered = variants
      .filter((_, i) => i !== index)
      .map((v) => {
        const b = parseBundleItems(v.bundleItems);
        if (b.length === 0) return v;
        const cleaned = b.filter(
          (c) =>
            !(removed?.id && c.variantId === removed.id) &&
            !(removedKey && c.size.toLowerCase() === removedKey)
        );
        return { ...v, bundleItems: cleaned.length > 0 ? cleaned : null };
      });
    onChange(syncVariantArray(filtered));
  };

  const handleModeChange = (index, mode) => {
    const current = variants[index];
    const standaloneOthers = variants.filter(
      (v, i) => i !== index && !isBundleVariant(v) && String(v.size || '').trim() !== ''
    );

    if (mode === 'bundle') {
      if (standaloneOthers.length === 0) return;
      const pairTargets = findPairCandidates(variants, index);
      const initialBundle = pairTargets
        ? pairTargets.map((t) => ({ variantId: t.id || null, size: t.size, qty: 1 }))
        : [{ variantId: standaloneOthers[0].id || null, size: standaloneOthers[0].size, qty: 1 }];
      updateAt(index, { bundleItems: initialBundle });
    } else {
      updateAt(index, {
        bundleItems: null,
        stock: Math.max(0, parseInt(current.stock, 10) || 0),
        unitCount: getVariantUnitCount(current),
      });
    }
  };

  const handleBundleCompChange = (vIndex, compIndex, patch) => {
    const current = variants[vIndex];
    const bundle = [...parseBundleItems(current.bundleItems)];
    bundle[compIndex] = { ...bundle[compIndex], ...patch };
    updateAt(vIndex, { bundleItems: bundle });
  };

  const handleAddBundleComp = (vIndex) => {
    const standaloneOthers = variants.filter(
      (v, i) => i !== vIndex && !isBundleVariant(v) && String(v.size || '').trim() !== ''
    );
    if (standaloneOthers.length === 0) return;

    const current = variants[vIndex];
    const bundle = [...parseBundleItems(current.bundleItems)];
    const usedSizes = new Set(bundle.map((c) => c.size.toLowerCase()));
    const unused = standaloneOthers.find((o) => !usedSizes.has(o.size.trim().toLowerCase())) || standaloneOthers[0];
    bundle.push({ variantId: unused.id || null, size: unused.size, qty: 1 });
    updateAt(vIndex, { bundleItems: bundle });
  };

  const handleRemoveBundleComp = (vIndex, compIndex) => {
    const current = variants[vIndex];
    const bundle = parseBundleItems(current.bundleItems).filter((_, i) => i !== compIndex);
    updateAt(vIndex, { bundleItems: bundle.length > 0 ? bundle : null });
  };

  return (
    <div className={styles.variantContainer}>
      <div className={styles.variantHeaderBar}>
        <div className={styles.variantHeadingGroup}>
          <label className={styles.variantHeading}>Daftar Varian Produk</label>
          <span className={styles.variantSubHint}>
            Atur stok mandiri + isi ekor per pembelian, atau hubungkan varian paket (misal Pair = 1 Male + 1 Female).
          </span>
        </div>
        <button
          type="button"
          className={styles.variantAddBtn}
          onClick={handleAddVariant}
        >
          + Tambah Varian
        </button>
      </div>

      {hasVariants && (
        <div className={styles.variantList}>
          {variants.map((v, index) => {
            const bundleItems = parseBundleItems(v.bundleItems);
            const isBundle = bundleItems.length > 0;
            const standaloneOthers = variants.filter(
              (other, i) => i !== index && !isBundleVariant(other) && String(other.size || '').trim() !== ''
            );
            const pairTargets = !isBundle && /^(pair|sepasang)$/i.test(String(v.size || '').trim())
              ? findPairCandidates(variants, index)
              : null;
            const computedStock = isBundle ? computeBundleStock(bundleItems, variants) : null;
            const computedUnit = isBundle ? computeBundleUnitCount(bundleItems, variants) : getVariantUnitCount(v);

            return (
              <div key={v.id || `v-${index}`} className={styles.variantCard}>
                <div className={styles.variantGrid}>
                  <div className={styles.fieldCol}>
                    <label className={styles.colLabel}>Nama Varian</label>
                    <input
                      type="text"
                      placeholder="Male / Female / Pair"
                      className={styles.input}
                      value={v.size}
                      onChange={(e) => {
                        const newSize = e.target.value;
                        const oldKey = String(v.size || '').trim().toLowerCase();
                        const next = [...variants];
                        next[index] = { ...next[index], size: newSize };
                        // Jika varian lain merujuk nama lama sebagai komponen bundle, ikut perbarui
                        if (oldKey) {
                          for (let i = 0; i < next.length; i++) {
                            if (i === index) continue;
                            const b = parseBundleItems(next[i].bundleItems);
                            if (b.length > 0) {
                              next[i] = {
                                ...next[i],
                                bundleItems: b.map((c) =>
                                  (v.id && c.variantId === v.id) || c.size.toLowerCase() === oldKey
                                    ? { ...c, size: newSize.trim() }
                                    : c
                                ),
                              };
                            }
                          }
                        }
                        onChange(syncVariantArray(next));
                      }}
                      required
                    />
                  </div>

                  <div className={styles.fieldCol}>
                    <label className={styles.colLabel}>Sumber Stok</label>
                    <select
                      className={styles.select}
                      value={isBundle ? 'bundle' : 'standalone'}
                      onChange={(e) => handleModeChange(index, e.target.value)}
                      disabled={!isBundle && standaloneOthers.length === 0}
                    >
                      <option value="standalone">Stok Mandiri</option>
                      <option value="bundle" disabled={standaloneOthers.length === 0}>
                        Paket (Ambil Komponen)
                      </option>
                    </select>
                  </div>

                  <div className={styles.fieldCol}>
                    <label className={styles.colLabel}>Stok</label>
                    {isBundle ? (
                      <span className={styles.autoStockBadge} title="Otomatis dihitung dari stok komponen">
                        Auto: {computedStock}
                      </span>
                    ) : (
                      <input
                        type="number"
                        placeholder="Stok"
                        min="0"
                        className={styles.input}
                        value={v.stock}
                        onChange={(e) => {
                          const val = e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0);
                          updateAt(index, { stock: val });
                        }}
                        required
                      />
                    )}
                  </div>

                  <div className={styles.fieldCol}>
                    <label className={styles.colLabel}>Isi (Ekor)</label>
                    {isBundle ? (
                      <span className={styles.autoStockBadge} title="Otomatis dari total ekor komponen">
                        {computedUnit} ekor
                      </span>
                    ) : (
                      <input
                        type="number"
                        min="1"
                        max="1000"
                        className={styles.input}
                        value={v.unitCount ?? 1}
                        onChange={(e) => {
                          const val = e.target.value === '' ? '' : Math.max(1, parseInt(e.target.value, 10) || 1);
                          updateAt(index, { unitCount: val });
                        }}
                        title="Jumlah ekor ikan per 1 unit pembelian (contoh: 1 untuk satuan, 2 untuk Pair)"
                        required
                      />
                    )}
                  </div>

                  <div className={styles.fieldCol}>
                    <label className={styles.colLabel}>Harga Khusus</label>
                    <input
                      type="number"
                      placeholder={`Default (${basePrice || '—'})`}
                      min="0"
                      className={styles.input}
                      value={v.price ?? ''}
                      onChange={(e) => updateAt(index, { price: e.target.value })}
                    />
                  </div>

                  <div className={styles.fieldCol}>
                    <label className={styles.colLabel}>Foto Varian</label>
                    <select
                      className={styles.select}
                      value={v.imageUrl || ''}
                      onChange={(e) => updateAt(index, { imageUrl: e.target.value })}
                    >
                      <option value="">Foto Utama</option>
                      {imageOptions.map((img, i) => (
                        <option key={img.url} value={img.url}>Foto #{i + 1}</option>
                      ))}
                    </select>
                  </div>

                  <div className={styles.deleteCol}>
                    <button
                      type="button"
                      className={styles.deleteBtn}
                      onClick={() => handleRemoveVariant(index)}
                      title="Hapus varian"
                      aria-label={`Hapus varian ${v.size || index + 1}`}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                </div>

                {pairTargets && (
                  <div className={styles.suggestBar}>
                    <span>
                      Terdeteksi varian <strong>{pairTargets[0].size}</strong> &amp; <strong>{pairTargets[1].size}</strong>. Jadikan <strong>{v.size}</strong> otomatis mengambil stok dari keduanya?
                    </span>
                    <button
                      type="button"
                      className={styles.suggestBtn}
                      onClick={() => handleModeChange(index, 'bundle')}
                    >
                      Hubungkan ke 1 {pairTargets[0].size} + 1 {pairTargets[1].size}
                    </button>
                  </div>
                )}

                {isBundle && (
                  <div className={styles.bundlePanel}>
                    <div className={styles.bundleHeader}>
                      <span className={styles.bundleTitle}>Komposisi Pengurang Stok</span>
                      <button
                        type="button"
                        className={styles.bundleAddCompBtn}
                        onClick={() => handleAddBundleComp(index)}
                        disabled={standaloneOthers.length <= bundleItems.length}
                      >
                        + Tambah Komponen
                      </button>
                    </div>
                    <div className={styles.bundleCompList}>
                      {bundleItems.map((comp, cIdx) => (
                        <div key={`${comp.size}-${cIdx}`} className={styles.bundleCompRow}>
                          <select
                            className={styles.select}
                            value={comp.size}
                            onChange={(e) => {
                              const picked = standaloneOthers.find((o) => o.size === e.target.value);
                              handleBundleCompChange(index, cIdx, {
                                size: e.target.value,
                                variantId: picked?.id || null,
                              });
                            }}
                          >
                            {standaloneOthers.map((opt) => (
                              <option key={opt.id || opt.size} value={opt.size}>
                                {opt.size} (Stok: {opt.stock ?? 0})
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min="1"
                            max="100"
                            className={styles.input}
                            value={comp.qty}
                            onChange={(e) => {
                              const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                              handleBundleCompChange(index, cIdx, { qty: val });
                            }}
                            title="Jumlah unit komponen yang terpotong per 1 pembelian paket"
                          />
                          <button
                            type="button"
                            className={styles.bundleCompRemoveBtn}
                            onClick={() => handleRemoveBundleComp(index, cIdx)}
                            title="Hapus komponen"
                            aria-label="Hapus komponen paket"
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <line x1="18" y1="6" x2="6" y2="18" />
                              <line x1="6" y1="6" x2="18" y2="18" />
                            </svg>
                          </button>
                        </div>
                      ))}
                    </div>
                    <span className={styles.bundleSummary}>
                      Setiap pembelian 1 {v.size || 'paket'} memotong komponen di atas secara otomatis (tersedia {computedStock} paket, terhitung {computedUnit} ekor).
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
