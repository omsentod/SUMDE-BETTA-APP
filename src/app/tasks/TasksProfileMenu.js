'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import UserAvatar from '@/components/UserAvatar';
import styles from './tasks.module.css';

export default function TasksProfileMenu() {
  const { currentUser, isLoading, logout } = useAuth();
  const router = useRouter();
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  useEffect(() => {
    if (!profileOpen) return undefined;
    const handleOutside = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [profileOpen]);

  const handleLogout = async () => {
    setProfileOpen(false);
    await logout();
    router.replace('/login');
    router.refresh();
  };

  const roleLabel =
    currentUser?.role === 'admin'
      ? 'System Admin'
      : currentUser?.role || 'Tim Internal';

  return (
    <div className={styles.profileMenuWrapper} ref={profileRef}>
      {isLoading && !currentUser ? (
        <div className={styles.avatarSkeleton} aria-busy="true" />
      ) : (
        <button
          type="button"
          className={styles.profileAvatarBtn}
          onClick={() => setProfileOpen((prev) => !prev)}
          aria-label="Menu profil"
          aria-expanded={profileOpen}
          title={currentUser?.name || 'Profil Pengguna'}
        >
          <UserAvatar user={currentUser} size="fill" fallback="TF" />
        </button>
      )}

      {profileOpen && (
        <div className={styles.profileDropdown} role="menu" aria-label="Menu Akun">
          <div className={styles.profileDropdownHeader}>
            <div className={styles.profileDropdownName}>
              {currentUser?.name || 'Tim Farm'}
            </div>
            <div className={styles.profileDropdownRole}>{roleLabel}</div>
          </div>

          <Link
            href="/customer/dashboard"
            className={styles.profileDropdownItem}
            onClick={() => setProfileOpen(false)}
            role="menuitem"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
            <span>Edit Profil</span>
          </Link>

          {currentUser?.hasPassword !== false && (
            <Link
              href="/customer/settings/password"
              className={styles.profileDropdownItem}
              onClick={() => setProfileOpen(false)}
              role="menuitem"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>Ubah Password</span>
            </Link>
          )}

          <div className={styles.profileDropdownDivider} />

          <button
            type="button"
            onClick={handleLogout}
            className={`${styles.profileDropdownItem} ${styles.profileDropdownLogout}`}
            role="menuitem"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Keluar</span>
          </button>
        </div>
      )}
    </div>
  );
}
