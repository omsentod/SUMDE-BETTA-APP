'use client';

import styles from './tasks.module.css';

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Hapus',
  danger = true,
  isBusy = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  return (
    <div className={styles.confirmBackdrop} onClick={onCancel}>
      <div
        className={styles.confirmCard}
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
      >
        <h3 id="confirm-dialog-title" className={styles.confirmTitle}>
          {title}
        </h3>
        <p className={styles.confirmMessage}>{message}</p>
        <div className={styles.confirmActions}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={onCancel}
            disabled={isBusy}
          >
            Batal
          </button>
          <button
            type="button"
            className={danger ? styles.btnDangerSolid : styles.btnPrimary}
            onClick={onConfirm}
            disabled={isBusy}
          >
            {isBusy ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
