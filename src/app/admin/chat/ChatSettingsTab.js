'use client';

import { getChatStatusSummary } from './chatUtils';
import styles from './chat.module.css';

const ADMIN_STATUS_MODES = [
  {
    value: 'AUTO',
    title: 'Otomatis',
    desc: 'Online otomatis sesuai jam buka & kehadiran admin di dashboard.',
    dotType: 'auto',
  },
  {
    value: 'ONLINE',
    title: 'Selalu Online',
    desc: 'Paksa tampil Online terus-menerus ke semua pengunjung toko.',
    dotType: 'online',
  },
  {
    value: 'AWAY',
    title: 'Sedang di Farm',
    desc: 'Tampilkan status sibuk saat admin sedang packing atau sortir ikan.',
    dotType: 'away',
  },
  {
    value: 'OFFLINE',
    title: 'Toko Tutup',
    desc: 'Tutup obrolan langsung dan aktifkan pesan balasan otomatis offline.',
    dotType: 'offline',
  },
];

const SCHEDULE_PRESETS = [
  { label: '08:00 – 21:00', start: '08:00', end: '21:00' },
  { label: '09:00 – 17:00', start: '09:00', end: '17:00' },
  { label: '09:00 – 22:00', start: '09:00', end: '22:00' },
  { label: '24 Jam', start: '00:00', end: '23:59' },
];

