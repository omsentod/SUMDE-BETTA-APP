'use client';

import { Fragment, useState, useEffect, useMemo, useCallback } from 'react';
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

  const [search, setSearch] = useState('');
  const [deptTypeFilter, setDeptTypeFilter] = useState('all'); // 'all' | 'live' | 'goods'

  // Expanded state for tree-table rows
  const [expandedDeptIds, setExpandedDeptIds] = useState(() => new Set());
  const [expandedJenisIds, setExpandedJenisIds] = useState(() => new Set());
  const [hasInitializedExpand, setHasInitializedExpand] = useState(false);

  // Unified create/edit modal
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

  const applyInitialExpansion = useCallback((rows) => {
    if (hasInitializedExpand || !Array.isArray(rows) || rows.length === 0) return;
    const deptSet = new Set(rows.map((d) => d.id));
    const jenisSet = new Set();
    for (const d of rows) {
      for (const s of d.subCategories || []) {
        if ((s.categories?.length || 0) > 0) {
          jenisSet.add(s.id);
        }
      }
    }
    setExpandedDeptIds(deptSet);
    setExpandedJenisIds(jenisSet);
    setHasInitializedExpand(true);
  }, [hasInitializedExpand]);

  const fetchHierarchy = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/departments', { cache: 'no-store' });
      if (!res.ok) throw new Error('Gagal mengambil data departemen dan kategori');
      const data = await res.json();
      const rows = Array.isArray(data) ? data : [];
      setDepartments(rows);
      return rows;
    } catch (err) {
      toast.error(err.message);
      return [];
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
        const rows = Array.isArray(data) ? data : [];
        if (!cancelled) {
          setDepartments(rows);
          applyInitialExpansion(rows);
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
  }, [currentUser, canView, toast, applyInitialExpansion]);

  const allJenis = useMemo(() => {
    const list = [];
    for (const dept of departments) {
      for (const sub of dept.subCategories || []) {
        list.push({ ...sub, departmentName: dept.name });
      }
    }
    return list;
  }, [departments]);

  const totalCounts = useMemo(() => {
    let jenis = 0;
    let subCats = 0;
    for (const d of departments) {
      const subs = d.subCategories || [];
      jenis += subs.length;
      for (const s of subs) {
        subCats += s.categories?.length || 0;
      }
    }
    return { departments: departments.length, jenis, subCats };
  }, [departments]);

  // Filter tree cleanly: when searching, keep matching branches and auto-expand ancestors
  const filteredTree = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matchesText = (obj) =>
      String(obj.name || '').toLowerCase().includes(q) ||
      String(obj.slug || '').toLowerCase().includes(q) ||
      String(obj.description || '').toLowerCase().includes(q);

    return departments
      .filter((dept) => {
        if (deptTypeFilter === 'live' && !dept.isLiveFish) return false;
        if (deptTypeFilter === 'goods' && dept.isLiveFish) return false;
        return true;
      })
      .map((dept) => {
        if (!q) {
          return { ...dept, forceExpand: false };
        }

        const deptMatch = matchesText(dept);
        const filteredSubs = (dept.subCategories || [])
          .map((sub) => {
            const subMatch = matchesText(sub);
            const filteredCats = (sub.categories || []).filter((cat) => matchesText(cat));
            if (deptMatch || subMatch) {
              return { ...sub, categories: subMatch || filteredCats.length === 0 ? sub.categories || [] : filteredCats, forceExpand: filteredCats.length > 0 };
            }
            if (filteredCats.length > 0) {
              return { ...sub, categories: filteredCats, forceExpand: true };
            }
            return null;
          })
          .filter(Boolean);

        if (deptMatch || filteredSubs.length > 0) {
          return {
            ...dept,
            subCategories: deptMatch && filteredSubs.length === 0 ? dept.subCategories || [] : filteredSubs,
            forceExpand: filteredSubs.length > 0,
          };
        }
        return null;
      })
      .filter(Boolean);
  }, [departments, deptTypeFilter, search]);

  const toggleDept = (deptId) => {
    setExpandedDeptIds((prev) => {
      const next = new Set(prev);
      if (next.has(deptId)) next.delete(deptId);
      else next.add(deptId);
      return next;
    });
  };

  const toggleJenis = (jenisId) => {
    setExpandedJenisIds((prev) => {
      const next = new Set(prev);
      if (next.has(jenisId)) next.delete(jenisId);
      else next.add(jenisId);
      return next;
    });
  };

  const areAllExpanded =
    departments.length > 0 && departments.every((d) => expandedDeptIds.has(d.id));

  const handleToggleExpandAll = () => {
    if (areAllExpanded) {
      setExpandedDeptIds(new Set());
      setExpandedJenisIds(new Set());
    } else {
      setExpandedDeptIds(new Set(departments.map((d) => d.id)));
      setExpandedJenisIds(new Set(allJenis.map((j) => j.id)));
    }
  };

  // Modal triggers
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

  const openCreateJenis = (dept, e) => {
    e?.stopPropagation();
    setFormState({
      name: '',
      description: '',
      icon: '',
      image: '',
      isLiveFish: true,
      departmentId: dept?.id || departments[0]?.id || '',
      subCategoryId: '',
    });
    setModalState({ open: true, tier: 'jenis', mode: 'create', item: null });
  };

  const openCreateSubCategory = (jenis, deptId, e) => {
    e?.stopPropagation();
    setFormState({
      name: '',
      description: '',
      icon: '',
      image: '',
      isLiveFish: true,
      departmentId: deptId || jenis?.departmentId || '',
      subCategoryId: jenis?.id || '',
    });
    setModalState({ open: true, tier: 'subcategory', mode: 'create', item: null });
  };

  const openEditModal = (tier, item, parentDeptId = '', e = null) => {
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
        departmentId: item.departmentId || parentDeptId || '',
        subCategoryId: '',
      });
    } else {
      setFormState({
        name: item.name,
        description: item.description || '',
        icon: '',
        image: item.image || '',
        isLiveFish: true,
        departmentId: parentDeptId || '',
        subCategoryId: item.subCategoryId || '',
      });
    }
    setModalState({ open: true, tier, mode: 'edit', item });
  };

  const closeModal = () => {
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

      // Ensure parent branch stays expanded so user immediately sees newly added child row
      if (tier === 'department' && data.id) {
        setExpandedDeptIds((prev) => new Set(prev).add(data.id));
      } else if (tier === 'jenis' && formState.departmentId) {
        setExpandedDeptIds((prev) => new Set(prev).add(formState.departmentId));
        if (data.id) setExpandedJenisIds((prev) => new Set(prev).add(data.id));
      } else if (tier === 'subcategory' && formState.subCategoryId) {
        if (formState.departmentId) setExpandedDeptIds((prev) => new Set(prev).add(formState.departmentId));
        setExpandedJenisIds((prev) => new Set(prev).add(formState.subCategoryId));
      }

      closeModal();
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

  const modalJenisOptions = formState.departmentId
    ? allJenis.filter((j) => j.departmentId === formState.departmentId)
    : allJenis;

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
            {departments.length > 0 && (
              <button type="button" onClick={handleToggleExpandAll} className={dashboardStyles.outlineBtn}>
                {areAllExpanded ? 'Tutup Semua' : 'Buka Semua'}
              </button>
            )}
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

        {/* Search & Filter Toolbar */}
        <div className={dashboardStyles.controlBar}>
          <div className={dashboardStyles.searchBox}>
            <svg className={dashboardStyles.searchIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder={`Cari dari ${totalCounts.departments} departemen, ${totalCounts.jenis} jenis, atau ${totalCounts.subCats} sub-kategori...`}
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

        {/* Hierarchical Tree-Table */}
        {isLoading ? (
          <div className={`${dashboardStyles.tableCard} ${styles.emptyCard}`}>
            <p className={styles.emptyDesc}>Memuat struktur hierarki produk...</p>
          </div>
        ) : filteredTree.length === 0 ? (
          <div className={`${dashboardStyles.tableCard} ${styles.emptyCard}`}>
            <svg className={styles.emptyIcon} width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
            <h3 className={styles.emptyTitle}>
              {search || deptTypeFilter !== 'all' ? 'Data Tidak Ditemukan' : 'Belum Ada Departemen'}
            </h3>
            <p className={styles.emptyDesc}>
              {search || deptTypeFilter !== 'all'
                ? 'Tidak ada departemen, jenis, atau sub-kategori yang cocok dengan pencarian Anda.'
                : 'Tambahkan departemen utama terlebih dahulu untuk menyusun Jenis dan Sub-Kategori produk.'}
            </p>
            {canCreate && !search && deptTypeFilter === 'all' && (
              <button type="button" onClick={openCreateDept} className={dashboardStyles.primaryBtn}>
                Tambah Departemen
              </button>
            )}
          </div>
        ) : (
          <div className={`${dashboardStyles.tableCard} ${styles.treeTableWrap}`}>
            <table className={dashboardStyles.dataTable}>
              <thead>
                <tr>
                  <th>Struktur Hierarki (Departemen → Jenis → Sub-Kategori)</th>
                  <th className={dashboardStyles.hideOnMobile}>Slug</th>
                  <th>Tipe / Tingkat</th>
                  <th>Produk</th>
                  <th className={styles.thRight}>Kelola &amp; Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredTree.map((dept) => {
                  const isDeptOpen = dept.forceExpand || expandedDeptIds.has(dept.id);
                  const jenisList = dept.subCategories || [];

                  return (
                    <Fragment key={dept.id}>
                      {/* LEVEL 1: DEPARTEMEN */}
                      <tr className={styles.treeRowDept} onClick={() => toggleDept(dept.id)}>
                        <td>
                          <div className={styles.treeCellL1}>
                            <button
                              type="button"
                              className={`${styles.expandBtn} ${isDeptOpen ? styles.expandBtnOpen : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleDept(dept.id);
                              }}
                              aria-label={isDeptOpen ? `Tutup ${dept.name}` : `Buka ${dept.name}`}
                              aria-expanded={isDeptOpen}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                                <polyline points="9 18 15 12 9 6" />
                              </svg>
                            </button>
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
                              <div className={styles.itemTitleRow}>
                                <span className={styles.itemNameDept}>{dept.name}</span>
                                <span className={styles.tierPillL1}>Departemen</span>
                              </div>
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
                          <span className={styles.countPill}>{dept._count?.products || 0}</span>
                        </td>
                        <td>
                          <div className={`${dashboardStyles.actionGroup} ${styles.actionsRight}`}>
                            {canCreate && (
                              <button
                                type="button"
                                className={styles.addChildBtn}
                                onClick={(e) => openCreateJenis(dept, e)}
                                title={`Tambah Jenis di bawah ${dept.name}`}
                              >
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <line x1="12" y1="5" x2="12" y2="19" />
                                  <line x1="5" y1="12" x2="19" y2="12" />
                                </svg>
                                Jenis
                              </button>
                            )}
                            {canUpdate && (
                              <button
                                type="button"
                                onClick={(e) => openEditModal('department', dept, '', e)}
                                className={dashboardStyles.iconBtn}
                                title="Edit departemen"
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
                                onClick={(e) => askDeleteDept(dept, e)}
                                className={`${dashboardStyles.iconBtn} ${dashboardStyles.iconBtnDanger}`}
                                title="Hapus departemen"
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

                      {/* LEVEL 2: JENIS / KATEGORI */}
                      {isDeptOpen && jenisList.length === 0 && (
                        <tr className={styles.treeEmptyChildRow}>
                          <td colSpan={5}>
                            <div className={`${styles.treeCellL2} ${styles.treeEmptyChildBox}`}>
                              <span>Belum ada jenis produk di departemen {dept.name}.</span>
                              {canCreate && (
                                <button type="button" className={styles.addChildBtn} onClick={(e) => openCreateJenis(dept, e)}>
                                  + Tambah Jenis Pertama
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}

                      {isDeptOpen &&
                        jenisList.map((jenis) => {
                          const isJenisOpen = jenis.forceExpand || expandedJenisIds.has(jenis.id);
                          const subCatList = jenis.categories || [];

                          return (
                            <Fragment key={jenis.id}>
                              <tr className={styles.treeRowJenis} onClick={() => toggleJenis(jenis.id)}>
                                <td>
                                  <div className={styles.treeCellL2}>
                                    <span className={styles.treeConnector} aria-hidden="true" />
                                    <button
                                      type="button"
                                      className={`${styles.expandBtn} ${isJenisOpen ? styles.expandBtnOpen : ''}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleJenis(jenis.id);
                                      }}
                                      aria-label={isJenisOpen ? `Tutup ${jenis.name}` : `Buka ${jenis.name}`}
                                      aria-expanded={isJenisOpen}
                                    >
                                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                                        <polyline points="9 18 15 12 9 6" />
                                      </svg>
                                    </button>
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
                                      <div className={styles.itemTitleRow}>
                                        <span className={styles.itemNameJenis}>{jenis.name}</span>
                                        <span className={styles.tierPillL2}>Jenis ({subCatList.length})</span>
                                      </div>
                                      {jenis.description && <span className={styles.itemDesc}>{jenis.description}</span>}
                                    </div>
                                  </div>
                                </td>
                                <td className={dashboardStyles.hideOnMobile}>
                                  <span className={styles.slugCode}>{jenis.slug}</span>
                                </td>
                                <td>
                                  <span className={styles.tierPillL2}>Tingkat 2</span>
                                </td>
                                <td>
                                  <span className={styles.countPill}>{jenis._count?.products || 0}</span>
                                </td>
                                <td>
                                  <div className={`${dashboardStyles.actionGroup} ${styles.actionsRight}`}>
                                    {canCreate && (
                                      <button
                                        type="button"
                                        className={styles.addChildBtn}
                                        onClick={(e) => openCreateSubCategory(jenis, dept.id, e)}
                                        title={`Tambah Sub-Kategori di bawah ${jenis.name}`}
                                      >
                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                          <line x1="12" y1="5" x2="12" y2="19" />
                                          <line x1="5" y1="12" x2="19" y2="12" />
                                        </svg>
                                        Sub-Kategori
                                      </button>
                                    )}
                                    {canUpdate && (
                                      <button
                                        type="button"
                                        onClick={(e) => openEditModal('jenis', jenis, dept.id, e)}
                                        className={dashboardStyles.iconBtn}
                                        title="Edit jenis"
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
                                        title="Hapus jenis"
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

                              {/* LEVEL 3: SUB-KATEGORI */}
                              {isJenisOpen && subCatList.length === 0 && (
                                <tr className={styles.treeEmptyChildRow}>
                                  <td colSpan={5}>
                                    <div className={`${styles.treeCellL3} ${styles.treeEmptyChildBox}`}>
                                      <span>Belum ada sub-kategori di jenis {jenis.name}.</span>
                                      {canCreate && (
                                        <button
                                          type="button"
                                          className={styles.addChildBtn}
                                          onClick={(e) => openCreateSubCategory(jenis, dept.id, e)}
                                        >
                                          + Tambah Sub-Kategori
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              )}

                              {isJenisOpen &&
                                subCatList.map((cat) => (
                                  <tr key={cat.id} className={styles.treeRowSubCat}>
                                    <td>
                                      <div className={styles.treeCellL3}>
                                        <span className={styles.treeConnector} aria-hidden="true" />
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
                                          <div className={styles.itemTitleRow}>
                                            <span className={styles.itemNameSubCat}>{cat.name}</span>
                                          </div>
                                          {cat.description && <span className={styles.itemDesc}>{cat.description}</span>}
                                        </div>
                                      </div>
                                    </td>
                                    <td className={dashboardStyles.hideOnMobile}>
                                      <span className={styles.slugCode}>{cat.slug}</span>
                                    </td>
                                    <td>
                                      <span className={styles.tierPillL3}>Sub-Kategori</span>
                                    </td>
                                    <td>
                                      <span className={styles.countPill}>{cat._count?.products || 0}</span>
                                    </td>
                                    <td>
                                      <div className={`${dashboardStyles.actionGroup} ${styles.actionsRight}`}>
                                        {canUpdate && (
                                          <button
                                            type="button"
                                            onClick={() => openEditModal('subcategory', cat, dept.id)}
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
                            </Fragment>
                          );
                        })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalState.open && (
        <div className={dashboardStyles.modalBackdrop} onClick={closeModal}>
          <div className={dashboardStyles.modalContainer} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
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
                      ? 'Tambah Jenis Produk Baru'
                      : 'Tambah Sub-Kategori Baru'
                    : `Edit ${modalState.item?.name || ''}`}
                </h3>
              </div>
              <button type="button" className={styles.modalCloseBtn} onClick={closeModal} aria-label="Tutup modal">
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
                <div className={styles.modalTwoCol}>
                  <div>
                    <label className={dashboardStyles.formLabel}>Departemen</label>
                    <select
                      className={dashboardStyles.formInput}
                      value={formState.departmentId}
                      onChange={(e) => {
                        const dId = e.target.value;
                        const nextJenis = allJenis.filter((j) => !dId || j.departmentId === dId);
                        setFormState((prev) => ({
                          ...prev,
                          departmentId: dId,
                          subCategoryId: nextJenis[0]?.id || '',
                        }));
                      }}
                    >
                      <option value="">Semua Departemen</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={dashboardStyles.formLabel}>Jenis Induk *</label>
                    <select
                      className={dashboardStyles.formInput}
                      value={formState.subCategoryId}
                      onChange={(e) => setFormState((prev) => ({ ...prev, subCategoryId: e.target.value }))}
                      required
                    >
                      <option value="" disabled>-- Pilih Jenis --</option>
                      {modalJenisOptions.map((j) => (
                        <option key={j.id} value={j.id}>
                          {j.name}
                        </option>
                      ))}
                    </select>
                  </div>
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
                <button type="button" onClick={closeModal} className={dashboardStyles.outlineBtn}>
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
