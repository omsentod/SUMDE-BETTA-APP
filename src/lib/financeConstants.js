/**
 * Shared Finance Constants, Labels & Formatting Helpers
 * Pure client+server safe module (NO Prisma, NO React).
 */

export const FINANCE_ACCOUNT_CODES = {
  BANK_PRIMARY: 'BANK_PRIMARY',
  DOKU_PENDING: 'DOKU_PENDING',
  BITESHIP_WALLET: 'BITESHIP_WALLET',
  CASH_FARM: 'CASH_FARM',
};

export const FINANCE_ACCOUNT_TYPES = {
  BANK: 'Rekening Bank',
  GATEWAY_ESCROW: 'Payment Gateway',
  SHIPPING_WALLET: 'Deposit Kurir',
  CASH: 'Kas Tunai',
};

export const DEFAULT_FINANCE_ACCOUNTS = [
  {
    code: FINANCE_ACCOUNT_CODES.BANK_PRIMARY,
    name: 'Rekening Bank Utama',
    accountType: 'BANK',
    openingBalance: 0,
    isSystem: true,
    sortOrder: 1,
    notes: 'Rekening bank tujuan pencairan DOKU, top-up Biteship, dan bayar biaya operasional/API.',
  },
  {
    code: FINANCE_ACCOUNT_CODES.DOKU_PENDING,
    name: 'Dompet DOKU (Unsettled)',
    accountType: 'GATEWAY_ESCROW',
    openingBalance: 0,
    isSystem: true,
    sortOrder: 2,
    notes: 'Dana order lunas (PAID) di DOKU yang belum dicairkan ke rekening bank.',
  },
  {
    code: FINANCE_ACCOUNT_CODES.BITESHIP_WALLET,
    name: 'Wallet Biteship (Bitepoints)',
    accountType: 'SHIPPING_WALLET',
    openingBalance: 0,
    isSystem: true,
    sortOrder: 3,
    notes: 'Saldo deposit Biteship untuk potongan ongkir kurir dan biaya hit API.',
  },
  {
    code: FINANCE_ACCOUNT_CODES.CASH_FARM,
    name: 'Kas Tunai Farm',
    accountType: 'CASH',
    openingBalance: 0,
    isSystem: false,
    sortOrder: 4,
    notes: 'Uang tunai harian untuk keperluan operasional farm lokal.',
  },
];

export const DEFAULT_FINANCE_SETTING = {
  id: 'default',
  biteshipPlan: 'STARTER',
  biteshipRatesFee: 5,
  biteshipTrackingFee: 10,
  biteshipMapsFee: 2,
  biteshipOrderDetailFee: 0,
  biteshipCreateOrderFee: 0,
  biteshipRatesCacheMinutes: 10,
  biteshipTrackingCacheMinutes: 15,
  dokuQrisThreshold: 100000,
  dokuQrisFlatBelow: 555,
  dokuQrisPercentAbove: 0.7,
  dokuQrisAboveAddVat: true,
  dokuVaDefaultFee: 4440,
  dokuVaBcaFee: 4995,
  dokuEwalletPercent: 1.665,
  dokuRetailFee: 5550,
  dokuPayoutFee: 0,
};

export const BITESHIP_PLANS = {
  STARTER: { label: 'Starter (Rp 0/bln)', monthlyRatesQuota: 0, monthlyTrackingQuota: 0, monthlyMapsQuota: 0 },
  GROW: { label: 'Grow (Rp 149.000/bln)', monthlyRatesQuota: 10000, monthlyTrackingQuota: 2000, monthlyMapsQuota: 50000 },
  SCALE: { label: 'Scale (Rp 999.000/bln)', monthlyRatesQuota: 50000, monthlyTrackingQuota: 10000, monthlyMapsQuota: 200000 },
};

export const ENTRY_TYPES = {
  EXPENSE: 'Pengeluaran',
  INCOME: 'Pemasukan Manual',
  TRANSFER: 'Transfer Antar Akun',
  ADJUSTMENT: 'Penyesuaian Opname',
};

