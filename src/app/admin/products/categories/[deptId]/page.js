'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canUser, getFirstAccessibleAdminRoute } from '@/lib/permission-utils';
import AdminConfirmModal, { useConfirmModal } from '@/components/admin/AdminConfirmModal';
import CategoryFormModal, { getSubCategoryDefaultIcon } from '../CategoryFormModal';
import dashboardStyles from '../../../dashboard/adminDashboard.module.css';
import styles from '../categories.module.css';

export default function AdminDepartmentJenisPage() {
  const { deptId } = useParams();
  const { currentUser, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const confirm = useConfirmModal();

  const canView = canUser(currentUser, 'products:view');
  const canCreate = canUser(currentUser, 'products:create');
  const canUpdate = canUser(currentUser, 'products:update');
  const canDelete = canUser(currentUser, 'products:delete');

  const [departments, setDepartments] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [formModal, setFormModal] = useState({ open: false, mode: 'create', item: null });

  useEffect(() => {
    if (!authLoading) {
      if (!currentUser) {
        router.push('/login');
      } else if (!canView) {
        const fallback = getFirstAccessibleAdminRoute((p) => canUser(currentUser, p));
        router.push(fallback || '/customer/dashboard');
      }
    }
  }, [currentUser, authLoading, canView, router]);

  const fetchHierarchy = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/departments', { cache: 'no-store' });
      if (!res.ok) throw new Error('Gagal mengambil data jenis produk');
      const data = await res.json();
      setDepartments(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (!currentUser || !canView) return undefined;
    let cancelled = false;
    async function loadInitial() {
      try {
        const res = await fetch('/api/admin/departments', { cache: 'no-store' });
        if (cancelled) return;
        if (!res.ok) throw new Error('Gagal mengambil data jenis produk');
        const data = await res.json();
        if (!cancelled) {
          setDepartments(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        if (!cancelled) toast.error(err.message);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    loadInitial();
    return () => {
      cancelled = true;
    };
  }, [currentUser, canView, toast]);

  const department = useMemo(
    () => departments.find((d) => d.id === deptId) || null,
    [departments, deptId]
  );

  const filteredJenis = useMemo(() => {
    const list = department?.subCategories || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (j) =>
        j.name.toLowerCase().includes(q) ||
        j.slug.toLowerCase().includes(q) ||
        (j.description || '').toLowerCase().includes(q)
    );
  }, [department, search]);

  const askDeleteJenis = (jenis, e) => {
    e.stopPropagation();
    if ((jenis.categories?.length || 0) > 0) {
      toast.error(`Hapus ${jenis.categories.length} sub-kategori di dalam "${jenis.name}" terlebih dahulu.`);
      return;
    }
    if (jenis._count?.products > 0) {
      toast.error(`Tidak dapat menghapus: terdapat ${jenis._count.products} produk di jenis ini.`);
      return;
    }
    confirm.open({
      title: 'Hapus Jenis Produk',
      desc: `Pindahkan jenis "${jenis.name}" ke Recycle Bin?`,
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/admin/subcategories/${jenis.id}`, { method: 'DELETE' });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Gagal menghapus jenis produk.');
          toast.success('Jenis produk dipindahkan ke Recycle Bin.');
          await fetchHierarchy();
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('admin:refresh-counts'));
        } catch (err) {
          toast.error(err.message);
        }
      },
    });
  };

  if ((authLoading && !currentUser) || (!authLoading && (!currentUser || !canView))) {
    return (
      <div className={dashboardStyles.dashboardLoading}>
        <div className={dashboardStyles.loadingSpinner} />
        <span className={dashboardStyles.loadingText}>Memuat jenis produk...</span>
      </div>
    );
  }

  return (
    <div className={styles.pageWrapper}>
      <div className="container">
        {/* Mobile/Page Breadcrumb Back Bar */}
        <div className={styles.mobileBackBar}>
          <Link href="/admin/products/categories" className={styles.backLinkPill}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            Departemen
          </Link>
          {department && <span className={styles.breadcrumbTrail}>› {department.name}</span>}
        </div>

        <div className={styles.pageHeader}>
          <div className={styles.headerTitleGroup}>
            <span className={styles.headerEyebrow}>
              Departemen: {department?.name || 'Memuat...'}
            </span>
            <h1 className={styles.headerTitle}>Jenis / Kategori</h1>
          </div>
          {canCreate && department && (
            <button
              type="button"
              onClick={() => setFormModal({ open: true, mode: 'create', item: null })}
              className={styles.btnPrimaryCompact}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Tambah Jenis
            </button>
          )}
        </div>

        <div className={styles.toolbar}>
          <div className={styles.searchWrap}>
            <svg className={styles.searchIcon} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder={`Cari jenis di ${department?.name || 'departemen'}...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={styles.searchInputCompact}
            />
          </div>
        </div>

        {isLoading ? (
          <div className={styles.emptyCard}>
            <p className={styles.emptyDesc}>Memuat jenis produk...</p>
          </div>
        ) : !department ? (
          <div className={styles.emptyCard}>
            <h3 className={styles.emptyTitle}>Departemen Tidak Ditemukan</h3>
            <p className={styles.emptyDesc}>Departemen yang dipilih tidak tersedia atau telah dihapus.</p>
            <Link href="/admin/products/categories" className={styles.btnPrimaryCompact}>
              Kembali ke Departemen
            </Link>
          </div>
        ) : filteredJenis.length === 0 ? (
          <div className={styles.emptyCard}>
            <h3 className={styles.emptyTitle}>
              {search ? 'Jenis Tidak Ditemukan' : `Belum Ada Jenis di ${department.name}`}
            </h3>
            <p className={styles.emptyDesc}>
              {search
                ? 'Tidak ada jenis produk yang cocok dengan pencarian Anda.'
                : 'Tambahkan jenis produk seperti Cupang (Betta), Channa, Guppy, atau Soliter.'}
            </p>
            {canCreate && !search && (
              <button
                type="button"
                onClick={() => setFormModal({ open: true, mode: 'create', item: null })}
                className={styles.btnPrimaryCompact}
              >
                Tambah Jenis Pertama
              </button>
            )}
          </div>
        ) : (
          <>
            <div className={styles.desktopTableWrap}>
              <table className={styles.compactTable}>
                <thead>
                  <tr>
                    <th className={styles.thIdx}>No.</th>
                    <th>Jenis / Kategori</th>
                    <th>Slug</th>
                    <th>Sub-Kategori</th>
                    <th>Produk</th>
                    <th className={styles.thRight}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredJenis.map((jenis, index) => (
                    <tr
                      key={jenis.id}
                      className={styles.rowClickable}
                      onClick={() => router.push(`/admin/products/categories/${deptId}/${jenis.id}`)}
                    >
                      <td className={styles.tdIdx}>{index + 1}</td>
                      <td>
                        <div className={styles.itemIdentity}>
                          <div className={styles.itemThumbSmall}>
                            <Image
                              src={getSubCategoryDefaultIcon(jenis.slug, jenis.name, jenis.image)}
                              width={18}
                              height={18}
                              unoptimized
                              alt=""
                              className={styles.itemThumbImg}
                            />
                          </div>
                          <div className={styles.itemNameBlock}>
                            <span className={styles.itemName}>{jenis.name}</span>
                            {jenis.description && <span className={styles.itemDesc}>{jenis.description}</span>}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={styles.slugCode}>{jenis.slug}</span>
                      </td>
                      <td>
                        <span className={styles.openPopupBtn}>
                          <span>{jenis.categories?.length || 0} Sub-Kategori</span>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                            <polyline points="9 18 15 12 9 6" />
                          </svg>
                        </span>
                      </td>
                      <td>
                        <span className={styles.countPill}>{jenis._count?.products || 0}</span>
                      </td>
                      <td>
                        <div className={styles.actionRow}>
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setFormModal({ open: true, mode: 'edit', item: jenis });
                              }}
                              className={styles.iconBtnCompact}
                              title="Edit jenis"
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                              </svg>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={(e) => askDeleteJenis(jenis, e)}
                              className={`${styles.iconBtnCompact} ${styles.iconBtnDanger}`}
                              title="Hapus jenis"
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <polyline points="3 6 5 6 21 6" />
                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                              </svg>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={styles.mobileListWrap}>
              {filteredJenis.map((jenis) => (
                <div
                  key={jenis.id}
                  className={styles.mobileRowCard}
                  onClick={() => router.push(`/admin/products/categories/${deptId}/${jenis.id}`)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      router.push(`/admin/products/categories/${deptId}/${jenis.id}`);
                    }
                  }}
                >
                  <div className={styles.mobileRowMain}>
                    <div className={styles.itemThumb}>
                      <Image
                        src={getSubCategoryDefaultIcon(jenis.slug, jenis.name, jenis.image)}
                        width={20}
                        height={20}
                        unoptimized
                        alt=""
                        className={styles.itemThumbImg}
                      />
                    </div>
                    <div className={styles.itemNameBlock}>
                      <span className={styles.itemName}>{jenis.name}</span>
                      <div className={styles.mobileRowMeta}>
                        <span className={styles.countPill}>{jenis.categories?.length || 0} sub-kategori</span>
                        <span className={styles.countPill}>{jenis._count?.products || 0} produk</span>
                      </div>
                    </div>
                  </div>
                  <div className={styles.mobileRowRight}>
                    {canUpdate && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFormModal({ open: true, mode: 'edit', item: jenis });
                        }}
                        className={styles.iconBtnCompact}
                        aria-label={`Edit ${jenis.name}`}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={(e) => askDeleteJenis(jenis, e)}
                        className={`${styles.iconBtnCompact} ${styles.iconBtnDanger}`}
                        aria-label={`Hapus ${jenis.name}`}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                      </button>
                    )}
                    <span className={styles.mobileChevron} aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <CategoryFormModal
        open={formModal.open}
        tier="jenis"
        mode={formModal.mode}
        item={formModal.item}
        departments={departments}
        defaultDeptId={deptId}
        onClose={() => setFormModal({ open: false, mode: 'create', item: null })}
        onSaved={fetchHierarchy}
      />

      <AdminConfirmModal state={confirm.state} onClose={confirm.close} />
    </div>
  );
}
