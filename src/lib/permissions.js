import prisma from '@/lib/prisma';
import { requireUser } from '@/lib/auth';

/**
 * Master Definisi Hak Akses Sistem (Filament-Style Granular CRUD Matrix)
 * Dikelompokkan per modul ERP dengan aksi spesifik dan widget dashboard.
 */
export const SYSTEM_PERMISSIONS = [
  {
    module: 'dashboard',
    moduleLabel: 'Dashboard & Ringkasan Eksekutif',
    description: 'Hak akses halaman ikhtisar dan kontrol visibilitas widget metrik kartu KPI.',
    permissions: [
      {
        key: 'dashboard:view',
        action: 'view',
        label: 'Akses Menu Dashboard',
        description: 'Membuka dan melihat ringkasan overview dashboard admin.',
      },
      {
        key: 'dashboard:kpi_revenue',
        action: 'widget',
        label: 'Widget Total Omset',
        description: 'Melihat kartu metrik nominal total omset & pendapatan toko.',
      },
      {
        key: 'dashboard:kpi_orders',
        action: 'widget',
        label: 'Widget Total Pesanan',
        description: 'Melihat kartu jumlah transaksi pesanan dan alert pesanan baru.',
      },
      {
        key: 'dashboard:kpi_products',
        action: 'widget',
        label: 'Widget Katalog & Stok',
        description: 'Melihat kartu total ikan dan alert stok cupang menipis/habis.',
      },
      {
        key: 'dashboard:kpi_users',
        action: 'widget',
        label: 'Widget Total Pengguna',
        description: 'Melihat kartu statistik jumlah customer dan pengguna terdaftar.',
      },
    ],
  },
  {
    module: 'orders',
    moduleLabel: 'Manajemen Pesanan (Orders)',
    description: 'Hak akses pengelolaan transaksi pembelian, status pembayaran, dan pembatalan.',
    permissions: [
      {
        key: 'orders:view',
        action: 'view',
        label: 'Lihat Daftar & Detail Pesanan',
        description: 'Melihat daftar pesanan masuk dan detail item yang dibeli.',
      },
      {
        key: 'orders:update',
        action: 'update',
        label: 'Ubah Status Pesanan',
        description: 'Memperbarui status pesanan (Processing, Shipped, Completed).',
      },
      {
        key: 'orders:cancel',
        action: 'delete',
        label: 'Batalkan Pesanan',
        description: 'Membatalkan pesanan dan mengembalikan kuantitas stok.',
      },
      {
        key: 'orders:export',
        action: 'custom',
        label: 'Ekspor Data Pesanan',
        description: 'Mengunduh rekap riwayat pesanan ke file spreadsheet.',
      },
    ],
  },
  {
    module: 'shipping',
    moduleLabel: 'Logistik & Pengiriman (Shipping)',
    description: 'Hak akses operasional ekspedisi, request penjemputan paket, dan cetak resi kurir.',
    permissions: [
      {
        key: 'shipping:view',
        action: 'view',
        label: 'Lihat Status Ekspedisi & Resi',
        description: 'Melihat nomor waybill/AWB dan pelacakan kurir Biteship.',
      },
      {
        key: 'shipping:pickup',
        action: 'create',
        label: 'Panggil Kurir (Request Pickup)',
        description: 'Melakukan pemesanan penjemputan kurir Biteship (single & bulk).',
      },
      {
        key: 'shipping:label',
        action: 'custom',
        label: 'Cetak Label Thermal & Resi',
        description: 'Mencetak label alamat dan barcode resi thermal siap tempel.',
      },
      {
        key: 'shipping:packing',
        action: 'custom',
        label: 'Packing & Verifikasi Resi',
        description: 'Membuka menu packing gudang dan memverifikasi barcode resi via kamera smartphone.',
      },
    ],
  },
  {
    module: 'products',
    moduleLabel: 'Katalog Produk & Stok (Products)',
    description: 'Hak akses penambahan ikan cupang, update stok varian ukuran, dan import massal.',
    permissions: [
      {
        key: 'products:view',
        action: 'view',
        label: 'Lihat Katalog Produk',
        description: 'Melihat daftar ikan cupang, stok ukuran, dan harga jual.',
      },
      {
        key: 'products:create',
        action: 'create',
        label: 'Tambah Produk Baru',
        description: 'Menambahkan ikan cupang baru ke etalase.',
      },
      {
        key: 'products:update',
        action: 'update',
        label: 'Edit Produk & Stok',
        description: 'Mengubah deskripsi, harga, galeri foto, dan kuantitas stok.',
      },
      {
        key: 'products:delete',
        action: 'delete',
        label: 'Hapus / Arsip Produk',
        description: 'Menghapus atau mengarsipkan produk dari katalog.',
      },
      {
        key: 'products:import',
        action: 'custom',
        label: 'Bulk Import Excel & ZIP',
        description: 'Unggah massal data via Excel dan ekstraksi folder foto ZIP.',
      },
    ],
  },
  {
    module: 'events',
    moduleLabel: 'Promo & Banner Web (Events)',
    description: 'Hak akses penjadwalan banner event promo, flash sale, dan kampanye etalase web.',
    permissions: [
      {
        key: 'events:view',
        action: 'view',
        label: 'Lihat Daftar Event Banner',
        description: 'Melihat daftar promo event dan jadwal aktif banner.',
      },
      {
        key: 'events:create',
        action: 'create',
        label: 'Tambah Event Banner Baru',
        description: 'Membuat banner kampanye promosi baru.',
      },
      {
        key: 'events:update',
        action: 'update',
        label: 'Edit Data Event Banner',
        description: 'Mengubah judul, link target, foto, dan status aktif banner.',
      },
      {
        key: 'events:delete',
        action: 'delete',
        label: 'Hapus Event Banner',
        description: 'Menghapus banner kampanye promo dari sistem.',
      },
    ],
  },
  {
    module: 'telegram',
    moduleLabel: 'Broadcast Telegram Bot',
    description: 'Hak akses integrasi bot channel Telegram untuk siaran drop ikan dan promo.',
    permissions: [
      {
        key: 'telegram:view',
        action: 'view',
        label: 'Lihat Riwayat & Status Telegram',
        description: 'Melihat sesi event broadcast, daftar produk drop, dan status pesan bot.',
      },
      {
        key: 'telegram:manage',
        action: 'manage',
        label: 'Kirim Siaran Drop & Atur Bot',
        description: 'Membuat sesi broadcast baru, kirim drop ikan ke Telegram, dan ubah pengaturan bot.',
      },
    ],
  },
  {
    module: 'tiktok',
    moduleLabel: 'TikTok Live Commerce',
    description: 'Hak akses pengelolaan transaksi live shopping, keranjang deal, dan akun host.',
    permissions: [
      {
        key: 'tiktok:view',
        action: 'view',
        label: 'Lihat Dashboard TikTok Live',
        description: 'Melihat rekap transaksi deal live, keranjang pembeli, dan status pesanan live.',
      },
      {
        key: 'tiktok:manage',
        action: 'manage',
        label: 'Kelola Deal & Sinkronisasi Live',
        description: 'Membuat keranjang live baru, input deal pembeli, tag harga live, dan sinkronisasi ke pesanan.',
      },
    ],
  },
  {
    module: 'reports',
    moduleLabel: 'Laporan & Finansial (Reports)',
    description: 'Hak akses grafik analisa omset penjualan dan ekspor akuntansi.',
    permissions: [
      {
        key: 'reports:view',
        action: 'view',
        label: 'Lihat Laporan Penjualan',
        description: 'Melihat grafik omset, tren transaksi harian, dan metrik revenue.',
      },
      {
        key: 'reports:export',
        action: 'custom',
        label: 'Ekspor Rekap Excel',
        description: 'Mengunduh laporan transaksi dalam workbook Excel lengkap.',
      },
    ],
  },
  {
    module: 'users',
    moduleLabel: 'Pengguna & Akun (Users)',
    description: 'Hak akses data pengguna pelanggan dan administrasi profil staf.',
    permissions: [
      {
        key: 'users:view',
        action: 'view',
        label: 'Lihat Daftar Pengguna',
        description: 'Melihat akun customer, email, nomor telepon, dan status verifikasi.',
      },
      {
        key: 'users:update',
        action: 'update',
        label: 'Ubah Data & Tetapkan Role',
        description: 'Memperbarui data pengguna dan menetapkan role jabatan akun.',
      },
      {
        key: 'users:delete',
        action: 'delete',
        label: 'Hapus Akun Pengguna',
        description: 'Menghapus akun pengguna dari database.',
      },
    ],
  },
  {
    module: 'roles',
    moduleLabel: 'Master Role & Hak Akses (RBAC)',
    description: 'Hak akses tingkat tinggi untuk konfigurasi struktur wewenang dan izin operasional.',
    permissions: [
      {
        key: 'roles:view',
        action: 'view',
        label: 'Lihat Master Role',
        description: 'Melihat daftar role jabatan dan ringkasan hak akses aktif.',
      },
      {
        key: 'roles:create',
        action: 'create',
        label: 'Tambah Role Baru',
        description: 'Membuat role kustom baru dari form awal.',
      },
      {
        key: 'roles:update',
        action: 'update',
        label: 'Konfigurasi Saklar Hak Akses',
        description: 'Mengatur saklar ON/OFF izin setiap modul dan aksi CRUD.',
      },
      {
        key: 'roles:delete',
        action: 'delete',
        label: 'Hapus Role',
        description: 'Menghapus role kustom yang sudah tidak dipakai user.',
      },
    ],
  },
  {
    module: 'chat',
    moduleLabel: 'Pusat Pesan & Live Chat',
    description: 'Hak akses untuk membalas pesan customer dan mengelola template pertanyaan cepat.',
    permissions: [
      {
        key: 'chat:view',
        action: 'view',
        label: 'Lihat Percakapan Chat',
        description: 'Melihat riwayat percakapan dan inbox customer.',
      },
      {
        key: 'chat:reply',
        action: 'update',
        label: 'Balas Pesan Customer',
        description: 'Mengirimkan pesan balasan langsung ke customer.',
      },
      {
        key: 'chat:templates',
        action: 'manage',
        label: 'Kelola Template Pertanyaan',
        description: 'Menambah, mengubah, dan menghapus template pertanyaan cepat.',
      },
    ],
  },
  {
    module: 'tasks',
    moduleLabel: 'Task Board',
    description: 'Hak akses pembuatan, pembaruan status, edit, dan penghapusan kartu tugas di halaman /tasks.',
    permissions: [
      {
        key: 'tasks:view',
        action: 'view',
        label: 'Lihat Board & Daftar Tugas',
        description: 'Membuka halaman /tasks dan melihat kartu tugas beserta detail SOP.',
      },
      {
        key: 'tasks:overview_view',
        action: 'view',
        label: 'Lihat Grafik & Ringkasan Operasional',
        description: 'Mengakses halaman grafik dan ringkasan Board Tugas, Kartu Stok Packing, serta Kartu Stok Ikan & Farm.',
      },
      {
        key: 'tasks:create',
        action: 'create',
        label: 'Buat Tugas Baru (Create)',
        description: 'Menambahkan kartu tugas rutin atau dadakan baru di Trello Board.',
      },
      {
        key: 'tasks:update',
        action: 'update',
        label: 'Edit & Pindah Status Tugas (Update)',
        description: 'Mengubah isi kartu tugas, memindahkan kolom status, atau menandai selesai.',
      },
      {
        key: 'tasks:delete',
        action: 'delete',
        label: 'Hapus Tugas (Delete)',
        description: 'Menghapus kartu tugas operasional dari board.',
      },
      {
        key: 'tasks:reports',
        action: 'view',
        label: 'Lihat Laporan Kinerja Task',
        description: 'Mengakses menu Laporan tugas per Divisi dan per PIC.',
      },
      {
        key: 'tasks:packing_view',
        action: 'view',
        label: 'Akses Menu Kartu Stok Packing',
        description: 'Menampilkan dan mengakses modul Kartu Stok Packing di halaman /tasks.',
      },
      {
        key: 'tasks:breeding_view',
        action: 'view',
        label: 'Akses Penuh Kartu Stok Ikan & Farm (Semua Tab)',
        description: 'Menampilkan seluruh tab Program Breeding, Kolam/Lubukan, dan Rak Ikan (izin penuh view).',
      },
      {
        key: 'tasks:breeding_program_view',
        action: 'view',
        label: 'Lihat Tab Program Breeding (Ember Media)',
        description: 'Melihat siklus pairing indukan di ember media dan perkiraan telur menetas.',
      },
      {
        key: 'tasks:breeding_program_manage',
        action: 'update',
        label: 'Kelola Program Breeding & Tuang ke Lubukan',
        description: 'Membuat/mengedit program pairing ember dan menuang burayak menetas ke lubukan.',
      },
      {
        key: 'tasks:pond_view',
        action: 'view',
        label: 'Lihat Tab Kolam & Lubukan (Divisi Kolam)',
        description: 'Melihat kartu lubukan, jumlah populasi ikan, dan umur pembesaran.',
      },
      {
        key: 'tasks:pond_manage',
        action: 'update',
        label: 'Kelola Lubukan & Pindah ke Rak Ikan',
        description: 'CRUD kartu lubukan, catat afkir/mati, dan transfer ikan ke blok rak isolasi.',
      },
      {
        key: 'tasks:rack_view',
        action: 'view',
        label: 'Lihat Tab Rak Ikan & Preview Katalog (Divisi Rak)',
        description: 'Melihat stok blok rak mutasi/siap jual beserta preview produk katalog dan asal stok.',
      },
      {
        key: 'tasks:rack_manage',
        action: 'update',
        label: 'Kelola Blok Rak, Mutasi & Status Siap Jual',
        description: 'Mengelola kartu rak ikan, status mutasi/karantina/siap jual, dan mortalitas rak.',
      },
      {
        key: 'tasks:rack_inject',
        action: 'create',
        label: 'Suntik / Transfer Stok Rak ke Katalog Produk',
        description: 'Wewenang memindahkan stok ikan siap jual dari rak ke produk di katalog admin.',
      },
    ],
  },
  {
    module: 'schedules',
    moduleLabel: 'Schedule & Variabel Shift Kerja',
    description: 'Hak akses CRUD variabel shift induk dan jadwal operasional per jam di halaman /tasks.',
    permissions: [
      {
        key: 'schedules:view',
        action: 'view',
        label: 'Lihat Jadwal & Shift Kerja',
        description: 'Melihat jadwal harian per jam dan daftar variabel shift farm.',
      },
      {
        key: 'schedules:create',
        action: 'create',
        label: 'Tambah Shift & Jadwal (Create)',
        description: 'Membuat variabel shift induk baru dan menambahkan jadwal per jam.',
      },
      {
        key: 'schedules:update',
        action: 'update',
        label: 'Edit Shift & Jadwal (Update)',
        description: 'Mengubah jam shift, nama shift, serta isi jadwal harian.',
      },
      {
        key: 'schedules:delete',
        action: 'delete',
        label: 'Hapus Shift & Jadwal (Delete)',
        description: 'Menghapus variabel shift beserta jadwal per jam terkait.',
      },
    ],
  },
  {
    module: 'finance',
    moduleLabel: 'Finance & Rekonsiliasi Kas',
    description: 'Hak akses ruang kerja /finance untuk saldo rekening, settlement DOKU, log API Biteship, dan pembukuan biaya.',
    permissions: [
      {
        key: 'finance:view',
        action: 'view',
        label: 'Akses Dashboard Finance',
        description: 'Membuka ruang kerja /finance dan melihat posisi kas, log Biteship, serta breakdown order.',
      },
      {
        key: 'finance:reconcile',
        action: 'update',
        label: 'Settlement DOKU & Opname Saldo',
        description: 'Mencatat pencairan DOKU ke bank, rekonsiliasi ongkir, dan opname saldo rekening nyata.',
      },
      {
        key: 'finance:expenses',
        action: 'create',
        label: 'Catat Pengeluaran & Mutasi Kas',
        description: 'Menambah/menghapus catatan pengeluaran API/farm/packing, pemasukan manual, dan transfer antar akun.',
      },
      {
        key: 'finance:accounts',
        action: 'manage',
        label: 'Kelola Rekening & Kantong Kas',
        description: 'Menambah, mengubah nama, atau mengatur saldo awal rekening bank dan dompet.',
      },
      {
        key: 'finance:settings',
        action: 'manage',
        label: 'Atur Tarif DOKU & API Biteship',
        description: 'Mengubah tarif QRIS/VA, PPN, paket Biteship, dan durasi cache penghemat kuota.',
      },
      {
        key: 'finance:export',
        action: 'custom',
        label: 'Ekspor Buku Keuangan Excel',
        description: 'Mengunduh workbook Excel rekap transaksi, settlement, pengeluaran, dan log API.',
      },
    ],
  },
];

