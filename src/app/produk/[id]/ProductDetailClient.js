'use client';
import { useState, useRef, useMemo, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { useProducts } from '@/context/ProductContext';
import { useCart } from '@/context/CartContext';
import { useChat } from '@/context/ChatContext';
import { useAuth } from '@/context/AuthContext';
import { useVip } from '@/context/VipContext';
import { useToast } from '@/context/ToastContext';
import ProductCard from '@/components/ProductCard';
import { getSimilarProducts } from '@/lib/recommendation';
import { parseYouTubeId } from '@/lib/productImages';
import { normalizeWholesaleTiers, getApplicableWholesaleTier, getEffectiveUnitPrice } from '@/lib/wholesale';
import { getVariantUnitCount, resolveVariantsWithComputedBundles } from '@/lib/variants';
import { waLink } from '@/lib/constants';
import styles from './productDetail.module.css';

// Normalisasi galeri media (foto dan video) yang aman dan berurutan sesuai setting admin.
function buildProductMediaGallery(product, variants = []) {
    if (!product) return [];
    let raw = [];
    if (Array.isArray(product.images)) {
        raw = product.images;
    } else if (typeof product.images === 'string') {
        try {
            const parsed = JSON.parse(product.images);
            if (Array.isArray(parsed)) raw = parsed;
        } catch { /* ignore */ }
    }

    const items = [];
    const seen = new Set();

    const addItem = (type, url) => {
        if (!url || typeof url !== 'string') return;
        const trimmed = url.trim();
        const key = `${type}:${trimmed}`;
        if (seen.has(key)) return;
        seen.add(key);

        if (type === 'video') {
            const ytId = parseYouTubeId(trimmed);
            items.push({
                type: 'video',
                url: trimmed,
                ytId,
                thumbnail: ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null,
            });
        } else {
            items.push({
                type: 'image',
                url: trimmed,
                thumbnail: trimmed,
            });
        }
    };

    // 1. Masukkan media sesuai urutan yang di-set admin (Product.images)
    for (const item of raw) {
        if (typeof item === 'string') {
            const s = item.trim();
            if (s.startsWith('/')) {
                addItem('image', s);
            } else if (parseYouTubeId(s) || /\.(mp4|webm|mov)($|\?)/i.test(s)) {
                addItem('video', s);
            }
        } else if (item && typeof item === 'object') {
            const u = typeof item.url === 'string' ? item.url : '';
            if (item.type === 'video' || parseYouTubeId(u)) {
                addItem('video', u);
            } else if (u) {
                addItem('image', u);
            }
        }
    }

    // 2. Jika ada videoUrl terpisah di DB tapi belum ada di gallery, tambahkan
    if (product.videoUrl) {
        const trimmedVid = product.videoUrl.trim();
        const hasVid = items.some((m) => m.type === 'video' && m.url === trimmedVid);
        if (!hasVid) {
            addItem('video', trimmedVid);
        }
    }

    // 3. Fallback foto utama jika belum ada foto
    const hasImage = items.some((m) => m.type === 'image');
    if (!hasImage && product.image) {
        addItem('image', product.image);
    }

    // 4. Tambahkan foto varian jika ada varian dengan foto tersendiri
    if (Array.isArray(variants)) {
        variants.forEach((v) => {
            if (v.imageUrl) {
                addItem('image', v.imageUrl);
            }
        });
    }

    return items;
}

export default function ProductDetailClient() {
    const { id } = useParams();
    const router = useRouter();
    const { addToCart, buyNow } = useCart();
    const { openChat } = useChat();
    const { currentUser } = useAuth();
    const { toast } = useToast();
    const { products, isLoading: isCatalogLoading } = useProducts();
    const [selectedSize, setSelectedSize] = useState('');
    const [sizeError, setSizeError] = useState('');
    const [activeIndex, setActiveIndex] = useState(0);
    const [prevProductId, setPrevProductId] = useState(null);
    const [isZoomOpen, setIsZoomOpen] = useState(false);
    const touchStartX = useRef(null);
    const thumbRefs = useRef([]);

    // Direct fetch fallback: jika data produk belum ada di cache context
    // (misal user datang dari link langsung / refresh), fetch langsung per ID
    // agar halaman tampil instan tanpa menunggu seluruh katalog toko terunduh.
    const [directProduct, setDirectProduct] = useState(null);
    const [directLoading, setDirectLoading] = useState(false);

    const contextProduct = useMemo(() => products.find((p) => p.id === id) || null, [products, id]);
    const product = contextProduct || directProduct;
    const { setIsVip } = useVip();

    useEffect(() => {
        setDirectProduct(null);
    }, [id]);

    useEffect(() => {
        if (!id) return;
        if (contextProduct) return;

        let cancelled = false;
        setDirectLoading(true);

        fetch(`/api/products/${id}`)
            .then((res) => {
                if (res.ok) return res.json();
                return null;
            })
            .then((data) => {
                if (!cancelled && data) {
                    setDirectProduct(data);
                }
            })
            .catch(() => {})
            .finally(() => {
                if (!cancelled) setDirectLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [id, contextProduct]);

    // Sinkronkan status VIP ke shell global (Header, Body, Footer, Atmosphere)
    useEffect(() => {
        const isVipMode = Boolean(product?.isPremium);
        setIsVip(isVipMode);
        return () => {
            setIsVip(false);
        };
    }, [product?.isPremium, setIsVip]);

    // Algoritma Content-Based Recommendation: hitung produk dengan
    // karakteristik (form, corak warna, gender, harga, grade) paling serupa
    const similarProducts = useMemo(() => {
        if (!product || !products || products.length === 0) return [];
        return getSimilarProducts(product, products, 4);
    }, [product, products]);

    // Selalu scroll ke posisi paling atas saat halaman atau ID produk berubah
    useEffect(() => {
        if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        }
    }, [id]);

    // Tutup zoom dan kunci body scroll saat lightbox aktif
    useEffect(() => {
        if (!isZoomOpen) return;
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') setIsZoomOpen(false);
        };
        window.addEventListener('keydown', handleKeyDown);
        document.body.style.overflow = 'hidden';
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = '';
        };
    }, [isZoomOpen]);

    // Reset selected size + error whenever we're viewing a different product
    const variants = useMemo(() => {
        if (!product) return [];
        const rawList = Array.isArray(product.variants) && product.variants.length > 0
            ? product.variants
            : (Array.isArray(product.sizes) && product.sizes.length > 0
                ? product.sizes.map((s) => ({ size: s.size, stock: s.quantity, price: null, imageUrl: null, unitCount: 1 }))
                : []);
        return resolveVariantsWithComputedBundles(rawList);
    }, [product]);

    const activeVariant = useMemo(() => {
        return variants.find((v) => v.size === selectedSize) || null;
    }, [variants, selectedSize]);

    const currentPrice = useMemo(() => {
        if (activeVariant && activeVariant.price !== null && activeVariant.price !== undefined) {
            return activeVariant.price;
        }
        return product?.price || 0;
    }, [activeVariant, product]);

    const [quantity, setQuantity] = useState(1);
    const [showTypeHint, setShowTypeHint] = useState(false);
    const typeHintTimerRef = useRef(null);

    const triggerTypeHint = () => {
        setShowTypeHint(true);
        if (typeHintTimerRef.current) clearTimeout(typeHintTimerRef.current);
        typeHintTimerRef.current = setTimeout(() => {
            setShowTypeHint(false);
        }, 2200);
    };

    useEffect(() => {
        return () => {
            if (typeHintTimerRef.current) clearTimeout(typeHintTimerRef.current);
        };
    }, []);

    if (product && product.id !== prevProductId) {
        setPrevProductId(product.id);
        setSelectedSize('');
        setSizeError('');
        setActiveIndex(0);
        setIsZoomOpen(false);
        setQuantity(1);
    }

    const maxStock = useMemo(() => {
        if (activeVariant) return Math.max(1, activeVariant.stock ?? activeVariant.quantity ?? 1);
        if (variants.length > 0) return 1;
        return Math.max(1, product?.quantity ?? 1);
    }, [activeVariant, variants, product]);

    const isWholesale = Boolean(product?.isWholesale);
    const wholesaleTiers = useMemo(() => {
        return isWholesale ? normalizeWholesaleTiers(product?.wholesaleTiers) : [];
    }, [isWholesale, product?.wholesaleTiers]);

    const activeUnitCount = getVariantUnitCount(activeVariant);
    const effectiveFishQty = quantity * activeUnitCount;

    const activeTierMatch = useMemo(() => {
        if (!isWholesale || wholesaleTiers.length === 0) return null;
        return getApplicableWholesaleTier(product, effectiveFishQty, activeVariant);
    }, [isWholesale, wholesaleTiers, product, effectiveFishQty, activeVariant]);

    const effectiveUnitPrice = useMemo(() => {
        return getEffectiveUnitPrice(product, activeVariant, effectiveFishQty);
    }, [product, activeVariant, effectiveFishQty]);

    const totalPrice = useMemo(() => {
        return effectiveUnitPrice * quantity;
    }, [effectiveUnitPrice, quantity]);

    const totalBasePrice = useMemo(() => {
        return currentPrice * quantity;
    }, [currentPrice, quantity]);

    const hasDiscount = totalBasePrice > totalPrice;
    const discountPercent = hasDiscount
        ? Math.round(((totalBasePrice - totalPrice) / totalBasePrice) * 100)
        : (activeTierMatch?.percentDiscount || 0);

    const formattedAccumulatedBase = useMemo(() => {
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0,
        }).format(totalBasePrice);
    }, [totalBasePrice]);

    const formattedAccumulatedTotal = useMemo(() => {
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0,
        }).format(totalPrice);
    }, [totalPrice]);

    const gallery = useMemo(() => {
        return buildProductMediaGallery(product, variants);
    }, [product, variants]);

    const idx = gallery.length > 0 ? Math.min(activeIndex, gallery.length - 1) : 0;

    // Auto-scroll thumbnail aktif ke tengah viewport strip agar selalu terlihat
    useEffect(() => {
        if (thumbRefs.current[idx]) {
            thumbRefs.current[idx].scrollIntoView({
                behavior: 'smooth',
                block: 'nearest',
                inline: 'center',
            });
        }
    }, [idx]);

    const isLoading = (!product && isCatalogLoading && !directProduct) || (!product && directLoading);

    if (isLoading) {
        return (
            <div className={`pageContainer ${styles.stateWrap}`}>
                <h2 className={styles.stateTitle}>Memuat Detail Ikan...</h2>
            </div>
        );
    }

    if (!product) {
        return (
            <div className={`pageContainer ${styles.stateWrap}`}>
                <h2 className={styles.notFoundTitle}>Koleksi Tidak Ditemukan</h2>
                <Link href="/produk" className="btn btn-primary">Kembali ke Galeri</Link>
            </div>
        );
    }

    const formattedPrice = new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
    }).format(effectiveUnitPrice);

    const formattedTotalPrice = new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
    }).format(totalPrice);

    const formattedBasePrice = new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
    }).format(currentPrice);

    const hasSizes = variants.length > 0;
    const requiresSizePick = hasSizes && !selectedSize;

    const handleAcquire = () => {
        if (requiresSizePick) {
            setSizeError('Pilih varian terlebih dahulu');
            if (toast?.warning) {
                toast.warning('Silakan pilih varian terlebih dahulu.');
            }
            if (typeof document !== 'undefined') {
                const el = document.getElementById('variant-picker-section');
                if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
            }
            return;
        }
        setSizeError('');
        const fallbackImg = gallery.find((m) => m.type === 'image')?.url || product.image;
        const itemImage = activeVariant?.imageUrl || fallbackImg;
        buyNow({
            ...product,
            productPrice: product.price,
            basePrice: currentPrice,
            price: effectiveUnitPrice,
            image: itemImage,
            selectedSize,
            variantId: activeVariant?.id,
            unitCount: activeUnitCount,
            isWholesale,
            wholesaleTiers: product.wholesaleTiers,
        }, quantity);
        router.push('/checkout');
    };

    const handleAddToCart = () => {
        if (requiresSizePick) {
            setSizeError('Pilih varian terlebih dahulu');
            if (toast?.warning) {
                toast.warning('Silakan pilih varian terlebih dahulu.');
            }
            if (typeof document !== 'undefined') {
                const el = document.getElementById('variant-picker-section');
                if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
            }
            return;
        }
        setSizeError('');
        const fallbackImg = gallery.find((m) => m.type === 'image')?.url || product.image;
        const itemImage = activeVariant?.imageUrl || fallbackImg;
        addToCart({
            ...product,
            productPrice: product.price,
            basePrice: currentPrice,
            price: effectiveUnitPrice,
            image: itemImage,
            selectedSize,
            variantId: activeVariant?.id,
            unitCount: activeUnitCount,
            isWholesale,
            wholesaleTiers: product.wholesaleTiers,
        }, quantity);
    };

    const handleAskSeller = () => {
        if (!product) return;
        if (!currentUser) {
            const currentUrl = typeof window !== 'undefined' ? window.location.href : '';
            const sizeInfo = selectedSize ? ` (Ukuran: ${selectedSize})` : '';
            const text = `Halo SUMDE BETTA, saya ingin bertanya tentang ${product.name}${sizeInfo}.\n${currentUrl}`;
            window.open(waLink({ text }), '_blank', 'noopener,noreferrer');
            return;
        }
        openChat({
            attachedType: 'PRODUCT',
            attachedId: product.id,
            pos: 'PRODUCT',
            attachedMeta: {
                name: product.name,
                price: currentPrice,
                image: product.image,
                selectedSize: selectedSize || null,
            },
        });
    };

    const canBuy = !product.isSold && product.quantity > 0;
    const activeMedia = gallery[idx] || (gallery[0] || { type: 'image', url: product.image });
    const hasMultiple = gallery.length > 1;
    const isVideoSlide = activeMedia?.type === 'video';

    const goTo = (dir) => {
        const n = gallery.length;
        if (n <= 1) return;
        setActiveIndex((prev) => (Math.min(prev, n - 1) + dir + n) % n);
    };
    const onTouchStart = (e) => { touchStartX.current = e.touches[0]?.clientX ?? null; };
    const onTouchEnd = (e) => {
        if (touchStartX.current == null) return;
        const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
        if (Math.abs(dx) > 40) goTo(dx < 0 ? 1 : -1);
        touchStartX.current = null;
    };

    return (
        <div className={`${styles.page} ${product.isPremium ? styles.pageVip : ''}`}>
            <section className={`${styles.section} ${product.isPremium ? styles.sectionVip : ''}`}>
                <div className="container">

                    {/* Curatorial Continuity Breadcrumb */}
                    {product.isPremium ? (
                        <div className={styles.vipBreadcrumbBar}>
                            <Link href="/produk?tab=premium" className={styles.vipBackBtn}>
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <polyline points="15 18 9 12 15 6" />
                                </svg>
                                <span>Kembali ke Gallery VIP</span>
                            </Link>
                        </div>
                    ) : (
                        <div className={styles.standardBreadcrumbBar}>
                            <Link href="/produk" className={styles.standardBackBtn}>
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <polyline points="15 18 9 12 15 6" />
                                </svg>
                                <span>Katalog Produk</span>
                            </Link>
                            <span className={styles.standardBreadcrumbDivider} aria-hidden="true">/</span>
                            <span className={styles.standardBreadcrumbCurrent}>{product.name}</span>
                        </div>
                    )}

                    <div className={styles.grid}>

                        {/* Media gallery — geser sesuai urutan yang di-set admin (foto + video) */}
                        <div className={styles.galleryColumn}>
                            <div
                                className={`${styles.imageFrame} ${product.isPremium ? styles.imageFrameVip : ''} ${isVideoSlide ? styles.imageFrameVideo : ''}`}
                                onTouchStart={onTouchStart}
                                onTouchEnd={onTouchEnd}
                                onClick={() => {
                                    if (!isVideoSlide) {
                                        setIsZoomOpen(true);
                                    }
                                }}
                            >
                                {isVideoSlide ? (
                                    <div className={styles.videoEmbedWrapper}>
                                        {activeMedia.ytId ? (
                                            <iframe
                                                src={`https://www.youtube-nocookie.com/embed/${activeMedia.ytId}?autoplay=0&rel=0&modestbranding=1`}
                                                title={`Video ${product.name}`}
                                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                                allowFullScreen
                                                className={styles.videoEmbed}
                                            />
                                        ) : (
                                            <video
                                                src={activeMedia.url}
                                                controls
                                                playsInline
                                                preload="metadata"
                                                className={styles.videoEmbed}
                                            />
                                        )}
                                    </div>
                                ) : (
                                    <Image
                                        src={activeMedia?.url || product.image}
                                        alt={`${product.name}${hasMultiple ? ` — media ${idx + 1} dari ${gallery.length}` : ''}`}
                                        fill
                                        sizes="(max-width: 900px) 100vw, 50vw"
                                        className={styles.image}
                                        priority={idx === 0}
                                    />
                                )}

                                {activeMedia?.type !== 'video' && (
                                    <button
                                        type="button"
                                        className={styles.zoomBtn}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setIsZoomOpen(true);
                                        }}
                                        aria-label="Perbesar foto"
                                        title="Lihat ukuran penuh"
                                    >
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <circle cx="11" cy="11" r="8"/>
                                            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
                                            <line x1="11" y1="8" x2="11" y2="14"/>
                                            <line x1="8" y1="11" x2="14" y2="11"/>
                                        </svg>
                                    </button>
                                )}

                                {product.isSold && (
                                    <div className={styles.soldOverlay}>
                                        <span className={styles.soldBadge}>Arsip</span>
                                    </div>
                                )}

                                {hasMultiple && (
                                    <>
                                        <button
                                            type="button"
                                            className={`${styles.galleryNav} ${styles.galleryPrev}`}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                goTo(-1);
                                            }}
                                            aria-label="Media sebelumnya"
                                        >
                                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
                                        </button>
                                        <button
                                            type="button"
                                            className={`${styles.galleryNav} ${styles.galleryNext}`}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                goTo(1);
                                            }}
                                            aria-label="Media berikutnya"
                                        >
                                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                                        </button>
                                        <div className={styles.galleryDots} onClick={(e) => e.stopPropagation()}>
                                            {gallery.map((_, i) => (
                                                <span
                                                    key={i}
                                                    className={`${styles.galleryDot} ${i === idx ? styles.galleryDotActive : ''}`}
                                                />
                                            ))}
                                        </div>
                                    </>
                                )}
                            </div>

                            {hasMultiple && (
                                <div className={`${styles.thumbStrip} ${product.isPremium ? styles.thumbStripVip : ''}`}>
                                    {gallery.map((media, i) => (
                                        <button
                                            key={`${media.url}-${i}`}
                                            ref={(el) => { thumbRefs.current[i] = el; }}
                                            type="button"
                                            className={`${styles.thumb} ${product.isPremium ? styles.thumbVip : ''} ${i === idx ? (product.isPremium ? styles.thumbActiveVip : styles.thumbActive) : ''}`}
                                            onClick={() => setActiveIndex(i)}
                                            aria-label={`Lihat ${media.type === 'video' ? 'video' : 'foto'} ${i + 1}`}
                                        >
                                            {media.type === 'video' ? (
                                                <div className={styles.videoThumbWrap}>
                                                    {media.thumbnail ? (
                                                        <Image
                                                            src={media.thumbnail}
                                                            alt={`Video ${product.name}`}
                                                            fill
                                                            sizes="80px"
                                                            className={styles.thumbImg}
                                                        />
                                                    ) : (
                                                        <div className={styles.videoThumbPlaceholder} />
                                                    )}
                                                    <span className={styles.playBadge} aria-hidden="true">
                                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                                                            <polygon points="5 3 19 12 5 21 5 3" />
                                                        </svg>
                                                    </span>
                                                </div>
                                            ) : (
                                                <Image
                                                    src={media.url}
                                                    alt={`${product.name} ${i + 1}`}
                                                    fill
                                                    sizes="80px"
                                                    className={styles.thumbImg}
                                                />
                                            )}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Info — punya class `infoColumn` supaya mobile bisa jadi flex + reorder */}
                        <div className={styles.infoColumn}>
                            {product.isPremium ? (
                                <div className={styles.eyebrowVip}>
                                    <span className={styles.eyebrowVipSparkle}>✦</span>
                                    <span>GALLERY VIP MASTERWORK • 1 OF 1</span>
                                    <span className={styles.eyebrowVipDivider}>•</span>
                                    <span className={styles.eyebrowVipDept}>{product.category}</span>
                                </div>
                            ) : (
                                <span className={styles.eyebrow}>
                                    Edisi #{product.id.slice(0, 8).toUpperCase()} — {product.category}
                                </span>
                            )}
                            <h1 className={`${styles.title} ${product.isPremium ? styles.titleVip : ''}`}>{product.name}</h1>


                            <div className={styles.priceRow}>
                                <div className={`${styles.priceBlock} ${product.isPremium ? styles.priceBlockVip : ''}`}>
                                    {hasDiscount ? (
                                        <>
                                            <del className={styles.originalPrice}>
                                                {formattedAccumulatedBase}
                                            </del>
                                            <span className={styles.priceAmount}>
                                                {formattedAccumulatedTotal}
                                            </span>
                                            <span className={styles.discountBadge}>
                                                -{discountPercent}%
                                            </span>
                                        </>
                                    ) : (
                                        <span className={styles.priceAmount}>
                                            {formattedAccumulatedTotal}
                                        </span>
                                    )}
                                </div>
                                {Number(product.soldCount) > 0 && (
                                    <div className={styles.soldBadgeTag}>
                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                                            <line x1="3" y1="6" x2="21" y2="6" />
                                            <path d="M16 10a4 4 0 0 1-8 0" />
                                        </svg>
                                        <span>{product.soldCount} Terjual</span>
                                    </div>
                                )}
                            </div>

                            {/* 1. SELEKSI VARIAN — Langsung di bawah harga (Standar Shopee) */}
                            {hasSizes && (
                                <div
                                    id="variant-picker-section"
                                    className={`${styles.sizeSection} ${sizeError ? styles.sizeSectionInvalid : ''}`}
                                >
                                    <div className={styles.sizeHeaderRow}>
                                        <h3 className={styles.sizeHeader}>
                                            <span>Pilih Varian</span>
                                            {selectedSize ? (
                                                <span className={styles.sizeHeaderChosen}>: {selectedSize}</span>
                                            ) : (
                                                <span className={styles.sizeHeaderPrompt}>(Wajib dipilih)</span>
                                            )}
                                        </h3>
                                        {sizeError ? (
                                            <span className={styles.sizeInlineError} role="alert">
                                                {sizeError}
                                            </span>
                                        ) : activeVariant ? (
                                            <span className={styles.sizeStockIndicator}>
                                                Stok: {maxStock}{activeUnitCount > 1 ? ` (${activeUnitCount} ekor/unit)` : ' ekor'}
                                            </span>
                                        ) : null}
                                    </div>
                                    <div className={styles.sizeList}>
                                        {variants.map((v) => {
                                            const stock = v.stock ?? v.quantity ?? 0;
                                            const unitCount = getVariantUnitCount(v);
                                            const isOutOfStock = stock <= 0;
                                            const isSelected = selectedSize === v.size;
                                            const cls = [
                                                styles.sizeBtn,
                                                isSelected && styles.sizeBtnSelected,
                                                isOutOfStock && styles.sizeBtnOut,
                                            ].filter(Boolean).join(' ');
                                            const vPriceFormatted = v.price != null
                                                ? new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(v.price)
                                                : null;
                                            return (
                                                <button
                                                    key={v.size}
                                                    type="button"
                                                    disabled={isOutOfStock}
                                                    onClick={() => {
                                                        setSelectedSize(v.size);
                                                        if (stock > 0 && quantity > stock) setQuantity(stock);
                                                        if (sizeError) setSizeError('');
                                                        if (v.imageUrl) {
                                                            const foundIdx = gallery.findIndex((m) => m.url === v.imageUrl);
                                                            if (foundIdx >= 0) setActiveIndex(foundIdx);
                                                        }
                                                    }}
                                                    className={cls}
                                                >
                                                    <span className={styles.sizeLabel}>{v.size}</span>
                                                    {vPriceFormatted && (
                                                        <span className={styles.sizePrice}>
                                                            {vPriceFormatted}
                                                        </span>
                                                    )}
                                                    <span className={styles.sizeStock}>
                                                        {isOutOfStock ? 'Habis' : `Stok: ${stock}${unitCount > 1 ? ` • ${unitCount} ekor` : ''}`}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* 2. JUMLAH PESANAN — Kompak 1 Baris Sejajar */}
                            {canBuy && (
                                <div className={styles.purchaseConfigSection}>
                                    {/* Wholesale Tier Quick Select (if product has wholesale active) */}
                                    {isWholesale && wholesaleTiers.length > 0 && (
                                        <div className={styles.wholesaleCard}>
                                            <div className={styles.wholesaleCardHeader}>
                                                <div className={styles.wholesaleTitle}>
                                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={styles.wholesaleIcon}>
                                                        <polygon points="12 2 2 7 12 12 22 7 12 2" />
                                                        <polyline points="2 17 12 22 22 17" />
                                                        <polyline points="2 12 12 17 22 12" />
                                                    </svg>
                                                    <span>Pilihan Pesanan Partai (Grosir)</span>
                                                </div>
                                                <span className={styles.wholesaleLevelCount}>
                                                    {wholesaleTiers.length} Level Tersedia
                                                </span>
                                            </div>

                                            <div className={styles.wholesaleTiersGrid}>
                                                {wholesaleTiers.map((tier, idx) => {
                                                    const requiredVariantQty = Math.ceil(tier.minQty / activeUnitCount);
                                                    const isTierActive = activeTierMatch?.minQty === tier.minQty;
                                                    const isOutOfStock = maxStock < requiredVariantQty;
                                                    const tierMatch = getApplicableWholesaleTier(
                                                        product,
                                                        Math.max(tier.minQty, requiredVariantQty * activeUnitCount),
                                                        activeVariant
                                                    );
                                                    const tierDisplayPrice = tierMatch ? tierMatch.unitPrice : tier.price;
                                                    const savings = tierMatch ? tierMatch.discountPerItem : Math.max(0, currentPrice - tier.price);

                                                    return (
                                                        <button
                                                            key={idx}
                                                            type="button"
                                                            disabled={isOutOfStock}
                                                            onClick={() => {
                                                                setQuantity(requiredVariantQty);
                                                                if (sizeError) setSizeError('');
                                                            }}
                                                            className={[
                                                                styles.tierBtn,
                                                                isTierActive && styles.tierBtnActive,
                                                                isOutOfStock && styles.tierBtnDisabled,
                                                            ].filter(Boolean).join(' ')}
                                                            title={isOutOfStock ? 'Stok tidak mencukupi untuk tier ini' : `Pilih Partai ${tier.minQty}+ ekor`}
                                                        >
                                                            <span className={styles.tierBtnQty}>
                                                                Partai {tier.minQty}+ ekor{activeUnitCount > 1 ? ` (${requiredVariantQty}+ unit)` : ''}
                                                            </span>
                                                            <span className={styles.tierBtnPrice}>
                                                                {new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(tierDisplayPrice)}
                                                            </span>
                                                            {savings > 0 && (
                                                                <span className={styles.tierBtnDiscount}>
                                                                    -Rp {savings.toLocaleString('id-ID')}
                                                                </span>
                                                            )}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* Input Nominal / Quantity Selector — Kompak 1 Baris */}
                                    <div className={styles.quantityBlock}>
                                        <div className={styles.quantityLabelCol}>
                                            <span className={styles.quantityLabel}>Jumlah</span>
                                            <span className={styles.quantityStockText}>
                                                {activeVariant
                                                    ? `(Stok: ${maxStock})`
                                                    : hasSizes
                                                    ? `(Pilih varian dulu)`
                                                    : `(Stok: ${maxStock})`}
                                            </span>
                                        </div>
                                        <div className={styles.stepperWrapper}>
                                            <div className={styles.quantityControls}>
                                                <button
                                                    type="button"
                                                    className={styles.qtyBtn}
                                                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                                                    disabled={quantity <= 1}
                                                    aria-label="Kurangi jumlah"
                                                >
                                                    −
                                                </button>
                                                <input
                                                    type="number"
                                                    min="1"
                                                    max={maxStock}
                                                    className={styles.qtyInput}
                                                    value={quantity}
                                                    onChange={(e) => {
                                                        const val = parseInt(e.target.value, 10);
                                                        if (Number.isNaN(val) || val < 1) {
                                                            setQuantity(1);
                                                        } else {
                                                            setQuantity(Math.min(maxStock, val));
                                                        }
                                                    }}
                                                    aria-label="Jumlah pesanan"
                                                />
                                                <button
                                                    type="button"
                                                    className={styles.qtyBtn}
                                                    onClick={() => setQuantity((q) => Math.min(maxStock, q + 1))}
                                                    disabled={quantity >= maxStock}
                                                    aria-label="Tambah jumlah"
                                                >
                                                    +
                                                </button>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Order Subtotal Bar */}
                                    {(quantity > 1 || activeUnitCount > 1) && (
                                        <div className={styles.orderSubtotalBar}>
                                            <span>
                                                {activeUnitCount > 1
                                                    ? `Subtotal (${quantity} unit • ${effectiveFishQty} ekor):`
                                                    : `Subtotal (${quantity} ekor):`}
                                            </span>
                                            <span className={styles.orderSubtotalAmount}>{formattedTotalPrice}</span>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* 3. DESKRIPSI PRODUK */}
                            <div className={styles.descriptionSection}>
                                <h4 className={styles.sectionHeadingMini}>Deskripsi Produk</h4>
                                <p className={styles.description}>{product.description}</p>
                            </div>

                            {/* Authenticity / Specification Trust Box */}
                            {product.isPremium ? (
                                <div className={styles.authenticityBoxPremium}>
                                    <div className={styles.authenticityHeader}>
                                        <div className={styles.authenticityTitleRow}>
                                            <svg className={styles.authenticityIconPremium} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                                            </svg>
                                            <span className={styles.authenticityTitlePremium}>
                                                ✦ Edisi Gallery
                                            </span>
                                        </div>
                                        <span className={styles.authenticityTag}>GALLERY</span>
                                    </div>
                                    <p className={styles.authenticityDesc}>
                                        Koleksi gallery pilihan dengan mutu visual estetika tertinggi. Setiap ikan memiliki keunikan mutasi genetik tersendiri dan diabadikan secara khusus sesuai wujud fisik asli yang akan Anda terima.
                                    </p>
                                </div>
                            ) : product.department?.isLiveFish === false ? (
                                <div className={styles.authenticityBoxSample}>
                                    <div className={styles.authenticityHeader}>
                                        <div className={styles.authenticityTitleRow}>
                                            <svg className={styles.authenticityIconSample} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/>
                                                <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
                                            </svg>
                                            <span className={styles.authenticityTitle}>
                                                Standar Farm SUMDE Aquatics
                                            </span>
                                        </div>
                                        <span className={styles.authenticityTagNeutral}>Perlengkapan Terstandar</span>
                                    </div>
                                    <p className={styles.authenticityDesc}>
                                        Produk terstandarisasi untuk perawatan ikan cupang dan ekosistem akuatik sehat. Telah diuji kelayakan dan dikemas aman untuk pengiriman ke seluruh Indonesia.
                                    </p>
                                </div>
                            ) : (
                                <div className={styles.authenticityBoxSample}>
                                    <div className={styles.authenticityHeader}>
                                        <div className={styles.authenticityTitleRow}>
                                            <svg className={styles.authenticityIconSample} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <rect x="3" y="3" width="7" height="7" rx="1" />
                                                <rect x="14" y="3" width="7" height="7" rx="1" />
                                                <rect x="14" y="14" width="7" height="7" rx="1" />
                                                <rect x="3" y="14" width="7" height="7" rx="1" />
                                            </svg>
                                            <span className={styles.authenticityTitle}>
                                                Koleksi Reguler Farm SUMDE
                                            </span>
                                        </div>
                                        <span className={styles.authenticityTagNeutral}>Standar Farm</span>
                                    </div>
                                    <p className={styles.authenticityDesc}>
                                        Ikan sehat berkualitas grade pilihan farm SUMDE BETTA, diseleksi langsung dari lini farm terbaik sesuai varian ukuran dan gender pilihan Anda.
                                    </p>
                                </div>
                            )}

                            {product.department?.isLiveFish === false ? (
                                <div className={`${styles.metaCard} ${product.isPremium ? styles.metaCardPremium : ''}`}>
                                    <div className={styles.metaItem}>
                                        <label className={styles.metaLabel}>Sub-Kategori</label>
                                        <span className={styles.metaValue}>{product.subCategory?.name || product.category || 'Peralatan'}</span>
                                    </div>
                                    <div className={styles.metaItem}>
                                        <label className={styles.metaLabel}>Merk / Brand</label>
                                        <span className={styles.metaValue}>{product.brand || 'Sumde Aquatics'}</span>
                                    </div>
                                    <div className={styles.metaItem}>
                                        <label className={styles.metaLabel}>Berat Ongkir</label>
                                        <span className={styles.metaValue}>{product.weight ? `${product.weight} gr` : '1.000 gr'}</span>
                                    </div>
                                </div>
                            ) : (
                                <div className={`${styles.metaCard} ${product.isPremium ? styles.metaCardPremium : ''}`}>
                                    <div className={styles.metaItem}>
                                        <label className={styles.metaLabel}>Grade Bentuk</label>
                                        <span className={styles.metaValue}>{product.statsForm || 'COMP'}</span>
                                    </div>
                                    <div className={styles.metaItem}>
                                        <label className={styles.metaLabel}>Umur</label>
                                        <span className={styles.metaValue}>{product.age || '4 Month'}</span>
                                    </div>
                                    <div className={styles.metaItem}>
                                        <label className={styles.metaLabel}>Tipe Form</label>
                                        <span className={`${styles.metaValue} ${styles.metaValueUpper}`}>
                                            {product.form || product.category || 'PLAKAT'}
                                        </span>
                                    </div>
                                </div>
                            )}

                            <div className={`${styles.actionBar} ${product.isPremium ? styles.actionBarVip : ''}`}>
                                {canBuy ? (
                                    <>
                                        <button
                                            type="button"
                                            onClick={handleAddToCart}
                                            className={`${styles.cartIconBtn} ${product.isPremium ? styles.cartIconBtnVip : ''}`}
                                            aria-label="Tambah ke Keranjang"
                                            title="Tambah ke Keranjang"
                                        >
                                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
                                                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
                                            </svg>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleAskSeller}
                                            className={`${styles.askSellerBtn} ${product.isPremium ? styles.askSellerBtnVip : ''}`}
                                            aria-label={currentUser ? 'Tanya Penjual' : 'Chat via WhatsApp'}
                                            title={currentUser ? 'Tanya Penjual seputar produk ini' : 'Chat via WhatsApp seputar produk ini'}
                                        >
                                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                                            </svg>
                                            <span>{product.isPremium ? 'Chat' : 'Tanya Penjual'}</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleAcquire}
                                            className={`${styles.buyBtn} ${product.isPremium ? styles.buyBtnVip : ''}`}
                                        >
                                            <span className={styles.buyBtnPrice}>
                                                {formattedAccumulatedTotal}
                                            </span>
                                            <span className={styles.buyBtnLabel}>{product.isPremium ? 'Adopsi Koleksi VIP' : 'Beli Sekarang'}</span>
                                        </button>
                                    </>
                                ) : (
                                    <span className={styles.soldOutTag}>Habis</span>
                                )}
                            </div>

                            {/* Garansi & Standar Pengiriman Farm SUMDE */}
                            <div className={`${styles.assuranceSection} ${product.isPremium ? styles.assuranceSectionVip : ''}`}>
                                <div className={`${styles.assuranceItem} ${product.isPremium ? styles.assuranceItemVip : ''}`}>
                                    <div className={`${styles.assuranceIconWrapper} ${product.isPremium ? styles.assuranceIconWrapperVip : ''}`}>
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                            <polyline points="9 12 11 14 15 10" />
                                        </svg>
                                    </div>
                                    <div className={styles.assuranceContent}>
                                        <h4 className={`${styles.assuranceTitle} ${product.isPremium ? styles.assuranceTitleVip : ''}`}>Garansi Selamat (DOA 100%)</h4>
                                        <p className={`${styles.assuranceDesc} ${product.isPremium ? styles.assuranceDescVip : ''}`}>
                                            Garansi hidup sampai tujuan. Jika ada kendala perjalanan, sertakan video unboxing tanpa jeda untuk penggantian penuh.
                                        </p>
                                    </div>
                                </div>

                                <div className={`${styles.assuranceItem} ${product.isPremium ? styles.assuranceItemVip : ''}`}>
                                    <div className={`${styles.assuranceIconWrapper} ${product.isPremium ? styles.assuranceIconWrapperVip : ''}`}>
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/>
                                            <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
                                        </svg>
                                    </div>
                                    <div className={styles.assuranceContent}>
                                        <h4 className={`${styles.assuranceTitle} ${product.isPremium ? styles.assuranceTitleVip : ''}`}>Kemasan Oksigen Murni Ganda</h4>
                                        <p className={`${styles.assuranceDesc} ${product.isPremium ? styles.assuranceDescVip : ''}`}>
                                            Kemasan kantong ganda dengan injeksi oksigen murni, kardus tebal, dan insulasi styrofoam penahan suhu.
                                        </p>
                                    </div>
                                </div>

                                <div className={`${styles.assuranceItem} ${product.isPremium ? styles.assuranceItemVip : ''}`}>
                                    <div className={`${styles.assuranceIconWrapper} ${product.isPremium ? styles.assuranceIconWrapperVip : ''}`}>
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <rect x="1" y="3" width="15" height="13" />
                                            <polygon points="16 8 20 8 23 11 23 16 16 16 8" />
                                            <circle cx="5.5" cy="18.5" r="2.5" />
                                            <circle cx="18.5" cy="18.5" r="2.5" />
                                        </svg>
                                    </div>
                                    <div className={styles.assuranceContent}>
                                        <h4 className={`${styles.assuranceTitle} ${product.isPremium ? styles.assuranceTitleVip : ''}`}>Pengiriman Nusantara Terverifikasi</h4>
                                        <p className={`${styles.assuranceDesc} ${product.isPremium ? styles.assuranceDescVip : ''}`}>
                                            Ekspedisi resmi terintegrasi dengan pelacakan nomor resi otomatis serta pembaruan berkala langsung ke sistem.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>

                    </div>
                </div>
            </section>

            {/* Section Produk Serupa (Content-Based Recommendation) */}
            {similarProducts.length > 0 && (
                <section className={`${styles.similarSection} ${product.isPremium ? styles.similarSectionVip : ''}`}>
                    <div className="container">
                        <div className={styles.similarHeader}>
                            <div>
                                <span className={`${styles.similarEyebrow} ${product.isPremium ? styles.similarEyebrowVip : ''}`}>
                                    {product.isPremium ? '✦ CURATED EXHIBITION' : 'Rekomendasi Koleksi'}
                                </span>
                                <h2 className={`${styles.similarTitle} ${product.isPremium ? styles.similarTitleVip : ''}`}>
                                    {product.isPremium ? 'Koleksi Gallery VIP Lainnya' : 'Produk Serupa'}
                                </h2>
                                <p className={`${styles.similarSubtitle} ${product.isPremium ? styles.similarSubtitleVip : ''}`}>
                                    {product.isPremium
                                        ? 'Pilihan edisi koleksi gallery terkurasi lainnya dengan keunikan visual dan estetika mutu pilihan.'
                                        : `Ikan dengan form ${product.form}, corak ${product.coloration}, dan karakteristik serupa.`}
                                </p>
                            </div>
                            <Link
                                href={product.isPremium ? '/produk?tab=premium' : (product.form || product.category ? `/produk?category=${encodeURIComponent((product.form || product.category).trim())}` : '/produk')}
                                className={`${styles.similarViewAll} ${product.isPremium ? styles.similarViewAllVip : ''}`}
                            >
                                <span>{product.isPremium ? 'Jelajahi Seluruh Gallery VIP' : `Lihat Semua ${product.form || product.category || 'Koleksi'}`}</span>
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <line x1="5" y1="12" x2="19" y2="12" />
                                    <polyline points="12 5 19 12 12 19" />
                                </svg>
                            </Link>
                        </div>

                        <div className="productGrid">
                            {similarProducts.map((simProd) => (
                                <ProductCard
                                    key={simProd.id}
                                    {...simProd}
                                    isPremium={Boolean(simProd.isPremium)}
                                    onClick={() => {
                                        if (typeof window !== 'undefined') {
                                            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                                        }
                                    }}
                                />
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* Mobile-only sticky bottom action bar */}
            {canBuy && (
                <div className={`${styles.mobileActionBar} ${product.isPremium ? styles.mobileActionBarVip : ''}`}>
                    {/* Tombol 1: Chat / Tanya Penjual */}
                    <button
                        type="button"
                        onClick={handleAskSeller}
                        className={`${styles.mobileActionBtn} ${styles.mobileAskBtn} ${product.isPremium ? styles.mobileAskBtnVip : ''}`}
                        aria-label={currentUser ? 'Tanya Penjual' : 'Chat via WhatsApp'}
                        title={product.isPremium ? 'Chat seputar koleksi ini' : 'Tanya Penjual seputar produk ini'}
                    >
                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                        </svg>
                        <span className={styles.mobileActionBtnLabel}>Chat</span>
                    </button>

                    {/* Tombol 2: Tambah ke Keranjang */}
                    <button
                        type="button"
                        onClick={handleAddToCart}
                        className={`${styles.mobileActionBtn} ${styles.mobileCartBtn} ${product.isPremium ? styles.mobileCartBtnVip : ''}`}
                        aria-label="Tambah ke Keranjang"
                        title="Tambah ke Keranjang"
                    >
                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
                            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
                        </svg>
                        <span className={styles.mobileActionBtnLabel}>Keranjang</span>
                    </button>

                    {/* Tombol 3: Hero CTA Beli / Adopsi Koleksi */}
                    <button
                        type="button"
                        onClick={handleAcquire}
                        className={`${styles.mobileBuyBtn} ${product.isPremium ? styles.mobileBuyBtnVip : ''}`}
                    >
                        <div className={styles.mobileBuyBtnContent}>
                            <span className={styles.mobileBuyLabel}>
                                {product.isPremium ? 'Adopsi Koleksi' : 'Beli Sekarang'}
                            </span>
                            <span className={styles.mobileBuyPrice}>
                                {quantity > 1 ? formattedTotalPrice : formattedPrice}
                            </span>
                        </div>
                    </button>
                </div>
            )}

            {/* Full-screen Lightbox Modal untuk melihat foto secara detail & jernih */}
            {isZoomOpen && activeMedia?.type !== 'video' && (
                <div
                    className={styles.lightboxOverlay}
                    onClick={() => setIsZoomOpen(false)}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Lihat foto ukuran penuh"
                >
                    <button
                        type="button"
                        className={styles.lightboxClose}
                        onClick={() => setIsZoomOpen(false)}
                        aria-label="Tutup pratinjau"
                    >
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18" />
                            <line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                    </button>

                    {hasMultiple && (
                        <>
                            <button
                                type="button"
                                className={`${styles.lightboxNav} ${styles.lightboxPrev}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    goTo(-1);
                                }}
                                aria-label="Foto sebelumnya"
                            >
                                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
                            </button>
                            <button
                                type="button"
                                className={`${styles.lightboxNav} ${styles.lightboxNext}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    goTo(1);
                                }}
                                aria-label="Foto berikutnya"
                            >
                                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                            </button>
                        </>
                    )}

                    <div className={styles.lightboxContent} onClick={(e) => e.stopPropagation()}>
                        <Image
                            src={activeMedia?.url || product.image}
                            alt={product.name}
                            fill
                            sizes="100vw"
                            className={styles.lightboxImage}
                            priority
                        />
                    </div>

                    {hasMultiple && (
                        <div className={styles.lightboxCounter}>
                            {idx + 1} / {gallery.length}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
