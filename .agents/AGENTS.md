# Project Rules for SUMDE-BETTA-APP

**Companion docs** (read when relevant, do NOT re-derive from codebase):
- [ARCHITECTURE.md](./ARCHITECTURE.md) — target folder map, module inventory, API shape decision, naming, import order
- [TECH-DEBT.md](./TECH-DEBT.md) — current debt inventory, refactor targets, why-not-yet, priority order

## 1. React & State Management (Next.js App Router)
- **Avoid Synchronous setState in Effects**: Do not call `setState()` directly inside `useEffect()` without proper condition checks or render-phase handling to prevent cascading re-renders.
- **Client Components**: Mark interactive client-side files explicitly with `'use client';` at the top.
- **Currency Formatting**: Always format IDR currency using `new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(amount)`.

## 2. DOKU Payment Gateway Integration
- **Unique Invoice Numbers**: Always append a timestamp suffix (e.g. `${order.id}_${Date.now()}`) to the `invoiceNumber` sent to DOKU Checkout to avoid `INVOICE ALREADY USED` errors during payment retries.
- **Webhook ID Parsing**: In the DOKU webhook route (`/api/payment/doku/webhook`), always strip the timestamp suffix (`invoiceNumber.split('_')[0]`) to retrieve the underlying Prisma `order.id`.
- **Webhook Signature Verification**: Security headers (`client-id`, `request-id`, `request-timestamp`, `signature`) must be validated using constant-time comparison (`crypto.timingSafeEqual`) to prevent timing attacks.
- **Idempotency**: Webhook handling must check if the order status is currently `PENDING` before making state mutations or stock updates.

## 3. Database & Stock Integrity (Prisma ORM)
- **Atomic Stock Operations**: Stock updates (decrementing product quantity and variant sizes) must execute inside `prisma.$transaction`.
- **Deferred Stock Reduction**: Stock is **never** decremented when an order is created (`PENDING`). Stock is only decremented upon receiving a verified `SUCCESS` status from the DOKU webhook — the same transaction flips status `PENDING` → `PAID`.
- **Order Status Lifecycle**: `PENDING` (belum bayar) → `PAID` (webhook DOKU SUCCESS, stock decremented, auto-book Biteship shipment, status tetap PAID) → `PROCESSING` (admin cetak resi pengiriman) → `SHIPPED` (Biteship webhook 'picked'/'dropping_off' atau `order.waybill_id` event) → `COMPLETED` (Biteship 'delivered'). Terminal branches: `CANCELLED` (webhook 'cancelled' — auto restock), `RETURNED` (webhook 'returned' — manual admin review, no auto restock).

## 4. UI Aesthetics & Theme System
- **No Inline Styles in JSX**: Do NOT write inline styles (`style={{ ... }}`) inside JSX components. All styling MUST be placed in dedicated CSS files (`.css` or `.module.css`) using clean BEM/semantic CSS class names.
- **Dedicated CSS Files Per Feature/Page**: Do NOT dump page-specific styles into `globals.css`. Create dedicated CSS files or CSS Modules (e.g. `checkout.module.css`, `payment.module.css`, `dashboard.module.css`) for each page/feature.
- **Luxury Betta Design System**: Maintain the aesthetic, vibrant accents, sleek typography, and smooth CSS transitions defined in CSS files.
- **Responsive Layout**: Ensure interactive elements, tables, forms, and product grids adapt cleanly to mobile screen sizes.
- **No Emojis/Emoticons in UI**: Do NOT use raw emoji characters or text emoticons in the UI. Always use clean vector SVG icons or standard HTML icon elements for visual iconography.
- **Light + Dark Mode Parity — MANDATORY**: Any UI surface with a background color (modals, popups, dropdowns, toasts, side panels, cards) MUST use the theme CSS variables (`--bg-card`, `--modal-bg`, `--dropdown-bg`, `--header-bg`, etc.) that already flip between light and dark mode. NEVER hardcode a hex color like `#121216`, `#050505`, `#111`, `#fff` for a background — that locks the surface into one theme. After building any modal/popup/panel, verify it looks correct in BOTH modes by toggling `[data-theme="dark"]`. If a needed variable doesn't exist yet, add both light and dark values to `:root` and `[data-theme="dark"]` in `globals.css` before using it.
- **Empty States Must Vary With Context**: On any page filtered by tabs/status/category (orders, products, users), the empty state message MUST reflect the active filter — never render "Belum ada X" for every tab. Example: on `/customer/orders`, tab `PENDING` → "Tidak ada tagihan menunggu bayar" not "Belum ada pesanan". Every empty state must be `display: flex; flex-direction: column; align-items: center; gap: <spacing>` so icon/heading/description/CTA stack cleanly, never overlap.
- **Anti-AI-Slop Design Restraint & Taste Standard (See skills `anti-ai-slop-ui`, `design-taste-frontend` & `better-motion`)**:
  - **Mandatory Taste & Motion Skills Enforcement**: Whenever creating, redesigning, or auditing any UI page, sidebar, modal, table, form, or navigation bar, agents MUST invoke and follow `.agents/skills/design-taste-frontend/SKILL.md` (adapted from open-source `Leonxlnx/taste-skill`) and `.agents/skills/better-motion/SKILL.md` (adapted from open-source `jakubkrehel/skills`) alongside `anti-ai-slop-ui`. Never leave plain browser-default `<select>` dropdowns in interactive UI—always use a designed custom select (`FinanceSelect`, `OrderSelect`, `LiveSelect`, `CourierSelect`, `SearchableSelect`) with desktop floating listbox, mobile bottom-sheet, keyboard navigation, and Light/Dark parity. Never clutter global navbars with contextual report/CRUD actions that belong in page toolbars. Keep animations interruptible (`cubic-bezier(0.2, 0, 0, 1)`), sized by duration (`150ms–450ms`), and free of rubber bounce.
  - **No Component Brand Watermarks**: Never stamp brand tags/watermarks (e.g. `SUMDE BETTA • KONFIRMASI`, `SUMDE BETTA` badge on toast cards). The brand belongs strictly in the Navbar/Header.
  - **No Rainbow/Countdown Progress Bars**: Never add animated rainbow/gradient progress bars or countdown meters to toast notifications.
  - **Single-Sentence Toasts Without Forced Headers**: Never force artificial bold titles (`PERINGATAN`, `BERHASIL`, `INFORMASI`) above single-sentence notifications. Let the message speak for itself.
  - **No Spammy Micro-Interaction Toasts**: Never trigger toast notifications on micro-interactions like clicking a disabled input or tab change. Use quiet inline indicators.
  - **Clean, Minimalist Dialogs**: Confirmation modals must have a clean layout (max-width 400px), crisp question title, concise description, and right-aligned buttons (*Batal* ghost/outline + *Aksi* solid). No giant centered glowing halos or 3D gradient buttons.
  - **No Duplicate Action Buttons**: Never offer the exact same action twice in immediate visual proximity (e.g. redundant buttons in both the main table row and its expanded accordion row). Keep action buttons singular, purposeful, and located where the user naturally expects them.
  - **No "Wall of Save Buttons" in Modals**: In configuration or account management modals, avoid placing individual "Simpan" buttons on every single row. Use focused item editing (switching to a dedicated edit state with a single [Batal] [Simpan] action) or a consolidated form.
  - **No Unsolicited Persistent Banners**: Do not inject loud, screen-eating banner boxes for routine CRUD actions (e.g. newly created order links). Rely on calm toasts and place actions directly on the relevant table row.
  - **Contextual Ready-to-Send DM Templates**: When a copy button is intended for customer communication (e.g. TikTok DM, WhatsApp), copy a polite, formatted Indonesian message template (greeting, order recap summary, secure link, closing) instead of a cold, naked URL.
  - **CSS Syntax Integrity**: Always write valid kebab-case properties in `.css` / `.module.css` (e.g. `font-size:`, never camelCase `fontSize:`).

