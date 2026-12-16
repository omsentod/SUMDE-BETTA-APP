'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
} from 'recharts';
import useTasksRealtime from './useTasksRealtime';
import styles from './overview.module.css';

function OverviewTooltip({ active, payload, label }) {
  if (!active || !Array.isArray(payload) || payload.length === 0) return null;
  return (
    <div className={styles.chartTooltipCard}>
      <div className={styles.chartTooltipTitle}>{label}</div>
      {payload.map((entry) => (
        <div key={entry.dataKey || entry.name} className={styles.metricLine}>
          <span>{entry.name || entry.dataKey}:</span>
          <span className={styles.metricLineVal}>
            {Number(entry.value || 0).toLocaleString('id-ID')}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function TasksOverviewModule({
  currentUserId,
  materials = [],
  packingLogs = [],
  criticalMaterialCount = 0,
  canViewBoard = false,
  canViewPacking = false,
  canViewBreederSection = false,
  canViewGroomerSection = false,
  onNavigateTab,
  onNavigateFarmSection,
  onSessionExpired,
}) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [summary, setSummary] = useState(null);
  const partialWarnings = Array.isArray(summary?.warnings) ? summary.warnings : [];

  const fetchSummary = useCallback(async () => {
    try {
      const res = await fetch('/api/tasks/summary', { cache: 'no-store' });
      if (res.status === 401) {
        onSessionExpired?.();
        return;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err.error || 'Gagal memuat grafik dan ringkasan operasional.');
        return;
      }
      const data = await res.json();
      setSummary(data);
      setErrorMsg('');
    } catch {
      setErrorMsg('Koneksi ke server bermasalah.');
    } finally {
      setLoading(false);
    }
  }, [onSessionExpired]);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const res = await fetch('/api/tasks/summary', { cache: 'no-store' });
        if (cancelled) return;
        if (res.status === 401) {
          onSessionExpired?.();
          return;
        }
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          if (!cancelled) {
            setErrorMsg(err.error || 'Gagal memuat grafik dan ringkasan operasional.');
          }
          return;
        }
        const data = await res.json();
        if (!cancelled) {
          setSummary(data);
          setErrorMsg('');
        }
      } catch {
        if (!cancelled) setErrorMsg('Koneksi ke server bermasalah.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [onSessionExpired]);

  useTasksRealtime({
    userId: currentUserId,
    enabled: Boolean(currentUserId),
    onSync: (payload) => {
      if (!payload?.domain || ['tasks', 'schedules', 'farm'].includes(payload.domain)) {
        fetchSummary();
      }
    },
  });

  const materialChartData = useMemo(() => {
    return materials.map((m) => ({
      shortName:
        m.name.length > 16 ? `${m.name.slice(0, 15).trim()}...` : m.name,
      currentStock: Number(m.currentStock || 0),
      safetyStock: Number(m.safetyStock || 0),
    }));
  }, [materials]);

  const tasksData = summary?.tasks || null;
  const packingData = summary?.packing || null;
  const farmData = summary?.farm || null;

  const totalFarmFish =
    (farmData?.ponds?.totalFish || 0) +
    (farmData?.racks?.totalFish || 0) +
    (farmData?.catalog?.totalStock || 0);

  if (loading && !summary) {
    return (
      <div className={styles.overviewContainer}>
        <div className={styles.emptyCard}>
          <h3 className={styles.cardTitle}>Memuat Grafik &amp; Ringkasan...</h3>
          <p className={styles.cardSubtitle}>
            Mengumpulkan statistik tugas harian, stok packing, dan stok farm.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.overviewContainer}>
      {errorMsg && (
        <div className={styles.errorBanner}>
          <span>{errorMsg}</span>
          <button type="button" className={styles.bannerRetryBtn} onClick={fetchSummary}>
            Muat Ulang
          </button>
        </div>
      )}

      {!errorMsg && partialWarnings.length > 0 && (
        <div className={styles.warningBanner}>
          <span>Sebagian data belum dapat dimuat: {partialWarnings.join(', ')}.</span>
          <button type="button" className={styles.bannerRetryBtn} onClick={fetchSummary}>
            Coba Lagi
          </button>
        </div>
      )}

      {/* Top 4 KPI Summary Cards */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Progres Tugas Hari Ini</span>
          <span className={styles.kpiValue}>
            {tasksData ? `${tasksData.completed}/${tasksData.total}` : '-'}
          </span>
          <span className={styles.kpiSub}>
            {tasksData
              ? `${tasksData.completionRate}% selesai • ${tasksData.urgent} urgent`
              : 'Memuat data'}
          </span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Antrean Packing Order</span>
          <span className={styles.kpiValue}>
            {packingData ? packingData.processingTotal : '-'}
          </span>
          <span className={styles.kpiSub}>
            {packingData
              ? `${packingData.readyPickup} siap kurir • ${packingData.waitingLabelCount} siap resi`
              : 'Memuat data'}
          </span>
        </div>

        <div
          className={`${styles.kpiCard} ${
            criticalMaterialCount > 0 ? styles.kpiCardAlert : ''
          }`}
        >
          <span className={styles.kpiLabel}>Material Packing Kritis</span>
          <span className={styles.kpiValue}>
            {criticalMaterialCount} / {materials.length}
          </span>
          <span className={styles.kpiSub}>
            {criticalMaterialCount > 0
              ? 'Perlu restock batas aman'
              : `${packingLogs.length} log mutasi hari ini`}
          </span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Populasi Ikan Aktif</span>
          <span className={styles.kpiValue}>
            {totalFarmFish.toLocaleString('id-ID')}
          </span>
          <span className={styles.kpiSub}>
            {farmData
              ? `Lubuk ${farmData.ponds.totalFish} • Rak ${farmData.racks.totalFish} • Katalog ${farmData.catalog.totalStock}`
              : 'Memuat data'}
          </span>
        </div>
      </div>

      {/* Section 1: Board & List Tugas */}
      <section className={styles.sectionCard}>
        <div className={styles.cardHeader}>
          <div className={styles.cardTitleGroup}>
            <span className={styles.cardEyebrow}>Board &amp; List Tugas</span>
            <h2 className={styles.cardTitle}>Distribusi Tugas per Divisi</h2>
            <p className={styles.cardSubtitle}>
              Rekap beban tugas hari ini berdasarkan status pengerjaan masing-masing divisi.
            </p>
          </div>
          {canViewBoard && (
            <button
              type="button"
              className={styles.btnNavLink}
              onClick={() => onNavigateTab?.('tasks')}
            >
              <span>Buka Board Tugas</span>
            </button>
          )}
        </div>

        <div className={styles.miniStatRow}>
          <div className={styles.miniStatBox}>
            <span className={styles.miniStatLabel}>Complete</span>
            <span className={styles.miniStatValue}>{tasksData?.completed ?? 0}</span>
          </div>
          <div className={styles.miniStatBox}>
            <span className={styles.miniStatLabel}>In Progress</span>
            <span className={styles.miniStatValue}>{tasksData?.inProgress ?? 0}</span>
          </div>
          <div className={styles.miniStatBox}>
            <span className={styles.miniStatLabel}>To Do</span>
            <span className={styles.miniStatValue}>{tasksData?.todo ?? 0}</span>
          </div>
          <div className={styles.miniStatBox}>
            <span className={styles.miniStatLabel}>Rutin / Dadakan</span>
            <span className={styles.miniStatValue}>
              {tasksData?.routineCount ?? 0} / {tasksData?.adhocCount ?? 0}
            </span>
          </div>
        </div>

        <div className={styles.legendRow}>
          <span className={styles.legendItem}>
            <span className={styles.dotDone} />
            <span>Complete</span>
          </span>
          <span className={styles.legendItem}>
            <span className={styles.dotProgress} />
            <span>In Progress</span>
          </span>
          <span className={styles.legendItem}>
            <span className={styles.dotTodo} />
            <span>To Do</span>
          </span>
        </div>

        {tasksData?.byDivision?.length > 0 ? (
          <div className={styles.chartWrap}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={tasksData.byDivision}
                margin={{ top: 6, right: 10, left: -18, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148, 163, 184, 0.22)"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<OverviewTooltip />} />
                <Bar dataKey="completed" name="Complete" stackId="t" fill="#10B981" maxBarSize={36} />
                <Bar dataKey="inProgress" name="In Progress" stackId="t" fill="#F59E0B" maxBarSize={36} />
                <Bar
                  dataKey="todo"
                  name="To Do"
                  stackId="t"
                  fill="#64748B"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={36}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className={styles.cardSubtitle}>Belum ada tugas tercatat untuk hari ini.</p>
        )}
      </section>

      {/* Two-Column Row: Packing & Farm Stock */}
      <div className={styles.chartsGrid2}>
        {/* Section 2: Kartu Stok Packing & Pipeline */}
        <section className={styles.sectionCard}>
          <div className={styles.cardHeader}>
            <div className={styles.cardTitleGroup}>
              <span className={styles.cardEyebrow}>Kartu Stok Packing</span>
              <h2 className={styles.cardTitle}>Stok Kemasan &amp; Batas Aman</h2>
              <p className={styles.cardSubtitle}>
                Perbandingan stok fisik bahan kemasan terhadap safety stock minimum.
              </p>
            </div>
            {canViewPacking && (
              <button
                type="button"
                className={styles.btnNavLink}
                onClick={() => onNavigateTab?.('packing')}
              >
                <span>Buka Packing</span>
              </button>
            )}
          </div>

          <div className={styles.miniStatRow}>
            <div className={styles.miniStatBox}>
              <span className={styles.miniStatLabel}>Siap Resi</span>
              <span className={styles.miniStatValue}>
                {packingData?.waitingLabelCount ?? 0}
              </span>
            </div>
            <div className={styles.miniStatBox}>
              <span className={styles.miniStatLabel}>Belum Bagging</span>
              <span className={styles.miniStatValue}>
                {packingData?.pendingBagging ?? 0}
              </span>
            </div>
            <div className={styles.miniStatBox}>
              <span className={styles.miniStatLabel}>Bagging</span>
              <span className={styles.miniStatValue}>{packingData?.bagged ?? 0}</span>
            </div>
            <div className={styles.miniStatBox}>
              <span className={styles.miniStatLabel}>Siap Kurir</span>
              <span className={styles.miniStatValue}>{packingData?.readyPickup ?? 0}</span>
            </div>
          </div>

          <div className={styles.legendRow}>
            <span className={styles.legendItem}>
              <span className={styles.dotOrange} />
              <span>Stok Fisik</span>
            </span>
            <span className={styles.legendItem}>
              <span className={styles.dotSlate} />
              <span>Safety Stock</span>
            </span>
          </div>

          <div className={styles.chartWrap}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={materialChartData}
                margin={{ top: 6, right: 8, left: -18, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148, 163, 184, 0.22)"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortName"
                  stroke="#94A3B8"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<OverviewTooltip />} />
                <Bar
                  dataKey="currentStock"
                  name="Stok Saat Ini"
                  fill="#EA580C"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                />
                <Bar
                  dataKey="safetyStock"
                  name="Safety Stock"
                  fill="#94A3B8"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Section 3: Kartu Stok Ikan & Farm */}
        <section className={styles.sectionCard}>
          <div className={styles.cardHeader}>
            <div className={styles.cardTitleGroup}>
              <span className={styles.cardEyebrow}>Kartu Stok Ikan &amp; Farm</span>
              <h2 className={styles.cardTitle}>Populasi Farm Hulu ke Katalog</h2>
              <p className={styles.cardSubtitle}>
                Sebaran stok ikan hidup dari pembesaran lubuk hingga etalase siap jual.
              </p>
            </div>
            <div className={styles.pillGroup}>
              {canViewBreederSection && (
                <button
                  type="button"
                  className={styles.btnNavLink}
                  onClick={() => onNavigateFarmSection?.('breeder')}
                >
                  <span>Breeder</span>
                </button>
              )}
              {canViewGroomerSection && (
                <button
                  type="button"
                  className={styles.btnNavLink}
                  onClick={() => onNavigateFarmSection?.('groomer')}
                >
                  <span>Groomer</span>
                </button>
              )}
            </div>
          </div>

          <div className={styles.legendRow}>
            <span className={styles.legendItem}>
              <span className={styles.dotBlue} />
              <span>Jumlah Ikan (Ekor)</span>
            </span>
          </div>

          <div className={styles.chartWrap}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={farmData?.funnelChart || []}
                margin={{ top: 6, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148, 163, 184, 0.22)"
                  vertical={false}
                />
                <XAxis
                  dataKey="stage"
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<OverviewTooltip />} />
                <Bar
                  dataKey="qty"
                  name="Jumlah (ekor)"
                  fill="#2563EB"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={42}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className={styles.breakdownGrid}>
            <div className={styles.breakdownPanel}>
              <h3 className={styles.breakdownHeading}>Divisi Breeder (Ember &amp; Lubuk)</h3>
              <div className={styles.metricLine}>
                <span>Ember Aktif (Pairing / Telur)</span>
                <span className={styles.metricLineVal}>
                  {(farmData?.breeding?.pairing || 0) + (farmData?.breeding?.eggsLaid || 0)}
                </span>
              </div>
              <div className={styles.metricLine}>
                <span>Menetas Siap Tuang</span>
                <span className={styles.metricLineVal}>{farmData?.breeding?.hatched ?? 0}</span>
              </div>
              <div className={styles.metricLine}>
                <span>Lubuk Terisi / Total</span>
                <span className={styles.metricLineVal}>
                  {farmData?.ponds?.filled ?? 0} / {farmData?.ponds?.total ?? 0}
                </span>
              </div>
              <div className={styles.metricLine}>
                <span>Batch Siap Pindah ke Rak</span>
                <span className={styles.metricLineVal}>
                  {farmData?.ponds?.readyMoveBatches ?? 0} batch
                </span>
              </div>
            </div>

            <div className={styles.breakdownPanel}>
              <h3 className={styles.breakdownHeading}>Divisi Groomer (Rak &amp; Katalog)</h3>
              <div className={styles.metricLine}>
                <span>Blok Rak Aktif</span>
                <span className={styles.metricLineVal}>
                  {farmData?.racks?.activeBlocks ?? 0} blok
                </span>
              </div>
              <div className={styles.metricLine}>
                <span>Siap Jual di Rak (QC Lulus)</span>
                <span className={styles.metricLineVal}>
                  {farmData?.racks?.readySaleQty ?? 0} ekor
                </span>
              </div>
              <div className={styles.metricLine}>
                <span>Listing Produk Ikan Aktif</span>
                <span className={styles.metricLineVal}>
                  {farmData?.catalog?.productCount ?? 0} produk
                </span>
              </div>
              <div className={styles.metricLine}>
                <span>Total Suntik ke Katalog</span>
                <span className={styles.metricLineVal}>
                  {farmData?.catalog?.totalInjectedEver ?? 0} ekor
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
