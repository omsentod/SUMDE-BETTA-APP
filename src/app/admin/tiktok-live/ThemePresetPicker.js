'use client';

import { TIKTOK_LIVE_THEME_PRESETS, getTikTokLiveTheme } from '@/lib/tiktokLiveThemes';
import styles from './tiktokLive.module.css';

export default function ThemePresetPicker({
  value = '',
  onChange,
  accountName = '',
  accountHandle = '',
}) {
  const activePreset = getTikTokLiveTheme(value);
  const previewName = accountName.trim() || 'Akun Live';
  const previewHandle = accountHandle.trim() || '@sumdebetta.live';

  return (
    <div className={styles.field}>
      <div className={styles.themePickerHeader}>
        <label className={styles.label}>
          Tema Tampilan Akun <span className={styles.labelOptional}>(10 Preset)</span>
        </label>
        {activePreset && (
          <button
            type="button"
            className={styles.themeResetBtn}
            onClick={() => onChange('')}
          >
            Gunakan Tema Standar
          </button>
        )}
      </div>

      <div className={styles.themePresetGrid} role="radiogroup" aria-label="Pilih preset tema akun TikTok">
        {TIKTOK_LIVE_THEME_PRESETS.map((preset) => {
          const isSelected = activePreset?.key === preset.key;
          return (
            <button
              key={preset.key}
              type="button"
              role="radio"
              aria-checked={isSelected}
              data-live-theme={preset.key}
              className={`${styles.themePresetCard} ${
                isSelected ? styles.themePresetCardActive : ''
              }`}
              onClick={() => onChange(isSelected ? '' : preset.key)}
              title={`${preset.name} — ${preset.description}`}
            >
              <span
                className={styles.themePresetSwatch}
                data-theme-swatch={preset.key}
                aria-hidden="true"
              />
              <span className={styles.themePresetInfo}>
                <span className={styles.themePresetName}>{preset.name}</span>
              </span>
              {isSelected && (
                <svg
                  className={styles.themePresetCheck}
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
            </button>
          );
        })}
      </div>

      {/* Live Preview Strip */}
      <div
        className={`${styles.themePreviewBox} ${
          activePreset ? styles.themePreviewBoxThemed : ''
        }`}
        data-live-theme={activePreset?.key || undefined}
      >
        <div className={styles.themePreviewLeft}>
          <span
            className={styles.themePreviewDot}
            data-theme-swatch={activePreset?.key || undefined}
            aria-hidden="true"
          />
          <div className={styles.themePreviewText}>
            <span className={styles.themePreviewTitle}>
              {previewName} <span className={styles.themePreviewHandle}>({previewHandle})</span>
            </span>
            <span className={styles.themePreviewSub}>
              {activePreset
                ? `Tema aktif: ${activePreset.name} — ${activePreset.description}`
                : 'Tema standar default (belum memilih preset khusus)'}
            </span>
          </div>
        </div>
        <span className={styles.themePreviewPill}>
          {activePreset ? activePreset.name : 'Standar'}
        </span>
      </div>

      <p className={styles.fieldHint}>
        Tema ini otomatis aktif di menu TikTok Live saat admin memfilter atau memilih akun ini untuk input deal.
      </p>
    </div>
  );
}