## 5. Auth (Email Verification, Password Reset, Change Password)

- **Email Verification Non-Blocking (Opsional)**: Verifikasi email bersifat opsional dan TIDAK memblokir alur login maupun registrasi. User yang baru mendaftar langsung diterbitkan cookie session (auto-login) dan langsung diarahkan ke dashboard. Login tidak lagi mengecek atau memblokir status `emailVerified === null`. Status verifikasi tetap dicatat di database untuk menandai kredibilitas akun, dan user dapat memverifikasi email secara sukarela kapan saja melalui halaman profil/dashboard atau via manual admin.
- **OTP Format & Storage**: OTP 6-digit numerik (via `crypto.randomInt(0, 1_000_000)`). Simpan HASHED di DB (`scrypt`, mirror pola `src/lib/auth.js`). TTL 10 menit, max 5 attempts per OTP. Setelah verify sukses, DELETE row `EmailVerification` — jangan sekadar mark used, biar resend/register ulang start fresh.
- **Resend OTP Rate Limit — Dua Lapis**: (1) per IP untuk cegah abuse global, (2) per email untuk cegah harass user tertentu (spam OTP ke inbox mereka). Limit per email: 3/jam. Lihat `src/app/api/auth/resend-otp/route.js`.
- **Password Reset Token — Hashed**: Token `crypto.randomBytes(32).toString('hex')`, kirim RAW via email, simpan HASH (SHA-256) di DB. Kalau DB bocor, attacker tidak bisa langsung pakai token. TTL 30 menit, single-use (mark `usedAt`). Sebelum insert token baru, invalidate token lama untuk user tsb yang belum dipakai.
- **Anti-Enumeration on Forgot Password**: Endpoint `POST /api/auth/forgot-password` HARUS balas 200 dengan pesan generic ("kalau email terdaftar, link dikirim") apakah email exists atau tidak. Kalau exists → kirim email (best-effort, log kalau gagal, jangan bocor error ke response). Kalau tidak exists → tidak kirim email tapi response TETAP identik.
- **Change Password (Logged-in) — Rate Limit per User**: Kunci session cookie yang dicuri bisa dipakai brute-force `currentPassword`. Rate limit `change-pw:<userId>` (bukan per IP), 5 attempts / 15 menit.
- **Anti-Enumeration on Resend OTP**: Kalau user tidak exists ATAU sudah verified, balas 200 sukses palsu (tanpa kirim email). Hanya user real yang belum verified yang benar-benar terima OTP baru.
- **Password Baru != Password Lama**: Endpoint change-password + reset-password wajib tolak kalau new === current (setelah verify current). Rule ini di UI DAN server — client-side untuk UX, server-side untuk security.
- **Auto-login after OTP verify**: Endpoint `POST /api/auth/verify-otp` set session cookie DALAM response verify (bukan minta login lagi). UI panggil `setCurrentUser(data)` dari `AuthContext` supaya `/customer/dashboard` tidak race dengan `/api/auth/me`.

## 5b. Google OAuth (`src/lib/googleAuth.js`)

- **State CSRF Wajib**: Endpoint `/api/auth/google` generate random state, simpan di httpOnly cookie (`sumde-oauth-state`), sertakan di query `state`. Callback verifikasi cookie state === URL state — TOLAK kalau tidak match (kemungkinan CSRF).
- **Auto-Link on Email Match**: Kalau Google email sama dengan email user existing di DB, LINK googleId ke user itu (bukan bikin user baru). Sekaligus set `emailVerified = now()` kalau belum verified (Google sudah verify email — trusted).
- **Auto-Verify for Google-first User**: User baru yang daftar via Google langsung `emailVerified = now()` tanpa OTP. Google sudah verify email di sisi mereka.
- **Password Nullable**: User via Google tidak punya password (`user.password === null`). Endpoint `POST /api/auth/change-password` cek: kalau `user.password === null`, tolak 400 dengan pesan "akun kamu login lewat Google". `/api/auth/me` expose `hasPassword: boolean` supaya UI bisa sembunyikan tombol Ubah Password.
- **`prompt=select_account`**: Google authorize URL selalu tampilkan account picker (biar user tidak stuck di akun Google salah yang lagi login di browser).
- **Whitelist `next` Path**: Query `?next=...` cuma boleh internal path (`/xxx`). Tolak URL external — cegah open redirect ke phishing site. Regex `/^\/[a-zA-Z0-9/\-_?=&]*$/`.
- **Never Trust `email_verified: false`**: Kalau Google response `email_verified: false` (jarang, tapi bisa terjadi kalau Google Workspace admin belum verify domain user), TOLAK login — tidak sama kepercayaan dengan email_verified: true.
- **Redirect Base = APP_URL, Bukan `request.url`**: Di belakang reverse proxy Hostinger, `request.url` mengembalikan alamat internal `http://0.0.0.0:3000/...` — kalau dipakai sebagai base untuk `new URL('/path', request.url)`, browser akan di-redirect ke IP internal yang tidak bisa dijangkau. Semua `NextResponse.redirect` di callback pakai `process.env.APP_URL` sebagai base (dengan fallback ke `request.url` origin untuk local dev).

