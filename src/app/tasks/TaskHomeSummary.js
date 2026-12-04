'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { shiftDateKey, toWibDateKey } from '@/lib/taskDates';
import useTasksRealtime from './useTasksRealtime';
import styles from './taskHomeSummary.module.css';

const RING_RADIUS = 44;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function formatRangeDisplay(fromKey, toKey) {
  if (!fromKey || !toKey) return '';
  const fmt = (dk) => {
    const [y, m, d] = dk.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString('id-ID', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };
  if (fromKey === toKey) return fmt(fromKey);
  return `${fmt(fromKey)} – ${fmt(toKey)}`;
}

function calcSharePct(part, total) {
  if (!total || total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export default function TaskHomeSummary({
  currentUserId,
  todayKey,
  canViewBoard = false,
  onOpenBoard,
  onSessionExpired,
}) {
  const effectiveToday = todayKey || toWibDateKey(new Date());

  const [preset, setPreset] = useState('today'); // 'today' | '7days' | '30days' | 'month' | 'custom'
  const [fromKey, setFromKey] = useState(() => effectiveToday);
  const [toKey, setToKey] = useState(() => effectiveToday);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [data, setData] = useState(null);

  const applyPreset = (nextPreset) => {
    setPreset(nextPreset);
    if (nextPreset === 'today') {
      setFromKey(effectiveToday);
      setToKey(effectiveToday);
    } else if (nextPreset === '7days') {
      setFromKey(shiftDateKey(effectiveToday, -6));
      setToKey(effectiveToday);
    } else if (nextPreset === '30days') {
      setFromKey(shiftDateKey(effectiveToday, -29));
      setToKey(effectiveToday);
    } else if (nextPreset === 'month') {
      setFromKey(`${effectiveToday.slice(0, 7)}-01`);
      setToKey(effectiveToday);
    }
  };

  const fetchSummary = useCallback(
    async (f, t) => {
      if (!f || !t) return;
      try {
        const res = await fetch(
          `/api/tasks/home-summary?from=${encodeURIComponent(f)}&to=${encodeURIComponent(t)}`,
          { cache: 'no-store' }
        );
        if (res.status === 401) {
          onSessionExpired?.();
          return;
        }
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          setErrorMsg(err.error || 'Gagal memuat ringkasan tugas.');
          return;
        }
        const json = await res.json();
        setData(json);
        setErrorMsg('');
      } catch {
        setErrorMsg('Koneksi ke server bermasalah.');
      } finally {
        setLoading(false);
      }
    },
    [onSessionExpired]
  );

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const res = await fetch(
          `/api/tasks/home-summary?from=${encodeURIComponent(fromKey)}&to=${encodeURIComponent(toKey)}`,
          { cache: 'no-store' }
        );
        if (cancelled) return;
        if (res.status === 401) {
          onSessionExpired?.();
          return;
        }
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          if (!cancelled) setErrorMsg(err.error || 'Gagal memuat ringkasan tugas.');
          return;
        }
        const json = await res.json();
        if (!cancelled) {
          setData(json);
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
  }, [fromKey, toKey, onSessionExpired]);

  useTasksRealtime({
    userId: currentUserId,
    enabled: Boolean(currentUserId),
    onSync: (payload) => {
      if (!payload?.domain || payload.domain === 'tasks' || payload.domain === 'schedules') {
        fetchSummary(fromKey, toKey);
      }
    },
  });

  const summary = data?.summary || {
    total: 0,
    todo: 0,
    urgent: 0,
    inProgress: 0,
    completed: 0,
  };

  const remainingToWork = summary.todo + summary.urgent + summary.inProgress;
  const completionPct = calcSharePct(summary.completed, summary.total);
  const ringDashOffset =
    RING_CIRCUMFERENCE - (completionPct / 100) * RING_CIRCUMFERENCE;

  const ringFillClass =
    summary.total === 0
      ? styles.ringFillEmpty
      : completionPct >= 100
      ? styles.ringFillComplete
      : styles.ringFillActive;

  const periodSubtitle = useMemo(() => {
    const label = formatRangeDisplay(data?.fromKey || fromKey, data?.toKey || toKey);
    if (preset === 'today' && fromKey === effectiveToday && toKey === effectiveToday) {
      return `Hari Ini • ${label}`;
    }
    const days = data?.dayCount || 1;
    return `${label} (${days} hari)`;
  }, [data?.fromKey, data?.toKey, data?.dayCount, fromKey, toKey, preset, effectiveToday]);

  const statusItems = [
    {
      key: 'TODO',
      title: 'Belum Dikerjakan',
      count: summary.todo,
      pct: calcSharePct(summary.todo, summary.total),
      hint: 'Menunggu untuk segera dimulai',
      cardClass: '',
      iconClass: styles.statusIconTodo,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="12" x2="15" y2="14" />
        </svg>
      ),
    },
    {
      key: 'URGENT',
      title: 'Perlu Segera',
      count: summary.urgent,
      pct: calcSharePct(summary.urgent, summary.total),
      hint: 'Tugas prioritas mendesak atau dadakan',
      cardClass: summary.urgent > 0 ? styles.statusCardUrgent : '',
      iconClass: styles.statusIconUrgent,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      ),
    },
    {
      key: 'IN_PROGRESS',
      title: 'Sedang Dikerjakan',
      count: summary.inProgress,
      pct: calcSharePct(summary.inProgress, summary.total),
      hint: 'Saat ini sedang ditangani tim',
      cardClass: '',
      iconClass: styles.statusIconProgress,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="5 3 19 12 5 21 5 3" />
        </svg>
      ),
    },
    {
      key: 'COMPLETED',
      title: 'Sudah Selesai',
      count: summary.completed,
      pct: calcSharePct(summary.completed, summary.total),
      hint: 'Sudah tuntas pada rentang waktu ini',
      cardClass: summary.completed > 0 ? styles.statusCardDone : '',
      iconClass: styles.statusIconDone,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      ),
    },
  ];

  return (
    <div className={styles.homeWrap}>
      <div className={styles.headerRow}>
        <div className={styles.titleGroup}>
          <h1 className={styles.pageTitle}>Ringkasan Tugas</h1>
          <p className={styles.periodSubtitle}>{periodSubtitle}</p>
        </div>

        {canViewBoard && (
          <button type="button" className={styles.btnBoardLink} onClick={onOpenBoard}>
            <span>Buka Daftar Tugas</span>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        )}
      </div>

      {/* Rentang Waktu Filter */}
      <div className={styles.filterCard}>
        <div className={styles.filterCardHeader}>
          <span className={styles.filterTitle}>Pilih Rentang Waktu</span>
        </div>

        <div className={styles.presetRow}>
          {[
            { id: 'today', label: 'Hari Ini' },
            { id: '7days', label: '7 Hari Terakhir' },
            { id: '30days', label: '30 Hari Terakhir' },
            { id: 'month', label: 'Bulan Ini' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => applyPreset(item.id)}
              className={`${styles.presetPill} ${
                preset === item.id ? styles.presetPillActive : ''
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className={styles.dateInputsRow}>
          <div className={styles.dateField}>
            <label htmlFor="task-home-from" className={styles.dateLabel}>
              Dari Tanggal
            </label>
            <input
              id="task-home-from"
              type="date"
              max={effectiveToday}
              value={fromKey}
              onChange={(e) => {
                if (!e.target.value) return;
                setPreset('custom');
                setFromKey(e.target.value);
              }}
              className={styles.dateInput}
            />
          </div>

          <div className={styles.dateField}>
            <label htmlFor="task-home-to" className={styles.dateLabel}>
              Sampai Tanggal
            </label>
            <input
              id="task-home-to"
              type="date"
              max={effectiveToday}
              value={toKey}
              onChange={(e) => {
                if (!e.target.value) return;
                setPreset('custom');
                setToKey(e.target.value);
              }}
              className={styles.dateInput}
            />
          </div>
        </div>
      </div>

      {errorMsg && <div className={styles.errorBanner}>{errorMsg}</div>}

      {/* Hero Progress Ring Card */}
      <section className={styles.progressHeroCard} aria-label="Persentase penyelesaian tugas">
        <div className={styles.ringWrap}>
          <svg className={styles.ringSvg} viewBox="0 0 112 112" aria-hidden="true">
            <circle className={styles.ringTrack} cx="56" cy="56" r={RING_RADIUS} />
            <circle
              className={ringFillClass}
              cx="56"
              cy="56"
              r={RING_RADIUS}
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={loading ? RING_CIRCUMFERENCE : ringDashOffset}
            />
          </svg>
          <div className={styles.ringCenter}>
            <span className={styles.ringPctText}>
              {loading ? '-' : `${completionPct}%`}
            </span>
            <span className={styles.ringCaption}>Selesai</span>
          </div>
        </div>

        <div className={styles.heroInfoCol}>
          <span className={styles.heroEyebrow}>Total Progres Periode Ini</span>
          <h2 className={styles.heroMainStat}>
            {loading
              ? 'Memuat data...'
              : `${summary.completed} dari ${summary.total} Tugas Selesai`}
          </h2>
          <p className={styles.heroGuidance}>
            {loading
              ? 'Menghitung total tugas untuk rentang waktu yang dipilih.'
              : summary.total === 0
              ? 'Belum ada tugas yang terjadwal pada rentang waktu ini.'
              : remainingToWork > 0
              ? `Masih ada ${remainingToWork} tugas yang perlu dikerjakan tim.`
              : 'Seluruh tugas pada rentang waktu ini sudah selesai dikerjakan.'}
          </p>

          {!loading && summary.total > 0 && (
            <div className={styles.heroBadgeStrip}>
              {remainingToWork > 0 ? (
                <span className={styles.heroMiniChip}>
                  {remainingToWork} perlu dikerjakan
                </span>
              ) : (
                <span className={styles.heroMiniChipDone}>Tuntas 100%</span>
              )}
              {summary.urgent > 0 && (
                <span className={styles.heroMiniChipWarn}>
                  {summary.urgent} perlu segera
                </span>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 4 Status Cards */}
      <div className={styles.statusGrid}>
        {statusItems.map((item) => {
          const Tag = canViewBoard ? 'button' : 'div';
          return (
            <Tag
              key={item.key}
              {...(canViewBoard ? { type: 'button', onClick: onOpenBoard } : {})}
              className={`${
                canViewBoard ? styles.statusCardButton : styles.statusCard
              } ${item.cardClass}`}
            >
              <div className={styles.statusCardTop}>
                <div className={styles.statusTitleRow}>
                  <span className={item.iconClass} aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className={styles.statusCardName}>{item.title}</span>
                </div>
                <span className={styles.statusPctPill}>
                  {loading ? '-' : `${item.pct}%`}
                </span>
              </div>

              <div className={styles.statusCountRow}>
                <span className={styles.statusCount}>
                  {loading ? '-' : item.count.toLocaleString('id-ID')}
                </span>
                <span className={styles.statusUnit}>tugas</span>
              </div>

              <span className={styles.statusHint}>{item.hint}</span>
            </Tag>
          );
        })}
      </div>
    </div>
  );
}