export const ALL_PERMISSION_KEYS = SYSTEM_PERMISSIONS.flatMap((m) =>
  m.permissions.map((p) => p.key)
);

import { LEGACY_ALIASES, checkPermissionMatch, PERMISSION_IMPLICATIONS, getFirstAccessibleAdminRoute } from '@/lib/permission-utils';
export { LEGACY_ALIASES, checkPermissionMatch, PERMISSION_IMPLICATIONS, getFirstAccessibleAdminRoute };

// Cache in-memory role permissions (TTL 30 detik untuk mitigasi load database)
const roleCache = new Map();
const CACHE_TTL_MS = 30_000;

export function invalidateRoleCache(slug) {
  if (slug) {
    roleCache.delete(slug);
  } else {
    roleCache.clear();
  }
}

/**
 * Memastikan default system roles ('admin' & 'customer') ada di database.
 */
export async function ensureSystemRoles() {
  try {
    const adminRole = await prisma.role.findUnique({ where: { slug: 'admin' } });
    if (!adminRole) {
      await prisma.role.create({
        data: {
          name: 'Administrator',
          slug: 'admin',
          description: 'Akses penuh tanpa batas ke seluruh modul dan aksi sistem (Superadmin).',
          color: '#FF6B35',
          permissions: ALL_PERMISSION_KEYS,
          isSystem: true,
        },
      });
    } else {
      // Pastikan admin selalu memiliki ALL_PERMISSION_KEYS terbaru dan warna brand
      const existing = Array.isArray(adminRole.permissions) ? adminRole.permissions : [];
      const hasAll = ALL_PERMISSION_KEYS.every((k) => existing.includes(k));
      const needsColorUpdate = !adminRole.color || adminRole.color === '#3B82F6';
      if (!hasAll || needsColorUpdate) {
        await prisma.role.update({
          where: { slug: 'admin' },
          data: {
            permissions: ALL_PERMISSION_KEYS,
            ...(needsColorUpdate ? { color: '#FF6B35' } : {}),
          },
        });
        invalidateRoleCache('admin');
      }
    }

    const customerRole = await prisma.role.findUnique({ where: { slug: 'customer' } });
    if (!customerRole) {
      await prisma.role.create({
        data: {
          name: 'Customer',
          slug: 'customer',
          description: 'Pelanggan standar toko SUMDE BETTA (tanpa akses panel admin).',
          color: '#64748B',
          permissions: [],
          isSystem: true,
        },
      });
    } else if (!customerRole.color || customerRole.color === '#3B82F6') {
      await prisma.role.update({
        where: { slug: 'customer' },
        data: { color: '#64748B' },
      });
      invalidateRoleCache('customer');
    }
  } catch (err) {
    console.error('Error saat ensureSystemRoles:', err.message);
  }
}