## 6. Email (SMTP via `src/lib/email.js`)

- **Never Fail Register on Email Send Error**: Kalau SMTP down saat register, tetap create user, log error, dan tetap kembalikan 201 dengan pesan sukses. User bisa retry via `/api/auth/resend-otp` nanti. JANGAN rollback create — bikin user stuck tanpa akun.
- **Templates Inline CSS Only**: Email client (Gmail, Outlook, Apple Mail) strip `<style>` tag dan tidak dukung CSS variables. Semua styling di template `src/lib/email.js` HARUS inline (`style="..."` di element). Design system SUMDE BETTA (`--primary`, `--bg-card`) TIDAK berlaku di dalam mailbox.
- **Sender Verified Domain**: `SMTP_FROM` harus dari domain kita sendiri (`noreply@sumdebetta.com`), BUKAN `gmail.com`. Butuh DKIM/SPF/DMARC records untuk deliverability. Hostinger free email plan sudah include ini.
- **No Inline PII in Subject**: Subject email JANGAN memasukkan OTP, token, atau data sensitif. Subject di-index ISP untuk anti-spam; OTP di subject = OTP di logs pihak ketiga.

## 7. Admin ERP Shell (Sidebar + Badge)

- **Sidebar Kiri Fixed 240px**: `AdminSidebar` render di kiri semua route `/admin/**` (kecuali label print). Menu grouping: Ringkasan → Operasional → Master Data. Mobile <768px: sembunyikan default, buka via hamburger toggle.
- **Badge Urgensi vs Non-Urgent**: Hanya **Pesanan Baru** (`PENDING + PAID`) yang memakai badge merah (urgent butuh tindakan admin). Status operasional berjalan (`Diproses`, `Menunggu Kurir`, `Dikirim`) memakai badge abu-abu (`.badgeMuted`) agar tidak terkesan mendesak. Status riwayat/arsip (`Selesai`, `Dibatalkan`, `Retur`) dan `Semua` TIDAK memakai badge agar sidebar tetap bersih. Angka badge hanya muncul jika count > 0.
- **Badge = Filter Alignment**: Angka badge WAJIB match dengan jumlah row yang muncul saat sidebar link di-klik. Contoh: badge "Diproses" count `status === 'PROCESSING'` karena link ke `?status=PROCESSING`. Jangan pernah count status A sedangkan link filter status B — user akan bingung kenapa badge N tapi isi 0.
- **Badge Auto-Refresh 30s**: `GET /api/admin/counts` di-poll dari sidebar client tiap 30 detik. Return kecil (4 integer), dapat scale. Kalau volume order tinggi (>1000/hari), pindah ke SSE atau infrequent polling.
- **Active State via URL**: Sidebar link ke `/admin/orders?status=PENDING` dsb. Halaman orders baca `searchParams.get('status')` untuk initial filter. Active state di sidebar: pathname + searchParams — bukan cuma pathname. **Pseudo-status `NEW`**: link `/admin/orders?status=NEW` di-map ke filter `PENDING + PAID` di halaman orders (untuk item "Pesanan Baru"). Real DB status tidak pernah `NEW` — hanya UI filter convenience.
- **Wrap Suspense untuk `useSearchParams`**: Setiap komponen `AdminSidebar` + `/admin/orders/page.js` yang pakai `useSearchParams()` wajib di-wrap Suspense di top-level export (Next.js requirement).

## 8. Laporan Penjualan (`/admin/reports`)

- **Revenue Definition**: Sum `Order.total` WHERE `status IN (PAID, PROCESSING, SHIPPED, COMPLETED)`. PENDING (belum bayar) + CANCELLED + RETURNED **dieksklusi**. PAID masuk revenue karena uang sudah confirmed via DOKU webhook — meski belum di-shipping. Definisi ini konsisten di aggregate endpoint dan Excel export.
- **Unique Customers = Email OR UserId**: Guest order tanpa `userId` tetap dihitung sebagai unique via `email`. Fallback urutan: `email || userId`.
- **Date Range Semantics**: `from` = awal hari, `to` = akhir hari (23:59:59.999). Server yang normalize supaya klien tidak perlu urus timezone edge.
- **Revenue By Day Filled**: Semua tanggal dalam range diisi array, order 0 di hari kosong. Grafik jadi tidak putus-putus.
- **Excel Export Dua Sheet**: (1) Ringkasan — KPI + periode + generated timestamp + note eksklusi. (2) Detail Transaksi — semua kolom order raw, satu row per order (bukan per item). Filename `laporan-<from>-<to>.xlsx`.
- **XLSX Header MIME**: `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` + `Content-Disposition: attachment` — biar browser trigger download langsung, bukan render preview.

## 9. Admin Bulk Actions

- **Partial Success Semantics**: Endpoint bulk (`POST /api/admin/orders/bulk/pickup`, `PUT /api/admin/orders/bulk/status`) **JANGAN abort saat 1 item gagal** — process semua, return array `results: [{orderId, ok, error?}]`. UI tampilkan summary "N sukses, M gagal" + detail per order.
- **Cap per Batch**: pickup max 50, status max 100. Cegah runaway request yang burn Biteship quota / lock table.
- **Bulk Pickup Eligibility Guard**: hanya `status === 'PAID' && !biteshipShipmentId`. Order status lain di-skip dengan error message spesifik — jangan double-book. Setelah pickup sukses, status pindah ke `PROCESSING` (arti: resi sudah dipanggil). Transisi ke `SHIPPED` dilakukan oleh shipping webhook (biteship 'picked'/'dropping_off' atau `order.waybill_id` event), BUKAN oleh endpoint pickup.
- **Bulk Status = Admin Override, NO Side Effects**: `PUT /api/admin/orders/bulk/status` cuma ubah field `status`. TIDAK trigger restock, TIDAK kirim email notif, TIDAK panggil Biteship. Untuk cancel dengan restock, pakai flow webhook. Endpoint ini untuk emergency (webhook missed, koreksi manual). Log warning per override.
- **Batch Label Print via Query String**: `/admin/orders/labels-batch?ids=id1,id2,id3` render banyak label dengan `page-break-after: always` per label. Print sekali → semua keluar. Max 50 label per request.
- **Reusable Label Component**: `LabelContent` di `[id]/label/` folder dipakai single page + batch page. Jangan duplikasi JSX — perubahan design label wajib satu tempat.

