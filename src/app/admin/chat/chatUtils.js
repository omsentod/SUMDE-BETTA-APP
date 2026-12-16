import Link from 'next/link';

export const formatCurrency = (val) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(val || 0);

export function formatTime(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

export function isSameCalendarDay(a, b) {
  if (!a || !b) return false;
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

export function formatDateDivider(dateStr) {
  if (!dateStr) return '';
  const target = new Date(dateStr);
  const now = new Date();
  if (isSameCalendarDay(target, now)) return 'Hari Ini';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameCalendarDay(target, yesterday)) return 'Kemarin';
  return target.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: target.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function formatRelativeTime(dateStr) {
  if (!dateStr) return '';
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Baru saja';
  if (diffMin < 60) return `${diffMin}m lalu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}j lalu`;
  return new Date(dateStr).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

// Balasan Cepat Default untuk Penjual / Admin (Canned Responses)
export const DEFAULT_SELLER_REPLIES = [
  {
    id: 'def_ready',
    chipLabel: 'Stok Ready',
    answerText:
      'Halo Kak! Ikan cupang ini ready stock dan siap dikirim hari ini dengan standar packing oksigen murni. Silakan langsung diorder ya!',
  },
  {
    id: 'def_doa',
    chipLabel: 'Garansi 100% DOA',
    answerText:
      'Halo Kak! Kami memberikan garansi 100% DOA (Death on Arrival). Jika ikan mati/lemas di perjalanan, kami ganti atau refund penuh. Cukup kirimkan video unboxing tanpa jeda ya.',
  },
  {
    id: 'def_shipping',
    chipLabel: 'Jadwal Kirim Sore',
    answerText:
      'Halo Kak! Penyerahan paket ke kurir (pickup Biteship) dilakukan sore hari pukul 15.00 - 18.00 WIB. Resi akan update otomatis di rincian pesanan kakak.',
  },
  {
    id: 'def_aklim',
    chipLabel: 'Panduan Aklimatisasi',
    answerText:
      'Halo Kak! Sebelum dimasukkan soliter, apungkan kantong di soliter 15-20 menit agar suhu setara, lalu tambahkan sedikit air soliter bertahap sebelum ikan dilepas perlahan ya.',
  },
  {
    id: 'def_flaring',
    chipLabel: 'Video Flaring',
    answerText:
      'Halo Kak! Video flaring aktif untuk koleksi ini bisa dilihat langsung pada video di halaman produk, atau kami bantu kirimkan via WhatsApp.',
  },
];

// Susun daftar Balasan Cepat Admin dari Template Toko aktif + fallback default
export function buildQuickReplies(loadedTemplates) {
  const customAnswers = (loadedTemplates || [])
    .filter((x) => x.isActive && x.answerText && x.answerText.trim())
    .map((x) => ({
      id: x.id,
      chipLabel: x.chipLabel,
      answerText: x.answerText.trim(),
    }));

  const existingLabels = new Set(customAnswers.map((a) => a.chipLabel.toLowerCase()));
  const remainingDefaults = DEFAULT_SELLER_REPLIES.filter(
    (d) => !existingLabels.has(d.chipLabel.toLowerCase())
  );

  return [...customAnswers, ...remainingDefaults];
}

export function generateAdminTempId() {
  return `temp_admin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function getCustomerFallback(convo) {
  if (!convo) return 'CS';
  return convo.isGuest ? 'TM' : (convo.customerName || 'CS').slice(0, 2).toUpperCase();
}

export function getEmptyConvoCopy({ statusFilter, searchQuery }) {
  if (searchQuery?.trim()) {
    return {
      title: 'Obrolan Tidak Ditemukan',
      desc: `Tidak ada percakapan yang cocok dengan "${searchQuery.trim()}".`,
      canReset: true,
    };
  }
  if (statusFilter === 'UNREAD') {
    return {
      title: 'Semua Pesan Sudah Dibaca',
      desc: 'Tidak ada obrolan dengan pesan belum terbaca saat ini.',
      canReset: true,
    };
  }
  if (statusFilter === 'OPEN') {
    return {
      title: 'Tidak Ada Obrolan Terbuka',
      desc: 'Semua pertanyaan pelanggan yang masuk sudah ditandai selesai.',
      canReset: true,
    };
  }
  if (statusFilter === 'CLOSED') {
    return {
      title: 'Belum Ada Obrolan Selesai',
      desc: 'Percakapan yang Anda selesaikan akan tersimpan di tab ini.',
      canReset: true,
    };
  }
  return {
    title: 'Belum Ada Pesan Masuk',
    desc: 'Pesan live chat dari pengunjung maupun pelanggan akan muncul di sini.',
    canReset: false,
  };
}

export function getOrderStatusLabel(status) {
  switch (status) {
    case 'PENDING':
      return 'Menunggu';
    case 'PAID':
      return 'Lunas';
    case 'PROCESSING':
      return 'Diproses';
    case 'SHIPPED':
      return 'Dikirim';
    case 'COMPLETED':
      return 'Selesai';
    case 'CANCELLED':
      return 'Dibatalkan';
    case 'RETURNED':
      return 'Retur';
    default:
      return status || '-';
  }
}

export function getTemplatePosLabel(pos) {
  switch (pos) {
    case 'PRODUCT':
      return 'Detail Produk';
    case 'VIP_GALLERY':
      return 'VIP Gallery';
    case 'CHECKOUT':
      return 'Checkout';
    case 'GLOBAL':
      return 'Global / Umum';
    case 'ALL':
      return 'Semua Halaman';
    default:
      return pos || 'Umum';
  }
}

export function getChatStatusSummary(settings) {
  const status = settings?.computedStatus || 'OFFLINE';
  const reason = settings?.statusReason;
  const start = settings?.operatingHoursStart || '08:00';
  const end = settings?.operatingHoursEnd || '21:00';
  const nowWib = settings?.currentWibTime || '';

  if (settings?.adminStatus === 'AUTO') {
    if (reason === 'OUTSIDE_OPERATING_HOURS') {
      return `Di luar jam operasional (${start} – ${end} WIB)${nowWib ? ` • Sekarang ${nowWib} WIB` : ''}.`;
    }
    if (reason === 'ADMIN_SESSION_INACTIVE') {
      return 'Di dalam jam operasional, menunggu admin aktif membuka dashboard.';
    }
    if (status === 'ONLINE') {
      return `Aktif melayani di dalam jam kerja (${start} – ${end} WIB).`;
    }
  }

  if (status === 'ONLINE') return 'Mode manual: selalu tampil Online ke pengunjung.';
  if (status === 'AWAY') return 'Mode manual: tampil sibuk (Sedang di Farm).';
  return 'Mode manual: live chat ditutup sementara (Offline).';
}

export function renderMessageWithProductLinks(text, isSelectionMode, linkClassName) {
  if (!text) return null;
  const pattern = /(^|[\s(])((?:https?:\/\/[^\s/]+)?\/produk\/([a-zA-Z0-9_-]+)(?:\?[^\s#)]*)?)/g;
  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    const prefix = match[1] || '';
    const fullUrl = match[2];
    const productId = match[3];
    const matchStart = match.index + prefix.length;

    if (matchStart > lastIndex) {
      parts.push(text.slice(lastIndex, matchStart));
    }

    parts.push(
      <Link
        key={`prod-link-${matchStart}-${productId}`}
        href={`/produk/${encodeURIComponent(productId)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClassName}
        title="Buka halaman produk di tab baru"
        onClick={(e) => {
          if (isSelectionMode) {
            e.preventDefault();
          } else {
            e.stopPropagation();
          }
        }}
      >
        {fullUrl}
      </Link>
    );

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex === 0) return text;
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}