/**
 * Mengambil daftar permission keys untuk suatu role slug.
 * Superadmin 'admin' selalu mendapat seluruh permission.
 */
export async function getRolePermissions(roleSlug) {
  if (!roleSlug || roleSlug === 'customer') {
    return [];
  }
  if (roleSlug === 'admin') {
    return ALL_PERMISSION_KEYS;
  }

  const cached = roleCache.get(roleSlug);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.permissions;
  }

  const role = await prisma.role.findUnique({ where: { slug: roleSlug } });
  if (!role) {
    return [];
  }

  const perms = Array.isArray(role.permissions) ? role.permissions : [];
  roleCache.set(roleSlug, { permissions: perms, timestamp: Date.now() });
  return perms;
}


/**
 * Mengecek apakah role memiliki permission tertentu.
 */
export async function hasPermission(roleSlug, permissionKey) {
  if (!roleSlug) return false;
  if (roleSlug === 'admin') return true; // Superadmin bypass

  const perms = await getRolePermissions(roleSlug);
  return checkPermissionMatch(perms, permissionKey);
}

/**
 * Guard endpoint API berbasis Permission.
 * Mengembalikan session jika diizinkan, atau melempar error status 401/403 jika ditolak.
 * 
 * @param {Request} request Next.js request
 * @param {string|string[]} requiredPermission Key permission atau array of keys (OR)
 */