## 10. Admin Table Pattern

- **Row Expand vs Modal vs Route**: Untuk detail per order, pakai row expand (in-place accordion) — bukan modal atau route baru. Row expand: klik baris → detail muncul di bawah, klik lagi → tutup. Familiar (Shopee Seller Center), tidak break page context.
- **Checkbox Column First**: Selection column selalu paling kiri, width 32px, stop propagation dari row click supaya toggle checkbox tidak buka expand.
- **Sticky Bulk Bar**: Muncul saat `selectedIds.size > 0` di atas table, sticky pada `top: 70px` (di bawah AdminHeader). Tampilkan count + tombol action + tombol Batal.
- **Eligibility Count di Button**: Tombol bulk action tampilkan eligible count di label, misal "Panggil Kurir (5)" — supaya admin tahu berapa yang akan diproses sebelum klik.
- **Confirm Sebelum Aksi Non-Trivial**: Bulk pickup + bulk status wajib `window.confirm()` — mudah salah pilih, aksi burn quota Biteship / mutasi DB masif.

## 11. Notification System (Bell + Ably + Push + Email)

- **Fanout via `src/lib/notification.js`**: Trigger point (webhook, order create) HARUS panggil `createNotification({userId, type, title, body, link})` — bukan tulis langsung ke `prisma.notification`. Dispatcher yang atur fanout ke DB → Ably → Push → Email flag.
- **Best-Effort per Channel**: Kalau Ably gagal, Push gagal, atau email gagal — jangan gagalkan trigger. DB write adalah SATU-SATUNYA yang required. Sisanya log warning tapi lanjut.
- **DB = Source of Truth**: Bell inbox baca dari tabel `Notification`, bukan trust payload realtime. Kalau Ably push masuk, client tetap fetch ulang dari `/api/notifications` — jangan render dari payload langsung (menghindari drift kalau ada race condition).
- **Ably Token Auth — Never Expose Root Key**: `ABLY_API_KEY` server-only. Client subscribe via `/api/ably/auth` yang issue token per user + capability restricted ke `user:<userId>` channel. User A TIDAK bisa subscribe channel user B.
- **Ably Optional**: `/api/ably/status` return `{enabled: false}` kalau env belum diset. Client silent fallback ke polling 30s. Deploy tanpa Ably tetap jalan (badge + bell polling).
- **notifyAllAdmins untuk Event Operasional**: Order baru, cancel, retur — broadcast ke semua admin (role='admin'), bukan per-admin manual. Loop di helper.
- **Per-User Channel `user:<userId>`**: Isolasi supaya notif customer ke customer, admin ke admin. Jangan bikin channel `admin` shared — tidak scalable + susah revoke per user.

## 12. Browser Push (Web Push + VAPID + Service Worker)

