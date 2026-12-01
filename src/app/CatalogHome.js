'use client';
import { useState, useMemo, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import ProductCard from "@/components/ProductCard";
import ArtisticBettaEmpty from "@/components/ArtisticBettaEmpty";
import PokerCurvedShowcase from "@/components/PokerCurvedShowcase";
import HomePromoPopup from "@/components/HomePromoPopup";
import { useProducts } from "@/context/ProductContext";
import { resolveEventStatus } from "@/lib/eventSchedule";
import styles from './home.module.css';

export default function CatalogHome({
    initialEvents = null,
    initialPopup = null,
    initialServerTime = null,
}) {
    const { products: allProducts, isLoading } = useProducts();
    const [selectedCategory, setSelectedCategory] = useState('Semua');

    // Archived products are soft-deleted — kept for order-history integrity
    // but hidden from all public listings.
    const products = useMemo(() => allProducts.filter(p => !p.isArchived), [allProducts]);

    // Extract unique categories dynamically and find an image for each
    const categoriesWithImages = useMemo(() => {
        const list = [{ name: 'Semua', image: '/img/logo.png' }]; // Use logo for Semua

        const seen = new Set();
        products.forEach(p => {
            if (p.form && !seen.has(p.form.toLowerCase())) {
                seen.add(p.form.toLowerCase());
                list.push({
                    name: p.form,
                    image: p.image || '/img/betta-1.png'
                });
            }
        });

        return list;
    }, [products]);

    // Filter products based on category tab
    const filteredProducts = useMemo(() => {
        if (selectedCategory === 'Semua') {
            return products;
        }
        return products.filter(p => p.form.toLowerCase() === selectedCategory.toLowerCase());
    }, [selectedCategory, products]);

    // Hottest drops are premium fish that are not sold (up to 7 for 3D curved poker stage)
    const hottestDrops = useMemo(() => {
        return products.filter(p => p.isPremium && !p.isSold).slice(0, 7);
    }, [products]);

    // Ambil produk premium pertama untuk fallback hero banner jika tidak ada event
    const featuredProduct = useMemo(() => {
        return hottestDrops[0] || products.find(p => !p.isSold) || null;
    }, [hottestDrops, products]);

    // Inisialisasi events langsung dari initialEvents (Server Component) jika tersedia
    const [events, setEvents] = useState(() => initialEvents ?? []);
    const [eventsLoading, setEventsLoading] = useState(() => initialEvents === null);
    const [currentSlide, setCurrentSlide] = useState(0);
    const [bannerLoaded, setBannerLoaded] = useState(false);
    const [nowMs, setNowMs] = useState(() => initialServerTime ?? Date.now());

    // Sinkronkan status jadwal shift harian tiap 30 detik tanpa perlu refresh halaman
    useEffect(() => {
        const timer = setInterval(() => {
            setNowMs(Date.now());
        }, 30000);
        return () => clearInterval(timer);
    }, []);

    // Fetch active events jika initialEvents belum tersedia
    useEffect(() => {
        if (initialEvents !== null) return;

        const controller = new AbortController();
        const fetchActiveEvents = async () => {
            try {
                const res = await fetch('/api/events?active=true', { signal: controller.signal });
                if (res.ok) {
                    const data = await res.json();
                    setEvents(data);
                }
            } catch (err) {
                if (err?.name !== 'AbortError') {
                    console.error('Gagal memuat event aktif:', err);
                }
            } finally {
                setEventsLoading(false);
            }
        };
        fetchActiveEvents();
        return () => controller.abort();
    }, [initialEvents]);

    // Autoplay carousel
    const slideCount = events.length;
    useEffect(() => {
        if (slideCount <= 1) return;
        const interval = setInterval(() => {
            setCurrentSlide((prev) => (prev + 1) % slideCount);
        }, 6000); // Ganti slide setiap 6 detik
        return () => clearInterval(interval);
    }, [slideCount]);

    // Hanya tampilkan full-page skeleton jika produk benar-benar belum tersedia sama sekali (misal kunjungan pertama)
    if (isLoading && products.length === 0) {
        return (
            <div className={styles.homeContainer}>
                <section className={`container ${styles.heroSection}`}>
                    <div className={`${styles.heroCarousel} skeleton-box`}>
                        <div className={styles.heroContent}>
                            <span className={styles.heroCurationTag}>SUMDE BETTA • EXCLUSIVES</span>
                            <h2 className={styles.heroTitle}>Memuat Koleksi Elit...</h2>
                        </div>
                    </div>
                </section>

                <section className={`container ${styles.categoriesSection}`}>
                    <div className={styles.categoriesContainer}>
                        {[1, 2, 3, 4, 5, 6].map(i => (
                            <div key={i} className={styles.categoryCard}>
                                <div className={`${styles.categoryCircle} skeleton-box`} />
                            </div>
                        ))}
                    </div>
                </section>

                <section className="container">
                    <div className="productGrid">
                        {[1, 2, 3, 4].map(i => (
                            <div key={i} className={styles.skeletonCard}>
                                <div className={`skeleton-box ${styles.skeletonImage}`} />
                                <div className={styles.skeletonInfo}>
                                    <div className={`skeleton-box ${styles.skeletonTitle}`} />
                                    <div className={`skeleton-box ${styles.skeletonSub}`} />
                                    <div className={`skeleton-box ${styles.skeletonPrice}`} />
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            </div>
        );
    }

    return (
        <div className={styles.homeContainer}>
            {/* Cinematic Hero Carousel Banner */}
            <section className={`container ${styles.heroSection}`}>
                <div className={styles.heroCarousel}>
                    {eventsLoading ? (
                        /* Hero Skeleton saat event sedang dimuat */
                        <div className={`${styles.heroSlide} ${styles.heroSlideActive} ${styles.heroSlideSkeleton}`}>
                            <div className={styles.heroOverlay} />
                            <div className={styles.heroContent}>
                                <div className={`skeleton-box ${styles.heroSkeletonTag}`} />
                                <div className={`skeleton-box ${styles.heroSkeletonTitle}`} />
                                <div className={`skeleton-box ${styles.heroSkeletonDesc}`} />
                                <div className={`skeleton-box ${styles.heroSkeletonBtn}`} />
                            </div>
                        </div>
                    ) : events.length > 0 ? (
                        <>
                            {events.map((event, idx) => {
                                const isActiveSlide = idx === currentSlide;
                                const isExternalUrl = event.targetUrl.startsWith('http://') || event.targetUrl.startsWith('https://');
                                const resolved = resolveEventStatus(event, new Date(nowMs));
                                const tagText = resolved.isDailyShift
                                    ? resolved.badgeLabel
                                    : (event.subtitle || 'PROMO KURASI FARM');
                                const ctaLabel = resolved.isDailyShift
                                    ? resolved.ctaText
                                    : (event.buttonText || 'Eksplorasi Event');

                                return (
                                    <div
                                        key={event.id}
                                        className={`${styles.heroSlide} ${isActiveSlide ? styles.heroSlideActive : ''}`}
                                    >
                                        <Image
                                            src={event.image}
                                            alt={event.title}
                                            fill
                                            sizes="(max-width: 1400px) 100vw, 1400px"
                                            className={`${styles.heroBgImage} ${bannerLoaded ? styles.heroBgImageLoaded : styles.heroBgImageLoading}`}
                                            priority={idx === 0}
                                            onLoad={() => setBannerLoaded(true)}
                                        />

                                        <div className={styles.heroOverlay} />

                                        <div className={styles.heroContent}>
                                            <div className={`${styles.heroCurationTag} ${resolved.isLive ? styles.heroLiveTag : ''}`}>
                                                <span className={`${styles.heroCurationDot} ${resolved.isLive ? styles.heroLiveDot : ''}`} />
                                                <span>{tagText}</span>
                                                {event.tiktokAccount?.handle && (
                                                    <span className={styles.heroHandleTag}>{event.tiktokAccount.handle}</span>
                                                )}
                                            </div>
                                            <h1 className={styles.heroTitle}>{event.title}</h1>
                                            <p className={styles.heroDescription}>{event.description}</p>

                                            {resolved.isDailyShift && (
                                                <div className={styles.heroScheduleBox}>
                                                    <div className={styles.heroScheduleInfo}>
                                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                            <circle cx="12" cy="12" r="10" />
                                                            <polyline points="12 6 12 12 16 14" />
                                                        </svg>
                                                        <span>{resolved.scheduleInfo}</span>
                                                    </div>
                                                    {resolved.todayShifts.length > 0 && (
                                                        <div className={styles.heroShiftPills}>
                                                            {resolved.todayShifts.map((shift, sIdx) => (
                                                                <span
                                                                    key={`${shift.label}-${sIdx}`}
                                                                    className={`${styles.heroShiftPill} ${
                                                                        shift.status === 'LIVE'
                                                                            ? styles.heroShiftPillLive
                                                                            : shift.status === 'DONE' || shift.status === 'OFF'
                                                                                ? styles.heroShiftPillMuted
                                                                                : styles.heroShiftPillUpcoming
                                                                    }`}
                                                                >
                                                                    {shift.label} {shift.startTime}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            <div className={styles.heroActionGroup}>
                                                {isExternalUrl ? (
                                                    <a href={event.targetUrl} target="_blank" rel="noopener noreferrer" className={styles.heroPrimaryBtn}>
                                                        <span>{ctaLabel}</span>
                                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                            <line x1="5" y1="12" x2="19" y2="12" />
                                                            <polyline points="12 5 19 12 12 19" />
                                                        </svg>
                                                    </a>
                                                ) : (
                                                    <Link href={event.targetUrl} className={styles.heroPrimaryBtn}>
                                                        <span>{ctaLabel}</span>
                                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                            <line x1="5" y1="12" x2="19" y2="12" />
                                                            <polyline points="12 5 19 12 12 19" />
                                                        </svg>
                                                    </Link>
                                                )}
                                                <Link href={resolved.isDailyShift ? '/event' : '/produk'} className={styles.heroSecondaryBtn}>
                                                    {resolved.isDailyShift ? 'Jadwal Live' : 'Semua Koleksi'}
                                                </Link>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}

                            {events.length > 1 && (
                                <div className={styles.heroCarouselDots}>
                                    {events.map((_, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => setCurrentSlide(idx)}
                                            className={`${styles.heroDot} ${idx === currentSlide ? styles.heroDotActive : ''}`}
                                            aria-label={`Slide ${idx + 1}`}
                                        />
                                    ))}
                                </div>
                            )}
                        </>
                    ) : (
                        /* Fallback Banner: Hanya tampil jika benar-benar TIDAK ADA event aktif */
                        <div className={`${styles.heroSlide} ${styles.heroSlideActive}`}>
                            <Image
                                src={featuredProduct ? featuredProduct.image : "/img/betta-2.png"}
                                alt={featuredProduct ? featuredProduct.name : "Featured Betta Splendens"}
                                fill
                                sizes="(max-width: 1400px) 100vw, 1400px"
                                className={`${styles.heroBgImage} ${bannerLoaded ? styles.heroBgImageLoaded : styles.heroBgImageLoading}`}
                                priority
                                onLoad={() => setBannerLoaded(true)}
                            />

                            <div className={styles.heroOverlay} />

                            <div className={styles.heroContent}>
                                <div className={styles.heroCurationTag}>
                                    <span className={styles.heroCurationDot} />
                                    <span>{featuredProduct ? "Koleksi Kurasi • 1 of 1" : "Karya Seni Hidup"}</span>
                                </div>
                                <h1 className={styles.heroTitle}>
                                    {featuredProduct ? (
                                        <>
                                            Karya Seni Akuatik<br />
                                            <span className={styles.heroTitleSerif}>{featuredProduct.name}</span>
                                        </>
                                    ) : (
                                        <>
                                            Koleksi Seni Hidup<br />
                                            <span className={styles.heroTitleSerif}>Seri Koi &amp; Avatar</span>
                                        </>
                                    )}
                                </h1>
                                <p className={styles.heroDescription}>
                                    {featuredProduct
                                        ? featuredProduct.description
                                        : "Koleksi seleksi genetik unggulan dengan mutasi warna penuh. Setiap ikan memiliki karakter dan keunikan visual tunggal."}
                                </p>
                                <div className={styles.heroActionGroup}>
                                    {featuredProduct ? (
                                        <Link href={`/produk/${featuredProduct.id}`} className={styles.heroPrimaryBtn}>
                                            <span>Detail Ikan</span>
                                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <line x1="5" y1="12" x2="19" y2="12" />
                                                <polyline points="12 5 19 12 12 19" />
                                            </svg>
                                        </Link>
                                    ) : (
                                        <Link href="/produk" className={styles.heroPrimaryBtn}>
                                            <span>Jelajahi Galeri</span>
                                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <line x1="5" y1="12" x2="19" y2="12" />
                                                <polyline points="12 5 19 12 12 19" />
                                            </svg>
                                        </Link>
                                    )}
                                    <Link href="/produk?tab=premium" className={styles.heroSecondaryBtn}>
                                        Koleksi 1 of 1
                                    </Link>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </section>

            {/* Quick Categories Selector */}
            <section className={`container ${styles.categoriesSection}`}>
                <div className={styles.categoriesContainer}>
                    {categoriesWithImages.map(cat => {
                        const isSelected = selectedCategory === cat.name;
                        return (
                            <div
                                key={cat.name}
                                onClick={() => setSelectedCategory(cat.name)}
                                className={styles.categoryCard}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        setSelectedCategory(cat.name);
                                    }
                                }}
                            >
                                <div className={`${styles.categoryCircle} ${isSelected ? styles.categoryCircleActive : ''}`}>
                                    <div className={styles.categoryImageWrapper}>
                                        <Image
                                            src={cat.image}
                                            alt={cat.name}
                                            fill
                                            sizes="80px"
                                            className={styles.categoryImage}
                                        />
                                    </div>
                                </div>
                                <span className={`${styles.categoryName} ${isSelected ? styles.categoryNameActive : ''}`}>
                                    {cat.name}
                                </span>
                            </div>
                        );
                    })}
                </div>
            </section>

            {/* Special Curated Premium Showcase Section (3D Curved Poker Arc Showcase) */}
            {selectedCategory === 'Semua' && hottestDrops.length > 0 && (
                <PokerCurvedShowcase products={hottestDrops} />
            )}

            {/* Main Listings Grid */}
            <section className={`container ${styles.mainListingsSection}`}>
                <div className={styles.sectionHeader}>
                    <div className={styles.sectionTitleGroup}>
                        <div className={styles.sectionBadge}>
                            <span className={styles.sectionBadgePulse} />
                            <span>
                                {selectedCategory === 'Semua' ? 'Katalog Utama Farm' : `Kategori • ${selectedCategory}`}
                            </span>
                        </div>
                        <h2 className={styles.sectionTitle}>
                            {selectedCategory === 'Semua' ? 'Katalog Seluruh Koleksi' : `Kategori ${selectedCategory}`}
                        </h2>
                        <p className={styles.sectionSubtitle}>
                            Menampilkan {filteredProducts.length} ikan aktif siap diadopsi
                        </p>
                    </div>
                </div>

                {filteredProducts.length > 0 ? (
                    <div className="productGrid">
                        {filteredProducts.map(product => (
                            <ProductCard key={product.id} {...product} />
                        ))}
                    </div>
                ) : (
                    <ArtisticBettaEmpty
                        title={`Belum Ada Koleksi ${selectedCategory}`}
                        description="Belum ada ikan cupang untuk kategori ini saat ini. Eksplorasi kategori lainnya atau periksa kembali nanti."
                        actionText="Tampilkan Semua Koleksi"
                        onAction={() => setSelectedCategory('Semua')}
                    />
                )}
            </section>

            <HomePromoPopup popup={initialPopup} />
        </div>
    );
}
