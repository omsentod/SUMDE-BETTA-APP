'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canUser, getFirstAccessibleAdminRoute } from '@/lib/permission-utils';
import { compressImage } from '@/lib/clientImageCompressor';
import AdminConfirmModal, { useConfirmModal } from '@/components/admin/AdminConfirmModal';
import dashboardStyles from '../../dashboard/adminDashboard.module.css';
import styles from './categories.module.css';

const DEPT_ICON_PRESETS = [
  { label: 'Ikan Hias', value: '/img/tab-dept-fish.svg' },
  { label: 'Peralatan', value: '/img/tab-dept-equipment.svg' },
  { label: 'Pakan & Obat', value: '/img/tab-dept-feed.svg' },
  { label: 'Semua', value: '/img/tab-dept-all.svg' },
];

const SUB_ICON_PRESETS = [
  { label: 'Cupang', value: '/img/tab-betta-multicolor.svg' },
  { label: 'Channa', value: '/img/tab-channa.svg' },
  { label: 'Guppy', value: '/img/tab-guppy.svg' },
  { label: 'Molly', value: '/img/tab-molly.svg' },
  { label: 'Soliter', value: '/img/tab-sub-soliter.svg' },
  { label: 'Filter', value: '/img/tab-sub-filter.svg' },
  { label: 'Pakan', value: '/img/tab-sub-feed.svg' },
];

function getDepartmentIcon(slug, isLiveFish, customIcon) {
  if (customIcon && (customIcon.startsWith('/') || customIcon.startsWith('http'))) return customIcon;
  if (slug === 'ikan-hias' || isLiveFish) return '/img/tab-dept-fish.svg';
  if (slug?.includes('alat') || slug?.includes('aquarium') || slug?.includes('peralatan')) return '/img/tab-dept-equipment.svg';
  if (slug?.includes('pakan') || slug?.includes('obat') || slug?.includes('nutrisi')) return '/img/tab-dept-feed.svg';
  return isLiveFish ? '/img/tab-dept-fish.svg' : '/img/tab-dept-equipment.svg';
}

