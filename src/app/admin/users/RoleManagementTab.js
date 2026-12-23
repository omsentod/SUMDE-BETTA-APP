'use client';

import { useState } from 'react';
import { useToast } from '@/context/ToastContext';
import AdminConfirmModal, { useConfirmModal } from '@/components/admin/AdminConfirmModal';
import { applyCssVars } from './userUiHelpers';
import RoleModal from './RoleModal';
import styles from './roles.module.css';

export default function RoleManagementTab({
  roles,
  setRoles,
  systemPermissions,
  loading,
  loadRoles,
  canManageRoles,
}) {
  const { toast } = useToast();
  const confirm = useConfirmModal();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);

  const handleOpenAdd = () => {
    setEditingRole(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (role) => {
    if (role.isSystem) {
      toast.info('Role sistem bersifat bawaan dan hak aksesnya tidak dapat diubah.');
      return;
    }
    setEditingRole(role);
    setModalOpen(true);
  };

  const handleSaved = (savedRole) => {
    setRoles((prev) => {
      const idx = prev.findIndex((r) => r.id === savedRole.id);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = savedRole;
        return updated;
      }
      return [...prev, savedRole];
    });
    loadRoles();
  };

  const askDelete = (role) => {
    if (role.isSystem) {
      toast.warning('Role sistem bawaan tidak dapat dihapus.');
      return;
    }

    if (role.userCount > 0) {
      toast.warning(
        `Role "${role.name}" masih digunakan oleh ${role.userCount} pengguna. Pindahkan pengguna ke role lain terlebih dahulu.`
      );
      return;
    }

    confirm.open({
      title: 'Hapus Role',
      desc: `Apakah Anda yakin ingin menghapus role "${role.name}" (${role.slug})? Tindakan ini tidak dapat dibatalkan.`,
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/admin/roles/${role.id}`, { method: 'DELETE' });
          const data = await res.json();
          if (res.ok) {
            setRoles((prev) => prev.filter((r) => r.id !== role.id));
            toast.success(data.message || `Role "${role.name}" dipindahkan ke Recycle Bin.`);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('admin:refresh-counts'));
            }
          } else {
            toast.error(data.error || 'Gagal menghapus role.');
          }
        } catch (err) {
          console.error(err);
          toast.error('Terjadi kesalahan jaringan.');
        }
      },
    });
  };

  return (
    <div>
      <div className={styles.actionBar}>
        <div>
          <h2 className={styles.actionTitle}>Daftar Role & Hak Akses</h2>
          <div className={styles.actionSubtitle}>
            Atur wewenang operasional modul ERP untuk setiap posisi atau jabatan pengguna.
          </div>
        </div>
        {canManageRoles && (
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={handleOpenAdd}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Tambah Role Baru
          </button>
        )}
      </div>

      {loading ? (
        <p className={styles.rolesStatusText}>Memuat role...</p>
      ) : roles.length === 0 ? (
        <div className={styles.rolesEmptyBox}>
          Belum ada role terdaftar.
        </div>
      ) : (
        <div className={styles.rolesGrid}>
          {roles.map((role) => {
            const perms = Array.isArray(role.permissions) ? role.permissions : [];
            const isFullAccess = role.slug === 'admin';

            return (
              <div key={role.id} className={styles.roleCard}>
                <div>
                  <div className={styles.roleCardTop}>
                    <div className={styles.roleCardHeadLeft}>
                      <div className={styles.roleCardTitleRow}>
                        <span
                          className={styles.roleColorDot}
                          ref={applyCssVars({ '--role-color': role.color || '#3B82F6' })}
                        />
                        <h3 className={styles.roleName}>{role.name}</h3>
                      </div>
                      <span className={styles.roleSlug}>{role.slug}</span>
                    </div>
                    {role.isSystem ? (
                      <span className={styles.badgeSystem}>Sistem</span>
                    ) : (
                      <span className={styles.badgeCustom}>Kustom</span>
                    )}
                  </div>

                  <p className={styles.roleDesc}>{role.description || 'Tidak ada deskripsi wewenang.'}</p>

                  <div className={styles.permSummary}>
                    {isFullAccess ? (
                      <span className={`${styles.permPill} ${styles.permPillPrimary}`}>
                        Semua Hak Akses (Wildcard *)
                      </span>
                    ) : perms.length === 0 ? (
                      <span className={`${styles.permPill} ${styles.permPillMuted}`}>
                        Tanpa Akses Modul Admin
                      </span>
                    ) : (
                      <>
                        <span className={`${styles.permPill} ${styles.permPillBold}`}>
                          {perms.length} Izin Aktif
                        </span>
                        {perms.slice(0, 3).map((p) => (
                          <span key={p} className={styles.permPill}>
                            {p}
                          </span>
                        ))}
                        {perms.length > 3 && (
                          <span className={`${styles.permPill} ${styles.permPillMuted}`}>
                            +{perms.length - 3} lainnya
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className={styles.metaRow}>
                  <div className={styles.userCountTag}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                    </svg>
                    <span>{role.userCount} Pengguna</span>
                  </div>

                  <div className={styles.roleActions}>
                    {!role.isSystem && canManageRoles && (
                      <>
                        <button
                          type="button"
                          className={styles.actionBtn}
                          onClick={() => handleOpenEdit(role)}
                        >
                          Edit Izin
                        </button>
                        <button
                          type="button"
                          className={styles.actionBtnDelete}
                          onClick={() => askDelete(role)}
                          disabled={role.userCount > 0}
                          title={role.userCount > 0 ? 'Tidak dapat dihapus karena masih digunakan user' : 'Hapus Role'}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                          </svg>
                        </button>
                      </>
                    )}
                    {role.isSystem && (
                      <span className={styles.roleLockedTag}>
                        Terkunci
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <RoleModal
          key={editingRole?.id || 'new'}
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          onSaved={handleSaved}
          role={editingRole}
          systemPermissions={systemPermissions}
        />
      )}

      <AdminConfirmModal state={confirm.state} onClose={confirm.close} />
    </div>
  );
}