- **VAPID Keys**: `VAPID_PUBLIC_KEY` + `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (identik value — public key aman expose) + `VAPID_PRIVATE_KEY` (server-only). Generate: `npx web-push generate-vapid-keys`.
- **Service Worker at `/public/sw.js`**: Registered dari NotificationBell saat user klik "Aktifkan". Handle `push` event → `showNotification()`, `notificationclick` → focus+navigate atau `openWindow()`.
- **Subscribe Persist per Endpoint**: 1 user = N subscription (browser + device berbeda). `endpoint` unique. Cleanup 404/410 subscription otomatis waktu push gagal (mati / user unsub di browser).
- **User-Initiated Only**: Notification.requestPermission() hanya dipanggil dari user gesture (klik "Aktifkan"), bukan pageload. Firefox/Chrome block otherwise + spam UX.
- **Payload Kecil**: `{title, body, link}` cukup. Web Push punya limit ~4kb per message. Jangan kirim payload besar — simpan detail di DB, client fetch on click.

## 13. Cart & Purchase Flow
- **Size Selection Gating**: A product with a non-empty `sizes` JSON array MUST NOT be purchasable without a `selectedSize`. On `ProductCard`, if `sizes.length > 0`, disable "Beli Sekarang" and the cart icon and swap the CTA to "Pilih Ukuran" that navigates to `/produk/[id]`. On product detail (`ProductDetailClient`), block `addToCart` / `buyNow` when `selectedSize` is empty and surface an inline error. The server-side order API is NOT the place to enforce this — do it in the UI so users understand what's missing.
- **Cart Item Identity**: The unique key of a cart line is `productId + selectedSize`, not `productId` alone. Two units of the same product in different sizes are two lines.
- **Buy-Now Semantics**: "Beli Sekarang" bypasses the cart and jumps to `/checkout` with ONLY that item. It must NOT append to the shared cart. Confirm the checkout summary shows exactly one item.

## 14. Brand Copy & VIP Exhibition Standards
- **No "Kontes" Terminology**: Do NOT use the word "kontes", "juara kontes", or related competition phrasing in customer-facing copy. SUMDE BETTA operates as a premier biological aquatic breeding farm and curatorial studio. Use terms like "grade pilihan", "koleksi unggulan", "seleksi indukan murni", "estetika visual pilihan".
- **No "Spesimen" Terminology**: Do NOT use the word "spesimen" in user-facing copy. Replace with natural, warm editorial terms like "koleksi", "ikan", or "pilihan".
- **Product Page Dual Environment**: The `/produk` page provides two distinct experiences via the switcher:
  1. *Koleksi Reguler* (default): Clean, modern e-commerce farm catalog.
  2. *✦ Gallery*: Transforms into an exclusive dark-luxury VIP Exhibition Chamber (`.vipRoomContainer`) with obsidian styling, dramatic lighting, gold leaf hairlines, and individual 1 of 1 masterwork presentation.
- **Trust Assurances Placement**: Warranty details (100% DOA, oxygen packing, delivery tracking) belong directly on the product detail page (`/produk/[id]`) next to the purchase action, keeping the homepage uncluttered and contextualizing customer assurance where purchase decisions happen.

## 15. 3-Tier Product Catalog Hierarchy (Department -> SubCategory -> Product)
- **Hierarchy Structure**:
  - **Tingkat 1 (Department)**: Master grouping (e.g. `Ikan Hias`, `Peralatan & Aquarium`, `Pakan & Obat`). Admin can add, rename, reorder, and delete departments via `ManageHierarchyModal` (`/api/admin/departments`).
  - **Tingkat 2 (SubCategory)**: Sub-types under a department (e.g. under `Ikan Hias`: `Cupang (Betta)`, `Channa`, `Molly & Guppy`; under `Peralatan`: `Filter & Aerator`, `Soliter & Aquarium`). Admin can add, rename, reorder, and delete subcategories via `/api/admin/subcategories`.
  - **Tingkat 3 (Product)**: Actual inventory item assigned to a `departmentId` and `subCategoryId`.
- **Live Animals vs Dry Goods (`isLiveFish: Boolean`)**:
  - When `isLiveFish === true` (Live Fish): requires form/tail type, coloration, flaring video URL, age, and 100% DOA live arrival guarantee.
  - When `isLiveFish === false` (Equipment, feeds, accessories): enables `brand` (Merk) and `weight` in grams (critical for automated Biteship courier shipping rate calculation). Form and tail types are not required.
- **Admin Table Segmentation**:
  - In `/admin/products`, products across different departments MUST NOT be mixed when a department tab is selected.
  - The admin page features Department Tabs at the top, followed by SubCategory chips, with adaptive table columns that dynamically switch between live animal metadata and dry goods metadata (Brand, Weight, Pack size).
  - Deleting a Department or SubCategory that still has products assigned is blocked by default (`400 Bad Request`) to protect inventory integrity.
- **Customer Catalog Navigation (`/produk`)**:
  - Level 1 Departemen switcher tabs at the top allow customers to easily browse between Live Fish, Equipment, and Feeds.
  - Level 2 SubCategory pill chips appear beneath the switcher to filter specific product types.
  - The exclusive "✦ Gallery" VIP chamber remains accessible under Live Fish for 1-of-1 pieces.

## 16. Fitur Harga Partai (Wholesale Tier Pricing) & Pentest Hardening
- **Server-Authoritative Pricing (Anti-Tampering)**: Prices, discounts, and subtotals calculated on the client are strictly cosmetic and advisory. The order creation endpoint (`POST /api/orders`) MUST re-resolve prices directly from DB product records (`product.price`, `variant.price`, and `getEffectiveUnitPrice`). Any price or subtotal sent in the request body MUST be ignored.
- **Strict Quantity Sanitization (Anti-Integer Overflow / Float Manipulation)**: `raw.quantity` must be parsed with `parseInt(raw.quantity, 10)` and strictly verified with `Number.isInteger(quantity) && quantity > 0 && quantity <= 100000`. Reject zero, negative, `NaN`, floating point values (`1.5`), or exponential strings (`1e5`) with `400 Bad Request`.
- **Atomic Stock Guard against Bulk Orders**: Validate available stock (`variant.stock < quantity` or `product.quantity < quantity`) BEFORE creating order and defer decrement to the atomic transaction in DOKU webhook.
- **Progressive Wholesale Tiers Logic**: Tiers must have `minQty` > 1, sorted strictly ascending (e.g. 10 < 30 < 50), and unit price strictly lower than regular price and non-increasing with volume (`tier[i].price <= tier[i-1].price`). When a customer purchases within a tier range (e.g. 15 ekor between 10 and 30), the discount applies at Level 1 (10 ekor). Exceeding Level 2 (e.g. 35 ekor) activates Level 2 discount, and so on.
- **Cart Sync on Volume Change**: In `CartContext`, whenever an item's quantity changes (via +/- or direct input), `price` must be dynamically recalculated against `wholesaleTiers` so users cannot add 10 items to get wholesale price and drop to 1 in cart to bypass retail pricing.
- **Mobile Sticky Navigation Stacking**: On `/produk/[id]`, the primary `MobileBottomNav` (`class="MobileBottomNav-module__P0Wj8q__bar"`) sits at the viewport bottom (`bottom: 0; z-index: 1000`), and the product action bar ("Keranjang" + "Beli Sekarang") sits directly above it (`bottom: calc(56px + env(safe-area-inset-bottom, 0)); z-index: 999`), with section padding-bottom expanded (`calc(135px + env(...))`) to prevent content obstruction.
- **Dynamic Tier Levels (Arbitrary N-Levels)**: Wholesale tiers in admin support dynamic level addition (`+ Tambah Level Partai`) and level removal (`form.wholesaleTiers.length >= 1`). Tiers are dynamically ordered by `minQty`.
- **Hybrid Wholesale Pricing (Proportional Default + Custom Variant Overrides)**:
  - *Default (Proportional)*: If `variantPrices` is omitted for a variant, `discountRatio = (basePrice - tierPrice) / basePrice` is automatically and proportionally applied to variant base price (`Math.round(variantBasePrice * (1 - discountRatio))`).
  - *Custom Variant Override*: Admin can specify a custom price per variant for any tier in `tier.variantPrices[variant.size]`. If set, custom price takes precedence over the proportional formula, granting complete fine-grained pricing control.
  - *Cross-Variant Quantity Pooling*: `POST /api/orders` and `CartContext.js` pool quantities of all variants under the same `productId`. Mixing variants (e.g. 5 Male + 5 Female) grants wholesale eligibility once combined quantity reaches tier `minQty`.

## 17. Pos Packing Gudang & Verifikasi Barcode Resi Fisik (`/admin/packing`)
- **Parallel Admin & Packing Workflow**:
  - Saat pesanan lunas (`PAID`), Admin mencetak resi fisik di printer thermal meja kasir/admin (area kering) yang mengubah status menjadi `PROCESSING`.
  - Secara paralel, Tim Packing di area farm/akuarium (area basah) membungkus ikan (kantong plastik + oksigen).
  - Admin menyerahkan tumpukan kertas resi fisik ke Tim Packing.
- **Dua Karakteristik Sumber Ikan**:
  - *Website Reguler (`orderSource === 'WEB'`)*: Produk sampel dari kolam/pos per jenis. Tim packing melihat rincian jenis ikan, ukuran, dan jumlah ekor (comot langsung dari pos jenis).
  - *TikTok Live / Telegram (`orderSource === 'TIKTOK_LIVE'` | `'TELEGRAM'`)*: Ikan spesifik yang sudah di-claim dan tank fisiknya diberi label nama pembeli (`tiktokUsername` / `telegramUsername`). Tim packing melihat banner instruksi tangki fisik dan mengambil seluruh ikan milik nama tersebut.
- **Scan-to-Verify Quality Control via Smartphone Camera**:
  - Begitu ikan masuk ke box styrofoam/kardus dan resi fisik ditempel di luar box, Tim Packing men-scan barcode pada kertas resi (`order.id` Reference Barcode atau `trackingNumber` AWB Barcode) menggunakan kamera HP di `/admin/packing`.
  - Endpoint `POST /api/admin/packing/scan` memvalidasi barcode, mengupdate `packingStatus = 'READY_FOR_PICKUP'`, `packedAt = now()`, `packedBy = session.name`, dan memastikan status order `PROCESSING` (Menunggu Pick Up Kurir).
  - Mengeliminasi human error paket tertinggal atau tercecer sebelum kurir datang jemput.
- **Audio & Haptic Feedback**:
  - Menggunakan Web Audio API oscillator (`A5 sine beep`) dan `navigator.vibrate` tanpa aset eksternal.
  - Native `BarcodeDetector` API diutamakan dengan fallback input manual jika kamera tidak tersedia.

## 18. Hostinger Server Directory Architecture & Image Storage (`~/domains/sumdebetta.com/`)
- **Struktur Direktori Hostinger Production**:
  ```text
  ~/domains/sumdebetta.com/
  ├── uploads/                     # FOLDER PERSISTEN FOTO PRODUK (di luar public_html & hbuilds)
  ├── public_html/                 # Web root / reverse proxy Hostinger
  ├── hbuilds/
  │   ├── config/.env              # Production environment variables
  │   ├── last-source/             # Git repository source code terbaru di server
  │   └── versions/<UUID>/nodejs/  # Active Next.js runtime (tempat restart via tmp/restart.txt)
  └── .trash/
  ```
- **Aturan Penyimpanan Uploads**:
  - File foto produk dan banner HARUS disimpan di folder persisten `~/domains/sumdebetta.com/uploads` (via env `UPLOADS_DIR`).
  - JANGAN PERNAH menyimpan file upload dinamis di dalam `public_html` atau `hbuilds/versions/` karena Hostinger membersihkan `public_html` dan membuat folder versi UUID baru saat setiap kali git deploy.
  - File disajikan secara aman via route handler Next.js `/uploads/[filename]`.
- **Batch Image Optimization Command**:
  - Untuk merampingkan seluruh foto lama di folder `uploads` persisten tanpa mengubah nama file:
    ```bash
    cd ~/domains/sumdebetta.com/hbuilds/last-source
    node scratch/optimize_existing_images.js
    ```

## 19. Operational Task Manager Workspace (/tasks) & Farm ERP UI/UX Standards
- **Pemisahan dari Admin ERP & Toko**: Workspace `/tasks` TIDAK BOLEH mewarisi `AdminSidebar` maupun layout toko publik (ditangani di `LayoutWrapper.js`). Ini adalah ruang kerja mandiri khusus eksekusi harian dan supervisi operasional farm.
- **Prinsip Solid Color Mutlak (Zero Gradients, Zero Translucent Tints, Zero Glassmorphism)**:
  - Dilarang keras menggunakan warna gradasi (*gradient*), latar belakang transparan (*glassmorphism/rgba blur*), atau warna pastel pudar jika diperintahkan memberi warna.
  - Seluruh komponen, kartu, tombol, dan sidebar WAJIB menggunakan warna **SOLID** murni yang tegas dan kontras tinggi.
- **Sidebar Warna SOLID ORANGE (Aturan Baku)**:
  - Latar belakang sidebar `/tasks` WAJIB menggunakan warna **SOLID ORANGE** (`#EA580C` pada mode terang / *light mode*, `#7C2D12` atau `#8C2C07` solid burnt orange pada mode gelap / *dark mode*). Jangan pernah menggantinya menjadi warna putih pudar atau krem pucat.
  - Tipografi di dalam sidebar wajib menggunakan warna putih bersih kontras tinggi (`#FFFFFF` untuk judul/label, `#FFEDD5` untuk teks sekunder/role).
  - Nav item aktif (*active tab*) wajib menggunakan warna solid dark-orange (`#9A3412` di light mode, `#5A1E08` di dark mode) dengan aksen garis kiri 3px solid putih (`#FFFFFF`) atau kuning keemasan.
  - Badge counter pada nav item wajib kontras (solid `#C2410C` teks putih, atau solid putih teks `#EA580C` saat aktif).