function getSubCategoryDefaultIcon(slug = '', name = '', customImage = null) {
  if (customImage && (customImage.startsWith('/') || customImage.startsWith('http'))) return customImage;
  const s = `${slug} ${name}`.toLowerCase();
  if (s.includes('cupang') || s.includes('betta')) return '/img/tab-betta-multicolor.svg';
  if (s.includes('channa') || s.includes('chana') || s.includes('snakehead')) return '/img/tab-channa.svg';
  if (s.includes('guppy') || s.includes('gapi')) return '/img/tab-guppy.svg';
  if (s.includes('molly') || s.includes('moli')) return '/img/tab-molly.svg';
  if (s.includes('filter') || s.includes('aerator') || s.includes('pompa')) return '/img/tab-sub-filter.svg';
  if (s.includes('soliter') || s.includes('aquarium') || s.includes('tank')) return '/img/tab-sub-soliter.svg';
  if (s.includes('pakan') || s.includes('pelet') || s.includes('obat') || s.includes('vitamin')) return '/img/tab-sub-feed.svg';
  return '/img/tab-dept-all.svg';
}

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
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Main table filters (Tingkat 1: Departemen)
  const [search, setSearch] = useState('');
  const [deptTypeFilter, setDeptTypeFilter] = useState('all'); // 'all' | 'live' | 'goods'

  // Popup Tier 2 (Jenis / Kategori inside selected Departemen)
  const [popupDeptId, setPopupDeptId] = useState(null);
  const [jenisSearch, setJenisSearch] = useState('');

  // Popup Tier 3 (Sub-Kategori inside selected Jenis)
  const [popupJenisId, setPopupJenisId] = useState(null);
  const [subCatSearch, setSubCatSearch] = useState('');

  // Form Modal (Create / Edit for any tier)
  const [modalState, setModalState] = useState({ open: false, tier: 'department', mode: 'create', item: null });
  const [formState, setFormState] = useState({
    name: '',
    description: '',
    icon: '',
    image: '',
    isLiveFish: true,
    departmentId: '',
    subCategoryId: '',
  });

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

  // ESC key closes topmost popup
  useEffect(() => {
    if (!popupDeptId && !popupJenisId && !modalState.open) return undefined;
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape' || confirm.state?.isOpen) return;
      if (modalState.open) {
        setModalState({ open: false, tier: 'department', mode: 'create', item: null });
      } else if (popupJenisId) {
        setPopupJenisId(null);
        setSubCatSearch('');
      } else if (popupDeptId) {
        setPopupDeptId(null);
        setJenisSearch('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [popupDeptId, popupJenisId, modalState.open, confirm.state?.isOpen]);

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

  const openDeptPopup = (deptId) => {
    setPopupDeptId(deptId);
    setJenisSearch('');
    setPopupJenisId(null);
    setSubCatSearch('');
  };

  const openJenisPopup = (jenisId, e) => {
    e?.stopPropagation();
    setPopupJenisId(jenisId);
    setSubCatSearch('');
  };

  // Form Modal Openers
  const openCreateDept = () => {
    setFormState({
      name: '',
      description: '',
      icon: '/img/tab-dept-fish.svg',
      image: '',
      isLiveFish: true,
      departmentId: '',
      subCategoryId: '',
    });
    setModalState({ open: true, tier: 'department', mode: 'create', item: null });
  };

  const openCreateJenis = () => {
    setFormState({
      name: '',
      description: '',
      icon: '',
      image: '',
      isLiveFish: true,
      departmentId: activePopupDept?.id || '',
      subCategoryId: '',
    });
    setModalState({ open: true, tier: 'jenis', mode: 'create', item: null });
  };

  const openCreateSubCategory = () => {
    setFormState({
      name: '',
      description: '',
      icon: '',
      image: '',
      isLiveFish: true,
      departmentId: activePopupDept?.id || '',
      subCategoryId: activePopupJenis?.id || '',
    });
    setModalState({ open: true, tier: 'subcategory', mode: 'create', item: null });
  };

  const openEditModal = (tier, item, e) => {
    e?.stopPropagation();
    if (tier === 'department') {
      setFormState({
        name: item.name,
        description: item.description || '',
        icon: item.icon || '/img/tab-dept-fish.svg',
        image: '',
        isLiveFish: Boolean(item.isLiveFish),
        departmentId: '',
        subCategoryId: '',
      });
    } else if (tier === 'jenis') {
      setFormState({
        name: item.name,
        description: item.description || '',
        icon: '',
        image: item.image || '',
        isLiveFish: true,
        departmentId: item.departmentId || activePopupDept?.id || '',
        subCategoryId: '',
      });
    } else {
      setFormState({
        name: item.name,
        description: item.description || '',
        icon: '',
        image: item.image || '',
        isLiveFish: true,
        departmentId: activePopupDept?.id || '',
        subCategoryId: item.subCategoryId || activePopupJenis?.id || '',
      });
    }
    setModalState({ open: true, tier, mode: 'edit', item });
  };

  const closeFormModal = () => {
    setModalState({ open: false, tier: 'department', mode: 'create', item: null });
  };

  const handleUploadAsset = async (rawFile) => {
    if (!rawFile) return;
    setIsUploading(true);
    try {
      const file = await compressImage(rawFile, { maxWidth: 600, maxHeight: 600, quality: 0.82 });
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengunggah gambar.');
      const uploadedUrl = data.url || (data.files && data.files[0]?.url);
      if (!uploadedUrl) throw new Error('Respon unggah tidak valid.');

      if (modalState.tier === 'department') {
        setFormState((prev) => ({ ...prev, icon: uploadedUrl }));
      } else {
        setFormState((prev) => ({ ...prev, image: uploadedUrl }));
      }
      toast.success('Gambar berhasil diunggah.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    const { tier, mode, item } = modalState;
    if (!formState.name.trim()) {
      toast.error('Nama wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    try {
      let url = '';
      const method = mode === 'create' ? 'POST' : 'PUT';
      let payload = {};

      if (tier === 'department') {
        url = mode === 'create' ? '/api/admin/departments' : `/api/admin/departments/${item.id}`;
        payload = {
          name: formState.name,
          description: formState.description,
          icon: formState.icon,
          isLiveFish: formState.isLiveFish,
        };
      } else if (tier === 'jenis') {
        if (!formState.departmentId) {
          toast.error('Departemen induk wajib dipilih.');
          setIsSubmitting(false);
          return;
        }
        url = mode === 'create' ? '/api/admin/subcategories' : `/api/admin/subcategories/${item.id}`;
        payload = {
          departmentId: formState.departmentId,
          name: formState.name,
          description: formState.description,
          image: formState.image,
        };
      } else {
        if (!formState.subCategoryId) {
          toast.error('Jenis induk wajib dipilih.');
          setIsSubmitting(false);
          return;
        }
        url = mode === 'create' ? '/api/admin/product-categories' : `/api/admin/product-categories/${item.id}`;
        payload = {
          subCategoryId: formState.subCategoryId,
          name: formState.name,
          description: formState.description,
          image: formState.image,
        };
      }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan data.');

      const label = tier === 'department' ? 'Departemen' : tier === 'jenis' ? 'Jenis produk' : 'Sub-kategori';
      toast.success(mode === 'create' ? `${label} berhasil ditambahkan.` : `${label} berhasil diperbarui.`);
      closeFormModal();
      await fetchHierarchy();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsSubmitting(false);
    }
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

  const allJenisOfActiveDept = activePopupDept?.subCategories || [];

  return (
    <div className={dashboardStyles.dashboardWrapper}>
      <div className="container">
        {/* Header */}
        <div className={dashboardStyles.dashboardHeader}>
          <div>
            <span className={dashboardStyles.headerBadge}>Master Data • Produk</span>
            <h1 className={dashboardStyles.headerTitle}>Departemen &amp; Kategori Produk</h1>
          </div>
          <div className={dashboardStyles.headerButtons}>
            <Link href="/admin/products" className={dashboardStyles.outlineBtn}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
              Daftar Produk
            </Link>
            {canCreate && (
              <button type="button" onClick={openCreateDept} className={dashboardStyles.primaryBtn}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Tambah Departemen
              </button>
            )}
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className={dashboardStyles.controlBar}>
          <div className={dashboardStyles.searchBox}>
            <svg className={dashboardStyles.searchIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder="Cari nama atau slug departemen..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={dashboardStyles.searchInput}
            />
          </div>
          <div className={dashboardStyles.filterGroup}>
            <select
              value={deptTypeFilter}
              onChange={(e) => setDeptTypeFilter(e.target.value)}
              className={dashboardStyles.selectInput}
              aria-label="Filter tipe departemen"
            >
              <option value="all">Semua Tipe</option>
              <option value="live">Ikan Hidup</option>
              <option value="goods">Barang Kering / Alat</option>
            </select>
          </div>
        </div>

        {/* Compact Tabel Departemen (Tingkat 1) */}
        {isLoading ? (
          <div className={`${dashboardStyles.tableCard} ${styles.emptyCard}`}>
            <p className={styles.emptyDesc}>Memuat daftar departemen...</p>
          </div>
        ) : filteredDepartments.length === 0 ? (
          <div className={`${dashboardStyles.tableCard} ${styles.emptyCard}`}>
            <svg className={styles.emptyIcon} width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
            <h3 className={styles.emptyTitle}>
              {search || deptTypeFilter !== 'all' ? 'Departemen Tidak Ditemukan' : 'Belum Ada Departemen'}
            </h3>
            <p className={styles.emptyDesc}>
              {search || deptTypeFilter !== 'all'
                ? 'Tidak ada departemen yang cocok dengan filter saat ini.'
                : 'Tambahkan departemen utama terlebih dahulu (mis. Ikan Hias, Peralatan & Aquarium, Pakan & Obat).'}
            </p>
            {canCreate && !search && deptTypeFilter === 'all' && (
              <button type="button" onClick={openCreateDept} className={dashboardStyles.primaryBtn}>
                Tambah Departemen
              </button>
            )}
          </div>
        ) : (
          <div className={dashboardStyles.tableCard}>
            <table className={dashboardStyles.dataTable}>
              <thead>
                <tr>
                  <th className={dashboardStyles.thIndex}>No.</th>
                  <th>Departemen</th>
                  <th className={dashboardStyles.hideOnMobile}>Slug</th>
                  <th>Tipe</th>
                  <th>Jenis / Kategori</th>
                  <th className={dashboardStyles.hideOnMobile}>Produk</th>
                  <th className={styles.thRight}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredDepartments.map((dept, index) => (
                  <tr
                    key={dept.id}
                    className={styles.deptRowClickable}
                    onClick={() => openDeptPopup(dept.id)}
                  >
                    <td className={dashboardStyles.tdIndex}>{index + 1}</td>
                    <td>
                      <div className={styles.itemIdentity}>
                        <div className={styles.itemThumb}>
                          <Image
                            src={getDepartmentIcon(dept.slug, dept.isLiveFish, dept.icon)}
                            width={22}
                            height={22}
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
                    <td className={dashboardStyles.hideOnMobile}>
                      <span className={styles.slugCode}>{dept.slug}</span>
                    </td>
                    <td>
                      <span className={dept.isLiveFish ? dashboardStyles.cellTagLive : dashboardStyles.cellTagGoods}>
                        {dept.isLiveFish ? 'Ikan Hidup' : 'Barang Kering'}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={styles.openPopupBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          openDeptPopup(dept.id);
                        }}
                        title={`Kelola jenis di departemen ${dept.name}`}
                      >
                        <span>{dept.subCategories?.length || 0} Jenis</span>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>
                    </td>
                    <td className={dashboardStyles.hideOnMobile}>
                      <span className={styles.countPill}>{dept._count?.products || 0}</span>
                    </td>
                    <td>
                      <div className={`${dashboardStyles.actionGroup} ${styles.actionsRight}`}>
                        {canUpdate && (
                          <button
                            type="button"
                            onClick={(e) => openEditModal('department', dept, e)}
                            className={dashboardStyles.iconBtn}
                            title="Edit departemen"
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={(e) => askDeleteDept(dept, e)}
                            className={`${dashboardStyles.iconBtn} ${dashboardStyles.iconBtnDanger}`}
                            title="Hapus departemen"
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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

      {/* POPUP TINGKAT 2: JENIS / KATEGORI */}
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
            aria-label={`Jenis produk di ${activePopupDept.name}`}
          >
            <div className={styles.listModalHeader}>
              <div className={styles.listModalHeaderLeft}>
                <span className={styles.modalEyebrow}>Departemen: {activePopupDept.name}</span>
                <h2 className={styles.listModalTitle}>Jenis / Kategori</h2>
              </div>
              <div className={styles.listModalHeaderActions}>
                {canCreate && (
                  <button type="button" onClick={openCreateJenis} className={dashboardStyles.primaryBtn}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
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
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>

            <div className={styles.listModalToolbar}>
              <div className={dashboardStyles.searchBox}>
                <svg className={dashboardStyles.searchIcon} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="text"
                  placeholder={`Cari jenis di ${activePopupDept.name}...`}
                  value={jenisSearch}
                  onChange={(e) => setJenisSearch(e.target.value)}
                  className={dashboardStyles.searchInput}
                />
              </div>
            </div>

            <div className={styles.listModalBody}>
              {filteredPopupJenis.length === 0 ? (
                <div className={styles.emptyCard}>
                  <h3 className={styles.emptyTitle}>
                    {jenisSearch ? 'Jenis Tidak Ditemukan' : `Belum Ada Jenis di ${activePopupDept.name}`}
                  </h3>
                  <p className={styles.emptyDesc}>
                    {jenisSearch
                      ? 'Tidak ada jenis produk yang cocok dengan pencarian Anda.'
                      : 'Tambahkan jenis produk seperti Cupang (Betta), Channa, Guppy, atau Soliter.'}
                  </p>
                  {canCreate && !jenisSearch && (
                    <button type="button" onClick={openCreateJenis} className={dashboardStyles.primaryBtn}>
                      Tambah Jenis Pertama
                    </button>
                  )}
                </div>
              ) : (
                <table className={dashboardStyles.dataTable}>
                  <thead>
                    <tr>
                      <th className={dashboardStyles.thIndex}>No.</th>
                      <th>Jenis / Kategori</th>
                      <th className={dashboardStyles.hideOnMobile}>Slug</th>
                      <th>Sub-Kategori</th>
                      <th className={dashboardStyles.hideOnMobile}>Produk</th>
                      <th className={styles.thRight}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPopupJenis.map((jenis, index) => (
                      <tr
                        key={jenis.id}
                        className={styles.deptRowClickable}
                        onClick={(e) => openJenisPopup(jenis.id, e)}
                      >
                        <td className={dashboardStyles.tdIndex}>{index + 1}</td>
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
                        <td className={dashboardStyles.hideOnMobile}>
                          <span className={styles.slugCode}>{jenis.slug}</span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={styles.openPopupBtn}
                            onClick={(e) => openJenisPopup(jenis.id, e)}
                            title={`Kelola sub-kategori di ${jenis.name}`}
                          >
                            <span>{jenis.categories?.length || 0} Sub-Kategori</span>
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                              <polyline points="9 18 15 12 9 6" />
                            </svg>
                          </button>
                        </td>
                        <td className={dashboardStyles.hideOnMobile}>
                          <span className={styles.countPill}>{jenis._count?.products || 0}</span>
                        </td>
                        <td>
                          <div className={`${dashboardStyles.actionGroup} ${styles.actionsRight}`}>
                            {canUpdate && (
                              <button
                                type="button"
                                onClick={(e) => openEditModal('jenis', jenis, e)}
                                className={dashboardStyles.iconBtn}
                                title="Edit jenis produk"
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                </svg>
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={(e) => askDeleteJenis(jenis, e)}
                                className={`${dashboardStyles.iconBtn} ${dashboardStyles.iconBtnDanger}`}
                                title="Hapus jenis produk"
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
              )}
            </div>

            <div className={styles.listModalFooter}>
              <button type="button" className={dashboardStyles.outlineBtn} onClick={() => setPopupDeptId(null)}>
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP TINGKAT 3: SUB-KATEGORI */}
      {activePopupDept && activePopupJenis && (
        <div
          className={styles.backdropTier3}
          onClick={() => setPopupJenisId(null)}
        >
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
                  <button type="button" onClick={openCreateSubCategory} className={dashboardStyles.primaryBtn}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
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
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>

            <div className={styles.listModalToolbar}>
              <div className={dashboardStyles.searchBox}>
                <svg className={dashboardStyles.searchIcon} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="text"
                  placeholder={`Cari sub-kategori di ${activePopupJenis.name} (mis. Plakat, Halfmoon)...`}
                  value={subCatSearch}
                  onChange={(e) => setSubCatSearch(e.target.value)}
                  className={dashboardStyles.searchInput}
                />
              </div>
            </div>

            <div className={styles.listModalBody}>
              {filteredPopupSubCats.length === 0 ? (
                <div className={styles.emptyCard}>
                  <h3 className={styles.emptyTitle}>
                    {subCatSearch ? 'Sub-Kategori Tidak Ditemukan' : `Belum Ada Sub-Kategori di ${activePopupJenis.name}`}
                  </h3>
                  <p className={styles.emptyDesc}>
                    {subCatSearch
                      ? 'Tidak ada sub-kategori yang cocok dengan pencarian Anda.'
                      : 'Tambahkan sub-kategori seperti Plakat, Halfmoon, Crowntail, atau Giant.'}
                  </p>
                  {canCreate && !subCatSearch && (
                    <button type="button" onClick={openCreateSubCategory} className={dashboardStyles.primaryBtn}>
                      Tambah Sub-Kategori Pertama
                    </button>
                  )}
                </div>
              ) : (
                <table className={dashboardStyles.dataTable}>
                  <thead>
                    <tr>
                      <th className={dashboardStyles.thIndex}>No.</th>
                      <th>Sub-Kategori</th>
                      <th className={dashboardStyles.hideOnMobile}>Slug</th>
                      <th>Produk</th>
                      <th className={styles.thRight}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPopupSubCats.map((cat, index) => (
                      <tr key={cat.id}>
                        <td className={dashboardStyles.tdIndex}>{index + 1}</td>
                        <td>
                          <div className={styles.itemIdentity}>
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
                              {cat.description && <span className={styles.itemDesc}>{cat.description}</span>}
                            </div>
                          </div>
                        </td>
                        <td className={dashboardStyles.hideOnMobile}>
                          <span className={styles.slugCode}>{cat.slug}</span>
                        </td>
                        <td>
                          <span className={styles.countPill}>{cat._count?.products || 0}</span>
                        </td>
                        <td>
                          <div className={`${dashboardStyles.actionGroup} ${styles.actionsRight}`}>
                            {canUpdate && (
                              <button
                                type="button"
                                onClick={(e) => openEditModal('subcategory', cat, e)}
                                className={dashboardStyles.iconBtn}
                                title="Edit sub-kategori"
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                </svg>
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => askDeleteSubCategory(cat)}
                                className={`${dashboardStyles.iconBtn} ${dashboardStyles.iconBtnDanger}`}
                                title="Hapus sub-kategori"
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
              )}
            </div>

            <div className={styles.listModalFooter}>
              <button type="button" className={dashboardStyles.outlineBtn} onClick={() => setPopupJenisId(null)}>
                Kembali ke {activePopupDept.name}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP FORM TAMBAH / EDIT */}
      {modalState.open && (
        <div className={styles.backdropForm} onClick={closeFormModal}>
          <div className={styles.formModalContainer} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.modalHeaderRow}>
              <div>
                <span className={styles.modalEyebrow}>
                  {modalState.tier === 'department'
                    ? 'Tingkat 1 • Departemen'
                    : modalState.tier === 'jenis'
                    ? 'Tingkat 2 • Jenis / Kategori'
                    : 'Tingkat 3 • Sub-Kategori'}
                </span>
                <h3 className={dashboardStyles.modalTitle}>
                  {modalState.mode === 'create'
                    ? modalState.tier === 'department'
                      ? 'Tambah Departemen Baru'
                      : modalState.tier === 'jenis'
                      ? 'Tambah Jenis Baru'
                      : 'Tambah Sub-Kategori Baru'
                    : `Edit ${modalState.item?.name || ''}`}
                </h3>
              </div>
              <button type="button" className={styles.modalCloseBtn} onClick={closeFormModal} aria-label="Tutup form">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSaveModal} className={styles.modalFormBody}>
              {modalState.tier === 'jenis' && (
                <div>
                  <label className={dashboardStyles.formLabel}>Departemen Induk *</label>
                  <select
                    className={dashboardStyles.formInput}
                    value={formState.departmentId}
                    onChange={(e) => setFormState((prev) => ({ ...prev, departmentId: e.target.value }))}
                    required
                  >
                    <option value="" disabled>-- Pilih Departemen --</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {modalState.tier === 'subcategory' && (
                <div>
                  <label className={dashboardStyles.formLabel}>Jenis Induk *</label>
                  <select
                    className={dashboardStyles.formInput}
                    value={formState.subCategoryId}
                    onChange={(e) => setFormState((prev) => ({ ...prev, subCategoryId: e.target.value }))}
                    required
                  >
                    <option value="" disabled>-- Pilih Jenis --</option>
                    {allJenisOfActiveDept.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className={dashboardStyles.formLabel}>
                  {modalState.tier === 'department'
                    ? 'Nama Departemen *'
                    : modalState.tier === 'jenis'
                    ? 'Nama Jenis / Kategori *'
                    : 'Nama Sub-Kategori *'}
                </label>
                <input
                  type="text"
                  className={dashboardStyles.formInput}
                  placeholder={
                    modalState.tier === 'department'
                      ? 'Cth: Ikan Hias, Peralatan & Aquarium'
                      : modalState.tier === 'jenis'
                      ? 'Cth: Cupang (Betta), Channa, Filter'
                      : 'Cth: Plakat, Halfmoon, Crowntail, Giant'
                  }
                  value={formState.name}
                  onChange={(e) => setFormState((prev) => ({ ...prev, name: e.target.value }))}
                  autoFocus
                  required
                />
              </div>

              <div>
                <label className={dashboardStyles.formLabel}>Deskripsi (Opsional)</label>
                <input
                  type="text"
                  className={dashboardStyles.formInput}
                  placeholder="Keterangan singkat yang tampil di halaman produk"
                  value={formState.description}
                  onChange={(e) => setFormState((prev) => ({ ...prev, description: e.target.value }))}
                />
              </div>

              <div>
                <label className={dashboardStyles.formLabel}>
                  {modalState.tier === 'department' ? 'Ikon / Gambar Tab Departemen' : 'Ikon / Gambar (Opsional)'}
                </label>

                {modalState.tier !== 'subcategory' && (
                  <div className={styles.presetChipsList}>
                    {(modalState.tier === 'department' ? DEPT_ICON_PRESETS : SUB_ICON_PRESETS).map((preset) => {
                      const currentVal = modalState.tier === 'department' ? formState.icon : formState.image;
                      return (
                        <button
                          key={preset.value}
                          type="button"
                          className={`${styles.presetChip} ${currentVal === preset.value ? styles.presetChipActive : ''}`}
                          onClick={() =>
                            setFormState((prev) =>
                              modalState.tier === 'department'
                                ? { ...prev, icon: preset.value }
                                : { ...prev, image: preset.value }
                            )
                          }
                        >
                          <Image src={preset.value} width={15} height={15} unoptimized alt="" />
                          <span>{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className={styles.iconUploadRow}>
                  {(modalState.tier === 'department' ? formState.icon : formState.image) && (
                    <div className={styles.previewBox}>
                      <Image
                        src={modalState.tier === 'department' ? formState.icon : formState.image}
                        width={22}
                        height={22}
                        unoptimized
                        alt=""
                        className={styles.itemThumbImg}
                      />
                      <button
                        type="button"
                        className={styles.clearIconBtn}
                        onClick={() =>
                          setFormState((prev) =>
                            modalState.tier === 'department' ? { ...prev, icon: '' } : { ...prev, image: '' }
                          )
                        }
                        aria-label="Hapus gambar"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <line x1="18" y1="6" x2="6" y2="18" />
                          <line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                      </button>
                    </div>
                  )}
                  <label className={styles.uploadBtn}>
                    <input type="file" accept="image/*" onChange={(e) => handleUploadAsset(e.target.files[0])} hidden />
                    <span>{isUploading ? 'Mengunggah...' : 'Upload Gambar'}</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Path / URL gambar..."
                    value={modalState.tier === 'department' ? formState.icon : formState.image}
                    onChange={(e) =>
                      setFormState((prev) =>
                        modalState.tier === 'department'
                          ? { ...prev, icon: e.target.value }
                          : { ...prev, image: e.target.value }
                      )
                    }
                    className={`${dashboardStyles.formInput} ${styles.compactInput}`}
                  />
                </div>
              </div>

              {modalState.tier === 'department' && (
                <label className={styles.toggleRow}>
                  <span>Kategori Ikan Hidup (Live Fish)</span>
                  <input
                    type="checkbox"
                    checked={formState.isLiveFish}
                    onChange={(e) => setFormState((prev) => ({ ...prev, isLiveFish: e.target.checked }))}
                  />
                </label>
              )}

              <div className={styles.modalFooterActions}>
                <button type="button" onClick={closeFormModal} className={dashboardStyles.outlineBtn}>
                  Batal
                </button>
                <button type="submit" disabled={isSubmitting} className={dashboardStyles.primaryBtn}>
                  {isSubmitting ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AdminConfirmModal state={confirm.state} onClose={confirm.close} />
    </div>
  );
}
