'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canUser, getFirstAccessibleAdminRoute } from '@/lib/permission-utils';
import AdminConfirmModal, { useConfirmModal } from '@/components/admin/AdminConfirmModal';
import CategoryFormModal, { getDepartmentIcon, getSubCategoryDefaultIcon } from './CategoryFormModal';
import dashboardStyles from '../../dashboard/adminDashboard.module.css';
import styles from './categories.module.css';

export default function AdminProductCategoriesPage() {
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
  const [deptTypeFilter, setDeptTypeFilter] = useState('all');

  // Desktop Popup Tier 2 & Tier 3
  const [popupDeptId, setPopupDeptId] = useState(null);
  const [jenisSearch, setJenisSearch] = useState('');
  const [popupJenisId, setPopupJenisId] = useState(null);
  const [subCatSearch, setSubCatSearch] = useState('');

  // Form Modal
  const [formModal, setFormModal] = useState({ open: false, tier: 'department', mode: 'create', item: null });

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
      if (!res.ok) throw new Error('Gagal mengambil data departemen dan kategori');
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
        if (!res.ok) throw new Error('Gagal mengambil data departemen dan kategori');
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

  useEffect(() => {
    if (!popupDeptId && !popupJenisId) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== 'Escape' || formModal.open || confirm.state?.isOpen) return;
      if (popupJenisId) {
        setPopupJenisId(null);
        setSubCatSearch('');
      } else if (popupDeptId) {
        setPopupDeptId(null);
        setJenisSearch('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [popupDeptId, popupJenisId, formModal.open, confirm.state?.isOpen]);

  const activePopupDept = useMemo(
    () => departments.find((d) => d.id === popupDeptId) || null,
    [departments, popupDeptId]
  );

  const activePopupJenis = useMemo(
    () => (activePopupDept?.subCategories || []).find((s) => s.id === popupJenisId) || null,
    [activePopupDept, popupJenisId]
  );

  const filteredDepartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return departments.filter((d) => {
      if (deptTypeFilter === 'live' && !d.isLiveFish) return false;
      if (deptTypeFilter === 'goods' && d.isLiveFish) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.slug.toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q)
      );
    });
  }, [departments, deptTypeFilter, search]);

  const filteredPopupJenis = useMemo(() => {
    const list = activePopupDept?.subCategories || [];
    const q = jenisSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (j) =>
        j.name.toLowerCase().includes(q) ||
        j.slug.toLowerCase().includes(q) ||
        (j.description || '').toLowerCase().includes(q)
    );
  }, [activePopupDept, jenisSearch]);

  const filteredPopupSubCats = useMemo(() => {
    const list = activePopupJenis?.categories || [];
    const q = subCatSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q)
    );
  }, [activePopupJenis, subCatSearch]);

  // Responsive navigation: mobile -> dedicated page, desktop -> compact popup
  const handleSelectDepartment = (deptId) => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches) {
      router.push(`/admin/products/categories/${deptId}`);
      return;
    }
    setPopupDeptId(deptId);
    setJenisSearch('');
    setPopupJenisId(null);
    setSubCatSearch('');
  };

  const handleOpenJenisPopup = (jenisId, e) => {
    e?.stopPropagation();
    setPopupJenisId(jenisId);
    setSubCatSearch('');
  };

  // Delete handlers
  const askDeleteDept = (dept, e) => {
    e.stopPropagation();
    if (dept._count?.subCategories > 0) {
      toast.error(`Hapus ${dept._count.subCategories} jenis di dalam "${dept.name}" terlebih dahulu.`);
      return;
    }
    if (dept._count?.products > 0) {
      toast.error(`Tidak dapat menghapus: terdapat ${dept._count.products} produk di departemen ini.`);
      return;
    }
    confirm.open({
      title: 'Hapus Departemen',
      desc: `Pindahkan departemen "${dept.name}" ke Recycle Bin?`,
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/admin/departments/${dept.id}`, { method: 'DELETE' });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Gagal menghapus departemen.');
          toast.success('Departemen dipindahkan ke Recycle Bin.');
          if (popupDeptId === dept.id) setPopupDeptId(null);
          await fetchHierarchy();
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('admin:refresh-counts'));
        } catch (err) {
          toast.error(err.message);
        }
      },
    });
  };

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
          if (popupJenisId === jenis.id) setPopupJenisId(null);
          await fetchHierarchy();
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('admin:refresh-counts'));
        } catch (err) {
          toast.error(err.message);
        }
      },
    });
  };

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
        <span className={dashboardStyles.loadingText}>Memuat departemen &amp; kategori...</span>
      </div>
    );
  }

  return (
    <div className={styles.pageWrapper}>
      <div className="container">
        {/* Compact Header */}
        <div className={styles.pageHeader}>
          <div className={styles.headerTitleGroup}>
            <span className={styles.headerEyebrow}>Master Data • Produk</span>
            <h1 className={styles.headerTitle}>Departemen &amp; Kategori Produk</h1>
          </div>
          <div className={styles.headerActions}>
            <Link href="/admin/products" className={styles.btnOutlineCompact}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="15 18 9 12 15 6" />
              </svg>
              Daftar Produk
            </Link>
            {canCreate && (
              <button
                type="button"
                onClick={() => setFormModal({ open: true, tier: 'department', mode: 'create', item: null })}
                className={styles.btnPrimaryCompact}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Tambah Departemen
              </button>
            )}
          </div>
        </div>

        {/* Compact Toolbar */}
        <div className={styles.toolbar}>
          <div className={styles.searchWrap}>
            <svg className={styles.searchIcon} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder="Cari departemen..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={styles.searchInputCompact}
            />
          </div>
          <select
            value={deptTypeFilter}
            onChange={(e) => setDeptTypeFilter(e.target.value)}
            className={styles.filterSelectCompact}
            aria-label="Filter tipe departemen"
          >
            <option value="all">Semua Tipe</option>
            <option value="live">Ikan Hidup</option>
            <option value="goods">Barang Kering / Alat</option>
          </select>
        </div>

        {/* Empty / Loading / Table + Mobile List */}
        {isLoading ? (
          <div className={styles.emptyCard}>
            <p className={styles.emptyDesc}>Memuat daftar departemen...</p>
          </div>
        ) : filteredDepartments.length === 0 ? (
          <div className={styles.emptyCard}>
            <svg className={styles.emptyIcon} width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
            <h3 className={styles.emptyTitle}>
              {search || deptTypeFilter !== 'all' ? 'Departemen Tidak Ditemukan' : 'Belum Ada Departemen'}
            </h3>
            <p className={styles.emptyDesc}>
              {search || deptTypeFilter !== 'all'
                ? 'Tidak ada departemen yang cocok dengan filter saat ini.'
                : 'Tambahkan departemen utama seperti Ikan Hias, Peralatan & Aquarium, atau Pakan & Obat.'}
            </p>
            {canCreate && !search && deptTypeFilter === 'all' && (
              <button
                type="button"
                onClick={() => setFormModal({ open: true, tier: 'department', mode: 'create', item: null })}
                className={styles.btnPrimaryCompact}
              >
                Tambah Departemen
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop: Compact Table */}
            <div className={styles.desktopTableWrap}>
              <table className={styles.compactTable}>
                <thead>
                  <tr>
                    <th className={styles.thIdx}>No.</th>
                    <th>Departemen</th>
                    <th>Slug</th>
                    <th>Tipe</th>
                    <th>Jenis / Kategori</th>
                    <th>Produk</th>
                    <th className={styles.thRight}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDepartments.map((dept, index) => (
                    <tr
                      key={dept.id}
                      className={styles.rowClickable}
                      onClick={() => handleSelectDepartment(dept.id)}
                    >
                      <td className={styles.tdIdx}>{index + 1}</td>
                      <td>
                        <div className={styles.itemIdentity}>
                          <div className={styles.itemThumb}>
                            <Image
                              src={getDepartmentIcon(dept.slug, dept.isLiveFish, dept.icon)}
                              width={20}
                              height={20}
                              unoptimized
                              alt=""
                              className={styles.itemThumbImg}
                            />
                          </div>
                          <div className={styles.itemNameBlock}>
                            <span className={styles.itemName}>{dept.name}</span>
                            {dept.description && <span className={styles.itemDesc}>{dept.description}</span>}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={styles.slugCode}>{dept.slug}</span>
                      </td>
                      <td>
                        <span className={dept.isLiveFish ? styles.typeTagLive : styles.typeTagGoods}>
                          {dept.isLiveFish ? 'Ikan Hidup' : 'Barang Kering'}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={styles.openPopupBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectDepartment(dept.id);
                          }}
                        >
                          <span>{dept.subCategories?.length || 0} Jenis</span>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                            <polyline points="9 18 15 12 9 6" />
                          </svg>
                        </button>
                      </td>
                      <td>
                        <span className={styles.countPill}>{dept._count?.products || 0}</span>
                      </td>
                      <td>
                        <div className={styles.actionRow}>
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setFormModal({ open: true, tier: 'department', mode: 'edit', item: dept });
                              }}
                              className={styles.iconBtnCompact}
                              title="Edit departemen"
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
                              onClick={(e) => askDeleteDept(dept, e)}
                              className={`${styles.iconBtnCompact} ${styles.iconBtnDanger}`}
                              title="Hapus departemen"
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

            {/* Mobile: Navigate to /admin/products/categories/[deptId] */}
            <div className={styles.mobileListWrap}>
              {filteredDepartments.map((dept) => (
                <div
                  key={dept.id}
                  className={styles.mobileRowCard}
                  onClick={() => router.push(`/admin/products/categories/${dept.id}`)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      router.push(`/admin/products/categories/${dept.id}`);
                    }
                  }}
                >
                  <div className={styles.mobileRowMain}>
                    <div className={styles.itemThumb}>
                      <Image
                        src={getDepartmentIcon(dept.slug, dept.isLiveFish, dept.icon)}
                        width={20}
                        height={20}
                        unoptimized
                        alt=""
                        className={styles.itemThumbImg}
                      />
                    </div>
                    <div className={styles.itemNameBlock}>
                      <span className={styles.itemName}>{dept.name}</span>
                      <div className={styles.mobileRowMeta}>
                        <span className={dept.isLiveFish ? styles.typeTagLive : styles.typeTagGoods}>
                          {dept.isLiveFish ? 'Ikan Hidup' : 'Barang Kering'}
                        </span>
                        <span className={styles.countPill}>{dept.subCategories?.length || 0} jenis</span>
                        <span className={styles.countPill}>{dept._count?.products || 0} produk</span>
                      </div>
                    </div>
                  </div>
                  <div className={styles.mobileRowRight}>
                    {canUpdate && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFormModal({ open: true, tier: 'department', mode: 'edit', item: dept });
                        }}
                        className={styles.iconBtnCompact}
                        aria-label={`Edit ${dept.name}`}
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
                        onClick={(e) => askDeleteDept(dept, e)}
                        className={`${styles.iconBtnCompact} ${styles.iconBtnDanger}`}
                        aria-label={`Hapus ${dept.name}`}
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

      {/* DESKTOP POPUP TINGKAT 2: JENIS / KATEGORI */}
      {activePopupDept && (
        <div
          className={styles.backdropTier2}
          onClick={() => {
            setPopupDeptId(null);
            setPopupJenisId(null);
          }}
        >
          <div
            className={styles.listModalContainer}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Jenis di ${activePopupDept.name}`}
          >
            <div className={styles.listModalHeader}>
              <div className={styles.listModalHeaderLeft}>
                <span className={styles.modalEyebrow}>Departemen: {activePopupDept.name}</span>
                <h2 className={styles.listModalTitle}>Jenis / Kategori</h2>
              </div>
              <div className={styles.listModalHeaderActions}>
                {canCreate && (
                  <button
                    type="button"
                    onClick={() => setFormModal({ open: true, tier: 'jenis', mode: 'create', item: null })}
                    className={styles.btnPrimaryCompact}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <line x1="12" y1="5" x2="12" y2="19" />
                      <line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                    Tambah Jenis
                  </button>
                )}
                <button
                  type="button"
                  className={styles.modalCloseBtn}
                  onClick={() => setPopupDeptId(null)}
                  aria-label="Tutup popup jenis"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>

            <div className={styles.listModalToolbar}>
              <div className={styles.searchWrap}>
                <svg className={styles.searchIcon} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="text"
                  placeholder={`Cari jenis di ${activePopupDept.name}...`}
                  value={jenisSearch}
                  onChange={(e) => setJenisSearch(e.target.value)}
                  className={styles.searchInputCompact}
                />
              </div>
            </div>

            <div className={styles.listModalBody}>
              {filteredPopupJenis.length === 0 ? (
                <div className={styles.emptyCardInline}>
                  <h3 className={styles.emptyTitle}>
                    {jenisSearch ? 'Jenis Tidak Ditemukan' : `Belum Ada Jenis di ${activePopupDept.name}`}
                  </h3>
                  <p className={styles.emptyDesc}>
                    {jenisSearch
                      ? 'Tidak ada jenis produk yang cocok dengan pencarian Anda.'
                      : 'Tambahkan jenis produk seperti Cupang (Betta), Channa, Guppy, atau Soliter.'}
                  </p>
                  {canCreate && !jenisSearch && (
                    <button
                      type="button"
                      onClick={() => setFormModal({ open: true, tier: 'jenis', mode: 'create', item: null })}
                      className={styles.btnPrimaryCompact}
                    >
                      Tambah Jenis Pertama
                    </button>
                  )}
                </div>
              ) : (
                <div className={styles.popupTableCard}>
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
                      {filteredPopupJenis.map((jenis, index) => (
                        <tr
                          key={jenis.id}
                          className={styles.rowClickable}
                          onClick={(e) => handleOpenJenisPopup(jenis.id, e)}
                        >
                          <td className={styles.tdIdx}>{index + 1}</td>
                          <td>
                            <div className={styles.itemIdentity}>
                              <div className={styles.itemThumbSmall}>
                                <Image
                                  src={getSubCategoryDefaultIcon(jenis.slug, jenis.name, jenis.image)}
                                  width={17}
                                  height={17}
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
                            <button
                              type="button"
                              className={styles.openPopupBtn}
                              onClick={(e) => handleOpenJenisPopup(jenis.id, e)}
                            >
                              <span>{jenis.categories?.length || 0} Sub-Kategori</span>
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                                <polyline points="9 18 15 12 9 6" />
                              </svg>
                            </button>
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
                                    setFormModal({ open: true, tier: 'jenis', mode: 'edit', item: jenis });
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
              )}
            </div>

            <div className={styles.listModalFooter}>
              <button type="button" className={styles.btnOutlineCompact} onClick={() => setPopupDeptId(null)}>
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DESKTOP POPUP TINGKAT 3: SUB-KATEGORI */}
      {activePopupDept && activePopupJenis && (
        <div className={styles.backdropTier3} onClick={() => setPopupJenisId(null)}>
          <div
            className={`${styles.listModalContainer} ${styles.listModalContainerNarrow}`}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Sub-kategori di ${activePopupJenis.name}`}
          >
            <div className={styles.listModalHeader}>
              <div className={styles.listModalHeaderLeft}>
                <span className={styles.modalEyebrow}>
                  {activePopupDept.name} › {activePopupJenis.name}
                </span>
                <h2 className={styles.listModalTitle}>Sub-Kategori</h2>
              </div>
              <div className={styles.listModalHeaderActions}>
                {canCreate && (
                  <button
                    type="button"
                    onClick={() => setFormModal({ open: true, tier: 'subcategory', mode: 'create', item: null })}
                    className={styles.btnPrimaryCompact}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <line x1="12" y1="5" x2="12" y2="19" />
                      <line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                    Tambah Sub-Kategori
                  </button>
                )}
                <button
                  type="button"
                  className={styles.modalCloseBtn}
                  onClick={() => setPopupJenisId(null)}
                  aria-label="Tutup popup sub-kategori"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>

            <div className={styles.listModalToolbar}>
              <div className={styles.searchWrap}>
                <svg className={styles.searchIcon} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="text"
                  placeholder={`Cari sub-kategori di ${activePopupJenis.name}...`}
                  value={subCatSearch}
                  onChange={(e) => setSubCatSearch(e.target.value)}
                  className={styles.searchInputCompact}
                />
              </div>
            </div>

            <div className={styles.listModalBody}>
              {filteredPopupSubCats.length === 0 ? (
                <div className={styles.emptyCardInline}>
                  <h3 className={styles.emptyTitle}>
                    {subCatSearch ? 'Sub-Kategori Tidak Ditemukan' : `Belum Ada Sub-Kategori di ${activePopupJenis.name}`}
                  </h3>
                  <p className={styles.emptyDesc}>
                    {subCatSearch
                      ? 'Tidak ada sub-kategori yang cocok dengan pencarian Anda.'
                      : 'Tambahkan sub-kategori seperti Plakat, Halfmoon, Crowntail, atau Giant.'}
                  </p>
                  {canCreate && !subCatSearch && (
                    <button
                      type="button"
                      onClick={() => setFormModal({ open: true, tier: 'subcategory', mode: 'create', item: null })}
                      className={styles.btnPrimaryCompact}
                    >
                      Tambah Sub-Kategori Pertama
                    </button>
                  )}
                </div>
              ) : (
                <div className={styles.popupTableCard}>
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
                      {filteredPopupSubCats.map((cat, index) => (
                        <tr key={cat.id}>
                          <td className={styles.tdIdx}>{index + 1}</td>
                          <td>
                            <div className={styles.itemIdentity}>
                              <div className={styles.itemThumbSmall}>
                                {cat.image ? (
                                  <Image src={cat.image} width={17} height={17} unoptimized alt="" className={styles.itemThumbImg} />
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
                                  onClick={() => setFormModal({ open: true, tier: 'subcategory', mode: 'edit', item: cat })}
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
              )}
            </div>

            <div className={styles.listModalFooter}>
              <button type="button" className={styles.btnOutlineCompact} onClick={() => setPopupJenisId(null)}>
                Kembali ke {activePopupDept.name}
              </button>
            </div>
          </div>
        </div>
      )}

      <CategoryFormModal
        open={formModal.open}
        tier={formModal.tier}
        mode={formModal.mode}
        item={formModal.item}
        departments={departments}
        jenisOptions={activePopupDept?.subCategories || []}
        defaultDeptId={activePopupDept?.id || ''}
        defaultSubId={activePopupJenis?.id || ''}
        onClose={() => setFormModal({ open: false, tier: 'department', mode: 'create', item: null })}
        onSaved={fetchHierarchy}
      />

      <AdminConfirmModal state={confirm.state} onClose={confirm.close} />
    </div>
  );
}
