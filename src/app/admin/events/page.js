'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { canUser, getFirstAccessibleAdminRoute } from '@/lib/permission-utils';
import EventsManagerTab from './EventsManagerTab';
import HomePopupTab from './HomePopupTab';
import styles from './adminEvents.module.css';

export default function AdminEventsPage() {
  const { currentUser, isLoading: authLoading } = useAuth();
  const router = useRouter();

  const canView = canUser(currentUser, 'events:view');
  const canCreate = canUser(currentUser, 'events:create');
  const canUpdate = canUser(currentUser, 'events:update');
  const canDelete = canUser(currentUser, 'events:delete');

  const [activeTab, setActiveTab] = useState('events'); // 'events' | 'popups'
  const [isAddEventOpen, setIsAddEventOpen] = useState(false);
  const [isAddPopupOpen, setIsAddPopupOpen] = useState(false);
  const [counts, setCounts] = useState({ events: null, popups: null });

  const handleEventsCountChange = useCallback((n) => {
    setCounts((prev) => (prev.events === n ? prev : { ...prev, events: n }));
  }, []);

  const handlePopupsCountChange = useCallback((n) => {
    setCounts((prev) => (prev.popups === n ? prev : { ...prev, popups: n }));
  }, []);

  useEffect(() => {
    if (!authLoading) {
      if (!currentUser) {
        router.push('/login');
      } else if (!canView) {
        const fallback = getFirstAccessibleAdminRoute((p) => canUser(currentUser, p));
        router.push(fallback || '/customer/dashboard');
      }
    }
  }, [currentUser, authLoading, canView, router]);

  if ((authLoading && !currentUser) || (!authLoading && (!currentUser || !canView))) {
    return (
      <div className={styles.pageWrapper}>
        <div className="container">
          <div className={styles.loadingWrap}>
            <div className={styles.spinner} />
            <span>Memuat agenda event...</span>
          </div>
        </div>
      </div>
    );
  }

  const handlePrimaryAdd = () => {
    if (activeTab === 'events') {
      setIsAddEventOpen(true);
    } else {
      setIsAddPopupOpen(true);
    }
  };

  return (
    <div className={styles.pageWrapper}>
      <div className="container">
        <div className={styles.pageHeader}>
          <div className={styles.headerTitleGroup}>
            <span className={styles.headerEyebrow}>Promosi &amp; Jadwal Live</span>
            <h1 className={styles.headerTitle}>Kelola Event &amp; Pop-up</h1>
          </div>

          <div className={styles.headerActions}>
            {canCreate && (
              <button
                type="button"
                onClick={handlePrimaryAdd}
                className={styles.btnPrimaryCompact}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                {activeTab === 'events' ? 'Tambah Event' : 'Tambah Pop-up'}
              </button>
            )}
          </div>
        </div>

        <div className={styles.tabsRow} role="tablist" aria-label="Menu Event">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'events'}
            onClick={() => setActiveTab('events')}
            className={`${styles.tabBtn} ${
              activeTab === 'events' ? styles.tabBtnActive : ''
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            Banner &amp; Jadwal Live
            {counts.events !== null && (
              <span className={styles.tabBadge}>{counts.events}</span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'popups'}
            onClick={() => setActiveTab('popups')}
            className={`${styles.tabBtn} ${
              activeTab === 'popups' ? styles.tabBtnActive : ''
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M7 8h10" />
              <path d="M7 12h6" />
            </svg>
            Pop-up Beranda
            {counts.popups !== null && (
              <span className={styles.tabBadge}>{counts.popups}</span>
            )}
          </button>
        </div>

        {activeTab === 'events' ? (
          <EventsManagerTab
            canCreate={canCreate}
            canUpdate={canUpdate}
            canDelete={canDelete}
            isAddOpen={isAddEventOpen}
            onCloseAdd={() => setIsAddEventOpen(false)}
            onCountChange={handleEventsCountChange}
          />
        ) : (
          <HomePopupTab
            canCreate={canCreate}
            canUpdate={canUpdate}
            canDelete={canDelete}
            isAddOpen={isAddPopupOpen}
            onCloseAdd={() => setIsAddPopupOpen(false)}
            onCountChange={handlePopupsCountChange}
          />
        )}
      </div>
    </div>
  );
}
