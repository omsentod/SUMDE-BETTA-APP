'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import styles from './chat.module.css';

const emptySubscribe = () => () => {};

/**
 * Bottom sheet responsif (mobile) -> dialog terpusat (desktop).
 * Dirender ke document.body via createPortal agar lolos dari stacking context ancestor.
 */
export default function MobileActionSheet({
  open,
  onClose,
  title,
  subtitle = null,
  maxWidthVariant = 'default',
  children,
}) {
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!mounted || !open) return null;

  const sheetClass =
    maxWidthVariant === 'wide'
      ? `${styles.sheetContainer} ${styles.sheetContainerWide}`
      : styles.sheetContainer;

  return createPortal(
    <div
      className={styles.sheetBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className={sheetClass}
        role="dialog"
        aria-modal="true"
        aria-label={title || 'Panel Aksi'}
      >
        <div className={styles.sheetHandleBar} aria-hidden="true">
          <span className={styles.sheetHandle} />
        </div>

        <div className={styles.sheetHeader}>
          <div className={styles.sheetHeaderText}>
            <h3 className={styles.sheetTitle}>{title}</h3>
            {subtitle && <p className={styles.sheetSubtitle}>{subtitle}</p>}
          </div>
          <button
            type="button"
            className={styles.sheetCloseBtn}
            onClick={onClose}
            aria-label="Tutup"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 6L6 18" />
              <path d="M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className={styles.sheetBody}>{children}</div>
      </div>
    </div>,
    document.body
  );
}
