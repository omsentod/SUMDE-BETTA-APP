// Mock / Dummy Data untuk Prototyping Task Manager Workspace & ERP Farm SUMDE BETTA
// Data ini merefleksikan operasional harian terpadu SUMDE BETTA:
// 1. Agenda Tugas Harian: Rutin Kerja (Recurring) vs Dadakan (Ad-hoc)
// 2. Divisi Produksi & Breeder (Siklus Lubuk/Burayak)
// 3. Divisi Farm Keeper / Penjaga Stok Farm (Quality Control, Grooming, Gatekeeper Rilis Toko)
// 4. Divisi Gudang & Packing (Kartu Stok Kardus, Biaya Bahan Packing, Fulfillment)
// 5. Divisi Farm Care & Kolam Rutin

export const STAFF_MEMBERS = [
  { id: 'staff-1', name: 'Budi Pratama', role: 'Head Breeder', initial: 'BP' },
  { id: 'staff-2', name: 'Andi Saputra', role: 'Staf Gudang & Packing', initial: 'AS' },
  { id: 'staff-3', name: 'Rian Setiawan', role: 'Farm Keeper & QC', initial: 'RS' },
  { id: 'staff-4', name: 'Siti Rahma', role: 'Customer Service & Toko', initial: 'SR' },
];

export const DIVISIONS = [
  { id: 'ALL', label: 'Semua Divisi' },
  { id: 'BREEDER', label: 'Breeder & Produksi' },
  { id: 'FARM_KEEPER', label: 'Penjaga Stok Farm (QC)' },
  { id: 'STORE', label: 'Gudang & Packing' },
  { id: 'INVENTORY', label: 'Kartu Stok & Logistik' },
  { id: 'FARM_CARE', label: 'Farm Care & Kolam' },
];