- **Unified Hamburger Toggle (Identik dengan Dashboard Admin)**:
  - Dilarang membuat tombol teks terpisah "Ciutkan / Menu" untuk desktop.
  - Wajib menggunakan satu tombol hamburger tunggal (`btnMenuToggle`) di pojok kiri atas *topbar* yang konsisten di semua resolusi:
    - Di layar mobile (<1024px): Men-toggle *drawer* sidebar geser dengan *backdrop*.
    - Di layar desktop (>=1024px): Men-toggle ciutkan/lebarkan sidebar (*collapse/expand*), sehingga board langsung melebar 100% penuh saat sidebar ditutup.
- **Kanban Board Status-Differentiated Colors (`trelloCanvas`) & Trello-Style Card Pop-up Modal**:
  - Setiap kolom kanban status WAJIB memiliki identitas warna kontras berbeda secara visual agar dapat dipilah dalam sekali lirik:
    - Kolom Antrean (To-Do): Nuansa Slate-Blue (`#F1F5F9`, border atas 3px solid `#3B82F6`, badge biru)
    - Kolom Mendesak (Urgent): Nuansa Rose-Red (`#FFF5F5`, border atas 3px solid `#EF4444`, badge merah)
    - Kolom Sedang Berjalan (In Progress): Nuansa Amber-Orange (`#FFFBEB`, border atas 3px solid `#F59E0B`, badge amber)
    - Kolom Selesai (Completed): Nuansa Emerald-Green (`#F0FDF4`, border atas 3px solid `#10B981`, badge hijau)
  - **TIDAK BOLEH ASAL PENCET PANAH UNTUK LANJUT PROSES (Aturan Baku)**:
    - Dilarang menaruh tombol panah kecil di permukaan kartu yang langsung mengubah status secara serampangan tanpa membaca konteks.
    - **Setiap kartu di Kanban board dan baris di tabel WAJIB di-klik dulu lalu memunculkan Pop-up Modal seperti Trello** (`activeDetailTask`):
      - Modal menampilkan judul tugas lengkap, divisi, tingkat urgensi, instruksi SOP terperinci, staf penanggung jawab (PIC), jam/timeline kerja, lokasi kolam/ruangan, serta metrik & link operasional admin.
      - Di dalam modal terdapat **Panel Alur Kerja (Workflow Step Actions)**: Tombol aksi utama bertahap ("Mulai Kerjakan", "Tandai Selesai", "Buka Kembali") serta pemilih status eksplisit (Antrean -> Berjalan -> Selesai) yang diubah dengan intensi sadar setelah membaca instruksi SOP.
  - Kartu di dalam kolom berlatar putih bersih (`#FFFFFF`) dengan border tipis 1px solid, ber-cursor pointer (`cursor: pointer`), dan memiliki hint halus "Buka SOP".
