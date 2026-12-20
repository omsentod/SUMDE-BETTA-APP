'use client';

import { useState } from 'react';
import { useToast } from '@/context/ToastContext';
import { BITESHIP_PLANS, DEFAULT_FINANCE_SETTING } from '@/lib/financeConstants';
import FinanceSelect from './FinanceSelect';
import styles from './finance.module.css';

const BITESHIP_PLAN_OPTIONS = Object.entries(BITESHIP_PLANS).map(([k, v]) => ({
  value: k,
  label: v.label,
  sublabel:
    v.monthlyRatesQuota > 0
      ? `Kuota/bln: ${v.monthlyRatesQuota.toLocaleString('id-ID')} rates · ${v.monthlyTrackingQuota.toLocaleString('id-ID')} tracking`
      : 'Tanpa kuota gratis (pay-per-hit langsung)',
}));

export default function FinanceSettingsTab({ setting, canManageSettings, onGlobalRefresh }) {
  const { toast } = useToast();
  const [form, setForm] = useState(() => ({ ...DEFAULT_FINANCE_SETTING, ...(setting || {}) }));
  const [saving, setSaving] = useState(false);

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/finance/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          biteshipPlan: form.biteshipPlan,
          biteshipRatesFee: Number(form.biteshipRatesFee),
          biteshipTrackingFee: Number(form.biteshipTrackingFee),
          biteshipMapsFee: Number(form.biteshipMapsFee),
          biteshipOrderDetailFee: Number(form.biteshipOrderDetailFee),
          biteshipCreateOrderFee: Number(form.biteshipCreateOrderFee),
          biteshipRatesCacheMinutes: Number(form.biteshipRatesCacheMinutes),
          biteshipTrackingCacheMinutes: Number(form.biteshipTrackingCacheMinutes),
          dokuQrisThreshold: Number(form.dokuQrisThreshold),
          dokuQrisFlatBelow: Number(form.dokuQrisFlatBelow),
          dokuQrisPercentAbove: Number(form.dokuQrisPercentAbove),
          dokuQrisAboveAddVat: Boolean(form.dokuQrisAboveAddVat),
          dokuVaDefaultFee: Number(form.dokuVaDefaultFee),
          dokuVaBcaFee: Number(form.dokuVaBcaFee),
          dokuEwalletPercent: Number(form.dokuEwalletPercent),
          dokuRetailFee: Number(form.dokuRetailFee),
          dokuPayoutFee: Number(form.dokuPayoutFee),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan pengaturan.');
      toast.success('Tarif DOKU & Biteship berhasil disimpan.');
      onGlobalRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const readOnly = !canManageSettings;

  return (
    <form onSubmit={handleSubmit} className={styles.twoColGrid}>
      {/* Bagian 1: Tarif Biteship & Cache */}
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>Tarif API & Cache Biteship</h2>
            <p className={styles.cardSubtitle}>
              Potongan Bitepoints per request dan durasi cache penghemat kuota
            </p>
          </div>
        </div>

        <div className={styles.formGrid}>
          <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
            <label className={styles.label} htmlFor="set-bs-plan">Paket Langganan Biteship</label>
            <FinanceSelect
              id="set-bs-plan"
              value={form.biteshipPlan}
              onChange={(val) => setField('biteshipPlan', val)}
              options={BITESHIP_PLAN_OPTIONS}
              disabled={readOnly}
              ariaLabel="Paket Langganan Biteship"
            />
            <p className={styles.fieldHint}>
              Paket Starter memiliki 0 kuota gratis sehingga tarif per hit langsung mengurangi saldo sejak hit pertama.
            </p>
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="set-bs-rates">Rates / Cek Ongkir (Rp/hit)</label>
            <input
              id="set-bs-rates"
              type="number"
              min="0"
              step="any"
              className={styles.input}
              value={form.biteshipRatesFee}
              onChange={(e) => setField('biteshipRatesFee', e.target.value)}
              disabled={readOnly}
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="set-bs-track">Tracking / Lacak Resi (Rp/hit)</label>
            <input
              id="set-bs-track"
              type="number"
              min="0"
              step="any"
              className={styles.input}
              value={form.biteshipTrackingFee}
              onChange={(e) => setField('biteshipTrackingFee', e.target.value)}
              disabled={readOnly}
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="set-bs-maps">Maps / Cari Area (Rp/hit)</label>
            <input
              id="set-bs-maps"
              type="number"
              min="0"
              step="any"
              className={styles.input}
              value={form.biteshipMapsFee}
              onChange={(e) => setField('biteshipMapsFee', e.target.value)}
              disabled={readOnly}
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="set-bs-ord">Order Detail / Reconcile (Rp/hit)</label>
            <input
              id="set-bs-ord"
              type="number"
              min="0"
              step="any"
              className={styles.input}
              value={form.biteshipOrderDetailFee}
              onChange={(e) => setField('biteshipOrderDetailFee', e.target.value)}
              disabled={readOnly}
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="set-bs-rcache">Cache Cek Ongkir (Menit)</label>
            <input
              id="set-bs-rcache"
              type="number"
              min="0"
              max="1440"
              className={styles.input}
              value={form.biteshipRatesCacheMinutes}
              onChange={(e) => setField('biteshipRatesCacheMinutes', e.target.value)}
              disabled={readOnly}
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="set-bs-tcache">Cache Lacak Resi (Menit)</label>
            <input
              id="set-bs-tcache"
              type="number"
              min="0"
              max="1440"
              className={styles.input}
              value={form.biteshipTrackingCacheMinutes}
              onChange={(e) => setField('biteshipTrackingCacheMinutes', e.target.value)}
              disabled={readOnly}
            />
          </div>
        </div>
      </div>

      {/* Bagian 2: Tarif DOKU */}
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>Tarif Potongan Gateway DOKU</h2>
            <p className={styles.cardSubtitle}>
              Estimasi potongan aktual DOKU per order termasuk PPN
            </p>
          </div>
        </div>

        <div className={styles.formGrid}>
          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="set-qris-th">Batas Nominal Tier 1 QRIS (Rp)</label>
            <input
              id="set-qris-th"
              type="number"
              min="0"
              className={styles.input}
              value={form.dokuQrisThreshold}
              onChange={(e) => setField('dokuQrisThreshold', e.target.value)}
              disabled={readOnly}
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="set-qris-flat">Potongan QRIS ≤ Batas (Rp)</label>
            <input
              id="set-qris-flat"
              type="number"
              min="0"
              className={styles.input}
              value={form.dokuQrisFlatBelow}
              onChange={(e) => setField('dokuQrisFlatBelow', e.target.value)}
              disabled={readOnly}
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="set-qris-pct">MDR QRIS &gt; Batas (%)</label>
            <input
              id="set-qris-pct"
              type="number"
              min="0"
              step="0.01"
              className={styles.input}
              value={form.dokuQrisPercentAbove}
              onChange={(e) => setField('dokuQrisPercentAbove', e.target.value)}
              disabled={readOnly}
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="set-va-bca">Fee VA BCA incl. PPN (Rp)</label>
            <input
              id="set-va-bca"
              type="number"
              min="0"
              className={styles.input}
              value={form.dokuVaBcaFee}
              onChange={(e) => setField('dokuVaBcaFee', e.target.value)}
              disabled={readOnly}
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="set-va-def">Fee VA Bank Lain incl. PPN (Rp)</label>
            <input
              id="set-va-def"
              type="number"
              min="0"
              className={styles.input}
              value={form.dokuVaDefaultFee}
              onChange={(e) => setField('dokuVaDefaultFee', e.target.value)}
              disabled={readOnly}
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="set-ewallet">Fee E-Wallet / Paylater (%)</label>
            <input
              id="set-ewallet"
              type="number"
              min="0"
              step="0.001"
              className={styles.input}
              value={form.dokuEwalletPercent}
              onChange={(e) => setField('dokuEwalletPercent', e.target.value)}
              disabled={readOnly}
            />
          </div>

          <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={Boolean(form.dokuQrisAboveAddVat)}
                onChange={(e) => setField('dokuQrisAboveAddVat', e.target.checked)}
                disabled={readOnly}
              />
              <span>Tambahkan PPN 11% di atas MDR {form.dokuQrisPercentAbove}% (efektif {(Number(form.dokuQrisPercentAbove || 0) * 1.11).toFixed(3)}%)</span>
            </label>
          </div>
        </div>
      </div>

      {canManageSettings && (
        <div className={styles.settingsActionBar}>
          <button type="submit" className={styles.btnPrimary} disabled={saving}>
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan Tarif'}
          </button>
        </div>
      )}
    </form>
  );
}
