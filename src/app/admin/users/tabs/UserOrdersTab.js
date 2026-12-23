'use client';

import Link from 'next/link';
import { formatIDR } from '../userUiHelpers';
import styles from '../users.module.css';

const STATUS_LABELS = {
  PENDING: 'Belum Bayar',
  PAID: 'Lunas',
  PROCESSING: 'Diproses',
  SHIPPED: 'Dikirim',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
  RETURNED: 'Retur',
};

const STATUS_BADGE_CLASSES = {
  PENDING: styles.orderStatusPending,
  PAID: styles.orderStatusPaid,
  PROCESSING: styles.orderStatusProcessing,
  SHIPPED: styles.orderStatusShipped,
  COMPLETED: styles.orderStatusCompleted,
  CANCELLED: styles.orderStatusCancelled,
  RETURNED: styles.orderStatusReturned,
};

export default function UserOrdersTab({ orders = [] }) {
  if (!orders || orders.length === 0) {
    return (
      <div className={styles.tabEmptyState}>
        <svg className={styles.tabEmptyIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
          <line x1="3" y1="6" x2="21" y2="6" />
          <path d="M16 10a4 4 0 0 1-8 0" />
        </svg>
        <h4 className={styles.tabEmptyTitle}>Belum Ada Riwayat Pesanan</h4>
        <p className={styles.tabEmptyDesc}>
          Pengguna ini belum pernah melakukan checkout atau transaksi pemesanan di website.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.orderCardList}>
      {orders.map((order) => {
        const statusClass = STATUS_BADGE_CLASSES[order.status] || '';
        const statusText = STATUS_LABELS[order.status] || order.status;

        return (
          <div key={order.id} className={styles.orderCard}>
            <div className={styles.orderCardHeader}>
              <div className={styles.orderMetaLeft}>
                <span className={styles.orderIdText}>#{order.id.slice(0, 8)}</span>
                <span className={styles.orderDateText}>
                  {new Date(order.createdAt).toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  WIB
                </span>
                {order.orderSource && order.orderSource !== 'WEB' && (
                  <span className={styles.orderSourceChip}>{order.orderSource}</span>
                )}
              </div>

              <div className={styles.orderHeaderRight}>
                <span className={`${styles.orderStatusBadge} ${statusClass}`}>
                  {statusText}
                </span>

                <Link
                  href={`/admin/orders?highlightOrder=${encodeURIComponent(order.id)}`}
                  target="_blank"
                  className={styles.btnSecondarySmall}
                >
                  Lihat Order
                </Link>
              </div>
            </div>

            <div className={styles.orderItemsWrapper}>
              {order.items &&
                order.items.map((it) => (
                  <div key={it.id} className={styles.orderItemRow}>
                    <div className={styles.orderItemLeft}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={it.customImage || it.product?.image || '/img/betta-1.png'}
                        alt={it.customName || it.product?.name || 'Ikan'}
                        className={styles.orderItemThumb}
                        onError={(e) => {
                          e.target.src = '/img/betta-1.png';
                        }}
                      />
                      <div className={styles.orderItemDetails}>
                        <div className={styles.orderItemName}>
                          {it.customName || it.product?.name || 'Produk'}{' '}
                          {it.selectedSize ? `(${it.selectedSize})` : ''}
                        </div>
                        <div className={styles.orderItemMeta}>
                          {it.quantity} ekor × {formatIDR(it.price)}
                        </div>
                      </div>
                    </div>
                    <span className={styles.orderItemPrice}>
                      {formatIDR(it.price * it.quantity)}
                    </span>
                  </div>
                ))}
            </div>

            <div className={styles.orderCardFooter}>
              <div className={styles.orderShippingMeta}>
                <span>
                  {order.shippingCourier
                    ? `${order.shippingCourier.toUpperCase()} (${order.shippingService || 'Reguler'})`
                    : 'Ekspedisi'}
                </span>
                {order.trackingNumber && (
                  <span className={styles.orderResiText}>
                    • No. Resi: {order.trackingNumber}
                  </span>
                )}
              </div>
              <div>
                <span className={styles.orderTotalLabel}>Total:</span>
                <span className={styles.orderTotalVal}>{formatIDR(order.total)}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