- **Mode List = Filament / Linear Minimalist Operational Table (Anti-AI-Slop Table Design)**:
  - Tampilan mode list BUKAN tumpukan kartu acak atau tabel berbuih pill warna-warni, melainkan **Tabel Operasional Minimalis Presisi Tinggi** (standar Linear / Filament / Stripe):
    - **Zero Raw Emojis**: Dilarang keras menaruh karakter emoji mentah di tombol filter, header tabel, indikator prioritas, maupun badge kolom.
    - **Filter Bar Minimalis**: Menggunakan tombol tab bersih (`.listTabBtn`) berisikan label teks dan counter angka abu-abu halus (`.tabBadge`): `Semua`, `Mendesak & Dadakan`, `Rutin Harian`, `Tugas Dadakan`, `Belum Selesai`, `Selesai`.
    - **Minimalist Priority Dot Indicator**: Indikator urgensi menggunakan pola titik 6px (`.priorityDotGroup`):
      - Mendesak / Dadakan: Titik merah solid (`.dotUrgent`, `#EF4444`) + teks merah semi-bold (`.priorityTextUrgent`) "Mendesak" / "Dadakan".
      - Prioritas Tinggi: Titik amber solid (`.dotHigh`, `#F59E0B`) + teks amber (`.priorityTextHigh`) "Tinggi".
      - Prioritas Normal: Titik slate solid (`.dotNormal`, `#94A3B8`) + teks slate (`.priorityTextNormal`) "Normal".
    - **Header Kolom Interaktif**: Dilengkapi vector SVG chevrons halus yang berputar rapi saat di-sortir (Urgensi, Waktu/Jadwal).
    - **Tipografi Bersih & Metadata Chips**: Judul tugas 13px semi-bold, deskripsi SOP 12px text-slate-500, metadata metric & alert berupa chip ringkas 11px ber-border halus (`.metaChip`, `.metaChipAlert`).
    - **Aksi Baris Tenang**: Tombol tautan cepat (`.btnActionLink`) dan toggle status alur (`.btnStatusToggle`) dengan icon SVG, tanpa tombol mencolok yang memadati baris.
- **Sidebar Bersih & Tanpa AI-Slop Status Pills**:
  - Dilarang menambahkan badge status verbal yang bertele-tele dan kekanak-kanakan di menu navigasi sidebar (seperti "1 Kritis", "Aman", "12 QC"). Navigasi sidebar hanya menampilkan counter numerik bersih jika diperlukan.
  - Sidebar diisi modul terstruktur: Bagian atas memuat Modul Operasional (Task Manager, Agenda & Jam Kerja, Kartu Stok Packing, Kartu Stok Ikan & Farm); bagian bawah memuat Ringkasan Tugas (`.sidebarSummaryCard`) berlatar solid kontras tinggi yang menampilkan metrik kunci (Total Tugas, Selesai Hari Ini, Tingkat Selesai).
- **Tipografi Standar Figma (Inter) & Skala Hierarki Ketat**:
  - Seluruh teks wajib menggunakan font `var(--font-inter), 'Inter', sans-serif`.
  - Skala ukuran font wajib proporsional:
    - Heading H1: `18px` (`1.125rem`), font-weight 600, tracking `-0.015em`.
    - Section / Card Title: `14px`–`15px`, font-weight 600.
    - Table Data & Body: `13px` (`0.8125rem`), font-weight 500/400.
    - Deskripsi SOP / Meta: `12px` (`0.75rem`), text-slate-500.
    - Badges / Pill Tags / Labels: `11px` (`0.6875rem`), font-weight 600, letter-spacing `0.04em`.
    - Big Stat Widget Number: `24px` (`1.5rem`), font-weight 700.
- **Tata Kelola Farm ERP & Pemisahan Wewenang (Segregation of Duties)**:
  - Divisi Breeder: Mengelola siklus biologi (pairing, busa telur, kolam nursery burayak). Dilarang menyuntikkan stok langsung ke web toko.
  - Divisi Penjaga Stok Farm (Farm Keeper & QC): Gatekeeper mutlak yang melakukan panen nursery ke soliter, karantina penyakit, adaptasi pakan, grading form (A/VIP/Reject), foto/video flaring, dan satu-satunya yang berwenang menekan tombol "Suntik Stok ke Katalog Toko (`Product`)".
  - Divisi Packing & Gudang: Mengelola bahan habis pakai kemasan (kardus styrofoam S/M/L, plastik PE double, gas oksigen murni, label thermal), menghitung HPP packing otomatis per order, dan memicu restock alert saat stok kardus menembus batas kritis.
- **Tipografi Brand Navbar ("SUMDE ERP")**:
  - Font judul brand di navbar `/tasks` WAJIB menggunakan `font-family: 'Plus Jakarta Sans', var(--font-main, sans-serif)` dengan `font-weight: 800`, tracking `0.5px`, teks kapital (`SUMDE ERP` dengan `ERP` beraksen orange solid `#EA580C`), disertai logo gambar `/img/logo.png` agar selaras 100% dengan visual identitas logo halaman toko.
- **Peletakan Tombol Aksi ("+ Buat Tugas") Sesuai Porsi**:
  - Tombol "+ Buat Tugas" DILARANG ditaruh di navbar/topbar global yang mencakup semua tab.
  - Peletakan WAJIB kontekstual pada sub-toolbar (`subBar`) modul yang bersangkutan (misal: di kanan search box pada tab Board & Tabel List Tugas). Modul Agenda memiliki tombol tersendiri "+ Tambah Rutinitas" di headernya.
