'use client';

import { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import styles from './ImagePreviewModal.module.css';

function normalizePreviewList(images) {
  if (!Array.isArray(images)) return [];
  return images
    .map((item) => {
      if (typeof item === 'string') return { url: item, label: '' };
      if (item && typeof item === 'object' && typeof item.url === 'string') {
        return { url: item.url, label: item.label || '' };
      }
      return null;
    })
    .filter((item) => item && item.url);
}

function ImagePreviewDialog({ title, items, initialIndex, onClose }) {
  const safeInitial = initialIndex >= 0 && initialIndex < items.length ? initialIndex : 0;
  const [activeIndex, setActiveIndex] = useState(safeInitial);

  const hasMultiple = items.length > 1;
  const current = items[activeIndex] || items[0];

  const goStep = useCallback(
    (delta) => {
      if (!hasMultiple) return;
      setActiveIndex((prev) => (prev + delta + items.length) % items.length);
    },
    [hasMultiple, items.length]
  );

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowLeft' && hasMultiple) {
        goStep(-1);
      } else if (e.key === 'ArrowRight' && hasMultiple) {
        goStep(1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, goStep, hasMultiple]);

  return (
    <div
      className={styles.overlay}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title ? `Pratinjau gambar ${title}` : 'Pratinjau gambar produk'}
    >
      <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <h3 className={styles.title}>{title || 'Pratinjau Gambar'}</h3>
            {current.label && <span className={styles.captionTag}>{current.label}</span>}
            {hasMultiple && (
              <span className={styles.counterBadge}>
                {activeIndex + 1} / {items.length}
              </span>
            )}
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Tutup pratinjau"
            title="Tutup (Esc)"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className={styles.stage}>
          <div className={styles.imageWrap}>
            <Image
              src={current.url}
              alt={title ? `${title} (${activeIndex + 1})` : 'Pratinjau gambar produk'}
              fill
              sizes="(max-width: 767px) 95vw, 760px"
              className={styles.previewImg}
              priority
            />
          </div>

          {hasMultiple && (
            <>
              <button
                type="button"
                className={`${styles.navBtn} ${styles.navPrev}`}
                onClick={() => goStep(-1)}
                aria-label="Gambar sebelumnya"
                title="Gambar sebelumnya"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <button
                type="button"
                className={`${styles.navBtn} ${styles.navNext}`}
                onClick={() => goStep(1)}
                aria-label="Gambar berikutnya"
                title="Gambar berikutnya"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </>
          )}
        </div>

        {hasMultiple && (
          <div className={styles.thumbStrip}>
            {items.map((item, idx) => (
              <button
                key={`${item.url}-${idx}`}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`${styles.thumbItem} ${idx === activeIndex ? styles.thumbItemActive : ''}`}
                aria-label={`Lihat gambar ${idx + 1}`}
              >
                <Image
                  src={item.url}
                  alt={item.label || `Thumbnail ${idx + 1}`}
                  fill
                  sizes="48px"
                  className={styles.thumbImg}
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ImagePreviewModal({ preview, onClose }) {
  const items = normalizePreviewList(preview?.images);
  if (!preview || items.length === 0) return null;

  const key = `${preview.title || 'preview'}-${preview.initialIndex ?? 0}-${items.map((i) => i.url).join('|')}`;
  return (
    <ImagePreviewDialog
      key={key}
      title={preview.title}
      items={items}
      initialIndex={preview.initialIndex ?? 0}
      onClose={onClose}
    />
  );
}