export const INITIAL_TASKS = [
  // 1. Gudang & Toko (Tugas Rutin Harian)
  {
    id: 'task-001',
    title: 'Verifikasi Packing & Scan Resi Pesanan Hari Ini',
    description: 'Pastikan tabung oksigen cukup & label resi thermal tertempel rapi di styrofoam box.',
    division: 'STORE',
    taskType: 'ROUTINE', // ROUTINE: Muncul setiap hari kerja
    routineSchedule: 'Setiap Hari Kerja (14:00 WIB)',
    priority: 'URGENT',
    status: 'TODO',
    dueDate: 'Hari Ini, 15:00 WIB',
    assignedTo: STAFF_MEMBERS[1], // Andi
    systemMetric: {
      key: 'PACKING_PENDING',
      count: 16,
      unit: 'Paket Menunggu Packing',
      isLive: true,
    },
    actionRoute: '/admin/packing/scan',
    actionLabel: 'Buka Scanner Packing',
    location: 'Meja Packing Gudang 1',
  },

  // 2. Gudang & Ekspedisi (Tugas Rutin Harian)
  {
    id: 'task-002',
    title: 'Serah Terima Paket Siap Kirim ke Kurir Biteship',
    description: 'Hitung total koli paket bersama kurir dan minta tanda tangan manifest pickup.',
    division: 'STORE',
    taskType: 'ROUTINE',
    routineSchedule: 'Setiap Hari Kerja (16:30 WIB)',
    priority: 'HIGH',
    status: 'TODO',
    dueDate: 'Hari Ini, 17:00 WIB',
    assignedTo: STAFF_MEMBERS[1], // Andi
    systemMetric: {
      key: 'READY_FOR_PICKUP',
      count: 16,
      unit: 'Paket Siap Diserahkan',
      isLive: true,
    },
    actionRoute: '/admin/orders?status=PAID',
    actionLabel: 'Lihat Daftar Ekspedisi',
    location: 'Area Loading Depan',
  },

  // 3. Customer Service (Tugas Rutin Harian)
  {
    id: 'task-003',
    title: 'Balas Chat Masuk & Konsultasi Pelanggan Toko',
    description: 'Respon pertanyaan spesifikasi form ikan, ketersediaan pengiriman luar pulau, dan live chat.',
    division: 'STORE',
    taskType: 'ROUTINE',
    routineSchedule: 'Setiap Hari Kerja (Berkala)',
    priority: 'NORMAL',
    status: 'IN_PROGRESS',
    dueDate: 'Hari Ini, Berkala',
    assignedTo: STAFF_MEMBERS[3], // Siti
    systemMetric: {
      key: 'UNREAD_CHAT',
      count: 5,
      unit: 'Pesan Belum Dibalas',
      isLive: true,
    },
    actionRoute: '/admin/chat',
    actionLabel: 'Buka Chat Pelanggan',
    location: 'Ruang Admin & CS',
  },

  // 4. Breeder / Produksi (Tugas Dadakan / Khusus Hari Ini - Otomatis URGENT)
  {
    id: 'task-004',
    title: 'Cek Busa Telur & Angkat Indukan Betina (Lubuk A-02)',
    description: 'Periksa busa di bawah plastik. Jika sudah ada telur turun, segera pindahkan indukan betina ke wadah pemulihan.',
    division: 'BREEDER',
    taskType: 'ADHOC', // ADHOC: Tugas dadakan hari ini (Otomatis Mendesak)
    priority: 'URGENT',
    status: 'TODO',
    dueDate: 'Hari Ini, Segera (Mendesak)',
    assignedTo: STAFF_MEMBERS[0], // Budi
    batchInfo: {
      code: 'LUB-2026-03-A',
      strain: 'Avatar Gordon F3',
      stage: 'PAIRING (H+2)',
      sire: 'AG-Male #04 (Copper Gene)',
      dam: 'AG-Female #11',
    },
    location: 'Kolam Terpal A-02 (Rak 1)',
  },

  // 5. Breeder / Produksi (Tugas Rutin Harian)
  {
    id: 'task-005',
    title: 'Pemberian Pakan Artemia Burayak Usia 10 Hari',
    description: 'Teteskan suspensi artemia hidup yang sudah disaring bersih dan bebas cangkang secara merata.',
    division: 'BREEDER',
    taskType: 'ROUTINE',
    routineSchedule: 'Setiap Hari Kerja (08:00 WIB)',
    priority: 'NORMAL',
    status: 'COMPLETED',
    dueDate: 'Hari Ini, 08:00 WIB',
    assignedTo: STAFF_MEMBERS[0], // Budi
    batchInfo: {
      code: 'LUB-2026-02-D',
      strain: 'Super Red Halfmoon',
      stage: 'NURSERY (Usia 10 Hari)',
      sire: 'SR-HM #01',
      dam: 'SR-HM #03',
    },
    location: 'Bak Fiber 1 (Nursery Room)',
    completedAt: '08:15 WIB',
  },

  // 6. Farm Keeper / QC (Tugas Dadakan: Gatekeeper Suntik Stok ke Toko - Otomatis URGENT)
  {
    id: 'task-006',
    title: 'Grading Fisik & QC Karantina 12 Ekor Koi Galaxy Siap Rilis Web',
    description: 'Pastikan ikan adaptasi pelet, bebas jamur, dan ambil video flaring sebelum rilis/suntik stok ke etalase toko.',
    division: 'FARM_KEEPER',
    taskType: 'ADHOC',
    priority: 'URGENT',
    status: 'IN_PROGRESS',
    dueDate: 'Hari Ini, Segera (Mendesak)',
    assignedTo: STAFF_MEMBERS[2], // Rian (Farm Keeper)
    batchInfo: {
      code: 'LUB-2026-01-B',
      strain: 'Multicolor Koi Galaxy',
      stage: 'QC & GROOMING SELESAI',
      targetCount: '12 Ekor Grade A Siap Live',
    },
    actionRoute: '#qc-gatekeeper',
    actionLabel: 'Buka Gerbang QC Farm',
    location: 'Rak Soliter Karantina Blok C',
  },

  // 7. Kartu Stok & Logistik (Tugas Rutin Harian)
  {
    id: 'task-007',
    title: 'Stock Opname Harian Material Kardus & Box Packing',
    description: 'Cek sisa fisik kardus styrofoam S/M dan tabung oksigen setelah aktivitas packing sesi siang.',
    division: 'INVENTORY',
    taskType: 'ROUTINE',
    routineSchedule: 'Setiap Hari Kerja (16:30 WIB)',
    priority: 'NORMAL',
    status: 'TODO',
    dueDate: 'Hari Ini, 16:30 WIB',
    assignedTo: STAFF_MEMBERS[1], // Andi
    alertBadge: 'Styrofoam M Kritis (Sisa 15 Pcs)',
    actionRoute: '#packing-stock',
    actionLabel: 'Buka Kartu Stok Kardus',
    location: 'Gudang Material Packing',
  },

  // 8. Kartu Stok & Logistik (Tugas Dadakan Kritis)
  {
    id: 'task-008',
    title: 'Pesan Kardus Box Standar & Refill Tabung Oksigen',
    description: 'Stok styrofoam M menipis di bawah safety stock (15 pcs). Segera order 100 pcs ke supplier box.',
    division: 'INVENTORY',
    taskType: 'ADHOC',
    priority: 'URGENT',
    status: 'TODO',
    dueDate: 'Hari Ini, 12:00 WIB',
    assignedTo: STAFF_MEMBERS[1], // Andi
    alertBadge: 'Safety Stock Warning',
    location: 'Logistik Farm',
  },

  // 9. Farm Care & Kolam (Tugas Rutin Harian)
  {
    id: 'task-009',
    title: 'Kuras & Ganti Air Soliter Rak Display Galeri',
    description: 'Sedot kotoran dasar 30% air, isi air endapan ketapang matang, berikan 1 tetes blitz icht.',
    division: 'FARM_CARE',
    taskType: 'ROUTINE',
    routineSchedule: 'Setiap Hari Kerja (07:30 WIB)',
    priority: 'NORMAL',
    status: 'COMPLETED',
    dueDate: 'Hari Ini, 07:30 WIB',
    assignedTo: STAFF_MEMBERS[2], // Rian
    location: 'Galeri Utama (Rak Display 1 & 2)',
    completedAt: '07:45 WIB',
  },

  // 10. Farm Care & Kolam (Tugas Rutin Harian)
  {
    id: 'task-010',
    title: 'Pembersihan Filter Spons & Pompa Aerator Kolam Karantina',
    description: 'Cuci busa biofoam dengan air kolam endapan dan cek kestabilan suplai oksigen aerator.',
    division: 'FARM_CARE',
    taskType: 'ROUTINE',
    routineSchedule: 'Setiap Hari Kerja (09:00 WIB)',
    priority: 'NORMAL',
    status: 'COMPLETED',
    dueDate: 'Hari Ini, 09:00 WIB',
    assignedTo: STAFF_MEMBERS[2], // Rian
    location: 'Kolam Karantina Belakang',
    completedAt: '09:20 WIB',
  },

  // 11. Farm Care & Kolam (Tugas Dadakan Cuaca - Otomatis URGENT)
  {
    id: 'task-011',
    title: 'Pemberian Garam & Ketapang Pekat Pasca Cuaca Hujan Dingin',
    description: 'Tambahkan ekstrak daun ketapang olahan dan garam ikan untuk stabilisasi pH air kolam terbuka.',
    division: 'FARM_CARE',
    taskType: 'ADHOC',
    priority: 'URGENT',
    status: 'TODO',
    dueDate: 'Hari Ini, Segera (Mendesak)',
    assignedTo: STAFF_MEMBERS[2], // Rian
    location: 'Semua Kolam Terpal & Lubuk Terbuka',
  },
];

