/**
 * 10 preset tema visual untuk membedakan tiap akun TikTok Live di panel admin.
 * Nilai key harus sinkron dengan selector [data-live-theme="<key>"] dan
 * [data-theme-swatch="<key>"] di tiktokLive.module.css.
 */
export const TIKTOK_LIVE_THEME_PRESETS = [
  {
    key: 'coral',
    name: 'Koral Senja',
    description: 'Oranye hangat & enerjik',
  },
  {
    key: 'ocean',
    name: 'Samudra Biru',
    description: 'Biru laut bersih & fokus',
  },
  {
    key: 'emerald',
    name: 'Zamrud Segar',
    description: 'Hijau zamrud tenang',
  },
  {
    key: 'violet',
    name: 'Violet Royal',
    description: 'Ungu royal kontras tinggi',
  },
  {
    key: 'rose',
    name: 'Mawar Fuchsia',
    description: 'Merah muda magenta tegas',
  },
  {
    key: 'amber',
    name: 'Emas Amber',
    description: 'Kuning keemasan hangat',
  },
  {
    key: 'teal',
    name: 'Toska Laguna',
    description: 'Biru toska sejuk',
  },
  {
    key: 'indigo',
    name: 'Indigo Malam',
    description: 'Indigo dalam profesional',
  },
  {
    key: 'crimson',
    name: 'Merah Delima',
    description: 'Merah ruby berkarakter',
  },
  {
    key: 'slate',
    name: 'Grafit Baja',
    description: 'Abu baja netral minimalis',
  },
];

const THEME_MAP = new Map(TIKTOK_LIVE_THEME_PRESETS.map((preset) => [preset.key, preset]));

/**
 * Mengambil objek preset tema berdasarkan key, atau null jika belum diatur / tidak valid.
 */
export function getTikTokLiveTheme(key) {
  if (!key || typeof key !== 'string') return null;
  return THEME_MAP.get(key.trim().toLowerCase()) || null;
}

/**
 * Validasi input themePreset dari API (allowlist 10 preset atau kosong/null).
 */
export function normalizeTikTokLiveTheme(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { ok: true, value: null, error: null };
  }
  const cleaned = String(raw).trim().toLowerCase();
  if (!THEME_MAP.has(cleaned)) {
    return { ok: false, value: null, error: 'Preset tema akun TikTok tidak valid.' };
  }
  return { ok: true, value: cleaned, error: null };
}
