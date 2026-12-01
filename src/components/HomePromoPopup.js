'use client';

import { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import styles from './HomePromoPopup.module.css';

const FREQUENCY_TTL_MS = {
  SESSION: null,
  DAILY: 24 * 60 * 60 * 1000,
  WEEKLY: 7 * 24 * 60 * 60 * 1000,
};

function getStorageKey(popup) {
  return `sumde_home_popup_${popup.id}_${popup.updatedAt || 'v1'}`;
}

function isPopupSuppressed(popup) {
  if (typeof window === 'undefined' || !popup) return true;
  const key = getStorageKey(popup);
  try {
    if (popup.frequency === 'SESSION') {
      return window.sessionStorage.getItem(key) === '1';
    }
    const raw = window.localStorage.getItem(key);
    if (!raw) return false;
    const timestamp = Number(raw);
    const ttl = FREQUENCY_TTL_MS[popup.frequency] ?? FREQUENCY_TTL_MS.DAILY;
    if (!Number.isFinite(timestamp)) return false;
    return Date.now() - timestamp < ttl;
  } catch {
    return false;
  }
}

function markPopupDismissed(popup) {
  if (typeof window === 'undefined' || !popup) return;
  const key = getStorageKey(popup);
  try {
    if (popup.frequency === 'SESSION') {
      window.sessionStorage.setItem(key, '1');
    } else {
      window.localStorage.setItem(key, String(Date.now()));
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export default function HomePromoPopup({ popup }) {
  const [isOpen, setIsOpen] = useState(false);

  const popupId = popup?.id || null;
  const popupUpdatedAt = popup?.updatedAt || '';
  const popupFrequency = popup?.frequency || 'DAILY';
  const delaySeconds = Number.isFinite(popup?.delaySeconds) ? popup.delaySeconds : 3;

  useEffect(() => {
    if (!popupId) return;

    const popupConfig = {
      id: popupId,
      updatedAt: popupUpdatedAt,
      frequency: popupFrequency,
    };

    if (isPopupSuppressed(popupConfig)) return;

    const timer = setTimeout(() => {
      setIsOpen(true);
    }, Math.max(0, delaySeconds) * 1000);

    return () => clearTimeout(timer);
  }, [popupId, popupUpdatedAt, popupFrequency, delaySeconds]);

  const handleClose = useCallback(() => {
    if (popup) {
      markPopupDismissed(popup);
    }
    setIsOpen(false);
  }, [popup]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  if (!popup || !isOpen) return null;

  const isExternalUrl =
    popup.targetUrl.startsWith('http://') || popup.targetUrl.startsWith('https://');

  return (
    <div
      className={styles.backdrop}
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="home-promo-popup-title"
    >
      <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={handleClose}
          aria-label="Tutup pengumuman"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        <div className={styles.posterWrap}>
          <Image
            src={popup.image || '/img/betta-2.png'}
            alt={popup.title}
            fill
            sizes="(max-width: 640px) 100vw, 440px"
            className={styles.posterImage}
            priority
          />
        </div>

        <div className={styles.body}>
          <h2 id="home-promo-popup-title" className={styles.title}>
            {popup.title}
          </h2>
          <p className={styles.description}>{popup.description}</p>

          <div className={styles.actions}>
            {isExternalUrl ? (
              <a
                href={popup.targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.primaryBtn}
                onClick={handleClose}
              >
                <span>{popup.buttonText || 'Lihat Penawaran'}</span>
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="5" y1="12" x2="19" y2="12" />
                  <polyline points="12 5 19 12 12 19" />
                </svg>
              </a>
            ) : (
              <Link
                href={popup.targetUrl}
                className={styles.primaryBtn}
                onClick={handleClose}
              >
                <span>{popup.buttonText || 'Lihat Penawaran'}</span>
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="5" y1="12" x2="19" y2="12" />
                  <polyline points="12 5 19 12 12 19" />
                </svg>
              </Link>
            )}

            <button type="button" className={styles.dismissBtn} onClick={handleClose}>
              Nanti saja
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