// Data Master Material Packing & Kalkulasi HPP Kemasan
export const PACKING_MATERIALS = [
  {
    id: 'mat-01',
    name: 'Box Styrofoam Mini (Ukuran S)',
    category: 'KARDUS_BOX',
    unit: 'pcs',
    currentStock: 48,
    safetyStock: 20,
    unitCost: 4500, // Rp 4.500 / box
    supplier: 'Pabrik Styrofoam Sentosa',
    status: 'SAFE',
    note: 'Untuk pengiriman 1-2 ekor ikan',
  },
  {
    id: 'mat-02',
    name: 'Box Styrofoam Standar (Ukuran M)',
    category: 'KARDUS_BOX',
    unit: 'pcs',
    currentStock: 15,
    safetyStock: 25,
    unitCost: 7500, // Rp 7.500 / box
    supplier: 'Pabrik Styrofoam Sentosa',
    status: 'CRITICAL',
    note: 'Menipis di bawah safety stock (25 pcs)',
  },
  {
    id: 'mat-03',
    name: 'Box Styrofoam Jumbo (Ukuran L)',
    category: 'KARDUS_BOX',
    unit: 'pcs',
    currentStock: 30,
    safetyStock: 10,
    unitCost: 12000,
    supplier: 'Pabrik Styrofoam Sentosa',
    status: 'SAFE',
    note: 'Untuk paket borongan / reseller (5-10 ekor)',
  },
  {
    id: 'mat-04',
    name: 'Kantong Plastik PE Tebal 10x30 Double',
    category: 'PLASTIK',
    unit: 'pcs',
    currentStock: 320,
    safetyStock: 100,
    unitCost: 600, // Rp 600 / pasang
    supplier: 'Plastikindo Surabaya',
    status: 'SAFE',
    note: 'Plastik ganda anti bocor standar DOA',
  },
  {
    id: 'mat-05',
    name: 'Gas Oksigen Murni (Tabung 6m³)',
    category: 'OKSIGEN',
    unit: 'bar',
    currentStock: 4.2,
    safetyStock: 1.5,
    unitCost: 1500, // Rp 1.500 per injeksi kantong
    supplier: 'Aneka Gas Industri',
    status: 'SAFE',
    note: 'Suplai oksigen tahan hingga 48 jam pengiriman',
  },
  {
    id: 'mat-06',
    name: 'Label Resi Thermal 100x150mm',
    category: 'LABEL',
    unit: 'lembar',
    currentStock: 240,
    safetyStock: 50,
    unitCost: 300,
    supplier: 'Mitra Barcode',
    status: 'SAFE',
    note: 'Kertas tahan air & tidak luntur',
  },
  {
    id: 'mat-07',
    name: 'Lakban Fragile Merah & Bening (Roll)',
    category: 'LAKBAN',
    unit: 'roll',
    currentStock: 6,
    safetyStock: 3,
    unitCost: 12000,
    supplier: 'Toko Sumber Logistik',
    status: 'SAFE',
    note: 'Alokasi rata-rata Rp 500 per paket',
  },
];

