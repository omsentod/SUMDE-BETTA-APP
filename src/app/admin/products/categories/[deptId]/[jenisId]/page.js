'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canUser, getFirstAccessibleAdminRoute } from '@/lib/permission-utils';
import AdminConfirmModal, { useConfirmModal } from '@/components/admin/AdminConfirmModal';
import CategoryFormModal from '../../CategoryFormModal';
import dashboardStyles from '../../../../dashboard/adminDashboard.module.css';
import styles from '../../categories.module.css';

export default function AdminJenisSubCategoriesPage() {
  const { deptId, jenisId } = useParams();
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
      if (!res.ok) throw new Error('Gagal mengambil data sub-kategori');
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
        if (!res.ok) throw new Error('Gagal mengambil data sub-kategori');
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

  const jenis = useMemo(
    () => (department?.subCategories || []).find((s) => s.id === jenisId) || null,
    [department, jenisId]
  );

  const filteredSubCats = useMemo(() => {
    const list = jenis?.categories || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q)
    );
  }, [jenis, search]);

  const askDeleteSubCategory = (cat) => {
    if (cat._count?.products > 0) {
      toast.error(`Tidak dapat menghapus: terdapat ${cat._count.products} produk yang memakai sub-kategori ini.`);
      return;
    }
    confirm.open({
      title: 'Hapus Sub-Kategori',
      desc: `Pindahkan sub-kategori "${cat.name}" ke Recycle Bin?`,
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/admin/product-categories/${cat.id}`, { method: 'DELETE' });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Gagal menghapus sub-kategori.');
          toast.success('Sub-kategori dipindahkan ke Recycle Bin.');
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
        <span className={dashboardStyles.loadingText}>Memuat sub-kategori...</span>
      </div>
    );
  }

  return (
    <div className={styles.pageWrapper}>
      <div className="container">
        <div className={styles.mobileBackBar}>
          <Link href={`/admin/products/categories/${deptId}`} className={styles.backLinkPill}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            {department?.name || 'Jenis'}
          </Link>
          {jenis && <span className={styles.breadcrumbTrail}>› {jenis.name}</span>}
        </div>

        <div className={styles.pageHeader}>
          <div className={styles.headerTitleGroup}>
            <span className={styles.headerEyebrow}>
              {department?.name || 'Departemen'} › {jenis?.name || 'Memuat...'}
            </span>
            <h1 className={styles.headerTitle}>Sub-Kategori</h1>
          </div>
          {canCreate && jenis && (
            <button
              type="button"
              onClick={() => setFormModal({ open: true, mode: 'create', item: null })}
              className={styles.btnPrimaryCompact}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Tambah Sub-Kategori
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
              placeholder={`Cari sub-kategori di ${jenis?.name || 'jenis ini'}...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={styles.searchInputCompact}
            />
          </div>
        </div>

        {isLoading ? (
          <div className={styles.emptyCard}>
            <p className={styles.emptyDesc}>Memuat sub-kategori...</p>
          </div>
        ) : !department || !jenis ? (
          <div className={styles.emptyCard}>
            <h3 className={styles.emptyTitle}>Data Tidak Ditemukan</h3>
            <p className={styles.emptyDesc}>Jenis atau departemen yang dipilih tidak tersedia.</p>
            <Link href="/admin/products/categories" className={styles.btnPrimaryCompact}>
              Kembali ke Departemen
            </Link>
          </div>
        ) : filteredSubCats.length === 0 ? (
          <div className={styles.emptyCard}>
            <h3 className={styles.emptyTitle}>
              {search ? 'Sub-Kategori Tidak Ditemukan' : `Belum Ada Sub-Kategori di ${jenis.name}`}
            </h3>
            <p className={styles.emptyDesc}>
              {search
                ? 'Tidak ada sub-kategori yang cocok dengan pencarian Anda.'
                : 'Tambahkan sub-kategori seperti Plakat, Halfmoon, Crowntail, atau Giant.'}
            </p>
            {canCreate && !search && (
              <button
                type="button"
                onClick={() => setFormModal({ open: true, mode: 'create', item: null })}
                className={styles.btnPrimaryCompact}
              >
                Tambah Sub-Kategori Pertama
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
                    <th>Sub-Kategori</th>
                    <th>Slug</th>
                    <th>Produk</th>
                    <th className={styles.thRight}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSubCats.map((cat, index) => (
                    <tr key={cat.id}>
                      <td className={styles.tdIdx}>{index + 1}</td>
                      <td>
                        <div className={styles.itemIdentity}>
                          <div className={styles.itemThumbSmall}>
                            {cat.image ? (
                              <Image src={cat.image} width={18} height={18} unoptimized alt="" className={styles.itemThumbImg} />
                            ) : (
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                                <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
                                <line x1="7" y1="7" x2="7.01" y2="7" />
                              </svg>
                            )}
                          </div>
                          <div className={styles.itemNameBlock}>
                            <span className={styles.itemName}>{cat.name}</span>
                            {cat.description && <span className={styles.itemDesc}>{cat.description}</span>}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={styles.slugCode}>{cat.slug}</span>
                      </td>
                      <td>
                        <span className={styles.countPill}>{cat._count?.products || 0}</span>
                      </td>
                      <td>
                        <div className={styles.actionRow}>
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => setFormModal({ open: true, mode: 'edit', item: cat })}
                              className={styles.iconBtnCompact}
                              title="Edit sub-kategori"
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
                              onClick={() => askDeleteSubCategory(cat)}
                              className={`${styles.iconBtnCompact} ${styles.iconBtnDanger}`}
                              title="Hapus sub-kategori"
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
              {filteredSubCats.map((cat) => (
                <div key={cat.id} className={styles.mobileRowCard}>
                  <div className={styles.mobileRowMain}>
                    <div className={styles.itemThumbSmall}>
                      {cat.image ? (
                        <Image src={cat.image} width={18} height={18} unoptimized alt="" className={styles.itemThumbImg} />
                      ) : (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
                          <line x1="7" y1="7" x2="7.01" y2="7" />
                        </svg>
                      )}
                    </div>
                    <div className={styles.itemNameBlock}>
                      <span className={styles.itemName}>{cat.name}</span>
                      <div className={styles.mobileRowMeta}>
                        <span className={styles.slugCode}>{cat.slug}</span>
                        <span className={styles.countPill}>{cat._count?.products || 0} produk</span>
                      </div>
                    </div>
                  </div>
                  <div className={styles.mobileRowRight}>
                    {canUpdate && (
                      <button
                        type="button"
                        onClick={() => setFormModal({ open: true, mode: 'edit', item: cat })}
                        className={styles.iconBtnCompact}
                        aria-label={`Edit ${cat.name}`}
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
                        onClick={() => askDeleteSubCategory(cat)}
                        className={`${styles.iconBtnCompact} ${styles.iconBtnDanger}`}
                        aria-label={`Hapus ${cat.name}`}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <CategoryFormModal
        open={formModal.open}
        tier="subcategory"
        mode={formModal.mode}
        item={formModal.item}
        departments={departments}
        jenisOptions={department?.subCategories || []}
        defaultDeptId={deptId}
        defaultSubId={jenisId}
        onClose={() => setFormModal({ open: false, mode: 'create', item: null })}
        onSaved={fetchHierarchy}
      />

      <AdminConfirmModal state={confirm.state} onClose={confirm.close} />
    </div>
  );
}
