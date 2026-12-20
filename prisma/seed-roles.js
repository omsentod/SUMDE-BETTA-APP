import pkg from '@prisma/client';

const { PrismaClient } = pkg;
const prisma = new PrismaClient();

export const ALL_SYSTEM_PERMISSIONS = [
  'dashboard:view',
  'dashboard:kpi_revenue',
  'dashboard:kpi_orders',
  'dashboard:kpi_products',
  'dashboard:kpi_users',
  'orders:view',
  'orders:update',
  'orders:cancel',
  'orders:export',
  'shipping:view',
  'shipping:pickup',
  'shipping:label',
  'shipping:packing',
  'products:view',
  'products:create',
  'products:update',
  'products:delete',
  'products:import',
  'events:view',
  'events:create',
  'events:update',
  'events:delete',
  'telegram:view',
  'telegram:manage',
  'tiktok:view',
  'tiktok:manage',
  'reports:view',
  'reports:export',
  'users:view',
  'users:update',
  'users:delete',
  'roles:view',
  'roles:create',
  'roles:update',
  'roles:delete',
  'chat:view',
  'chat:reply',
  'chat:templates',
  'tasks:view',
  'tasks:overview_view',
  'tasks:create',
  'tasks:update',
  'tasks:delete',
  'tasks:reports',
  'tasks:packing_view',
  'tasks:breeding_view',
  'tasks:breeding_program_view',
  'tasks:breeding_program_manage',
  'tasks:pond_view',
  'tasks:pond_manage',
  'tasks:rack_view',
  'tasks:rack_manage',
  'tasks:rack_inject',
  'schedules:view',
  'schedules:create',
  'schedules:update',
  'schedules:delete',
  'finance:view',
  'finance:reconcile',
  'finance:expenses',
  'finance:accounts',
  'finance:settings',
  'finance:export',
];

export const REAL_ROLES = [
  {
    name: 'Administrator',
    slug: 'admin',
    description: 'Akses penuh tanpa batas ke seluruh modul sistem (Superadmin).',
    color: '#FF6B35',
    permissions: ALL_SYSTEM_PERMISSIONS,
    isSystem: true,
  },
  {
    name: 'Customer',
    slug: 'customer',
    description: 'Pelanggan standar toko SUMDE BETTA (tanpa akses panel admin).',
    color: '#64748B',
    permissions: [],
    isSystem: true,
  },
  {
    name: 'Breeder & Kolam',
    slug: 'breeder',
    description: 'Tim pemijahan indukan, perawatan kolam lubukan, dan pemeliharaan air farm.',
    color: '#059669',
    permissions: [
      'tasks:view',
      'tasks:overview_view',
      'tasks:update',
      'tasks:breeding_view',
      'tasks:breeding_program_view',
      'tasks:breeding_program_manage',
      'tasks:pond_view',
      'tasks:pond_manage',
      'schedules:view',
    ],
    isSystem: false,
  },
  {
    name: 'Farm Keeper & QC',
    slug: 'farm_keeper',
    description: 'Penjaga kualitas ikan, rak isolasi/mutasi, grading, dan suntik stok ke etalase toko.',
    color: '#7C3AED',
    permissions: [
      'tasks:view',
      'tasks:overview_view',
      'tasks:update',
      'tasks:breeding_view',
      'tasks:pond_view',
      'tasks:rack_view',
      'tasks:rack_manage',
      'tasks:rack_inject',
      'products:view',
      'schedules:view',
    ],
    isSystem: false,
  },
  {
    name: 'Gudang & Packing',
    slug: 'gudang_packing',
    description: 'Tim packing ikan hidup, stok material kardus/oksigen, cetak label, dan serah terima kurir.',
    color: '#2563EB',
    permissions: [
      'orders:view',
      'orders:update',
      'shipping:view',
      'shipping:label',
      'shipping:packing',
      'shipping:pickup',
      'tasks:view',
      'tasks:overview_view',
      'tasks:update',
      'tasks:packing_view',
      'schedules:view',
    ],
    isSystem: false,
  },
  {
    name: 'CS & Live Toko',
    slug: 'cs_live',
    description: 'Admin chat pelanggan, konsultasi ikan, dan operasional TikTok Live Commerce.',
    color: '#E11D48',
    permissions: [
      'orders:view',
      'chat:view',
      'chat:reply',
      'chat:templates',
      'tiktok:view',
      'tiktok:manage',
      'tasks:view',
      'tasks:update',
      'schedules:view',
    ],
    isSystem: false,
  },
];

async function main() {
  console.log('Seeding master Role (divisi operasional)...');

  for (const role of REAL_ROLES) {
    const existing = await prisma.role.findUnique({ where: { slug: role.slug } });

    if (!existing) {
      await prisma.role.create({ data: role });
      console.log(`+ Created role: ${role.name} (${role.slug}) [${role.color}]`);
    } else if (role.slug === 'admin') {
      await prisma.role.update({
        where: { slug: 'admin' },
        data: {
          permissions: role.permissions,
          ...(!existing.color || existing.color === '#3B82F6' ? { color: role.color } : {}),
        },
      });
      console.log(`~ Synced system role: ${role.name} (${role.slug})`);
    } else if (role.slug === 'customer' && (!existing.color || existing.color === '#3B82F6')) {
      await prisma.role.update({
        where: { slug: 'customer' },
        data: { color: role.color },
      });
      console.log(`~ Synced system role: ${role.name} (${role.slug})`);
    } else {
      console.log(`= Kept existing role: ${existing.name} (${existing.slug})`);
    }
  }

  console.log('Seed Role selesai (data user, task, produk, dan event tidak diubah).');
}

main()
  .catch((err) => {
    console.error('Error seeding roles:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