// Riwayat Mutasi Bahan Packing Berdasarkan Aktivitas Packing Hari Ini
export const PACKING_ACTIVITY_LOGS = [
  {
    id: 'pack-log-01',
    time: '14:15 WIB',
    orderId: 'ORD-2026-0881',
    customer: 'Hendro Wijaya (Jakarta Selatan)',
    boxUsed: 'Box Styrofoam Mini (Ukuran S)',
    boxCost: 4500,
    plasticCost: 1200,
    oxygenCost: 1500,
    labelAndTapeCost: 800,
    totalHppPacking: 8000,
    packedBy: 'Andi Saputra',
  },
  {
    id: 'pack-log-02',
    time: '14:28 WIB',
    orderId: 'ORD-2026-0882',
    customer: 'Dewi Lestari (Bandung)',
    boxUsed: 'Box Styrofoam Standar (Ukuran M)',
    boxCost: 7500,
    plasticCost: 2400,
    oxygenCost: 3000,
    labelAndTapeCost: 1000,
    totalHppPacking: 13900,
    packedBy: 'Andi Saputra',
  },
  {
    id: 'pack-log-03',
    time: '14:40 WIB',
    orderId: 'ORD-2026-0883',
    customer: 'Reza Pratama (Surabaya)',
    boxUsed: 'Box Styrofoam Mini (Ukuran S)',
    boxCost: 4500,
    plasticCost: 1200,
    oxygenCost: 1500,
    labelAndTapeCost: 800,
    totalHppPacking: 8000,
    packedBy: 'Andi Saputra',
  },
];