export const ENTRY_CATEGORIES = {
  EXPENSE: [
    { key: 'API_INFRA', label: 'Biaya API, Server & SaaS (Hostinger/Ably/Tools)' },
    { key: 'PACKING', label: 'Packing & Pengemasan (Styrofoam/Oksigen/Plastik)' },
    { key: 'FARM_FEED', label: 'Operasional Farm (Pakan/Obat/Ketapang/Listrik)' },
    { key: 'HOST_COMMISSION', label: 'Gaji Staf & Komisi Host TikTok Live' },
    { key: 'DOA_REFUND', label: 'Garansi DOA, Penggantian & Refund Manual' },
    { key: 'SHIPPING_EXTRA', label: 'Selisih Ongkir / Karantina BKIPM' },
    { key: 'GATEWAY_BANK_FEE', label: 'Biaya Admin Bank / PPN Tambahan' },
    { key: 'MARKETING_ADS', label: 'Iklan & Promosi' },
    { key: 'OTHER_EXPENSE', label: 'Pengeluaran Lainnya' },
  ],
  INCOME: [
    { key: 'CAPITAL_INJECTION', label: 'Setoran Modal Tambahan' },
    { key: 'OFFLINE_SALE', label: 'Penjualan Offline / Tunai Non-Order' },
    { key: 'SHIPPING_REFUND', label: 'Refund Saldo Kurir / Biteship' },
    { key: 'OTHER_INCOME', label: 'Pemasukan Lainnya' },
  ],
  TRANSFER: [
    { key: 'TOPUP_BITESHIP', label: 'Top-up Deposit Biteship' },
    { key: 'INTERNAL_TRANSFER', label: 'Mutasi Transfer Rekening / Kas' },
  ],
  ADJUSTMENT: [
    { key: 'ADJUSTMENT_ADD', label: 'Penyesuaian Tambah (+)' },
    { key: 'ADJUSTMENT_SUB', label: 'Penyesuaian Kurang (-)' },
  ],
};

export const ALL_VALID_ENTRY_TYPES = new Set(Object.keys(ENTRY_TYPES));

export const CATEGORY_LABEL_MAP = Object.values(ENTRY_CATEGORIES)
  .flat()
  .reduce((acc, item) => {
    acc[item.key] = item.label;
    return acc;
  }, {});

export function getCategoryLabel(categoryKey) {
  return CATEGORY_LABEL_MAP[categoryKey] || categoryKey || '-';
}

export const BITESHIP_ENDPOINT_LABELS = {
  RATES: 'Cek Ongkir (/rates)',
  TRACKING: 'Lacak Resi (/trackings)',
  MAPS: 'Cari Area (/maps)',
  ORDER_DETAIL: 'Cek Order (/orders/:id)',
  CREATE_ORDER: 'Buat Pickup (/orders)',
};

export const BITESHIP_CACHE_STATUS_LABELS = {
  MISS_API_HIT: 'Hit API Biteship',
  CACHE_HIT: 'Hemat (Cache)',
  TERMINAL_CACHE: 'Hemat (Final)',
  ERROR: 'Gagal API',
};

export const ORDER_SOURCE_LABELS = {
  WEB: 'Website',
  TELEGRAM: 'Telegram Drop',
  TIKTOK_LIVE: 'TikTok Live',
};

export function formatIDR(value) {
  const n = Math.round(Number(value) || 0);
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(n);
}

export function formatSignedIDR(value) {
  const n = Math.round(Number(value) || 0);
  if (n > 0) return `+${formatIDR(n)}`;
  if (n < 0) return `-${formatIDR(Math.abs(n))}`;
  return formatIDR(0);
}

/**
 * Hitung estimasi potongan aktual DOKU berdasarkan konfigurasi tarif merchant.
 * @param {string|null} paymentMethod Key metode bayar (QRIS, VA_BCA, dst)
 * @param {number} grossTotal Nominal total yang dibayar pembeli ke DOKU
 * @param {object} setting FinanceSetting object
 * @returns {number} Estimasi potongan rupiah (dibulatkan ke atas)
 */
export function calculateEstimatedDokuFee(paymentMethod, grossTotal, setting = DEFAULT_FINANCE_SETTING) {
  const total = Math.round(Number(grossTotal) || 0);
  if (total <= 0) return 0;

  const cfg = { ...DEFAULT_FINANCE_SETTING, ...(setting || {}) };
  const method = String(paymentMethod || 'QRIS').toUpperCase();

  if (method === 'QRIS' || !paymentMethod) {
    if (total <= Number(cfg.dokuQrisThreshold || 100000)) {
      return Math.round(Number(cfg.dokuQrisFlatBelow || 0));
    }
    const baseRate = Number(cfg.dokuQrisPercentAbove || 0) / 100;
    const effectiveRate = cfg.dokuQrisAboveAddVat ? baseRate * 1.11 : baseRate;
    return Math.ceil(total * effectiveRate);
  }

  if (method === 'VA_BCA') {
    return Math.round(Number(cfg.dokuVaBcaFee || 0));
  }

  if (method.startsWith('VA_')) {
    return Math.round(Number(cfg.dokuVaDefaultFee || 0));
  }

  if (method.startsWith('EWALLET_') || method.startsWith('PAYLATER_')) {
    const rate = Number(cfg.dokuEwalletPercent || 0) / 100;
    return Math.ceil(total * rate);
  }

  if (method.startsWith('RETAIL_')) {
    return Math.round(Number(cfg.dokuRetailFee || 0));
  }

  return Math.round(Number(cfg.dokuQrisFlatBelow || 0));
}