- **Dark Mode Default & Theme Toggle di Semua Header**:
  - Tema default aplikasi dikembalikan ke **Dark Mode** (`[data-theme="dark"]`).
  - Tombol toggle tema (ikon matahari / bulan) wajib hadir di seluruh header navigasi:
    1. Toko Online (`src/components/Header.js`) — desktop & mobile drawer.
    2. Admin Dashboard (`src/components/AdminHeader.js`) — di samping WorkspaceSwitcher.
    3. Task & Farm ERP (`src/app/tasks/page.js`) — di `topActions` di samping WorkspaceSwitcher.
- **Workspace Switcher Menu (Tombol Navigasi 3 Ruang Kerja)**:
  - Mengintegrasikan navigasi cepat antara 3 ruang kerja utama:
    1. **Dashboard Admin** (`/admin/dashboard`) — Penjualan, pesanan, katalog & laporan.
    2. **Toko Online** (`/`) — Etalase publik & galeri ikan hias pembeli.
    3. **Task & Farm ERP** (`/tasks`) — Board tugas, agenda harian, kartu stok packing & breeding.
  - **ISOLASI TOTAL DARI TOKO PUBLIK**: Tombol ini HANYA hadir di `/tasks` dan `AdminHeader`. Dilarang keras memunculkannya di header toko publik (`Header.js`).
- **Tugas Dadakan (ADHOC) Masuk Kategori Urgent Mutlak**:
  - Setiap tugas dadakan (`taskType: 'ADHOC'`) di Farm ERP merepresentasikan kebutuhan darurat/insidental hari ini (misal: telur turun harus angkat indukan betina, cuaca ekstrem hujan dingin, stok kardus kritis, ikan soliter butuh karantina mendesak).
  - Tugas dadakan WAJIB secara otomatis memiliki prioritas `URGENT` dan masuk ke kolom **Mendesak & Dadakan** (`col-urgent`) pada Kanban board, dengan aksen visual garis merah di tepi kiri kartu (`.trelloCardUrgent`) serta badge merah `Dadakan (Urgent)`.
  - Di form modal tambah tugas, pemilihan jenis `Dadakan (Hari Ini Saja)` otomatis mengunci prioritas ke `Mendesak (Otomatis)` dan menetapkan tenggat waktu ke `Hari Ini, Segera (Mendesak)`.
  - Di mode Tabel List dan Agenda, filter `Mendesak & Dadakan` mencakup semua tugas berprioritas `URGENT` maupun bertipe `ADHOC`.
- **Trello Card Design System & Tactile Physics (Aturan Baku Kartu Kanban)**:
  - **Dilarang Menampilkan Tombol Buka Halaman di Permukaan Kartu**:
    - DILARANG menaruh tombol tautan pembuka halaman/modul eksternal (`task.actionRoute` seperti "Scan Packing", "Cetak Resi", "Buka Katalog", atau teks "Buka SOP") di atas permukaan kartu Kanban maupun baris tabel list.
    - Tombol-tombol navigasi eksternal tersebut WAJIB dipindahkan secara eksklusif ke dalam **Pop-up Modal SOP Trello** (`activeDetailTask`).
    - Kartu Kanban hanya menampilkan baris bawah ringkas: Staf PIC (avatar + nama) di sebelah kiri, dan Due Date Badge (ikon jam + tanggal) di sebelah kanan tanpa elemen yang meluber keluar kartu.
  - **Palet Warna Trello & Kontras Tinggi**:
    - Judul kartu menggunakan deep slate navy-charcoal (`#172B4D`) dengan font-weight 500/600 (bukan hitam pekat atau abu-abu pudar) di mode terang, dan `#F8FAFC` di mode gelap.
    - Teks sekunder, deskripsi SOP, dan nama PIC menggunakan slate-gray (`#44546F`) di mode terang, dan `#94A3B8` di mode gelap.
    - Border default menggunakan hairline slate tint halus (`rgba(9, 30, 66, 0.14)`).
  - **Elevasi & Shadow Fisik Lapisan Kartu**:
    - Resting state: Layered subtle shadow (`box-shadow: 0px 1px 1px rgba(9, 30, 66, 0.25), 0px 0px 1px rgba(9, 30, 66, 0.31)`), border radius 8px, background `#FFFFFF` (di dark mode `#161A23`).
    - Hover state: Trello soft blue focus border (`border-color: #388BFF`), elevated lift shadow (`box-shadow: 0px 1px 1px rgba(9, 30, 66, 0.25), 0px 4px 8px -2px rgba(9, 30, 66, 0.18)`), smooth `transform: translateY(-2px)`.
    - Active / Click state: Tactile physical press (`transform: translateY(0px) scale(0.985)`), `box-shadow: 0px 1px 2px rgba(9, 30, 66, 0.25)`, `border-color: #0C66E4`.
  - **Trello Label Tags & Chips**:
    - Label kategori divisi, tipe tugas, dan status menggunakan chip standar Trello: padding `2px 7px`, border-radius `4px`, font-size `11px`, font-weight `700`, uppercase, letter-spacing `0.04em`.
    - Palet pastel lembut dengan teks kontras tinggi: Hijau lembut (`#D6F0E0` / `#1F845A`) untuk Breeder/Selesai, Biru lembut (`#CCE0FF` / `#0C66E4`) untuk Rutin/Operasional, Merah koral lembut (`#FFD2CC` / `#AE2A19`) untuk Mendesak/Dadakan, Ungu lembut (`#F3E0FD` / `#8270DB`) untuk Gudang/Packing.
  - **Trello Due Date Badges**:
    - Menampilkan icon jam vector SVG dengan status visual: Merah koral (`#FFE5E5` / `#C93B2B`) untuk tugas mendesak/hari ini, Hijau lembut (`#E3FCEF` / `#216E4E`) untuk tugas selesai.
  - **Detail Modal Trello Window (Pusat Eksekusi Modul & Aksi Alur Kerja)**:
    - Modal SOP kartu memiliki max-width 720px, border-radius 12px, header terstruktur `#F8FAFC` (`#161A23` dark), judul kartu 18px semi-bold (`#172B4D` / `#F8FAFC`), dan tombol aksi samping (*status step buttons*) bergaya pill abu-abu Trello (`rgba(9, 30, 66, 0.04)` dengan hover `#091E4210`).
    - **Pusat Tombol Eksekusi Modul (`detailActionRouteBox`)**: Tombol untuk membuka halaman kerja/modul operasional (misal: "Buka Halaman: Scan Packing", "Buka Halaman: Cetak Resi", "Buka Halaman: Karantina Soliter") ditampilkan secara lega dan nyaman di dalam badan modal dan sidebar modal.