// Data Siklus Breeding & Gerbang QC Farm Keeper
export const BREEDING_BATCHES = [
  {
    id: 'batch-001',
    code: 'LUB-2026-01-B',
    strain: 'Multicolor Koi Galaxy F2',
    sire: 'MKG-Alpha Male (Copper Base)',
    dam: 'MKG-Female Yellow Star',
    pairingDate: '15 Jan 2026',
    stage: 'READY_FOR_STORE', // Siap rilis / suntik stok
    totalProduced: 58,
    quarantinePassed: 12, // Lolos QC Grade A
    cullCount: 4,
    nurseryCount: 42,
    location: 'Soliter Karantina QC Blok C',
    leadBreeder: 'Budi Pratama',
    qcInspector: 'Rian Setiawan (Farm Keeper)',
    qcStatus: 'APPROVED_BY_QC',
    readyToInject: [
      {
        id: 'fish-qc-1',
        name: 'Multicolor Koi Galaxy Male #01',
        size: 'M (4.8 cm)',
        gender: 'Jantan',
        form: 'Plakat (PK)',
        recommendedPrice: 350000,
        targetChannel: 'REGULAR_STORE', // Katalog Toko
        status: 'READY',
      },
      {
        id: 'fish-qc-2',
        name: 'Multicolor Koi Galaxy Masterpiece #07',
        size: 'M+ (5.2 cm)',
        gender: 'Jantan',
        form: 'Halfmoon Plakat (HMPK)',
        recommendedPrice: 850000,
        targetChannel: 'VIP_GALLERY', // VIP Exhibition
        status: 'READY',
      },
      {
        id: 'fish-qc-3',
        name: 'Multicolor Koi Galaxy Female #12',
        size: 'S+ (4.2 cm)',
        gender: 'Betina',
        form: 'Plakat (PK)',
        recommendedPrice: 200000,
        targetChannel: 'REGULAR_STORE',
        status: 'READY',
      },
    ],
  },
  {
    id: 'batch-002',
    code: 'LUB-2026-02-D',
    strain: 'Super Red Halfmoon (Pure Blood)',
    sire: 'SR-HM Champion Male',
    dam: 'SR-HM Female Rose',
    pairingDate: '14 Feb 2026',
    stage: 'NURSERY_GROWTH', // Masih di kolam burayak
    totalProduced: 95,
    quarantinePassed: 0,
    location: 'Bak Fiber Nursery Room 1',
    leadBreeder: 'Budi Pratama',
    qcInspector: null,
    qcStatus: 'NOT_READY_YET',
    note: 'Usia burayak 10 hari, pakan artemia suspensi hidup.',
  },
  {
    id: 'batch-003',
    code: 'LUB-2026-03-A',
    strain: 'Avatar Gordon F3 (Copper Gene)',
    sire: 'AG-Male #04 (Full Mask)',
    dam: 'AG-Female #11',
    pairingDate: '22 Feb 2026',
    stage: 'PAIRING_ACTIVE', // Telur turun / angkat betina
    totalProduced: 0,
    quarantinePassed: 0,
    location: 'Kolam Terpal A-02 (Rak 1)',
    leadBreeder: 'Budi Pratama',
    qcInspector: null,
    qcStatus: 'IN_BREEDING_PHASE',
    note: 'Busa telur tebal, betina siap diangkat ke wadah recovery.',
  },
];

export const DEFAULT_SHIFTS = [
  {
    id: 'shift-pagi',
    name: 'Shift Pagi',
    subtitle: 'Breeder & Kolam',
    startTime: '07:30',
    endTime: '11:30',
    color: '#EA580C',
    orderIndex: 1,
  },
  {
    id: 'shift-siang',
    name: 'Shift Siang',
    subtitle: 'Gudang & QC',
    startTime: '13:00',
    endTime: '15:30',
    color: '#2563EB',
    orderIndex: 2,
  },
  {
    id: 'shift-sore',
    name: 'Shift Sore',
    subtitle: 'Logistik & Pickup',
    startTime: '15:30',
    endTime: '17:30',
    color: '#059669',
    orderIndex: 3,
  },
];

