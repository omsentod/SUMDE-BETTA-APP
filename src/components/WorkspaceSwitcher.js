'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { canUser } from '@/lib/permission-utils';
import styles from './WorkspaceSwitcher.module.css';

export default function WorkspaceSwitcher({ className = '' }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);
  const pathname = usePathname() || '';
  const { currentUser } = useAuth();

  const isAdminActive = pathname.startsWith('/admin');
  const isTasksActive = pathname.startsWith('/tasks');
  const isFinanceActive = pathname.startsWith('/finance');
  const isStoreActive = !isAdminActive && !isTasksActive && !isFinanceActive;
  const canAccessFinance = currentUser?.role === 'admin' || canUser(currentUser, 'finance:view');

  // Handle outside click & escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div className={`${styles.wrapper} ${className}`.trim()} ref={containerRef}>
      <button
        type="button"
        className={`${styles.triggerBtn} ${isOpen ? styles.triggerBtnOpen : ''}`}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Pindah Ruang Kerja"
        aria-expanded={isOpen}
        title="Pindah Ruang Kerja (Admin, Toko, Task ERP, Finance)"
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
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
        </svg>
      </button>

      {isOpen && (
        <div className={styles.dropdown} role="menu" aria-label="Menu Ruang Kerja">
          <div className={styles.dropdownHeader}>
            <div className={styles.dropdownTitle}>Ruang Kerja</div>
            <div className={styles.dropdownSubtitle}>Pindah navigasi sistem internal & toko</div>
          </div>

          <div className={styles.menuList}>
            {/* 1. Dashboard Admin */}
            <Link
              href="/admin/dashboard"
              className={`${styles.menuItem} ${isAdminActive ? styles.menuItemActive : ''}`}
              onClick={() => setIsOpen(false)}
              role="menuitem"
            >
              <div className={`${styles.itemIconBox} ${styles.iconAdmin}`}>
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M3 9h18" />
                  <path d="M9 21V9" />
                </svg>
              </div>
              <div className={styles.itemContent}>
                <div className={styles.itemTitleRow}>
                  <span className={styles.itemTitle}>Dashboard Admin</span>
                  {isAdminActive && <span className={styles.activePill}>Aktif</span>}
                </div>
                <p className={styles.itemDesc}>Pesanan, katalog produk, pelanggan, & laporan</p>
              </div>
            </Link>

            {/* 2. Toko Online */}
            <Link
              href="/"
              className={`${styles.menuItem} ${isStoreActive ? styles.menuItemActive : ''}`}
              onClick={() => setIsOpen(false)}
              role="menuitem"
            >
              <div className={`${styles.itemIconBox} ${styles.iconStore}`}>
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                  <polyline points="9 22 9 12 15 12 15 22" />
                </svg>
              </div>
              <div className={styles.itemContent}>
                <div className={styles.itemTitleRow}>
                  <span className={styles.itemTitle}>Toko Online</span>
                  {isStoreActive && <span className={styles.activePill}>Aktif</span>}
                </div>
                <p className={styles.itemDesc}>Etalase publik, galeri ikan hias & belanja pembeli</p>
              </div>
            </Link>

            {/* 3. Task & Farm ERP */}
            <Link
              href="/tasks"
              className={`${styles.menuItem} ${isTasksActive ? styles.menuItemActive : ''}`}
              onClick={() => setIsOpen(false)}
              role="menuitem"
            >
              <div className={`${styles.itemIconBox} ${styles.iconTasks}`}>
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
              </div>
              <div className={styles.itemContent}>
                <div className={styles.itemTitleRow}>
                  <span className={styles.itemTitle}>Task & Farm ERP</span>
                  {isTasksActive && <span className={styles.activePill}>Aktif</span>}
                </div>
                <p className={styles.itemDesc}>Board tugas harian, agenda kerja, packing & breeding</p>
              </div>
            </Link>

            {/* 4. Dashboard Finance */}
            {canAccessFinance && (
              <Link
                href="/finance"
                className={`${styles.menuItem} ${isFinanceActive ? styles.menuItemActive : ''}`}
                onClick={() => setIsOpen(false)}
                role="menuitem"
              >
                <div className={`${styles.itemIconBox} ${styles.iconFinance}`}>
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
                    <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
                  </svg>
                </div>
                <div className={styles.itemContent}>
                  <div className={styles.itemTitleRow}>
                    <span className={styles.itemTitle}>Finance & Kas</span>
                    {isFinanceActive && <span className={styles.activePill}>Aktif</span>}
                  </div>
                  <p className={styles.itemDesc}>Balancing rekening, settlement DOKU, log API Biteship & biaya</p>
                </div>
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
