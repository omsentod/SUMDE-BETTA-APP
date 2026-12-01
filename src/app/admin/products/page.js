'use client';

import { useState, useEffect, useMemo, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { useAuth } from '@/context/AuthContext';
import { useProducts } from '@/context/ProductContext';
import ManageableSelect from '@/components/admin/ManageableSelect';
import AdminConfirmModal, { useConfirmModal } from '@/components/admin/AdminConfirmModal';
import BulkProductModal from '@/components/admin/BulkProductModal';
import { useToast } from '@/context/ToastContext';
import { canUser, getFirstAccessibleAdminRoute } from '@/lib/permission-utils';
import { parseYouTubeId, normalizeImages } from '@/lib/productImages';
import AdminCheckbox from '@/components/admin/AdminCheckbox';
import ImagePreviewModal from '@/components/admin/ImagePreviewModal';
import styles from '../dashboard/adminDashboard.module.css';
import pageStyles from './products.module.css';

const DEFAULT_GRADES = ['COMP', 'COMPETITION', 'A', 'B', 'C'];

import { normalizeWholesaleTiers } from '@/lib/wholesale';
import { compressImages } from '@/lib/clientImageCompressor';
import {
  computeProductTotalStock,
  getVariantUnitCount,
  isBundleVariant,
  parseBundleItems,
  resolveVariantsWithComputedBundles,
} from '@/lib/variants';
import VariantEditor from './VariantEditor';

const emptyProductForm = () => ({
  name: '',
  price: '',
  category: 'Plakat',
  form: 'Plakat',
  coloration: 'Multicolor',
  description: '',
  image: '/img/betta-1.png',
  images: [],
  media: [],
  videoUrl: '',
  isPremium: false,
  isDailyDrop: false,
  dropNumber: '',
  statsForm: 'COMP',
  age: '4 Month',
  statsSpirit: 'Aktif',
  quantity: 1,
  variants: [],
  soldCount: 0,
  departmentId: '',
  subCategoryId: '',
  productCategoryId: '',
  brand: '',
  weight: 1000,
  isWholesale: false,
  wholesaleTiers: [
    { minQty: 10, price: '', discount: '', variantDiscounts: {} },
    { minQty: 30, price: '', discount: '', variantDiscounts: {} },
    { minQty: 50, price: '', discount: '', variantDiscounts: {} },
  ],
});

function getDepartmentIcon(slug, isLiveFish, customIcon) {
  if (customIcon && (customIcon.startsWith('/') || customIcon.startsWith('http'))) return customIcon;
  if (slug === 'all') return '/img/tab-dept-all.svg';
  if (slug === 'ikan-hias' || isLiveFish) return '/img/tab-dept-fish.svg';
  if (slug?.includes('alat') || slug?.includes('aquarium') || slug?.includes('peralatan')) return '/img/tab-dept-equipment.svg';
  if (slug?.includes('pakan') || slug?.includes('obat') || slug?.includes('nutrisi')) return '/img/tab-dept-feed.svg';
  return isLiveFish ? '/img/tab-dept-fish.svg' : '/img/tab-dept-equipment.svg';
}

function getSubCategoryIcon(slug = '', name = '', customImage = null) {
  if (customImage && (customImage.startsWith('/') || customImage.startsWith('http'))) return customImage;
  const s = `${slug} ${name}`.toLowerCase();
  if (s.includes('cupang') || s.includes('betta')) return '/img/tab-betta-multicolor.svg';
  if (s.includes('channa') || s.includes('chana') || s.includes('snakehead')) return '/img/tab-channa.svg';
  if (s.includes('guppy') || s.includes('gapi')) return '/img/tab-guppy.svg';
  if (s.includes('molly') || s.includes('moli')) return '/img/tab-molly.svg';
  if (s.includes('filter') || s.includes('aerator') || s.includes('pompa')) return '/img/tab-sub-filter.svg';
  if (s.includes('soliter') || s.includes('aquarium') || s.includes('tank')) return '/img/tab-sub-soliter.svg';
  if (s.includes('pakan') || s.includes('pelet') || s.includes('obat') || s.includes('vitamin')) return '/img/tab-sub-feed.svg';
  return null;
}

const formatCurrency = (v) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(v);

function getProductVariantSummary(product) {
  if (Array.isArray(product?.variants) && product.variants.length > 0) {
    return product.variants.map((v) => {
      const unit = getVariantUnitCount(v);
      const bundle = isBundleVariant(v);
      const extra = [
        bundle ? 'Paket' : null,
        unit > 1 ? `${unit} ekor` : null,
        v.price ? formatCurrency(v.price) : null,
      ].filter(Boolean);
      return `${v.size} (${v.stock}${extra.length > 0 ? ' • ' + extra.join(' • ') : ''})`;
    });
  }
  try {
    const s = typeof product?.sizes === 'string' ? JSON.parse(product.sizes) : product?.sizes;
    return Array.isArray(s) ? s.map((x) => `${x.size} (${x.quantity})`) : [];
  } catch {
    return [];
  }
}

function getProductPreviewImages(product) {
  let parsedImages = [];
  try {
    if (product?.images) {
      parsedImages = typeof product.images === 'string' ? JSON.parse(product.images) : product.images;
    }
  } catch { /* ignore */ }

  const gallery = normalizeImages(parsedImages, product?.image, product?.videoUrl)
    .filter((m) => m.type === 'image')
    .map((m, idx) => ({
      url: m.url,
      label: idx === 0 ? 'Cover' : '',
    }));

  const seen = new Set(gallery.map((g) => g.url));
  if (Array.isArray(product?.variants)) {
    for (const v of product.variants) {
      const u = typeof v?.imageUrl === 'string' ? v.imageUrl.trim() : '';
      if (u && !seen.has(u)) {
        seen.add(u);
        gallery.push({
          url: u,
          label: v.size ? `Varian: ${v.size}` : '',
        });
      }
    }
  }

  if (gallery.length === 0 && product?.image) {
    gallery.push({ url: product.image, label: 'Cover' });
  }

  return gallery;
}

function AdminProductsInner() {
  const { currentUser, isLoading: authLoading } = useAuth();
  const { products, addProduct, updateProduct, deleteProduct, isLoading: productsLoading, fetchProducts } = useProducts();
  const { toast } = useToast();
  const router = useRouter();

  const canView = canUser(currentUser, 'products:view');
  const canCreate = canUser(currentUser, 'products:create');
  const canUpdate = canUser(currentUser, 'products:update');
  const canDelete = canUser(currentUser, 'products:delete');
  const canImport = canUser(currentUser, 'products:import');

  const [grades, setGrades] = useState(DEFAULT_GRADES);

  // 3-Tier Hierarchy State (Departemen -> Jenis/Kategori -> Sub-Kategori)
  const [departments, setDepartments] = useState([]);
  const [selectedDeptId, setSelectedDeptId] = useState('all');
  const [selectedSubCatId, setSelectedSubCatId] = useState('all');
  const [selectedProdCatId, setSelectedProdCatId] = useState('all');
  const [originMap, setOriginMap] = useState({});

  const loadDepartments = async () => {
    try {
      const res = await fetch('/api/admin/departments');
      if (res.ok) {
        const data = await res.json();
        setDepartments(data);
      }
    } catch (err) {
      console.error('Failed to load departments:', err);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- bootstrap hierarchy departments
    loadDepartments();
  }, []);

  const originRefreshKey = `${products.length}:${products.reduce((s, p) => s + (p.quantity || 0), 0)}`;

  useEffect(() => {
    if (!canView) return undefined;
    let cancelled = false;
    async function loadProductOrigins() {
      try {
        const res = await fetch('/api/products?archived=true&includeOrigins=true', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const list = await res.json();
        if (!Array.isArray(list) || cancelled) return;
        const map = {};
        for (const p of list) {
          if (Array.isArray(p.stockInjections) && p.stockInjections.length > 0) {
            map[p.id] = p.stockInjections;
          }
        }
        setOriginMap(map);
      } catch {
        // Best-effort provenance load
      }
    }
    loadProductOrigins();
    return () => {
      cancelled = true;
    };
  }, [canView, originRefreshKey]);

  // Mode pemilihan (Selection Mode): checkbox tersembunyi sampai tombol 'Pilih' diklik
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState('All');

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [currentEdit, setCurrentEdit] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [form, setForm] = useState(emptyProductForm());

  const openProductImagePreview = (product) => {
    const images = getProductPreviewImages(product);
    if (images.length === 0) return;
    setImagePreview({
      title: product.name,
      images,
      initialIndex: 0,
    });
  };

  const openMediaTilePreview = (clickedUrl) => {
    const imageItems = (form.media || [])
      .filter((m) => m.type === 'image' && m.url)
      .map((m, idx) => ({ url: m.url, label: idx === 0 ? 'Cover' : '' }));
    if (imageItems.length === 0) return;
    const idx = imageItems.findIndex((item) => item.url === clickedUrl);
    setImagePreview({
      title: form.name || 'Pratinjau Foto Produk',
      images: imageItems,
      initialIndex: idx >= 0 ? idx : 0,
    });
  };

  const hasVariants = Array.isArray(form.variants) && form.variants.length > 0;
  const totalVariantStock = useMemo(() => {
    if (!hasVariants) return 0;
    return computeProductTotalStock(form.variants);
  }, [hasVariants, form.variants]);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  // Drag-and-drop urutan foto: index yang sedang ditarik & target hover.
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);

  const confirm = useConfirmModal();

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

  useEffect(() => {
    if (products.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- derive grades from products
      setGrades((prev) => {
        const s = new Set(prev);
        products.forEach((p) => { if (p.statsForm) s.add(p.statsForm.trim()); });
        return Array.from(s);
      });
    }
  }, [products]);

  const activeDept = departments.find((d) => d.id === selectedDeptId);
  const activeSubCat = activeDept?.subCategories?.find((s) => s.id === selectedSubCatId) || null;

  const filterTier3Options = useMemo(() => {
    const map = new Map();
    const pushName = (name) => {
      const trimmed = (name || '').trim();
      if (!trimmed || trimmed === 'Standard' || trimmed === '-') return;
      if (!map.has(trimmed.toLowerCase())) map.set(trimmed.toLowerCase(), trimmed);
    };

    if (activeSubCat) {
      (activeSubCat.categories || []).forEach((c) => pushName(c.name));
    } else if (activeDept) {
      (activeDept.subCategories || []).forEach((s) => (s.categories || []).forEach((c) => pushName(c.name)));
    } else {
      departments.forEach((d) =>
        (d.subCategories || []).forEach((s) => (s.categories || []).forEach((c) => pushName(c.name)))
      );
    }

    products.forEach((p) => {
      if (p.isArchived) return;
      if (selectedDeptId !== 'all' && p.departmentId && p.departmentId !== selectedDeptId) return;
      if (selectedSubCatId !== 'all' && p.subCategoryId !== selectedSubCatId) return;
      pushName(p.productCategory?.name || p.form);
    });

    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  }, [departments, activeDept, activeSubCat, products, selectedDeptId, selectedSubCatId]);

  const deptCounts = useMemo(() => {
    const counts = { all: 0 };
    products.forEach((p) => {
      if (p.isArchived) return;
      counts.all += 1;
      const dId = p.departmentId || 'legacy';
      counts[dId] = (counts[dId] || 0) + 1;
    });
    return counts;
  }, [products]);

  const filtered = useMemo(() => {
    return products.filter((p) => {
      // Halaman ini khusus katalog produk aktif (bukan yang diarsipkan di Recycle Bin)
      if (p.isArchived) return false;

      // Filter Tingkat 1 (Departemen)
      if (selectedDeptId !== 'all') {
        if (p.departmentId) {
          if (p.departmentId !== selectedDeptId) return false;
        } else {
          // Legacy item without departmentId -> treat as Live Fish
          if (!activeDept?.isLiveFish) return false;
        }
      }

      // Filter Tingkat 2 (Jenis / Kategori)
      if (selectedSubCatId !== 'all') {
        if (p.subCategoryId !== selectedSubCatId) return false;
      }

      // Filter Tingkat 3 (Sub-Kategori Chips)
      if (selectedProdCatId !== 'all') {
        const targetCatObj = activeSubCat?.categories?.find((c) => c.id === selectedProdCatId);
        const matchesId = p.productCategoryId === selectedProdCatId;
        const matchesText =
          targetCatObj &&
          ((p.form || '').trim().toLowerCase() === targetCatObj.name.toLowerCase() ||
            (p.category || '').trim().toLowerCase() === targetCatObj.name.toLowerCase());
        if (!matchesId && !matchesText) return false;
      }

      const q = search.toLowerCase();
      const matchSearch =
        p.name.toLowerCase().includes(q) ||
        (p.form && p.form.toLowerCase().includes(q)) ||
        (p.brand && p.brand.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.subCategory?.name && p.subCategory.name.toLowerCase().includes(q)) ||
        (p.productCategory?.name && p.productCategory.name.toLowerCase().includes(q));

      const pForm = (p.productCategory?.name || p.form || '').trim().toLowerCase();
      const pCat = (p.category || '').trim().toLowerCase();
      const targetCat = categoryFilter.trim().toLowerCase();
      const matchCategory = categoryFilter === 'All' || pForm === targetCat || pCat === targetCat;

      let matchStock = true;
      if (stockFilter === 'Ready') matchStock = p.quantity > 0;
      if (stockFilter === 'Sold') matchStock = p.quantity === 0;
      if (stockFilter === 'LowStock') matchStock = p.quantity > 0 && p.quantity <= 2;

      return matchSearch && matchCategory && matchStock;
    });
  }, [products, search, categoryFilter, stockFilter, selectedDeptId, selectedSubCatId, selectedProdCatId, activeDept, activeSubCat]);

  // Upload satu ATAU banyak foto sekaligus, lalu tambahkan ke akhir galeri
  // Helper konversi item ke format media { id, type, url, thumbnail, ytId }
  const toMediaItem = (item, idx = 0) => {
    if (typeof item === 'string') {
      const s = item.trim();
      const ytId = parseYouTubeId(s);
      if (ytId || /\.(mp4|webm|mov)($|\?)/i.test(s)) {
        return { id: `vid-${idx}-${s}`, type: 'video', url: s, ytId, thumbnail: ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null };
      }
      return { id: `img-${idx}-${s}`, type: 'image', url: s, thumbnail: s };
    }
    if (item && typeof item === 'object') {
      const u = typeof item.url === 'string' ? item.url.trim() : '';
      const ytId = parseYouTubeId(u);
      if (item.type === 'video' || ytId) {
        return { id: item.id || `vid-${idx}-${u}`, type: 'video', url: u, ytId, thumbnail: ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null };
      }
      return { id: item.id || `img-${idx}-${u}`, type: 'image', url: u, thumbnail: u };
    }
    return null;
  };

  // Upload foto multi-file lalu masukkan ke media list
  const handleFileUpload = async (e) => {
    const rawFiles = Array.from(e.target.files || []);
    if (rawFiles.length === 0) return;
    setIsUploading(true);
    setUploadError('');
    try {
      // Otomatis kompres foto mentah kamera HP (3-5MB) menjadi WebP tajam (~80-120KB) sebelum upload
      const files = await compressImages(rawFiles, { maxWidth: 1200, maxHeight: 1200, quality: 0.82 });
      const fd = new FormData();
      files.forEach((f) => fd.append('file', f));
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengunggah gambar.');
      const newUrls = data.urls || (data.url ? [data.url] : []);
      const newItems = newUrls.map((u) => ({
        id: `img-${Date.now()}-${Math.random()}`,
        type: 'image',
        url: u,
        thumbnail: u,
      }));
      setForm((prev) => {
        const existing = Array.isArray(prev.media) ? prev.media : [];
        const merged = [...existing, ...newItems];
        const firstImg = merged.find((m) => m.type === 'image');
        return {
          ...prev,
          media: merged,
          image: firstImg?.url || prev.image,
          images: merged.map((m) => (m.type === 'video' ? { type: 'video', url: m.url } : m.url)),
        };
      });
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  // Geser posisi media (foto atau video) ke kiri (-1) atau kanan (+1)
  const moveMedia = (index, dir) => {
    setForm((prev) => {
      const list = [...(prev.media || [])];
      const j = index + dir;
      if (j < 0 || j >= list.length) return prev;
      [list[index], list[j]] = [list[j], list[index]];
      const firstImg = list.find((m) => m.type === 'image');
      return {
        ...prev,
        media: list,
        image: firstImg?.url || prev.image,
        images: list.map((m) => (m.type === 'video' ? { type: 'video', url: m.url } : m.url)),
      };
    });
  };

  // Hapus item media (jika video dihapus, otomatis videoUrl dikosongkan)
  const removeMedia = (index) => {
    setForm((prev) => {
      const removed = (prev.media || [])[index];
      const list = (prev.media || []).filter((_, i) => i !== index);
      const firstImg = list.find((m) => m.type === 'image');
      const remainingVid = list.find((m) => m.type === 'video');
      return {
        ...prev,
        media: list,
        image: firstImg?.url || '',
        images: list.map((m) => (m.type === 'video' ? { type: 'video', url: m.url } : m.url)),
        videoUrl: remainingVid ? remainingVid.url : (removed?.type === 'video' ? '' : prev.videoUrl),
      };
    });
  };

  // Drag and drop reordering untuk semua media (foto dan video)
  const handleMediaDrop = (targetIndex) => {
    setForm((prev) => {
      if (dragIndex === null || dragIndex === targetIndex) return prev;
      const list = [...(prev.media || [])];
      const [moved] = list.splice(dragIndex, 1);
      list.splice(targetIndex, 0, moved);
      const firstImg = list.find((m) => m.type === 'image');
      return {
        ...prev,
        media: list,
        image: firstImg?.url || prev.image,
        images: list.map((m) => (m.type === 'video' ? { type: 'video', url: m.url } : m.url)),
      };
    });
    setDragIndex(null);
    setDragOverIndex(null);
  };

  // Tambah atau perbarui video di dalam urutan media
  const handleSetVideoUrl = (rawUrl) => {
    const trimmed = (rawUrl || '').trim();
    setForm((prev) => {
      const list = [...(prev.media || [])];
      const existingIdx = list.findIndex((m) => m.type === 'video');

      if (!trimmed) {
        if (existingIdx >= 0) list.splice(existingIdx, 1);
        const firstImg = list.find((m) => m.type === 'image');
        return {
          ...prev,
          media: list,
          videoUrl: '',
          image: firstImg?.url || prev.image,
          images: list.map((m) => (m.type === 'video' ? { type: 'video', url: m.url } : m.url)),
        };
      }

      const ytId = parseYouTubeId(trimmed);
      const videoObj = {
        id: existingIdx >= 0 ? list[existingIdx].id : `vid-${Date.now()}`,
        type: 'video',
        url: trimmed,
        ytId,
        thumbnail: ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null,
      };

      if (existingIdx >= 0) {
        list[existingIdx] = videoObj;
      } else {
        list.push(videoObj);
      }

      const firstImg = list.find((m) => m.type === 'image');
      return {
        ...prev,
        media: list,
        videoUrl: trimmed,
        image: firstImg?.url || prev.image,
        images: list.map((m) => (m.type === 'video' ? { type: 'video', url: m.url } : m.url)),
      };
    });
  };

  const openAdd = () => {
    const defaultDept = (selectedDeptId !== 'all' ? departments.find((d) => d.id === selectedDeptId) : null) || departments[0] || null;
    const defaultSub = (selectedSubCatId !== 'all' ? defaultDept?.subCategories?.find((s) => s.id === selectedSubCatId) : null) || defaultDept?.subCategories?.[0] || null;
    const defaultCat = (selectedProdCatId !== 'all' ? defaultSub?.categories?.find((c) => c.id === selectedProdCatId) : null) || defaultSub?.categories?.[0] || null;
    const initialCatName = defaultCat?.name || (defaultDept?.isLiveFish ? 'Plakat' : defaultSub?.name || 'Standard');
    setForm({
      ...emptyProductForm(),
      departmentId: defaultDept?.id || '',
      subCategoryId: defaultSub?.id || '',
      productCategoryId: defaultCat?.id || '',
      category: initialCatName,
      form: initialCatName,
    });
    setIsAddOpen(true);
  };

  const openEdit = (product) => {
    setCurrentEdit(product);
    let parsedImages = [];
    try {
      if (product.images) {
        parsedImages = typeof product.images === 'string' ? JSON.parse(product.images) : product.images;
      }
    } catch { /* ignore */ }

    let mediaItems = [];
    if (Array.isArray(parsedImages)) {
      for (const item of parsedImages) {
        const m = toMediaItem(item);
        if (m) mediaItems.push(m);
      }
    }
    if (product.videoUrl) {
      const vid = product.videoUrl.trim();
      const hasVid = mediaItems.some((m) => m.type === 'video' && m.url === vid);
      if (!hasVid) {
        const ytId = parseYouTubeId(vid);
        mediaItems.push({
          id: `vid-${product.id}`,
          type: 'video',
          url: vid,
          ytId,
          thumbnail: ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null,
        });
      }
    }
    if (mediaItems.length === 0 && product.image) {
      mediaItems.push({ id: `img-${product.id}`, type: 'image', url: product.image, thumbnail: product.image });
    }

    const firstImage = mediaItems.find((m) => m.type === 'image');
    const videoItem = mediaItems.find((m) => m.type === 'video');

    const parsedVariants = (Array.isArray(product.variants) && product.variants.length > 0)
      ? resolveVariantsWithComputedBundles(
          product.variants.map((v) => ({
            id: v.id,
            size: v.size,
            stock: v.stock,
            price: v.price ?? '',
            imageUrl: v.imageUrl ?? '',
            unitCount: getVariantUnitCount(v),
            bundleItems: parseBundleItems(v.bundleItems),
          }))
        )
      : (() => {
          try {
            if (product.sizes) {
              const s = typeof product.sizes === 'string' ? JSON.parse(product.sizes) : product.sizes;
              if (Array.isArray(s)) {
                return s.map((item) => ({
                  size: item.size || '',
                  stock: parseInt(item.quantity) || 0,
                  price: '',
                  imageUrl: '',
                  unitCount: 1,
                  bundleItems: null,
                }));
              }
            }
          } catch { }
          return [];
        })();

    const initialQuantity = parsedVariants.length > 0
      ? computeProductTotalStock(parsedVariants)
      : (product.quantity ?? 1);

    let initialTiers = [];
    if (product.wholesaleTiers) {
      const prodPrice = parseFloat(product.price) || 0;
      initialTiers = normalizeWholesaleTiers(product.wholesaleTiers).map((t) => {
        let discount = t.discount;
        if (discount === undefined && t.price && prodPrice > t.price) {
          discount = prodPrice - t.price;
        }

        const variantDiscounts = { ...(t.variantDiscounts || {}) };
        if (t.variantPrices) {
          parsedVariants.forEach((v) => {
            const vBase = v.price ? parseFloat(v.price) : prodPrice;
            if (variantDiscounts[v.size] === undefined && t.variantPrices[v.size] && vBase > t.variantPrices[v.size]) {
              variantDiscounts[v.size] = vBase - t.variantPrices[v.size];
            }
          });
        }

        return {
          ...t,
          discount: discount ?? '',
          variantDiscounts,
        };
      });
    }
    const defaultMins = [10, 30, 50];
    if (initialTiers.length === 0) {
      initialTiers = defaultMins.map((m) => ({ minQty: m, price: '', discount: '', variantDiscounts: {} }));
    }

    const matchedDept = departments.find((d) => d.id === product.departmentId);
    const matchedSub = matchedDept?.subCategories?.find((s) => s.id === product.subCategoryId);
    const matchedCat =
      matchedSub?.categories?.find((c) => c.id === product.productCategoryId) ||
      matchedSub?.categories?.find(
        (c) =>
          c.name.toLowerCase() === String(product.form || '').trim().toLowerCase() ||
          c.name.toLowerCase() === String(product.category || '').trim().toLowerCase()
      ) ||
      null;

    setForm({
      name: product.name,
      price: product.price,
      category: matchedCat?.name || product.category,
      form: matchedCat?.name || product.form,
      coloration: product.coloration,
      description: product.description,
      image: firstImage?.url || product.image,
      images: mediaItems.map((m) => (m.type === 'video' ? { type: 'video', url: m.url } : m.url)),
      media: mediaItems,
      videoUrl: videoItem?.url || product.videoUrl || '',
      isPremium: Boolean(product.isPremium),
      isDailyDrop: Boolean(product.isDailyDrop),
      dropNumber: product.dropNumber || '',
      statsForm: product.statsForm || 'COMP',
      age: product.age || '4 Month',
      statsSpirit: product.statsSpirit || 'Aktif',
      quantity: initialQuantity,
      variants: parsedVariants,
      soldCount: product.soldCount ?? 0,
      departmentId: product.departmentId || '',
      subCategoryId: product.subCategoryId || '',
      productCategoryId: product.productCategoryId || matchedCat?.id || '',
      brand: product.brand || '',
      weight: product.weight || 1000,
      isWholesale: Boolean(product.isWholesale),
      wholesaleTiers: initialTiers,
    });
    setIsEditOpen(true);
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      const mediaList = form.media || [];
      const firstImage = mediaList.find((m) => m.type === 'image');
      const videoItem = mediaList.find((m) => m.type === 'video');
      const computedQuantity = hasVariants
        ? totalVariantStock
        : Math.max(0, parseInt(form.quantity) || 0);

      const processedTiers = form.isWholesale
        ? (form.wholesaleTiers || [])
            .map((t) => {
              const baseProdPrice = parseFloat(form.price) || 0;
              const tDisc = parseFloat(t.discount) || 0;
              let tPrice = parseFloat(t.price);

              if (tDisc > 0 && baseProdPrice > tDisc) {
                tPrice = baseProdPrice - tDisc;
              }

              let variantPrices = undefined;
              let variantDiscounts = undefined;

              if (hasVariants) {
                variantPrices = {};
                variantDiscounts = {};
                form.variants.forEach((v) => {
                  const vBase = v.price ? parseFloat(v.price) : baseProdPrice;
                  const vDisc = parseFloat(t.variantDiscounts?.[v.size]);
                  if (Number.isFinite(vDisc) && vDisc > 0 && vBase > vDisc) {
                    variantDiscounts[v.size] = vDisc;
                    variantPrices[v.size] = vBase - vDisc;
                  }
                });
                if (Object.keys(variantPrices).length === 0) {
                  variantPrices = undefined;
                  variantDiscounts = undefined;
                } else {
                  const vVals = Object.values(variantPrices);
                  if (vVals.length > 0) tPrice = Math.min(...vVals);
                }
              }

              if (!Number.isFinite(tPrice) || tPrice <= 0) {
                tPrice = baseProdPrice;
              }

              return {
                minQty: parseInt(t.minQty, 10),
                price: tPrice,
                discount: tDisc > 0 ? tDisc : undefined,
                ...(variantPrices ? { variantPrices, variantDiscounts } : {}),
              };
            })
            .filter((t) => t.minQty && t.price > 0)
        : null;

      const payload = {
        ...form,
        isWholesale: Boolean(form.isWholesale),
        wholesaleTiers: processedTiers,
        quantity: computedQuantity,
        image: firstImage?.url || form.image,
        videoUrl: videoItem?.url || form.videoUrl || null,
        images: mediaList.map((m) => (m.type === 'video' ? { type: 'video', url: m.url } : m.url)),
      };
      await addProduct(payload);
      setIsAddOpen(false);
      setForm(emptyProductForm());
      toast.success('Produk baru berhasil ditambahkan.');
    } catch (err) {
      toast.error(err.message || 'Gagal menambah produk.');
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    try {
      const mediaList = form.media || [];
      const firstImage = mediaList.find((m) => m.type === 'image');
      const videoItem = mediaList.find((m) => m.type === 'video');
      const computedQuantity = hasVariants
        ? totalVariantStock
        : Math.max(0, parseInt(form.quantity) || 0);

      const processedTiers = form.isWholesale
        ? (form.wholesaleTiers || [])
            .map((t) => {
              const baseProdPrice = parseFloat(form.price) || 0;
              const tDisc = parseFloat(t.discount) || 0;
              let tPrice = parseFloat(t.price);

              if (tDisc > 0 && baseProdPrice > tDisc) {
                tPrice = baseProdPrice - tDisc;
              }

              let variantPrices = undefined;
              let variantDiscounts = undefined;

              if (hasVariants) {
                variantPrices = {};
                variantDiscounts = {};
                form.variants.forEach((v) => {
                  const vBase = v.price ? parseFloat(v.price) : baseProdPrice;
                  const vDisc = parseFloat(t.variantDiscounts?.[v.size]);
                  if (Number.isFinite(vDisc) && vDisc > 0 && vBase > vDisc) {
                    variantDiscounts[v.size] = vDisc;
                    variantPrices[v.size] = vBase - vDisc;
                  }
                });
                if (Object.keys(variantPrices).length === 0) {
                  variantPrices = undefined;
                  variantDiscounts = undefined;
                } else {
                  const vVals = Object.values(variantPrices);
                  if (vVals.length > 0) tPrice = Math.min(...vVals);
                }
              }

              if (!Number.isFinite(tPrice) || tPrice <= 0) {
                tPrice = baseProdPrice;
              }

              return {
                minQty: parseInt(t.minQty, 10),
                price: tPrice,
                discount: tDisc > 0 ? tDisc : undefined,
                ...(variantPrices ? { variantPrices, variantDiscounts } : {}),
              };
            })
            .filter((t) => t.minQty && t.price > 0)
        : null;

      const payload = {
        ...form,
        isWholesale: Boolean(form.isWholesale),
        wholesaleTiers: processedTiers,
        quantity: computedQuantity,
        image: firstImage?.url || form.image,
        videoUrl: videoItem?.url || form.videoUrl || null,
        images: mediaList.map((m) => (m.type === 'video' ? { type: 'video', url: m.url } : m.url)),
      };
      await updateProduct(currentEdit.id, payload);
      setIsEditOpen(false);
      setCurrentEdit(null);
      setForm(emptyProductForm());
      toast.success('Perubahan produk berhasil disimpan.');
    } catch (err) {
      toast.error(err.message || 'Gagal memperbarui produk.');
    }
  };

  // Bulk: Hapus terpilih (dipindahkan ke Recycle Bin)
  const handleBulkDelete = () => {
    const count = selectedIds.size;
    if (count === 0) return;
    confirm.open({
      title: 'Hapus Produk',
      desc: `Apakah Anda yakin ingin menghapus ${count} produk terpilih? Produk akan dipindahkan ke Recycle Bin.`,
      onConfirm: async () => {
        try {
          const res = await fetch('/api/admin/products/bulk/archive', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: Array.from(selectedIds), archive: true }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Gagal menghapus produk.');
          toast.success(data.message || `${count} produk berhasil dihapus.`);
          setSelectedIds(new Set());
          setIsSelectMode(false);
          if (fetchProducts) fetchProducts();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('admin:refresh-counts'));
          }
        } catch (err) {
          toast.error(err.message || 'Gagal menghapus produk.');
        }
      },
    });
  };

  // Single: Hapus produk (dipindahkan ke Recycle Bin)
  const askDelete = (product) => {
    confirm.open({
      title: 'Hapus Produk',
      desc: `Hapus produk "${product.name}"? Produk akan dipindahkan ke Recycle Bin dan dapat dipulihkan kapan saja.`,
      onConfirm: async () => {
        try {
          await deleteProduct(product.id);
          toast.success(`Produk "${product.name}" berhasil dihapus.`);
          if (fetchProducts) fetchProducts();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('admin:refresh-counts'));
          }
        } catch (err) {
          toast.error(err.message || 'Gagal menghapus produk.');
        }
      },
    });
  };

  const [isSyncingSold, setIsSyncingSold] = useState(false);

  // Sinkronkan soldCount dan sisa stok dari transaksi sah (PAID, PROCESSING, SHIPPED, COMPLETED)
  const handleSyncSold = () => {
    confirm.open({
      title: 'Sinkronkan Penjualan & Stok',
      desc: 'Sistem akan menghitung ulang jumlah terjual (sold count) sekaligus memotong sisa stok produk berdasarkan seluruh transaksi sah (Lunas, Diproses, Dikirim, Selesai).',
      confirmText: 'Sinkronkan',
      isDanger: false,
      onConfirm: async () => {
        setIsSyncingSold(true);
        try {
          const res = await fetch('/api/admin/products/sync-sold', { method: 'POST' });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Gagal menyinkronkan data.');
          toast.success(data.message || 'Sinkronisasi berhasil.');
          if (fetchProducts) fetchProducts({ showLoading: false });
        } catch (err) {
          toast.error(err.message || 'Gagal menyinkronkan data.');
        } finally {
          setIsSyncingSold(false);
        }
      },
    });
  };

  if ((authLoading && !currentUser) || (!authLoading && (!currentUser || !canView))) {
    return (
      <div className={styles.dashboardLoading}>
        <div className={styles.loadingSpinner} />
        <span className={styles.loadingText}>Memuat katalog produk...</span>
      </div>
    );
  }

  const isModalOpen = isAddOpen || isEditOpen;
  const hasActiveFilter = Boolean(
    search.trim() ||
    categoryFilter !== 'All' ||
    stockFilter !== 'All' ||
    selectedDeptId !== 'all' ||
    selectedSubCatId !== 'all' ||
    selectedProdCatId !== 'all'
  );

  const resetFilters = () => {
    setSearch('');
    setCategoryFilter('All');
    setStockFilter('All');
    setSelectedDeptId('all');
    setSelectedSubCatId('all');
    setSelectedProdCatId('all');
  };

  const getEmptyStateCopy = () => {
    if (search.trim()) {
      return {
        title: 'Produk Tidak Ditemukan',
        desc: `Tidak ada produk yang cocok dengan kata kunci "${search.trim()}".`,
      };
    }
    if (stockFilter === 'Sold') {
      return {
        title: 'Tidak Ada Produk Habis',
        desc: 'Seluruh produk pada filter ini masih memiliki stok tersedia.',
      };
    }
    if (stockFilter === 'LowStock') {
      return {
        title: 'Tidak Ada Stok Menipis',
        desc: 'Belum ada produk dengan sisa stok 1–2 pada filter ini.',
      };
    }
    if (stockFilter === 'Ready') {
      return {
        title: 'Tidak Ada Produk Ready',
        desc: 'Tidak ada produk berstatus tersedia pada filter yang dipilih.',
      };
    }
    if (hasActiveFilter) {
      return {
        title: 'Produk Tidak Ditemukan',
        desc: 'Belum ada produk yang cocok dengan departemen atau kategori yang dipilih.',
      };
    }
    return {
      title: 'Belum Ada Produk',
      desc: 'Katalog produk aktif masih kosong. Tambahkan produk pertama untuk mulai berjualan.',
    };
  };

  const renderProductTags = (product) => (
    <div className={pageStyles.tagRow}>
      {selectedDeptId === 'all' && (
        <span className={product.department?.isLiveFish === false ? pageStyles.typeTagGoods : pageStyles.typeTagLive}>
          {product.department?.name || 'Ikan Hias'}
        </span>
      )}
      {product.isDailyDrop && (
        <span className={pageStyles.tagDrop}>
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
          </svg>
          Drop {product.dropNumber || '24 Jam'}
          {product.bookedBy ? ` (@${product.bookedBy})` : ''}
        </span>
      )}
      {product.isPremium ? (
        <span className={pageStyles.tagPremium}>Premium</span>
      ) : (
        <span className={pageStyles.tagRegular}>Reguler</span>
      )}
      {product.isWholesale && (
        <span className={pageStyles.tagWholesale}>Partai</span>
      )}
    </div>
  );

  const renderStockPill = (product) => {
    if (product.quantity > 0) {
      return (
        <span className={product.quantity <= 2 ? pageStyles.stockPillLow : pageStyles.stockPillOk}>
          Stok: {product.quantity}
        </span>
      );
    }
    return <span className={pageStyles.stockPillOut}>Habis</span>;
  };

  const emptyStateCopy = getEmptyStateCopy();

  return (
    <div className={pageStyles.pageWrapper}>
      <div className="container">
        {/* Compact Header */}
        <div className={pageStyles.pageHeader}>
          <div className={pageStyles.headerTitleGroup}>
            <span className={pageStyles.headerEyebrow}>Master Data • Katalog</span>
            <h1 className={pageStyles.headerTitle}>Daftar Produk</h1>
          </div>
          <div className={pageStyles.headerActions}>
            <Link href="/admin/products/categories" className={pageStyles.btnOutlineCompact}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
              Departemen
            </Link>
            <button
              type="button"
              onClick={() => {
                if (isSelectMode) {
                  setIsSelectMode(false);
                  setSelectedIds(new Set());
                } else {
                  setIsSelectMode(true);
                }
              }}
              className={isSelectMode ? pageStyles.btnSelectActive : pageStyles.btnOutlineCompact}
              title={isSelectMode ? 'Selesai memilih' : 'Pilih produk'}
            >
              {isSelectMode ? (
                <>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                  Selesai
                </>
              ) : (
                <>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="9 11 12 14 22 4" />
                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                  </svg>
                  Pilih
                </>
              )}
            </button>

            {canUpdate && (
              <button
                type="button"
                onClick={handleSyncSold}
                disabled={isSyncingSold}
                className={pageStyles.btnOutlineCompact}
                title="Hitung ulang jumlah terjual dan potong sisa stok dari riwayat transaksi sah"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={isSyncingSold ? pageStyles.spinIcon : ''}
                >
                  <polyline points="23 4 23 10 17 10" />
                  <polyline points="1 20 1 14 7 14" />
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                </svg>
                {isSyncingSold ? 'Menyinkronkan...' : 'Sinkron Stok'}
              </button>
            )}

            {canImport && (
              <button
                type="button"
                onClick={() => setIsBulkOpen(true)}
                className={pageStyles.btnOutlineCompact}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
                Upload Massal
              </button>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={openAdd}
                className={pageStyles.btnPrimaryCompact}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Tambah Produk
              </button>
            )}
          </div>
        </div>

        {/* 3-Tier Hierarchy Filter */}
        <div className={pageStyles.hierarchySection}>
          <div className={pageStyles.deptTabsRow}>
            <button
              type="button"
              className={`${pageStyles.deptTabBtn} ${selectedDeptId === 'all' ? pageStyles.deptTabBtnActive : ''}`}
              onClick={() => {
                setSelectedDeptId('all');
                setSelectedSubCatId('all');
                setSelectedProdCatId('all');
              }}
            >
              <Image src="/img/tab-dept-all.svg" width={14} height={14} unoptimized alt="" className={pageStyles.deptTabIcon} />
              Semua Departemen
              <span className={pageStyles.deptTabBadge}>{deptCounts.all || 0}</span>
            </button>
            {departments.map((dept) => {
              const count = deptCounts[dept.id] ?? dept._count?.products ?? 0;
              const isActive = selectedDeptId === dept.id;
              const iconSrc = getDepartmentIcon(dept.slug, dept.isLiveFish, dept.icon);
              return (
                <button
                  key={dept.id}
                  type="button"
                  className={`${pageStyles.deptTabBtn} ${isActive ? pageStyles.deptTabBtnActive : ''}`}
                  onClick={() => {
                    setSelectedDeptId(dept.id);
                    setSelectedSubCatId('all');
                    setSelectedProdCatId('all');
                  }}
                >
                  <Image src={iconSrc} width={14} height={14} unoptimized alt="" className={pageStyles.deptTabIcon} />
                  {dept.name}
                  <span className={pageStyles.deptTabBadge}>{count}</span>
                </button>
              );
            })}
          </div>

          {activeDept && activeDept.subCategories && activeDept.subCategories.length > 0 && (
            <div className={pageStyles.subCatChipsBar}>
              <button
                type="button"
                className={`${pageStyles.subCatChip} ${selectedSubCatId === 'all' ? pageStyles.subCatChipActive : ''}`}
                onClick={() => {
                  setSelectedSubCatId('all');
                  setSelectedProdCatId('all');
                }}
              >
                <Image src="/img/tab-dept-all.svg" width={13} height={13} unoptimized alt="" className={pageStyles.subCatChipIcon} />
                Semua {activeDept.name}
              </button>
              {activeDept.subCategories.map((sub) => {
                const isActive = selectedSubCatId === sub.id;
                const count = sub._count?.products || 0;
                const subIcon = getSubCategoryIcon(sub.slug, sub.name, sub.image);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    className={`${pageStyles.subCatChip} ${isActive ? pageStyles.subCatChipActive : ''}`}
                    onClick={() => {
                      setSelectedSubCatId(sub.id);
                      setSelectedProdCatId('all');
                    }}
                  >
                    {subIcon && <Image src={subIcon} width={13} height={13} unoptimized alt="" className={pageStyles.subCatChipIcon} />}
                    {sub.name}
                    <span className={pageStyles.subCatChipBadge}>({count})</span>
                  </button>
                );
              })}
            </div>
          )}

          {activeSubCat && activeSubCat.categories && activeSubCat.categories.length > 0 && (
            <div className={pageStyles.subCatChipsBar}>
              <button
                type="button"
                className={`${pageStyles.subCatChip} ${selectedProdCatId === 'all' ? pageStyles.subCatChipActive : ''}`}
                onClick={() => setSelectedProdCatId('all')}
              >
                Semua {activeSubCat.name}
              </button>
              {activeSubCat.categories.map((cat) => {
                const isActive = selectedProdCatId === cat.id;
                const count = cat._count?.products || 0;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={`${pageStyles.subCatChip} ${isActive ? pageStyles.subCatChipActive : ''}`}
                    onClick={() => setSelectedProdCatId(cat.id)}
                  >
                    {cat.name}
                    {count > 0 && <span className={pageStyles.subCatChipBadge}>({count})</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Compact Toolbar */}
        <div className={pageStyles.toolbar}>
          <div className={pageStyles.searchWrap}>
            <svg className={pageStyles.searchIcon} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder="Cari produk, merk, atau kategori..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={pageStyles.searchInputCompact}
            />
          </div>
          <div className={pageStyles.filterGroup}>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className={pageStyles.filterSelectCompact}
              aria-label="Filter sub-kategori"
            >
              <option value="All">Semua Sub-Kategori</option>
              {filterTier3Options.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value)}
              className={pageStyles.filterSelectCompact}
              aria-label="Filter status stok"
            >
              <option value="All">Semua Status Stok</option>
              <option value="Ready">Tersedia (Ready)</option>
              <option value="LowStock">Stok Menipis (≤ 2)</option>
              <option value="Sold">Terjual / Habis</option>
            </select>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className={pageStyles.btnOutlineCompact}
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {productsLoading ? (
          <div className={pageStyles.emptyCard}>
            <p className={pageStyles.emptyDesc}>Memuat daftar produk...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className={pageStyles.emptyCard}>
            <svg className={pageStyles.emptyIcon} width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              {hasActiveFilter ? (
                <>
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </>
              ) : (
                <>
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                  <line x1="12" y1="22.08" x2="12" y2="12" />
                </>
              )}
            </svg>
            <h3 className={pageStyles.emptyTitle}>{emptyStateCopy.title}</h3>
            <p className={pageStyles.emptyDesc}>{emptyStateCopy.desc}</p>
            {hasActiveFilter ? (
              <button type="button" onClick={resetFilters} className={pageStyles.btnOutlineCompact}>
                Reset Filter
              </button>
            ) : canCreate ? (
              <button type="button" onClick={openAdd} className={pageStyles.btnPrimaryCompact}>
                Tambah Produk
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {isSelectMode && selectedIds.size > 0 && (
              <div className={pageStyles.bulkBar}>
                <div className={pageStyles.bulkBarLeft}>
                  <span className={pageStyles.bulkBarCount}>{selectedIds.size} produk terpilih</span>
                </div>
                <div className={pageStyles.bulkBarActions}>
                  {canDelete && (
                    <button
                      type="button"
                      className={pageStyles.bulkBtnDanger}
                      onClick={handleBulkDelete}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                      Hapus ({selectedIds.size})
                    </button>
                  )}
                  <button
                    type="button"
                    className={pageStyles.btnOutlineCompact}
                    onClick={() => setSelectedIds(new Set())}
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}

            {/* Desktop: Compact Table */}
            <div className={pageStyles.desktopTableWrap}>
              <table className={pageStyles.compactTable}>
                <thead>
                  <tr>
                    {isSelectMode && (
                      <th className={pageStyles.thSelectCol}>
                        <AdminCheckbox
                          checked={filtered.length > 0 && filtered.every((p) => selectedIds.has(p.id))}
                          onChange={(e) => {
                            if (e.target.checked) {
                              const allIds = new Set(selectedIds);
                              filtered.forEach((p) => allIds.add(p.id));
                              setSelectedIds(allIds);
                            } else {
                              const next = new Set(selectedIds);
                              filtered.forEach((p) => next.delete(p.id));
                              setSelectedIds(next);
                            }
                          }}
                          ariaLabel="Pilih semua produk"
                        />
                      </th>
                    )}
                    <th className={pageStyles.thIdx}>No.</th>
                    <th>Produk</th>
                    <th>Kategori &amp; Varian</th>
                    {activeDept?.isLiveFish === false && <th>Berat</th>}
                    <th>Harga</th>
                    <th>Stok</th>
                    <th>Terjual</th>
                    <th className={pageStyles.thRight}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((product, index) => {
                    const variantSummary = getProductVariantSummary(product);
                    const canRowClick = (canUpdate && !isSelectMode) || isSelectMode;
                    const toggleSelected = () => {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(product.id)) next.delete(product.id);
                        else next.add(product.id);
                        return next;
                      });
                    };

                    return (
                      <tr
                        key={product.id}
                        className={canRowClick ? pageStyles.rowClickable : undefined}
                        onClick={() => {
                          if (isSelectMode) toggleSelected();
                          else if (canUpdate) openEdit(product);
                        }}
                      >
                        {isSelectMode && (
                          <td className={pageStyles.tdSelectCol} onClick={(e) => e.stopPropagation()}>
                            <AdminCheckbox
                              checked={selectedIds.has(product.id)}
                              onChange={toggleSelected}
                              ariaLabel={`Pilih ${product.name}`}
                            />
                          </td>
                        )}
                        <td className={pageStyles.tdIdx}>{index + 1}</td>
                        <td>
                          <div className={pageStyles.itemIdentity}>
                            {product.image ? (
                              <button
                                type="button"
                                className={pageStyles.productThumbBtn}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openProductImagePreview(product);
                                }}
                                title="Pratinjau gambar"
                                aria-label={`Pratinjau gambar ${product.name}`}
                              >
                                <Image src={product.image} alt={product.name} fill sizes="38px" className={pageStyles.productThumbImg} />
                              </button>
                            ) : (
                              <div className={pageStyles.productThumb}>
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                  <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                                  <circle cx="9" cy="9" r="2" />
                                  <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                                </svg>
                              </div>
                            )}
                            <div className={pageStyles.itemNameBlock}>
                              <span className={pageStyles.itemName}>{product.name}</span>
                              {renderProductTags(product)}
                            </div>
                          </div>
                        </td>
                        <td>
                          {product.department?.isLiveFish === false ? (
                            <div>
                              <div className={pageStyles.catMain}>
                                {product.subCategory?.name || product.category || 'Peralatan'}
                                {product.productCategory?.name ? ` • ${product.productCategory.name}` : ''}
                              </div>
                              {product.brand && (
                                <div className={pageStyles.catBrand}>Merk: {product.brand}</div>
                              )}
                            </div>
                          ) : (
                            <div>
                              <div className={pageStyles.catMain}>
                                {product.subCategory?.name ? `${product.subCategory.name} • ` : ''}
                                {product.productCategory?.name || product.form}
                              </div>
                              {product.coloration && product.coloration !== 'Standard' && (
                                <div className={pageStyles.catSubMeta}>{product.coloration}</div>
                              )}
                            </div>
                          )}
                          {variantSummary.length > 0 && (
                            <div className={pageStyles.variantSummary}>
                              {variantSummary.join(', ')}
                            </div>
                          )}
                        </td>
                        {activeDept?.isLiveFish === false && (
                          <td className={pageStyles.weightCell}>
                            {product.weight ? `${product.weight} gr` : '1.000 gr'}
                          </td>
                        )}
                        <td className={pageStyles.priceCell}>{formatCurrency(product.price)}</td>
                        <td>
                          {renderStockPill(product)}
                          {Array.isArray(originMap[product.id]) && originMap[product.id].length > 0 && (
                            <div className={pageStyles.originTraceList}>
                              {originMap[product.id].slice(0, 2).map((inj) => (
                                <span key={inj.id} className={pageStyles.originTracePill}>
                                  +{inj.quantityInjected} Rak {inj.rackCode}
                                  {inj.sourcePondCode ? ` (${inj.sourcePondCode})` : ''}
                                  {inj.variantSize ? ` • ${inj.variantSize}` : ''}
                                </span>
                              ))}
                              {originMap[product.id].length > 2 && (
                                <span className={pageStyles.originTraceMeta}>
                                  +{originMap[product.id].length - 2} asal lainnya
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td>
                          <span className={pageStyles.countPill}>{product.soldCount || 0}</span>
                        </td>
                        <td>
                          <div className={pageStyles.actionRow} onClick={(e) => e.stopPropagation()}>
                            {canUpdate && (
                              <button
                                type="button"
                                onClick={() => openEdit(product)}
                                className={pageStyles.iconBtnCompact}
                                title="Edit produk"
                                aria-label={`Edit ${product.name}`}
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
                                onClick={() => askDelete(product)}
                                className={`${pageStyles.iconBtnCompact} ${pageStyles.iconBtnDanger}`}
                                title="Hapus produk"
                                aria-label={`Hapus ${product.name}`}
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
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile: Compact Row Cards (< 768px) */}
            <div className={pageStyles.mobileListWrap}>
              {filtered.map((product) => {
                const variantSummary = getProductVariantSummary(product);
                const toggleSelected = () => {
                  setSelectedIds((prev) => {
                    const next = new Set(prev);
                    if (next.has(product.id)) next.delete(product.id);
                    else next.add(product.id);
                    return next;
                  });
                };

                return (
                  <div
                    key={product.id}
                    className={pageStyles.mobileRowCard}
                    onClick={() => {
                      if (isSelectMode) toggleSelected();
                      else if (canUpdate) openEdit(product);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (isSelectMode) toggleSelected();
                        else if (canUpdate) openEdit(product);
                      }
                    }}
                  >
                    <div className={pageStyles.mobileRowMain}>
                      {isSelectMode && (
                        <div onClick={(e) => e.stopPropagation()}>
                          <AdminCheckbox
                            checked={selectedIds.has(product.id)}
                            onChange={toggleSelected}
                            ariaLabel={`Pilih ${product.name}`}
                          />
                        </div>
                      )}
                      {product.image ? (
                        <button
                          type="button"
                          className={pageStyles.mobileThumbBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            openProductImagePreview(product);
                          }}
                          title="Pratinjau gambar"
                          aria-label={`Pratinjau gambar ${product.name}`}
                        >
                          <Image src={product.image} alt={product.name} fill sizes="44px" className={pageStyles.productThumbImg} />
                        </button>
                      ) : (
                        <div className={pageStyles.mobileThumb}>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                            <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                            <circle cx="9" cy="9" r="2" />
                            <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                          </svg>
                        </div>
                      )}
                      <div className={pageStyles.mobileRowInfo}>
                        <span className={pageStyles.itemName}>{product.name}</span>
                        <div className={pageStyles.mobilePriceRow}>
                          <span className={pageStyles.mobilePrice}>{formatCurrency(product.price)}</span>
                          {renderStockPill(product)}
                          <span className={pageStyles.countPill}>Terjual {product.soldCount || 0}</span>
                        </div>
                        {renderProductTags(product)}
                        {variantSummary.length > 0 && (
                          <div className={pageStyles.variantSummary}>
                            {variantSummary.join(', ')}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className={pageStyles.mobileRowRight} onClick={(e) => e.stopPropagation()}>
                      {canUpdate && (
                        <button
                          type="button"
                          onClick={() => openEdit(product)}
                          className={pageStyles.iconBtnCompact}
                          aria-label={`Edit ${product.name}`}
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
                          onClick={() => askDelete(product)}
                          className={`${pageStyles.iconBtnCompact} ${pageStyles.iconBtnDanger}`}
                          aria-label={`Hapus ${product.name}`}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

      </div>

      {isModalOpen && (
        <div className={styles.modalBackdrop}>
          <div className={styles.productModalContainer}>
            <div className={styles.productModalHeader}>
              <div>
                <span className={styles.productModalEyebrow}>Katalog Produk</span>
                <h3 className={styles.productModalTitle}>
                  {isAddOpen ? 'Tambah Produk Baru' : 'Edit Detail Produk'}
                </h3>
                <p className={styles.productModalSubtitle}>
                  Kelola foto, video, harga, dan varian koleksi ikan cupang.
                </p>
              </div>
              <button
                type="button"
                className={styles.productModalCloseBtn}
                onClick={() => { setIsAddOpen(false); setIsEditOpen(false); }}
                aria-label="Tutup modal"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <form onSubmit={isAddOpen ? handleAdd : handleEditSubmit} className={styles.productModalBody}>
              {/* Section 1: Informasi Dasar */}
              <div className={styles.formCard}>
                <div className={styles.formCardHeader}>
                  <h4 className={styles.formCardTitle}>Informasi Dasar</h4>
                  <p className={styles.formCardDesc}>Identitas utama produk yang tampil di etalase dan pencarian.</p>
                </div>

                <div className={styles.formField}>
                  <label className={styles.fieldLabel}>Nama Produk</label>
                  <input
                    type="text"
                    className={styles.fieldInput}
                    placeholder="Contoh: Super Black Samurai Tail / Soliter Kaca 15x15"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>

                {/* Tingkat 1 (Departemen), Tingkat 2 (Jenis / Kategori), & Tingkat 3 (Sub-Kategori) */}
                {(() => {
                  const modalDept = departments.find((d) => d.id === form.departmentId) || departments[0] || null;
                  const modalSub = modalDept?.subCategories?.find((s) => s.id === form.subCategoryId) || null;
                  const modalCats = modalSub?.categories || [];
                  const isLive = modalDept?.isLiveFish !== false;

                  return (
                    <>
                      <div className={styles.formGridTwo}>
                        <div className={styles.formField}>
                          <label className={styles.fieldLabel}>Tingkat 1: Departemen Utama</label>
                          <select
                            className={styles.fieldInput}
                            value={form.departmentId || ''}
                            onChange={(e) => {
                              const dId = e.target.value;
                              const d = departments.find((x) => x.id === dId);
                              const firstSub = d?.subCategories?.[0] || null;
                              const firstCat = firstSub?.categories?.[0] || null;
                              const nextCatName = firstCat?.name || (d?.isLiveFish ? 'Plakat' : firstSub?.name || 'Peralatan');
                              setForm({
                                ...form,
                                departmentId: dId,
                                subCategoryId: firstSub?.id || '',
                                productCategoryId: firstCat?.id || '',
                                category: nextCatName,
                                form: nextCatName,
                              });
                            }}
                            required
                          >
                            <option value="" disabled>-- Pilih Departemen --</option>
                            {departments.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name} ({d.isLiveFish ? 'Ikan Hidup' : 'Barang Kering / Alat'})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className={styles.formField}>
                          <label className={styles.fieldLabel}>Tingkat 2: Jenis / Kategori</label>
                          <select
                            className={styles.fieldInput}
                            value={form.subCategoryId || ''}
                            onChange={(e) => {
                              const sId = e.target.value;
                              const s = modalDept?.subCategories?.find((x) => x.id === sId);
                              const firstCat = s?.categories?.[0] || null;
                              const nextCatName = firstCat?.name || (isLive ? form.form : s?.name || form.category);
                              setForm({
                                ...form,
                                subCategoryId: sId,
                                productCategoryId: firstCat?.id || '',
                                category: nextCatName,
                                form: nextCatName,
                              });
                            }}
                            required
                          >
                            <option value="" disabled>-- Pilih Jenis / Kategori --</option>
                            {modalDept?.subCategories?.map((sub) => (
                              <option key={sub.id} value={sub.id}>
                                {sub.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {(modalCats.length > 0 || isLive) && (
                        <div className={styles.formGridTwo}>
                          <div className={styles.formField}>
                            <label className={styles.fieldLabel}>
                              Tingkat 3: Sub-Kategori {isLive ? '(Form / Tipe)' : '(Opsional)'}
                            </label>
                            {modalCats.length > 0 ? (
                              <select
                                className={styles.fieldInput}
                                value={form.productCategoryId || ''}
                                onChange={(e) => {
                                  const cId = e.target.value;
                                  const cat = modalCats.find((c) => c.id === cId);
                                  setForm({
                                    ...form,
                                    productCategoryId: cId,
                                    category: cat?.name || form.category,
                                    form: cat?.name || form.form,
                                  });
                                }}
                                required={isLive}
                              >
                                <option value="">{isLive ? '-- Pilih Sub-Kategori --' : '-- Tanpa Sub-Kategori --'}</option>
                                {modalCats.map((cat) => (
                                  <option key={cat.id} value={cat.id}>
                                    {cat.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                className={styles.fieldInput}
                                placeholder="Cth: Plakat, Halfmoon (atau tambah di menu Departemen & Kategori)"
                                value={form.form || ''}
                                onChange={(e) => setForm({ ...form, form: e.target.value, category: e.target.value, productCategoryId: '' })}
                                required={isLive}
                              />
                            )}
                          </div>

                          {isLive ? (
                            <div className={styles.formField}>
                              <label className={styles.fieldLabel}>Corak Warna (Coloration)</label>
                              <input
                                type="text"
                                className={styles.fieldInput}
                                placeholder="Contoh: Multicolor, Nemo Candy"
                                value={form.coloration}
                                onChange={(e) => setForm({ ...form, coloration: e.target.value })}
                                required
                              />
                            </div>
                          ) : (
                            <div className={styles.formField}>
                              <label className={styles.fieldLabel}>Kelola Sub-Kategori</label>
                              <Link href="/admin/products/categories" className={styles.outlineBtn} style={{ justifyContent: 'center' }}>
                                Atur di Menu Departemen &amp; Kategori
                              </Link>
                            </div>
                          )}
                        </div>
                      )}

                      {isLive ? (
                        <div className={styles.formGridTwo}>
                          <div className={styles.formField}>
                            <ManageableSelect
                              label="Grade Bentuk"
                              value={form.statsForm}
                              onChange={(val) => setForm({ ...form, statsForm: val })}
                              options={grades}
                              setOptions={setGrades}
                            />
                          </div>
                          <div className={styles.formField}>
                            <label className={styles.fieldLabel}>Umur (Age)</label>
                            <input
                              type="text"
                              className={styles.fieldInput}
                              placeholder="Contoh: 4 Month, 5 Bulan"
                              value={form.age}
                              onChange={(e) => setForm({ ...form, age: e.target.value })}
                              required
                            />
                          </div>
                        </div>
                      ) : (
                        <div className={styles.formGridTwo}>
                          <div className={styles.formField}>
                            <label className={styles.fieldLabel}>Merk / Brand Produk</label>
                            <input
                              type="text"
                              className={styles.fieldInput}
                              placeholder="Contoh: Sumde Aquatics, Sobo, Hikari"
                              value={form.brand || ''}
                              onChange={(e) => setForm({ ...form, brand: e.target.value })}
                            />
                          </div>
                          <div className={styles.formField}>
                            <label className={styles.fieldLabel}>Berat Pengiriman (Gram)</label>
                            <input
                              type="number"
                              min="50"
                              className={styles.fieldInput}
                              placeholder="Contoh: 500 (untuk kalkulasi ongkir kurir)"
                              value={form.weight || 1000}
                              onChange={(e) => setForm({ ...form, weight: Math.max(50, parseInt(e.target.value) || 1000) })}
                              required
                            />
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}

                <div className={styles.formField}>
                  <label className={styles.fieldLabel}>Deskripsi Produk</label>
                  <textarea
                    className={styles.fieldTextarea}
                    placeholder="Tuliskan spesifikasi, keunggulan genetik, dan catatan pengiriman..."
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    required
                  />
                </div>
              </div>

              {/* Section 2: Galeri Media (Foto & Video) */}
              <div className={styles.formCard}>
                <div className={styles.formCardHeader}>
                  <h4 className={styles.formCardTitle}>Galeri Media (Foto & Video)</h4>
                  <p className={styles.formCardDesc}>
                    Atur urutan foto dan video dengan menyeret (drag) atau tombol panah. Foto pertama otomatis menjadi COVER utama.
                  </p>
                </div>

                <div className={styles.mediaToolbar}>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFileUpload}
                    id="product-image-upload"
                    style={{ display: 'none' }}
                  />
                  <label htmlFor="product-image-upload" className={styles.mediaAddBtn}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <polyline points="21 15 16 10 5 21" />
                    </svg>
                    {isUploading ? 'Mengunggah...' : '+ Upload Foto'}
                  </label>
                </div>

                {/* Video Input Row */}
                <div className={styles.videoInputRow}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
                    <polygon points="23 7 16 12 23 17 23 7" />
                    <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                  </svg>
                  <input
                    type="text"
                    placeholder="Masukkan URL Video Ikan (YouTube atau link video MP4)..."
                    className={styles.fieldInput}
                    value={form.videoUrl || ''}
                    onChange={(e) => handleSetVideoUrl(e.target.value)}
                  />
                  {form.videoUrl && (
                    <button
                      type="button"
                      className={styles.outlineBtn}
                      onClick={() => handleSetVideoUrl('')}
                      title="Hapus video"
                      style={{ padding: '0.45rem 0.75rem', fontSize: '0.75rem', flexShrink: 0 }}
                    >
                      Hapus Video
                    </button>
                  )}
                </div>

                {uploadError && (
                  <div style={{ color: 'var(--status-error)', fontSize: '0.8rem' }}>
                    Error unggah: {uploadError}
                  </div>
                )}

                {/* Unified Media Grid */}
                {form.media && form.media.length > 0 && (
                  <div className={styles.mediaGrid}>
                    {form.media.map((item, index) => {
                      const isCover = index === 0 && item.type === 'image';
                      const isVideo = item.type === 'video';
                      const tileClass = [
                        styles.mediaTile,
                        isCover && styles.mediaTileCover,
                        dragOverIndex === index && styles.mediaTileDragOver,
                        dragIndex === index && styles.mediaTileDragging,
                      ].filter(Boolean).join(' ');

                      return (
                        <div
                          key={item.id || `${item.url}-${index}`}
                          draggable
                          onDragStart={() => setDragIndex(index)}
                          onDragOver={(e) => { e.preventDefault(); if (dragOverIndex !== index) setDragOverIndex(index); }}
                          onDragLeave={() => setDragOverIndex((cur) => (cur === index ? null : cur))}
                          onDrop={() => handleMediaDrop(index)}
                          onDragEnd={() => { setDragIndex(null); setDragOverIndex(null); }}
                          onClick={!isVideo ? () => openMediaTilePreview(item.url) : undefined}
                          className={tileClass}
                          title={!isVideo ? 'Klik untuk pratinjau atau seret untuk ubah urutan' : 'Seret untuk mengubah urutan'}
                        >
                          {isVideo ? (
                            item.thumbnail ? (
                              <Image
                                src={item.thumbnail}
                                alt="Thumbnail Video"
                                fill
                                sizes="110px"
                                draggable={false}
                                className={styles.mediaTileImg}
                              />
                            ) : (
                              <div className={styles.videoTilePlaceholder}>
                                <div className={styles.videoTilePlayIcon}>
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                                    <polygon points="5 3 19 12 5 21 5 3" />
                                  </svg>
                                </div>
                                <span style={{ fontSize: '0.625rem' }}>Video</span>
                              </div>
                            )
                          ) : (
                            <Image
                              src={item.url}
                              alt={`Foto ${index + 1}`}
                              fill
                              sizes="110px"
                              draggable={false}
                              className={styles.mediaTileImg}
                            />
                          )}

                          {isCover && (
                            <span className={styles.mediaBadgeCover}>COVER</span>
                          )}

                          {isVideo && (
                            <span className={styles.mediaBadgeVideo}>
                              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                                <polygon points="5 3 19 12 5 21 5 3" />
                              </svg>
                              VIDEO
                            </span>
                          )}

                          <div className={styles.mediaControlsBar} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              title="Geser ke kiri"
                              aria-label="Geser ke kiri"
                              disabled={index === 0}
                              onClick={(e) => { e.stopPropagation(); moveMedia(index, -1); }}
                              className={styles.mediaControlBtn}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
                            </button>
                            <button
                              type="button"
                              title="Hapus media"
                              aria-label="Hapus media"
                              onClick={(e) => { e.stopPropagation(); removeMedia(index); }}
                              className={`${styles.mediaControlBtn} ${styles.mediaControlBtnDelete}`}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                            </button>
                            <button
                              type="button"
                              title="Geser ke kanan"
                              aria-label="Geser ke kanan"
                              disabled={index === form.media.length - 1}
                              onClick={(e) => { e.stopPropagation(); moveMedia(index, 1); }}
                              className={styles.mediaControlBtn}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Section 3: Harga & Manajemen Varian */}
              <div className={styles.formCard}>
                <div className={styles.formCardHeader}>
                  <h4 className={styles.formCardTitle}>Harga & Varian Ikan</h4>
                  <p className={styles.formCardDesc}>
                    Tetapkan harga dasar atau atur varian (Male, Female, Pair) dengan stok dan foto terpisah.
                  </p>
                </div>

                <div className={styles.formGridTwo}>
                  <div className={styles.formField}>
                    <label className={styles.fieldLabel}>Harga Dasar (Rp)</label>
                    <input
                      type="number"
                      className={styles.fieldInput}
                      placeholder="Contoh: 350000"
                      value={form.price}
                      onChange={(e) => setForm({ ...form, price: e.target.value })}
                      required
                    />
                  </div>
                  <div className={styles.formField}>
                    <label className={styles.fieldLabel}>
                      Total Stok
                      <span className={styles.fieldOptional}>
                        {hasVariants ? '(Otomatis dari total varian aktif)' : '(Stok produk tunggal)'}
                      </span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      className={styles.fieldInput}
                      value={hasVariants ? totalVariantStock : (form.quantity ?? '')}
                      onChange={(e) => {
                        if (!hasVariants) {
                          setForm({
                            ...form,
                            quantity: e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value) || 0),
                          });
                        }
                      }}
                      disabled={hasVariants}
                      placeholder="0"
                      required
                    />
                  </div>
                </div>

                {/* Variants Table */}
                <VariantEditor
                  variants={form.variants}
                  basePrice={form.price}
                  media={form.media}
                  onChange={(updatedVariants) => {
                    const total = updatedVariants.length > 0
                      ? computeProductTotalStock(updatedVariants)
                      : (form.quantity > 0 ? form.quantity : 1);
                    setForm({ ...form, variants: updatedVariants, quantity: total });
                  }}
                />
              </div>

              {/* Section: Harga Khusus Partai (Wholesale / Grosir) */}
              <div className={styles.formCard}>
                <div className={styles.formCardHeader}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                    <div>
                      <h4 className={styles.formCardTitle}>Harga Khusus Partai (Grosir)</h4>
                      <p className={styles.formCardDesc}>
                        Atur harga diskon bertingkat untuk pembelian partai (misal: 10, 30, 50 ekor).
                      </p>
                    </div>
                    <label className={styles.switchOption} style={{ margin: 0, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        className={styles.switchInput}
                        checked={Boolean(form.isWholesale)}
                        onChange={(e) => setForm({ ...form, isWholesale: e.target.checked })}
                      />
                      <span style={{ fontWeight: 600 }}>Aktif</span>
                    </label>
                  </div>
                </div>

                {Boolean(form.isWholesale) && (
                  <div className={styles.wholesaleContainer}>
                    {!hasVariants ? (
                      /* KONDISI 1: PRODUK TUNGGAL (TANPA VARIAN) */
                      <>
                        <div className={styles.wholesaleHeaderRow}>
                          <span>Level</span>
                          <span>Min. Pesanan (Ekor)</span>
                          <span>Potongan per Ekor (Rp)</span>
                          <span>Harga Jual Partai (Hasil)</span>
                          <span style={{ textAlign: 'center' }}>Aksi</span>
                        </div>

                        {(form.wholesaleTiers || []).map((tier, idx) => {
                          const basePrice = parseFloat(form.price) || 0;
                          const discountVal = parseFloat(tier.discount) || 0;
                          const finalPrice = Math.max(0, basePrice - discountVal);
                          const pct = basePrice > 0 && discountVal > 0 ? Math.round((discountVal / basePrice) * 100) : 0;

                          return (
                            <div key={idx} className={styles.wholesaleTierRow}>
                              <span className={styles.tierLevelBadge}>Level {idx + 1}</span>
                              <div className={styles.tierInputWrapper}>
                                <input
                                  type="number"
                                  min="2"
                                  placeholder={idx === 0 ? '10' : idx === 1 ? '30' : '50'}
                                  className={styles.fieldInput}
                                  value={tier.minQty}
                                  onChange={(e) => {
                                    const updated = [...(form.wholesaleTiers || [])];
                                    updated[idx] = { ...updated[idx], minQty: e.target.value === '' ? '' : parseInt(e.target.value, 10) || '' };
                                    setForm({ ...form, wholesaleTiers: updated });
                                  }}
                                  required={Boolean(form.isWholesale)}
                                />
                                <span className={styles.inputAffix}>ekor</span>
                              </div>
                              <div className={styles.tierInputWrapper}>
                                <span className={styles.inputPrefix}>Rp</span>
                                <input
                                  type="number"
                                  min="0"
                                  placeholder="Contoh: 10.000"
                                  className={styles.fieldInput}
                                  value={tier.discount ?? ''}
                                  onChange={(e) => {
                                    const updated = [...(form.wholesaleTiers || [])];
                                    const disc = e.target.value === '' ? '' : parseFloat(e.target.value) || 0;
                                    updated[idx] = { ...updated[idx], discount: disc };
                                    setForm({ ...form, wholesaleTiers: updated });
                                  }}
                                  required={Boolean(form.isWholesale)}
                                />
                              </div>
                              <div className={styles.tierSavingsDisplay}>
                                {discountVal > 0 && discountVal < basePrice ? (
                                  <div>
                                    <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-main)' }}>
                                      Rp {finalPrice.toLocaleString('id-ID')} / ekor
                                    </div>
                                    <span className={styles.savingsBadge} style={{ marginTop: '2px', display: 'inline-block' }}>
                                      Hemat Rp {discountVal.toLocaleString('id-ID')} ({pct}%)
                                    </span>
                                  </div>
                                ) : discountVal >= basePrice && basePrice > 0 ? (
                                  <span style={{ color: '#ef4444', fontSize: '0.78rem', fontWeight: 600 }}>
                                    Potongan melebihi harga normal!
                                  </span>
                                ) : (
                                  <span className={styles.savingsNone}>
                                    Tetap Rp {basePrice.toLocaleString('id-ID')}
                                  </span>
                                )}
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'center' }}>
                                <button
                                  type="button"
                                  className={styles.variantDeleteBtn}
                                  disabled={(form.wholesaleTiers || []).length <= 1}
                                  onClick={() => {
                                    const updated = (form.wholesaleTiers || []).filter((_, i) => i !== idx);
                                    setForm({ ...form, wholesaleTiers: updated });
                                  }}
                                  title="Hapus level partai ini"
                                  aria-label="Hapus level"
                                >
                                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                                  </svg>
                                </button>
                              </div>
                            </div>
                          );
                        })}

                        <div style={{ display: 'flex', justifyContent: 'flex-start', marginTop: '0.65rem' }}>
                          <button
                            type="button"
                            className={`${styles.outlineBtn} ${styles.variantAddBtn}`}
                            onClick={() => {
                              const current = form.wholesaleTiers || [];
                              const lastTier = current[current.length - 1];
                              const nextMin = lastTier && lastTier.minQty ? (parseInt(lastTier.minQty, 10) || 0) + 20 : 10;
                              setForm({
                                ...form,
                                wholesaleTiers: [...current, { minQty: nextMin, price: '', discount: '', variantDiscounts: {} }],
                              });
                            }}
                          >
                            + Tambah Level Partai
                          </button>
                        </div>
                      </>
                    ) : (
                      /* KONDISI 2: PRODUK BERVARIAN (MATRIKS VARIAN TERPADU) */
                      <>
                        {/* 1. Bar Pengaturan Ambang Kuantitas Level */}
                        <div className={styles.levelConfigBar}>
                          <div className={styles.levelConfigHeader}>
                            <label className={styles.levelConfigTitle}>Ambang Level Pembelian Partai</label>
                            <span className={styles.levelConfigDesc}>
                              Tentukan batas minimal jumlah pesanan (ekor) untuk setiap level diskon partai:
                            </span>
                          </div>
                          <div className={styles.levelChipsContainer}>
                            {(form.wholesaleTiers || []).map((tier, idx) => (
                              <div key={idx} className={styles.levelChip}>
                                <span className={styles.tierLevelBadge}>Level {idx + 1}</span>
                                <div className={styles.levelChipInputWrap}>
                                  <span className={styles.levelChipLabel}>Min</span>
                                  <input
                                    type="number"
                                    min="2"
                                    placeholder={idx === 0 ? '10' : idx === 1 ? '30' : '50'}
                                    className={styles.levelChipInput}
                                    value={tier.minQty}
                                    onChange={(e) => {
                                      const updated = [...(form.wholesaleTiers || [])];
                                      updated[idx] = { ...updated[idx], minQty: e.target.value === '' ? '' : parseInt(e.target.value, 10) || '' };
                                      setForm({ ...form, wholesaleTiers: updated });
                                    }}
                                    required={Boolean(form.isWholesale)}
                                  />
                                  <span className={styles.levelChipAffix}>ekor</span>
                                </div>
                                {(form.wholesaleTiers || []).length > 1 && (
                                  <button
                                    type="button"
                                    className={styles.levelChipDeleteBtn}
                                    onClick={() => {
                                      const updated = (form.wholesaleTiers || []).filter((_, i) => i !== idx);
                                      setForm({ ...form, wholesaleTiers: updated });
                                    }}
                                    title={`Hapus Level ${idx + 1}`}
                                    aria-label={`Hapus Level ${idx + 1}`}
                                  >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                                    </svg>
                                  </button>
                                )}
                              </div>
                            ))}

                            <button
                              type="button"
                              className={`${styles.outlineBtn} ${styles.addLevelChipBtn}`}
                              onClick={() => {
                                const current = form.wholesaleTiers || [];
                                const lastTier = current[current.length - 1];
                                const nextMin = lastTier && lastTier.minQty ? (parseInt(lastTier.minQty, 10) || 0) + 20 : 10;
                                setForm({
                                  ...form,
                                  wholesaleTiers: [...current, { minQty: nextMin, price: '', discount: '', variantDiscounts: {} }],
                                });
                              }}
                            >
                              + Tambah Level
                            </button>
                          </div>
                        </div>

                        {/* 2. Matriks Potongan Harga Partai Langsung Per Varian */}
                        <div className={styles.variantSimulationBox}>
                          <div className={styles.variantSimulationHeader}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                              <div>
                                <span className={styles.variantSimulationTitle}>
                                  Tabel Potongan Harga Partai Per Varian
                                </span>
                                <span className={styles.variantSimulationSubtitle}>
                                  Masukkan <strong>nominal potongan (Rp)</strong> untuk masing-masing varian. Harga jual akhir otomatis terhitung di bawahnya:
                                </span>
                              </div>
                              <div className={styles.quickDiscountWrap}>
                                <span className={styles.quickDiscountLabel}>Bantuan Cepat:</span>
                                <button
                                  type="button"
                                  className={styles.quickDiscountBtn}
                                  onClick={() => {
                                    const updatedTiers = (form.wholesaleTiers || []).map((t, idx) => {
                                      const pct = Math.min(60, 10 + idx * 10);
                                      const vd = { ...(t.variantDiscounts || {}) };
                                      form.variants.forEach((v) => {
                                        const base = v.price ? parseFloat(v.price) : (parseFloat(form.price) || 0);
                                        if (base > 0) {
                                          vd[v.size] = Math.round(base * (pct / 100));
                                        }
                                      });
                                      return { ...t, variantDiscounts: vd };
                                    });
                                    setForm({ ...form, wholesaleTiers: updatedTiers });
                                    toast.success('Potongan bertingkat (10%, 20%, 30%...) berhasil diterapkan ke seluruh varian.');
                                  }}
                                  title="Terapkan potongan bertingkat otomatis: Level 1 (-10%), Level 2 (-20%), Level 3 (-30%)..."
                                >
                                  Potongan Bertingkat (10%, 20%, 30%...)
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className={styles.variantSimulationTableWrapper}>
                            <table className={styles.variantSimulationTable}>
                              <thead>
                                <tr>
                                  <th>Nama Varian</th>
                                  <th>Harga Eceran</th>
                                  {(form.wholesaleTiers || []).map((t, idx) => (
                                    <th key={idx}>
                                      Level {idx + 1}
                                      <div style={{ fontSize: '0.7rem', fontWeight: 'normal', color: 'var(--text-muted)' }}>
                                        (Min {t.minQty || '—'} ekor)
                                      </div>
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {form.variants.map((v, vIdx) => {
                                  const vBasePrice = v.price ? parseFloat(v.price) : (parseFloat(form.price) || 0);
                                  const vName = v.size || `Varian #${vIdx + 1}`;

                                  return (
                                    <tr key={vIdx}>
                                      <td style={{ fontWeight: 600 }}>{vName}</td>
                                      <td style={{ whiteSpace: 'nowrap' }}>Rp {vBasePrice.toLocaleString('id-ID')}</td>
                                      {(form.wholesaleTiers || []).map((t, tIdx) => {
                                        const currentDisc = t.variantDiscounts?.[vName] ?? '';
                                        const discVal = parseFloat(currentDisc);
                                        const hasDisc = Number.isFinite(discVal) && discVal > 0;
                                        const finalPrice = Math.max(0, vBasePrice - (hasDisc ? discVal : 0));
                                        const pct = hasDisc && vBasePrice > 0 ? Math.round((discVal / vBasePrice) * 100) : 0;

                                        return (
                                          <td key={tIdx}>
                                            <div className={styles.matrixInputWrap}>
                                              <span className={styles.matrixPrefix}>Rp</span>
                                              <input
                                                type="number"
                                                min="0"
                                                placeholder="Potongan Rp"
                                                value={currentDisc}
                                                onChange={(e) => {
                                                  const val = e.target.value === '' ? undefined : parseFloat(e.target.value);
                                                  const updated = [...(form.wholesaleTiers || [])];
                                                  const currentVd = { ...(updated[tIdx].variantDiscounts || {}) };
                                                  if (val === undefined || Number.isNaN(val)) {
                                                    delete currentVd[vName];
                                                  } else {
                                                    currentVd[vName] = val;
                                                  }
                                                  updated[tIdx] = {
                                                    ...updated[tIdx],
                                                    variantDiscounts: currentVd,
                                                  };
                                                  setForm({ ...form, wholesaleTiers: updated });
                                                }}
                                                className={styles.matrixInput}
                                              />
                                            </div>
                                            <div style={{ marginTop: '4px' }}>
                                              {hasDisc && discVal < vBasePrice ? (
                                                <div>
                                                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-main)' }}>
                                                    Rp {finalPrice.toLocaleString('id-ID')}
                                                  </div>
                                                  <span className={styles.savingsBadge} style={{ fontSize: '0.68rem', padding: '0.15rem 0.4rem', marginTop: '2px', display: 'inline-block' }}>
                                                    Hemat Rp {discVal.toLocaleString('id-ID')} ({pct}%)
                                                  </span>
                                                </div>
                                              ) : hasDisc && discVal >= vBasePrice ? (
                                                <span style={{ fontSize: '0.7rem', color: '#ef4444', fontWeight: 600, display: 'inline-block' }}>
                                                  Potongan melebihi harga!
                                                </span>
                                              ) : (
                                                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                                  Tetap Rp {vBasePrice.toLocaleString('id-ID')}
                                                </span>
                                              )}
                                            </div>
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </>
                    )}

                    <p className={styles.fieldOptional} style={{ marginTop: '0.75rem', fontSize: '0.78rem' }}>
                      * Customer yang memesan dalam rentang tier (misal 15 ekor) otomatis mendapatkan potongan tier Level 1 (10 ekor). Melebihi Level 2 otomatis mendapatkan potongan Level 2, dan seterusnya.
                    </p>
                  </div>
                )}
              </div>

              {/* Section 4: Pengaturan Tambahan & Status Drop */}
              <div className={styles.formCard}>
                <div className={styles.formCardHeader}>
                  <h4 className={styles.formCardTitle}>Pengaturan Tambahan</h4>
                  <p className={styles.formCardDesc}>Pengaturan promosi, kode drop Telegram, dan tampilan produk.</p>
                </div>

                <div className={styles.formGridTwo}>
                  <div className={styles.formField}>
                    <label className={styles.fieldLabel}>
                      Kode / Nomor Drop
                      <span className={styles.fieldOptional}>(Contoh: #01)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Contoh: #01"
                      className={styles.fieldInput}
                      value={form.dropNumber || ''}
                      onChange={(e) => setForm({ ...form, dropNumber: e.target.value })}
                    />
                  </div>

                  <div className={styles.formField}>
                    <label className={styles.fieldLabel}>
                      Terjual (Display Counter)
                      <span className={styles.fieldOptional}>(Tampilan etalase saja)</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      className={styles.fieldInput}
                      value={form.soldCount ?? 0}
                      onChange={(e) => setForm({ ...form, soldCount: Math.max(0, parseInt(e.target.value) || 0) })}
                    />
                  </div>
                </div>

                <div className={styles.switchGroup}>
                  <label className={styles.switchOption}>
                    <input
                      type="checkbox"
                      className={styles.switchInput}
                      checked={form.isPremium}
                      onChange={(e) => setForm({ ...form, isPremium: e.target.checked })}
                    />
                    <span>Koleksi Premium (Tagline Premium Khusus)</span>
                  </label>

                  <label className={styles.switchOption}>
                    <input
                      type="checkbox"
                      className={styles.switchInput}
                      checked={form.isDailyDrop}
                      onChange={(e) => setForm({ ...form, isDailyDrop: e.target.checked })}
                    />
                    <span>Aktifkan Daily Drop 24 Jam</span>
                  </label>
                </div>
              </div>

              {/* Modal Footer */}
              <div className={styles.productModalFooter}>
                <button
                  type="button"
                  onClick={() => { setIsAddOpen(false); setIsEditOpen(false); }}
                  className={styles.outlineBtn}
                >
                  Batal
                </button>
                <button type="submit" className={styles.primaryBtn}>
                  {isAddOpen ? 'Tambah Produk' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AdminConfirmModal state={confirm.state} onClose={confirm.close} />
      <BulkProductModal
        isOpen={isBulkOpen}
        onClose={() => setIsBulkOpen(false)}
        onComplete={() => fetchProducts()}
      />
      <ImagePreviewModal
        preview={imagePreview}
        onClose={() => setImagePreview(null)}
      />
    </div>
  );
}

export default function AdminProductsPage() {
  return (
    <Suspense fallback={null}>
      <AdminProductsInner />
    </Suspense>
  );
}
