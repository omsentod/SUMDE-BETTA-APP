'use client';

import { useEffect } from 'react';
import styles from './finance.module.css';

export function FinanceModal({ title, onClose, children, footer, small = false }) {
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div className={styles.modalBackdrop} onClick={onClose} role="dialog" aria-modal="true">
      <div
        className={`${styles.modalCard} ${small ? styles.modalCardSmall : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.modalHeader}>
          <h3 className={styles.modalTitle}>{title}</h3>
          <button
            type="button"
            className={styles.btnIconOnly}
            onClick={onClose}
            aria-label="Tutup modal"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div className={styles.modalBody}>{children}</div>
        {footer && <div className={styles.modalFooter}>{footer}</div>}
      </div>
    </div>
  );
}

export function FinanceConfirmDialog({
  title,
  message,
  confirmLabel = 'Hapus',
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}) {
  return (
    <FinanceModal
      title={title}
      onClose={busy ? () => {} : onCancel}
      small
      footer={
        <>
          <button type="button" className={styles.btnSecondary} onClick={onCancel} disabled={busy}>
            Batal
          </button>
          <button
            type="button"
            className={danger ? styles.btnDanger : styles.btnPrimary}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Memproses...' : confirmLabel}
          </button>
        </>
      }
    >
      <p className={styles.modalMessage}>{message}</p>
    </FinanceModal>
  );
}