export default function ChatSettingsTab({
  settings,
  setSettings,
  savingSettings,
  onSaveSettings,
}) {
  const computedStatus = settings.computedStatus || 'OFFLINE';
  const statusSummary = getChatStatusSummary(settings);
  const waRaw = (settings.emergencyWaNumber || '').trim();

  const handleApplyPreset = (preset) => {
    setSettings((prev) => ({
      ...prev,
      operatingHoursStart: preset.start,
      operatingHoursEnd: preset.end,
    }));
  };

  return (
    <div className={styles.tabPageShell}>
      <div className={styles.settingsPageContainer}>
        {/* Live Telemetry Banner */}
        <section className={styles.statusHeroCard} aria-label="Ringkasan Status Live Chat">
          <div className={styles.statusHeroTop}>
            <div className={styles.statusHeroText}>
              <span className={styles.sectionEyebrow}>Status Operasional Saat Ini</span>
              <h2 className={styles.statusHeroTitle}>
                {computedStatus === 'ONLINE'
                  ? 'Toko Sedang Online'
                  : computedStatus === 'AWAY'
                  ? 'Admin Sedang di Farm'
                  : 'Live Chat Offline'}
              </h2>
              <p className={styles.statusHeroDesc}>{statusSummary}</p>
            </div>

            <span
              className={`${styles.statusHeroPill} ${
                computedStatus === 'ONLINE'
                  ? styles.statusHeroPillOnline
                  : computedStatus === 'AWAY'
                  ? styles.statusHeroPillAway
                  : styles.statusHeroPillOffline
              }`}
            >
              <span className={styles.statusDot} />
              {computedStatus === 'AWAY' ? 'DI FARM' : computedStatus}
            </span>
          </div>

          <div className={styles.statusMetricsGrid}>
            <div className={styles.statusMetricTile}>
              <span className={styles.statusMetricLabel}>Kehadiran Admin</span>
              <span className={styles.statusMetricValue}>
                <span
                  className={
                    settings.isRecentActive ? styles.statusDotGreen : styles.statusDotGray
                  }
                />
                {settings.isRecentActive ? 'Sesi Aktif' : 'Tidak Aktif'}
              </span>
            </div>

            <div className={styles.statusMetricTile}>
              <span className={styles.statusMetricLabel}>Aktivitas Terakhir</span>
              <span className={styles.statusMetricValue}>
                {settings.adminLastActiveAt
                  ? `${new Date(settings.adminLastActiveAt).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })} WIB`
                  : 'Belum tercatat'}
              </span>
            </div>

            <div className={styles.statusMetricTile}>
              <span className={styles.statusMetricLabel}>Jam Kerja Aktif (WIB)</span>
              <span className={styles.statusMetricValue}>
                {settings.operatingHoursStart || '08:00'} – {settings.operatingHoursEnd || '21:00'}
              </span>
            </div>
          </div>
        </section>

        <form className={styles.settingsForm} onSubmit={onSaveSettings}>
          {/* Card 1: Mode Status Admin */}
          <section className={styles.settingsSectionCard}>
            <div className={styles.settingsSectionHead}>
              <h3 className={styles.settingsSectionTitle}>Mode Status Kehadiran</h3>
              <p className={styles.settingsSectionSub}>
                Pilih cara sistem menentukan badge status yang dilihat pembeli di widget chat.
              </p>
            </div>

            <div className={styles.modeCardsGrid} role="radiogroup" aria-label="Mode Status Admin">
              {ADMIN_STATUS_MODES.map((mode) => {
                const isActive = settings.adminStatus === mode.value;
                return (
                  <button
                    key={mode.value}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    className={`${styles.modeSelectorCard} ${
                      isActive ? styles.modeSelectorCardActive : ''
                    }`}
                    onClick={() => setSettings({ ...settings, adminStatus: mode.value })}
                  >
                    <div className={styles.modeSelectorTop}>
                      <span className={styles.modeSelectorTitleWrap}>
                        <span
                          className={`${styles.modeDot} ${
                            mode.dotType === 'online'
                              ? styles.modeDotOnline
                              : mode.dotType === 'away'
                              ? styles.modeDotAway
                              : mode.dotType === 'auto'
                              ? styles.modeDotAuto
                              : styles.modeDotOffline
                          }`}
                        />
                        <span className={styles.modeSelectorTitle}>{mode.title}</span>
                      </span>
                      <span
                        className={`${styles.modeRadioCheck} ${
                          isActive ? styles.modeRadioCheckActive : ''
                        }`}
                        aria-hidden="true"
                      >
                        {isActive && (
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        )}
                      </span>
                    </div>
                    <span className={styles.modeSelectorDesc}>{mode.desc}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Card 2: Jam Operasional Toko */}
          <section className={styles.settingsSectionCard}>
            <div className={styles.settingsSectionHeadRow}>
              <div className={styles.settingsSectionHead}>
                <h3 className={styles.settingsSectionTitle}>Jam Operasional (WIB)</h3>
                <p className={styles.settingsSectionSub}>
                  Digunakan saat mode Otomatis aktif. Di luar jam ini status beralih ke Offline.
                </p>
              </div>
            </div>

            {settings.adminStatus !== 'AUTO' && (
              <div className={styles.settingsNoticeBox}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="16" x2="12" y2="12" />
                  <line x1="12" y1="8" x2="12.01" y2="8" />
                </svg>
                <span>
                  Mode manual sedang aktif. Jadwal di bawah tetap tersimpan untuk mode Otomatis.
                </span>
              </div>
            )}

            <div className={styles.schedulePresetsRow}>
              <span className={styles.presetLabel}>Preset cepat:</span>
              <div className={styles.presetPills}>
                {SCHEDULE_PRESETS.map((preset) => {
                  const isCurrent =
                    settings.operatingHoursStart === preset.start &&
                    settings.operatingHoursEnd === preset.end;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      className={`${styles.presetPillBtn} ${
                        isCurrent ? styles.presetPillBtnActive : ''
                      }`}
                      onClick={() => handleApplyPreset(preset)}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles.timeGrid}>
              <div className={styles.formGroup}>
                <label htmlFor="op-hour-start" className={styles.formLabel}>
                  Jam Buka
                </label>
                <input
                  id="op-hour-start"
                  type="time"
                  className={styles.formInput}
                  value={settings.operatingHoursStart ?? '08:00'}
                  onChange={(e) =>
                    setSettings({ ...settings, operatingHoursStart: e.target.value })
                  }
                />
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="op-hour-end" className={styles.formLabel}>
                  Jam Tutup
                </label>
                <input
                  id="op-hour-end"
                  type="time"
                  className={styles.formInput}
                  value={settings.operatingHoursEnd ?? '21:00'}
                  onChange={(e) =>
                    setSettings({ ...settings, operatingHoursEnd: e.target.value })
                  }
                />
              </div>
            </div>
          </section>

          {/* Card 3: Balasan Offline & Kontak Darurat */}
          <section className={styles.settingsSectionCard}>
            <div className={styles.settingsSectionHead}>
              <h3 className={styles.settingsSectionTitle}>Pesan Offline &amp; Kontak Darurat</h3>
              <p className={styles.settingsSectionSub}>
                Ditampilkan otomatis kepada pembeli yang mengirim chat di luar jam layanan.
              </p>
            </div>

            <div className={styles.formGroup}>
              <div className={styles.labelWithMeta}>
                <label htmlFor="admin-offline-msg" className={styles.formLabel}>
                  Pesan Otomatis saat Offline
                </label>
                <span className={styles.charCount}>
                  {(settings.offlineMessage || '').length} karakter
                </span>
              </div>
              <textarea
                id="admin-offline-msg"
                rows={3}
                className={styles.formTextarea}
                placeholder="Tulis sapaan ramah saat toko sedang tutup..."
                value={settings.offlineMessage || ''}
                onChange={(e) => setSettings({ ...settings, offlineMessage: e.target.value })}
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="admin-emergency-wa" className={styles.formLabel}>
                Nomor WhatsApp Darurat (Opsional)
              </label>
              <div className={styles.inputIconWrap}>
                <span className={styles.inputLeadingIcon} aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
                  </svg>
                </span>
                <input
                  id="admin-emergency-wa"
                  type="text"
                  inputMode="tel"
                  placeholder="6281234567890"
                  className={`${styles.formInput} ${styles.formInputWithIcon}`}
                  value={waRaw}
                  onChange={(e) =>
                    setSettings({ ...settings, emergencyWaNumber: e.target.value })
                  }
                />
              </div>
              <span className={styles.formHelper}>
                Gunakan kode negara tanpa spasi atau tanda + (contoh: 6281234567890) untuk klaim garansi DOA mendesak.
              </span>
            </div>
          </section>

          {/* Action Footer */}
          <div className={styles.settingsSaveBar}>
            <button type="submit" disabled={savingSettings} className={styles.saveSettingsBtn}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                <polyline points="17 21 17 13 7 13 7 21" />
                <polyline points="7 3 7 8 15 8" />
              </svg>
              <span>{savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
