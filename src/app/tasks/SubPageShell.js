'use client';

import { useRef } from 'react';
import Link from 'next/link';
import styles from './subpage.module.css';

export default function SubPageShell({
  eyebrow = 'Task Manager',
  title,
  backHref = '/tasks',
  rightSlot = null,
  children,
}) {
  const contentRef = useRef(null);

  const handleTapActivate = (e) => {
    const container = contentRef.current;
    if (!container) return;
    const tappedCard = e.target?.closest?.(`.${styles.surfaceCard}`);
    const prevCards = container.querySelectorAll(`.${styles.surfaceCard}[data-active-card="true"]`);
    prevCards.forEach((el) => {
      if (el !== tappedCard) {
        el.removeAttribute('data-active-card');
      }
    });
    if (tappedCard) {
      tappedCard.setAttribute('data-active-card', 'true');
    }
  };

  return (
    <div className={styles.pageShell}>
      <header className={styles.topHeader}>
        <div className={styles.topHeaderInner}>
          <div className={styles.headerLeft}>
            <Link href={backHref} className={styles.backBtn} aria-label="Kembali">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </Link>
            <div className={styles.titleBlock}>
              <span className={styles.eyebrow}>{eyebrow}</span>
              <h1 className={styles.pageTitle}>{title}</h1>
            </div>
          </div>
          {rightSlot}
        </div>
      </header>

      <main
        ref={contentRef}
        className={styles.contentWrap}
        onPointerDown={handleTapActivate}
      >
        {children}
      </main>
    </div>
  );
}
