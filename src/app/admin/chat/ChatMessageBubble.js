'use client';

import { useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import UserAvatar from '@/components/UserAvatar';
import {
  formatCurrency,
  formatTime,
  getCustomerFallback,
  renderMessageWithProductLinks,
} from './chatUtils';
import styles from './chat.module.css';

export default function ChatMessageBubble({
  message: m,
  activeConvo,
  currentUser,
  isSelectionMode,
  isSelected,
  isMenuOpen,
  isGroupedPrev = false,
  isGroupedNext = false,
  onToggleSelect,
  onToggleDesktopMenu,
  onOpenMobileMenu,
  onStartEdit,
  onCopyMessage,
  onEnterSelectMode,
  onTriggerSingleDelete,
}) {
  const isAdmin = m.senderRole === 'ADMIN';
  const isDeleted = !!m.isDeleted;
  const isEdited = !!m.isEdited;
  const canEdit = !isDeleted && isAdmin;
  const canDelete = !isDeleted;

  const longPressTimerRef = useRef(null);
  const touchStartPosRef = useRef(null);

  let metaObj = null;
  if (!isDeleted && m.attachedMeta) {
    if (typeof m.attachedMeta === 'object') {
      metaObj = m.attachedMeta;
    } else {
      try {
        metaObj = JSON.parse(m.attachedMeta);
      } catch {
        metaObj = null;
      }
    }
  }

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleTouchStart = (e) => {
    if (isSelectionMode || !m.id) return;
    if (typeof window !== 'undefined' && window.innerWidth > 767) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };
    clearLongPress();
    longPressTimerRef.current = setTimeout(() => {
      onOpenMobileMenu?.(m);
    }, 450);
  };

  const handleTouchMove = (e) => {
    if (!longPressTimerRef.current || !touchStartPosRef.current) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    const dx = Math.abs(touch.clientX - touchStartPosRef.current.x);
    const dy = Math.abs(touch.clientY - touchStartPosRef.current.y);
    if (dx > 10 || dy > 10) {
      clearLongPress();
    }
  };

  const handleTriggerClick = (e) => {
    e.stopPropagation();
    if (typeof window !== 'undefined' && window.innerWidth <= 767) {
      onOpenMobileMenu?.(m);
    } else {
      onToggleDesktopMenu?.(m.id);
    }
  };

  return (
    <div
      className={`${styles.bubbleRow} ${
        isAdmin ? styles.bubbleRowAdmin : styles.bubbleRowCustomer
      } ${isGroupedPrev ? styles.bubbleRowGrouped : ''} ${
        isSelectionMode ? styles.bubbleRowSelectMode : ''
      } ${isSelected ? styles.bubbleRowSelected : ''}`}
      onClick={() => {
        if (isSelectionMode && m.id) {
          onToggleSelect?.(m.id);
        }
      }}
    >
      {/* Lingkaran seleksi pesan WhatsApp */}
      {isSelectionMode && (
        <div
          className={`${styles.selectCheckbox} ${
            isSelected ? styles.selectCheckboxActive : ''
          }`}
        >
          {isSelected && (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          )}
        </div>
      )}

      {!isAdmin && (
        <div className={styles.msgAvatarSlot}>
          {!isGroupedNext && (
            <UserAvatar
              user={{
                name: activeConvo.customerName,
                avatarUrl: activeConvo.avatarUrl,
              }}
              size="xs"
              className={styles.msgAvatarCustomer}
              fallback={getCustomerFallback(activeConvo)}
            />
          )}
        </div>
      )}

      <div
        className={`${styles.bubble} ${
          isAdmin ? styles.bubbleAdmin : styles.bubbleCustomer
        } ${isGroupedPrev ? styles.bubbleGroupedPrev : ''}`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={clearLongPress}
        onTouchCancel={clearLongPress}
      >
        {/* Tombol Trigger Opsi Pesan */}
        {!isSelectionMode && m.id && (
          <button
            type="button"
            className={`${styles.bubbleTriggerBtn} ${
              isMenuOpen ? styles.bubbleTriggerBtnActive : ''
            }`}
            onClick={handleTriggerClick}
            title="Opsi pesan"
            aria-label="Opsi pesan"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        )}

        {/* Dropdown Menu Popover Desktop */}
        {isMenuOpen && (
          <div
            className={styles.bubbleMenuDropdown}
            onClick={(e) => e.stopPropagation()}
          >
            {canEdit && (
              <button
                type="button"
                className={styles.bubbleMenuItem}
                onClick={() => onStartEdit?.(m)}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
                <span>Edit Pesan</span>
              </button>
            )}

            {!isDeleted && (
              <button
                type="button"
                className={styles.bubbleMenuItem}
                onClick={() => onCopyMessage?.(m.message)}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                <span>Salin Teks</span>
              </button>
            )}

            <button
              type="button"
              className={styles.bubbleMenuItem}
              onClick={() => onEnterSelectMode?.(m.id)}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M9 11l3 3L22 4" />
                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
              </svg>
              <span>Pilih Pesan</span>
            </button>

            {canDelete && (
              <button
                type="button"
                className={`${styles.bubbleMenuItem} ${styles.bubbleMenuItemDanger}`}
                onClick={() => onTriggerSingleDelete?.(m.id)}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </svg>
                <span>Hapus Pesan</span>
              </button>
            )}
          </div>
        )}

        {/* Teks Pesan / Status Hapus */}
        {isDeleted ? (
          <div className={styles.deletedMessage}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
            </svg>
            <span>Pesan ini telah dihapus</span>
          </div>
        ) : (
          <div className={styles.bubbleText}>
            {renderMessageWithProductLinks(m.message, isSelectionMode, styles.inlineProductLink)}
          </div>
        )}

        {/* Lampiran Kartu Produk */}
        {!isDeleted && m.attachedType === 'PRODUCT' && (metaObj || m.attachedId) && (() => {
          const rawProductId = metaObj?.productId || m.attachedId;
          const productId = rawProductId ? String(rawProductId).trim() : '';
          const hasValidProductLink = Boolean(
            productId && !productId.includes('/') && !productId.includes('\\')
          );
          const productHref = hasValidProductLink
            ? `/produk/${encodeURIComponent(productId)}`
            : null;

          const cardBody = (
            <>
              {metaObj?.image ? (
                <Image
                  src={metaObj.image}
                  alt={metaObj.name || 'Produk'}
                  width={44}
                  height={44}
                  className={styles.attachedThumb}
                />
              ) : (
                <div className={styles.attachedIconBox}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                  </svg>
                </div>
              )}
              <div className={styles.attachedInfo}>
                <div className={styles.attachedTitle}>{metaObj?.name || 'Produk'}</div>
                <div className={styles.attachedSub}>
                  {metaObj?.price != null ? formatCurrency(metaObj.price) : ''}
                  {metaObj?.selectedSize ? ` • Size: ${metaObj.selectedSize}` : ''}
                </div>
              </div>
              {productHref && (
                <span className={styles.attachedActionBtn}>
                  <span>Buka</span>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <polyline points="15 3 21 3 21 9" />
                    <line x1="10" y1="14" x2="21" y2="3" />
                  </svg>
                </span>
              )}
            </>
          );

          return productHref ? (
            <Link
              href={productHref}
              target="_blank"
              rel="noopener noreferrer"
              className={`${styles.attachedCard} ${styles.attachedCardClickable}`}
              title="Buka halaman produk di tab baru"
              onClick={(e) => {
                if (isSelectionMode) {
                  e.preventDefault();
                } else {
                  e.stopPropagation();
                }
              }}
            >
              {cardBody}
            </Link>
          ) : (
            <div className={styles.attachedCard}>{cardBody}</div>
          );
        })()}

        {/* Lampiran Info Pesanan */}
        {!isDeleted && m.attachedType === 'ORDER' && metaObj && (
          <div className={styles.orderBannerCard}>
            {metaObj.image ? (
              <Image
                src={metaObj.image}
                alt={metaObj.itemName || 'Pesanan'}
                width={48}
                height={48}
                className={styles.orderBannerImg}
              />
            ) : (
              <div className={styles.orderBannerIconBox}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <path d="M16 10a4 4 0 0 1-8 0" />
                </svg>
              </div>
            )}
            <div className={styles.orderBannerInfo}>
              <div className={styles.orderBannerHeader}>
                <span className={styles.orderBannerCode}>
                  #{String(metaObj.orderId || m.attachedId).slice(-6).toUpperCase()}
                </span>
                <span className={styles.orderBannerStatus}>
                  {metaObj.status || '-'}
                </span>
              </div>
              <div className={styles.orderBannerTitle}>
                {metaObj.itemName || 'Rincian Pesanan Pelanggan'}
              </div>
              <div className={styles.orderBannerPrice}>
                Total: {formatCurrency(metaObj.total)}
              </div>
            </div>
            <Link
              href={`/admin/orders?highlightOrder=${metaObj.orderId || m.attachedId}`}
              className={styles.orderBannerBtn}
              title="Buka dan periksa pesanan ini di halaman Pesanan"
              onClick={(e) => {
                if (isSelectionMode) {
                  e.preventDefault();
                } else {
                  e.stopPropagation();
                }
              }}
            >
              <span>Periksa</span>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="7" y1="17" x2="17" y2="7" />
                <polyline points="7 7 17 7 17 17" />
              </svg>
            </Link>
          </div>
        )}

        <div className={styles.bubbleFooter}>
          <span className={styles.bubbleTime}>{formatTime(m.createdAt)}</span>
          {isEdited && !isDeleted && (
            <span className={styles.bubbleEdited}>• diedit</span>
          )}
        </div>
      </div>

      {isAdmin && (
        <div className={styles.msgAvatarSlot}>
          {!isGroupedNext && (
            <UserAvatar
              user={currentUser}
              size="xs"
              className={styles.msgAvatarAdmin}
              fallback="AD"
            />
          )}
        </div>
      )}
    </div>
  );
}