export const DEFAULT_SCHEDULES = [
  {
    id: 'sch-01',
    shiftId: 'shift-pagi',
    time: '07:30',
    title: 'Ganti air & siphon dasar soliter galeri display',
    description: 'Sedot kotoran dasar 30% air dan isi air endapan ketapang matang.',
    division: 'FARM_CARE',
    picName: 'Rian Setiawan',
    location: 'Galeri Utama (Rak Display 1 & 2)',
    isActive: true,
    orderIndex: 1,
  },
  {
    id: 'sch-02',
    shiftId: 'shift-pagi',
    time: '08:00',
    title: 'Tetes suspensi artemia hidup burayak usia 10 hari',
    description: 'Saring cangkang artemia terlebih dahulu sebelum ditetes merata.',
    division: 'BREEDER',
    picName: 'Budi Pratama',
    location: 'Bak Fiber 1 (Nursery Room)',
    isActive: true,
    orderIndex: 2,
  },
  {
    id: 'sch-03',
    shiftId: 'shift-pagi',
    time: '09:00',
    title: 'Pembersihan biofoam kolam karantina',
    description: 'Cuci busa filter dengan air kolam endapan dan cek pompa aerator.',
    division: 'FARM_CARE',
    picName: 'Rian Setiawan',
    location: 'Kolam Karantina Belakang',
    isActive: true,
    orderIndex: 3,
  },
  {
    id: 'sch-04',
    shiftId: 'shift-siang',
    time: '14:00',
    title: 'Grading fisik & rekaman video flaring cupang soliter',
    description: 'Seleksi kesehatan, bentuk sirip, dan rekam video flaring untuk rilis toko.',
    division: 'FARM_KEEPER',
    picName: 'Rian Setiawan',
    location: 'Rak Soliter Karantina Blok C',
    isActive: true,
    orderIndex: 1,
  },
  {
    id: 'sch-05',
    shiftId: 'shift-siang',
    time: '14:00',
    title: 'Verifikasi packing pesanan & scan resi toko',
    description: 'Pastikan label thermal sesuai invoice sebelum penjemputan kurir.',
    division: 'STORE',
    picName: 'Andi Saputra',
    location: 'Meja Packing Gudang 1',
    isActive: true,
    orderIndex: 2,
  },
  {
    id: 'sch-06',
    shiftId: 'shift-siang',
    time: '15:00',
    title: 'Injeksi gas oksigen & seal kantong plastik double',
    description: 'Pastikan rasio air 1:2 oksigen murni dan ikat karet double anti bocor.',
    division: 'STORE',
    picName: 'Andi Saputra',
    location: 'Meja Packing Gudang 1',
    isActive: true,
    orderIndex: 3,
  },
  {
    id: 'sch-07',
    shiftId: 'shift-sore',
    time: '16:30',
    title: 'Stock opname harian kardus styrofoam & pakan',
    description: 'Hitung sisa fisik styrofoam ukuran S/M dan cek status safety stock.',
    division: 'INVENTORY',
    picName: 'Andi Saputra',
    location: 'Gudang Material Packing',
    isActive: true,
    orderIndex: 1,
  },
  {
    id: 'sch-08',
    shiftId: 'shift-sore',
    time: '17:00',
    title: 'Serah terima paket koli ke kurir Biteship',
    description: 'Cocokkan jumlah koli dengan manifest pickup dan minta tanda tangan kurir.',
    division: 'STORE',
    picName: 'Andi Saputra',
    location: 'Area Loading Depan',
    isActive: true,
    orderIndex: 2,
  },
  {
    id: 'sch-09',
    shiftId: 'shift-sore',
    time: '17:15',
    title: 'Rekapitulasi sisa chat WhatsApp & keluhan pelanggan',
    description: 'Pastikan semua pertanyaan konsultasi ikan dan resi sudah terbalas.',
    division: 'STORE',
    picName: 'Siti Rahma',
    location: 'Ruang Admin & CS',
    isActive: true,
    orderIndex: 3,
  },
];