export async function requirePermission(request, requiredPermission) {
  const session = await requireUser(request);

  if (session.role === 'admin') {
    return session; // Superadmin wildcard
  }

  const perms = await getRolePermissions(session.role);

  const isAllowed = Array.isArray(requiredPermission)
    ? requiredPermission.some((p) => checkPermissionMatch(perms, p))
    : checkPermissionMatch(perms, requiredPermission);

  if (!isAllowed) {
    const permLabel = Array.isArray(requiredPermission)
      ? requiredPermission.join(' atau ')
      : requiredPermission;
    const err = new Error(`Akses ditolak: Anda tidak memiliki izin (${permLabel}).`);
    err.status = 403;
    throw err;
  }

  return session;
}

/**
 * Guard untuk endpoint GET internal (/tasks, /schedules) yang mengizinkan
 * superadmin dan seluruh staf internal (role non-customer dengan minimal 1 izin).
 */
export async function requireInternalStaff(request) {
  const session = await requireUser(request);

  if (session.role === 'admin') {
    return session;
  }

  if (session.role === 'customer') {
    const err = new Error('Akses ditolak: Halaman khusus tim internal.');
    err.status = 403;
    throw err;
  }

  const perms = await getRolePermissions(session.role);
  if (perms.length === 0) {
    const err = new Error('Akses ditolak: Role belum memiliki hak akses modul.');
    err.status = 403;
    throw err;
  }

  return session;
}
