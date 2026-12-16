'use client';

import Link from 'next/link';
import UserAvatar from '@/components/UserAvatar';
import { formatCurrency, getCustomerFallback, getOrderStatusLabel } from './chatUtils';
import styles from './chat.module.css';

function getOrderBadgeClass(status) {
  switch (status) {
    case 'COMPLETED':
      return styles.orderStatusSuccess;
    case 'PENDING':
      return styles.orderStatusWarning;
    case 'CANCELLED':
    case 'RETURNED':
      return styles.orderStatusDanger;
    default:
      return styles.orderStatusInfo;
  }
}

export default function CustomerInfoPanel({ activeConvo, onCopyText }) {
  if (!activeConvo) return null;

  const rawPhoneDigits = (activeConvo.customerPhone || '').replace(/[^0-9]/g, '');
  const waDigits = rawPhoneDigits.startsWith('0')
    ? `62${rawPhoneDigits.slice(1)}`
    : rawPhoneDigits;

  return (
    <div className={styles.customerInfoContent}>
      <div className={styles.profileCard}>
        <UserAvatar
          user={{
            name: activeConvo.customerName,
            avatarUrl: activeConvo.avatarUrl,
          }}
          size="xl"
          className={styles.profileAvatarImg}
          fallback={getCustomerFallback(activeConvo)}
        />
        <h3 className={styles.profileName}>{activeConvo.customerName}</h3>
        <div className={styles.profileEmail}>
          {activeConvo.isGuest ? 'Tamu Tanpa Akun' : activeConvo.customerEmail}
        </div>

        {(activeConvo.customerEmail || waDigits) && (
          <div className={styles.profileQuickActions}>
            {activeConvo.customerEmail && (
              <button
                type="button"
                className={styles.profileQuickBtn}
                onClick={() => onCopyText?.(activeConvo.customerEmail, 'Email pelanggan disalin.')}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                <span>Salin Email</span>
              </button>
            )}
            {waDigits && (
              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className={`${styles.profileQuickBtn} ${styles.profileQuickBtnWa}`}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
                <span>WhatsApp</span>
              </a>
            )}
          </div>
        )}
      </div>

      <div className={styles.infoBlock}>
        <div className={styles.sidebarSectionTitle}>Informasi Pelanggan</div>
        <div className={styles.infoRows}>
          <div className={styles.infoRow}>
            <span className={styles.infoLabel}>Status Akun</span>
            <span className={styles.infoValue}>
              {activeConvo.isGuest ? 'Guest' : 'Member Terdaftar'}
            </span>
          </div>
          {activeConvo.customerPhone && (
            <div className={styles.infoRow}>
              <span className={styles.infoLabel}>Telepon</span>
              <span className={styles.infoValue}>{activeConvo.customerPhone}</span>
            </div>
          )}
          <div className={styles.infoRow}>
            <span className={styles.infoLabel}>Total Order</span>
            <span className={styles.infoValue}>{activeConvo.totalOrdersCount || 0} pesanan</span>
          </div>
        </div>
      </div>

      {activeConvo.recentOrders && activeConvo.recentOrders.length > 0 && (
        <div className={styles.infoBlock}>
          <div className={styles.sidebarSectionTitle}>Pesanan Terakhir</div>
          <div className={styles.recentOrdersList}>
            {activeConvo.recentOrders.map((ord) => (
              <Link
                key={ord.id}
                href={`/admin/orders?highlightOrder=${ord.id}`}
                className={styles.orderItemCardLink}
                title="Buka dan sorot pesanan ini"
              >
                <div className={styles.orderItemRow}>
                  <span className={styles.orderItemCode}>
                    #{String(ord.id).slice(-6).toUpperCase()}
                  </span>
                  <span className={`${styles.orderItemStatusBadge} ${getOrderBadgeClass(ord.status)}`}>
                    {getOrderStatusLabel(ord.status)}
                  </span>
                </div>
                <div className={styles.orderItemMetaRow}>
                  <span>{new Date(ord.createdAt).toLocaleDateString('id-ID')}</span>
                  <span className={styles.orderItemTotal}>{formatCurrency(ord.total)}</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
