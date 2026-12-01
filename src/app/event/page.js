'use client';

import { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  resolveEventStatus,
  formatActiveDaysSummary,
  EVENT_TIMEZONE,
} from '@/lib/eventSchedule';
import styles from './eventPage.module.css';

export default function EventsPage() {
  const [events, setEvents] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'ongoing' | 'upcoming'
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const controller = new AbortController();
    const loadEvents = async () => {
      try {
        const res = await fetch('/api/events', { signal: controller.signal });
        if (res.ok) {
          const data = await res.json();
          setEvents(data);
        }
      } catch (error) {
        if (error?.name !== 'AbortError') {
          console.error('Gagal mengambil data event:', error);
        }
      } finally {
        setIsLoading(false);
      }
    };
    loadEvents();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const publicEvents = useMemo(() => {
    const now = new Date(nowMs);
    return events
      .map((event) => ({
        event,
        resolved: resolveEventStatus(event, now),
      }))
      .filter(({ resolved }) => resolved.isVisibleOnHome)
      .sort((a, b) => b.resolved.priorityScore - a.resolved.priorityScore);
  }, [events, nowMs]);

  const filteredEvents = useMemo(() => {
    if (activeTab === 'ongoing') {
      return publicEvents.filter(
        ({ resolved }) =>
          resolved.state === 'LIVE_NOW' || resolved.state === 'ACTIVE'
      );
    }
    if (activeTab === 'upcoming') {
      return publicEvents.filter(
        ({ resolved }) =>
          resolved.state === 'UPCOMING' ||
          resolved.state === 'UPCOMING_TODAY' ||
          resolved.state === 'NEXT_TOMORROW' ||
          resolved.state === 'NEXT_DAY'
      );
    }
    return publicEvents;
  }, [activeTab, publicEvents]);

  const formatEventDate = (dateStr) => {
    if (!dateStr) return null;
    return new Date(dateStr).toLocaleString('id-ID', {
      timeZone: EVENT_TIMEZONE,
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const emptyCopyByTab = {
    all: {
      title: 'Belum Ada Event Aktif',
      desc: 'Saat ini belum ada jadwal live atau promo berlangsung. Pantau terus untuk agenda kurasi terbaru.',
      showCta: true,
    },
    ongoing: {
      title: 'Belum Ada Sesi Live Saat Ini',
      desc: 'Tidak ada sesi live atau promo langsung yang sedang berlangsung detik ini. Cek tab Segera Hadir untuk jadwal berikutnya.',
      showCta: false,
    },
    upcoming: {
      title: 'Belum Ada Jadwal Mendatang',
      desc: 'Semua event yang terjadwal sedang berlangsung atau belum memiliki sesi lanjutan.',
      showCta: false,
    },
  };

  const activeEmpty = emptyCopyByTab[activeTab] || emptyCopyByTab.all;

  return (
    <div className={styles.pageContainer}>
      <div className={`container ${styles.inner}`}>
        <div className={styles.header}>
          <span className={styles.eyebrow}>Jadwal &amp; Penawaran</span>
          <h1 className={styles.title}>Events &amp; Jadwal Live</h1>
          <p className={styles.subtitle}>
            Ikuti jadwal live streaming harian akun resmi kami, rilis koleksi kurasi terbaru, dan penawaran khusus dari SUMDE BETTA.
          </p>
        </div>

        <div className={styles.tabs}>
          {[
            { id: 'all', name: 'Semua Event' },
            { id: 'ongoing', name: 'Live & Berlangsung' },
            { id: 'upcoming', name: 'Jadwal Berikutnya' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`${styles.tabBtn} ${
                activeTab === tab.id ? styles.tabBtnActive : ''
              }`}
            >
              {tab.name}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className={styles.stateBox}>
            <h3 className={styles.stateTitle}>Memuat Jadwal Event...</h3>
            <p className={styles.stateDesc}>Mengambil informasi promo dan jadwal live terkini.</p>
          </div>
        ) : filteredEvents.length > 0 ? (
          <div className={styles.grid}>
            {filteredEvents.map(({ event, resolved }) => {
              const isExternalUrl =
                event.targetUrl.startsWith('http://') ||
                event.targetUrl.startsWith('https://');

              const badgeClass = resolved.isLive
                ? styles.badgeLive
                : resolved.state === 'ACTIVE'
                  ? styles.badgeSuccess
                  : resolved.state === 'UPCOMING_TODAY' || resolved.state === 'UPCOMING'
                    ? styles.badgeInfo
                    : styles.badgeNeutral;

              const ctaClass = `${styles.ctaBtn} ${
                resolved.isLive ? styles.ctaBtnPrimary : ''
              }`;

              return (
                <article key={event.id} className={styles.card}>
                  <div className={styles.bannerWrap}>
                    <Image
                      src={event.image}
                      alt={event.title}
                      fill
                      sizes="(max-width: 768px) 100vw, 400px"
                      className={styles.bannerImage}
                    />
                    <span className={`${styles.statusBadge} ${badgeClass}`}>
                      {resolved.isLive && <span className={styles.liveDot} />}
                      <span>{resolved.badgeLabel}</span>
                    </span>
                  </div>

                  <div className={styles.cardBody}>
                    <h2 className={styles.cardTitle}>{event.title}</h2>
                    {(event.subtitle || event.tiktokAccount?.handle) && (
                      <p className={styles.cardSubtitle}>
                        {[event.tiktokAccount?.handle, event.subtitle]
                          .filter(Boolean)
                          .join(' • ')}
                      </p>
                    )}
                    <p className={styles.cardDesc}>{event.description}</p>

                    <div className={styles.scheduleBox}>
                      {resolved.isDailyShift ? (
                        <>
                          <div className={styles.scheduleHighlight}>
                            {resolved.scheduleInfo}
                          </div>
                          {resolved.todayShifts.length > 0 && (
                            <div className={styles.shiftList}>
                              {resolved.todayShifts.map((shift, idx) => (
                                <span
                                  key={`${shift.label}-${idx}`}
                                  className={`${styles.shiftChip} ${
                                    shift.status === 'LIVE'
                                      ? styles.shiftChipLive
                                      : shift.status === 'UPCOMING'
                                        ? styles.shiftChipUpcoming
                                        : ''
                                  }`}
                                >
                                  {shift.label} ({shift.startTime}–{shift.endTime})
                                </span>
                              ))}
                            </div>
                          )}
                          <div className={styles.daysRow}>
                            {formatActiveDaysSummary(resolved.activeDays)}
                          </div>
                        </>
                      ) : (
                        <>
                          {event.startDate && (
                            <div>
                              <strong className={styles.scheduleHighlight}>Mulai:</strong>{' '}
                              {formatEventDate(event.startDate)} WIB
                            </div>
                          )}
                          {event.endDate && (
                            <div>
                              <strong className={styles.scheduleHighlight}>Selesai:</strong>{' '}
                              {formatEventDate(event.endDate)} WIB
                            </div>
                          )}
                          {!event.startDate && !event.endDate && (
                            <div>Event aktif tanpa batasan waktu.</div>
                          )}
                        </>
                      )}
                    </div>

                    {isExternalUrl ? (
                      <a
                        href={event.targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={ctaClass}
                      >
                        {resolved.ctaText}
                      </a>
                    ) : (
                      <Link href={event.targetUrl} className={ctaClass}>
                        {resolved.ctaText}
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className={styles.stateBox}>
            <svg
              className={styles.stateIcon}
              width="52"
              height="52"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <h3 className={styles.stateTitle}>{activeEmpty.title}</h3>
            <p className={styles.stateDesc}>{activeEmpty.desc}</p>
            {activeEmpty.showCta && (
              <Link href="/produk" className="btn btn-primary">
                Jelajahi Katalog
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
