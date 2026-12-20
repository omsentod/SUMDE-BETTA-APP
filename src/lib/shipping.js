// Biteship Shipping API integration
//
// Configuration:
//   BITESHIP_API_KEY              - API Key from Biteship Dashboard
//   BITESHIP_ORIGIN_POSTAL_CODE   - Numeric postal code of merchant
//   BITESHIP_BASE                 - default: https://api.biteship.com/v1
//   SHIPPING_COURIERS             - comma separated (default: pos)
//   SHIPPING_ITEMS_PER_KG         - default 10

import prisma from '@/lib/prisma';
import {
  getFinanceShippingSetting,
  getUnitFeeForEndpoint,
  resolveExternalApiCost,
  readBiteshipCache,
  writeBiteshipCache,
  recordBiteshipApiLog,
} from '@/lib/biteshipTelemetry';

const TERMINAL_TRACKING_STATUSES = new Set(['delivered', 'cancelled', 'rejected', 'returned', 'disposed']);

const DEFAULT_BASE = 'https://api.biteship.com/v1';
const DEFAULT_COURIERS = 'pos,jnt';
// Berapa ekor ikan per 1 kg paket. 10 ikan = 1 kg, 11 ikan = 2 kg, dst.
const DEFAULT_ITEMS_PER_KG = 10;
// Biaya tambahan otomatis untuk pengiriman ke Luar Pulau Jawa (karantina BKIPM & packing khusus)
const DEFAULT_OUTER_JAVA_SURCHARGE = 10000;
// Kode layanan yang tidak cocok untuk ikan hidup — kirim via truk cargo
// bisa 3-7 hari, ikan bakal mati. Filter sebelum dikirim ke client.
const EXCLUDED_SERVICES = new Set(['jtr', 'jtr250', 'jtr<250', 'trucking', 'cargo']);

function baseConfig() {
  const apiKey = process.env.BITESHIP_API_KEY;
  if (!apiKey) throw configError('BITESHIP_API_KEY belum di-set. Dapatkan dari dashboard Biteship.');
  const base = process.env.BITESHIP_BASE || DEFAULT_BASE;
  return { apiKey, base };
}

function config() {
  const { apiKey, base } = baseConfig();
  const originPostal = process.env.BITESHIP_ORIGIN_POSTAL_CODE;
  if (!originPostal) throw configError('BITESHIP_ORIGIN_POSTAL_CODE belum di-set di .env.');
  const couriers = process.env.SHIPPING_COURIERS || DEFAULT_COURIERS;
  const itemsPerKg = Number(process.env.SHIPPING_ITEMS_PER_KG) || DEFAULT_ITEMS_PER_KG;
  const outerJavaSurcharge = process.env.SHIPPING_OUTER_JAVA_SURCHARGE !== undefined
    ? (parseInt(process.env.SHIPPING_OUTER_JAVA_SURCHARGE, 10) || 0)
    : DEFAULT_OUTER_JAVA_SURCHARGE;
  return { apiKey, base, originPostal, couriers, itemsPerKg, outerJavaSurcharge };
}

function configError(message) {
  const err = new Error(message);
  err.status = 500;
  return err;
}

// --- Maps Search (Biteship) ---
// Admin-only search across Biteship's area database. Used ONCE during setup
// to find the merchant's own postal code/location.
export async function searchCities(query, { limit = 25, source = 'admin-cities' } = {}) {
  if (!query) return [];
  const { apiKey, base } = baseConfig();
  const startedAt = Date.now();
  const setting = await getFinanceShippingSetting();

  const res = await fetch(`${base}/maps/areas?countries=ID&input=${encodeURIComponent(query)}`, {
    headers: { 'Authorization': apiKey },
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json();
  const durationMs = Date.now() - startedAt;

  if (!res.ok || !data.success) {
    await recordBiteshipApiLog({
      endpointType: 'MAPS',
      source,
      cacheStatus: 'ERROR',
      apiCost: 0,
      requestSummary: `query:${String(query).slice(0, 60)}`,
      httpStatus: res.status,
      durationMs,
    });
    throw new Error(data.error || 'Gagal mencari lokasi di Biteship.');
  }

  const apiCost = await resolveExternalApiCost(setting, 'MAPS');
  await recordBiteshipApiLog({
    endpointType: 'MAPS',
    source,
    cacheStatus: 'MISS_API_HIT',
    apiCost,
    requestSummary: `query:${String(query).slice(0, 60)}`,
    httpStatus: res.status,
    durationMs,
  });

  // Biteship returns: { areas: [ { id, name, administrative_division_level_1_name: province, level_2: city, level_3: district, postal_code } ] }
  // We map it to the old Komerce format so the Admin API route / UI doesn't break
  const areas = data.areas || [];
  return areas.map(a => ({
    id: a.id,
    label: `${a.name}, ${a.administrative_division_level_3_name}, ${a.administrative_division_level_2_name}, ${a.administrative_division_level_1_name}, ${a.postal_code}`,
    province_name: a.administrative_division_level_1_name,
    city_name: a.administrative_division_level_2_name,
    district_name: a.administrative_division_level_3_name,
    subdistrict_name: a.name,
    zip_code: a.postal_code
  })).slice(0, limit);
}

// --- Cost quote (Biteship) ---
/**
 * Request live shipping rates for every enabled courier.
 *
 * @returns {Promise<Array<{ courier_code, courier_name, courier_service_code, courier_service_name, duration, price }>>}
 */
export function sanitizeShippingError(rawError, postalCode) {
  const msg = String(rawError || '');
  const isPostalIssue =
    /invalid or missing postal code/i.test(msg) ||
    /postal code/i.test(msg) ||
    /kode pos/i.test(msg);

  if (isPostalIssue) {
    const postalDetail = postalCode ? ` (${postalCode})` : '';
    return `Kode pos tujuan${postalDetail} tidak valid atau tidak terdaftar di sistem ekspedisi. Pastikan menggunakan 5 digit kode pos resmi sesuai kelurahan/kecamatan Anda.`;
  }

  if (/no courier available/i.test(msg) || /activate other courier/i.test(msg)) {
    const postalDetail = postalCode ? ` (${postalCode})` : '';
    return `Layanan kurir yang aktif saat ini belum menjangkau kode pos tujuan${postalDetail}. Silakan periksa kembali kode pos Anda atau hubungi admin.`;
  }

  if (/support@biteship\.com/i.test(msg) || /biteship/i.test(msg)) {
    return 'Layanan pengiriman kurir sedang tidak dapat diakses untuk rute ini. Silakan periksa kembali alamat Anda atau hubungi admin.';
  }

  return msg || 'Gagal memproses data pengiriman.';
}

/**
 * Menentukan apakah alamat tujuan atau kode pos berada di luar Pulau Jawa & Madura.
 *
 * Standar Penomoran Kode Pos Indonesia (PT Pos Indonesia):
 * - Digit pertama 1: Jabodetabek (DKI Jakarta, Tangerang/Banten, Bogor/Depok/Bekasi/Jabar)
 * - Digit pertama 4: Banten & Jawa Barat
 * - Digit pertama 5: Jawa Tengah & D.I. Yogyakarta
 * - Digit pertama 6: Jawa Timur & Madura
 *
 * Digit pertama Luar Pulau Jawa:
 * - Digit 2 & 3: Seluruh Sumatera
 * - Digit 7: Seluruh Kalimantan
 * - Digit 8: Bali, NTB, NTT
 * - Digit 9: Sulawesi, Maluku, Papua
 *
 * @param {string|number} postalCode 5 digit kode pos
 * @param {string?} province Nama provinsi (opsional, untuk validasi silang)
 * @returns {boolean} true jika terdeteksi di luar pulau Jawa
 */
export function isOuterJava(postalCode, province = '') {
  const cleanPostal = String(postalCode || '').trim();
  if (cleanPostal && cleanPostal.length >= 1) {
    const firstDigit = cleanPostal[0];
    if (['1', '4', '5', '6'].includes(firstDigit)) {
      return false;
    }
    if (['2', '3', '7', '8', '9'].includes(firstDigit)) {
      return true;
    }
  }

  if (province) {
    const p = String(province).toLowerCase();
    const javaKeywords = ['jakarta', 'banten', 'jawa barat', 'jawa tengah', 'yogyakarta', 'jogja', 'jawa timur'];
    const isJava = javaKeywords.some((keyword) => p.includes(keyword));
    return !isJava;
  }

  return false;
}

export async function resolveShippingFishCount(items) {
  if (!Array.isArray(items) || items.length === 0) return 0;

  const needsLookup = items.some(
    (i) => i && i._resolvedUnitCount == null && i.productId && (i.variantId || i.selectedSize)
  );

  let variantRows = [];
  if (needsLookup) {
    const productIds = [...new Set(items.map((i) => i?.productId).filter(Boolean))];
    if (productIds.length > 0) {
      variantRows = await prisma.productVariant.findMany({
        where: { productId: { in: productIds } },
        select: { id: true, productId: true, size: true, unitCount: true },
      });
    }
  }

  return items.reduce((sum, i) => {
    const qty = Math.max(1, parseInt(i?.quantity, 10) || 1);
    let unitCount = parseInt(i?._resolvedUnitCount, 10);
    if (!Number.isInteger(unitCount) || unitCount < 1) {
      let matched = null;
      if (i?.variantId) {
        matched = variantRows.find((v) => v.id === i.variantId) || null;
      }
      if (!matched && i?.productId && i?.selectedSize) {
        const targetSize = String(i.selectedSize).trim().toLowerCase();
        matched = variantRows.find(
          (v) => v.productId === i.productId && String(v.size || '').trim().toLowerCase() === targetSize
        ) || null;
      }
      const dbUnit = parseInt(matched?.unitCount, 10);
      unitCount = Number.isInteger(dbUnit) && dbUnit >= 1 ? dbUnit : 1;
    }
    return sum + qty * unitCount;
  }, 0);
}

export async function fetchRates({
  destinationPostal,
  destinationProvince,
  items,
  source = 'checkout-rates',
  orderId = null,
  bypassCache = false,
}) {
  const cfg = config();
  if (!Array.isArray(items) || items.length === 0) {
    const err = new Error('Item pesanan kosong.'); err.status = 400; throw err;
  }

  const cleanedPostal = String(destinationPostal || '').trim();
  if (!cleanedPostal || !/^\d{5}$/.test(cleanedPostal)) {
    const err = new Error('Kode pos tujuan tidak valid. Masukkan 5 digit kode pos.');
    err.status = 400; throw err;
  }

  const totalQty = await resolveShippingFishCount(items);
  const packagesKg = Math.max(1, Math.ceil(totalQty / cfg.itemsPerKg));
  const weightGrams = packagesKg * 1000;
  const isOuter = isOuterJava(cleanedPostal, destinationProvince);
  const surcharge = isOuter ? cfg.outerJavaSurcharge : 0;

  const setting = await getFinanceShippingSetting();
  const unitRatesFee = getUnitFeeForEndpoint(setting, 'RATES');
  const cacheMinutes = Math.max(0, Number(setting.biteshipRatesCacheMinutes) || 0);
  const cacheKey = `rates:${cfg.originPostal}:${cleanedPostal}:${weightGrams}:${cfg.couriers}:o${isOuter ? 1 : 0}:s${surcharge}`;
  const requestSummary = `${cfg.originPostal}->${cleanedPostal} (${weightGrams}g)`;

  if (!bypassCache && cacheMinutes > 0) {
    const cached = await readBiteshipCache(cacheKey);
    if (cached && Array.isArray(cached.payloadJson)) {
      await recordBiteshipApiLog({
        endpointType: 'RATES',
        source,
        cacheStatus: 'CACHE_HIT',
        apiCost: 0,
        savedCost: unitRatesFee,
        orderId,
        postalCode: cleanedPostal,
        requestSummary,
        httpStatus: 200,
        durationMs: 1,
      });
      return cached.payloadJson;
    }
  }

  const payload = {
    origin_postal_code: parseInt(cfg.originPostal, 10),
    destination_postal_code: parseInt(cleanedPostal, 10),
    couriers: cfg.couriers,
    items: [
      {
        name: "Ikan Betta",
        description: "Paket Ikan Hidup",
        value: 100000,
        quantity: 1,
        weight: weightGrams
      }
    ]
  };

  const startedAt = Date.now();
  const res = await fetch(`${cfg.base}/rates/couriers`, {
    method: 'POST',
    headers: {
      'Authorization': cfg.apiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12000),
  });

  const data = await res.json();
  const durationMs = Date.now() - startedAt;

  if (!res.ok || !data.success) {
    const rawMsg = data.error || data.message || 'Gagal mengambil ongkir.';
    await recordBiteshipApiLog({
      endpointType: 'RATES',
      source,
      cacheStatus: 'ERROR',
      apiCost: 0,
      orderId,
      postalCode: cleanedPostal,
      requestSummary,
      httpStatus: res.status,
      durationMs,
    });
    const msg = sanitizeShippingError(rawMsg, cleanedPostal);
    const isPostal = /invalid or missing postal code/i.test(rawMsg) || /postal code/i.test(rawMsg);
    const err = new Error(msg);
    err.status = isPostal ? 400 : (res.status || 502);
    throw err;
  }

  const pricing = Array.isArray(data.pricing) ? data.pricing : [];
  const mappedRates = pricing.map(r => ({
    courier_code: r.company || r.courier_code,
    courier_name: r.courier_name,
    courier_service_code: r.courier_service_code,
    courier_service_name: r.description || r.courier_service_name,
    duration: r.duration || null,
    price: (Number(r.price) || 0) + surcharge,
    base_price: Number(r.price) || 0,
    is_outer_java: isOuter,
    surcharge: surcharge
  })).filter((r) => {
    const svc = String(r.courier_service_code || '').toLowerCase().replace(/\s+/g, '');
    const name = String(r.courier_service_name || '').toLowerCase();
    return !EXCLUDED_SERVICES.has(svc) && !name.includes('trucking') && !name.includes('cargo') && !svc.includes('cargo');
  });

  const apiCost = await resolveExternalApiCost(setting, 'RATES');
  await recordBiteshipApiLog({
    endpointType: 'RATES',
    source,
    cacheStatus: 'MISS_API_HIT',
    apiCost,
    savedCost: 0,
    orderId,
    postalCode: cleanedPostal,
    requestSummary,
    httpStatus: res.status,
    durationMs,
  });

  if (cacheMinutes > 0 && mappedRates.length > 0) {
    await writeBiteshipCache({
      cacheKey,
      endpointType: 'RATES',
      payloadJson: mappedRates,
      ttlMinutes: cacheMinutes,
      isTerminal: false,
    });
  }

  return mappedRates;
}

/** Re-quote at order creation and confirm the client's chosen service still
 *  exists at the price we're about to charge. */
export async function findAndValidateRate({
  destinationPostal,
  destinationCity,
  destinationProvince,
  items,
  courier,
  service,
  source = 'order-validate',
  orderId = null,
  bypassCache = false,
}) {
  const rates = await fetchRates({
    destinationPostal,
    destinationCity,
    destinationProvince,
    items,
    source,
    orderId,
    bypassCache,
  });
  return rates.find(
    (r) => r.courier_code === courier && r.courier_service_code === service
  ) || null;
}

// --- Order & Fulfillment (Biteship) ---
export async function createShipment(order, totalQty, { source = 'shipment' } = {}) {
  const cfg = config();
  const packagesKg = Math.max(1, Math.ceil(totalQty / cfg.itemsPerKg));
  const weightGrams = packagesKg * 1000;

  // POS Indonesia's pickup collection method rejects the order without a
  // precise origin coordinate ("coordinate is required for pickup collection
  // method for pos indonesia") — the postal code alone isn't enough for them
  // to route a courier to the exact pickup point. Only required here, not in
  // config()/fetchRates(), since /rates/couriers works fine without it.
  const originLat = process.env.BITESHIP_ORIGIN_LATITUDE;
  const originLng = process.env.BITESHIP_ORIGIN_LONGITUDE;
  if (!originLat || !originLng) {
    throw configError('BITESHIP_ORIGIN_LATITUDE / BITESHIP_ORIGIN_LONGITUDE belum di-set di .env.');
  }

  const payload = {
    shipper_contact_name: "Sumde Betta",
    shipper_contact_phone: "081234567890", // Ganti dengan nomor asli
    origin_contact_name: "Sumde Betta",
    origin_contact_phone: "081234567890",
    origin_address: "Markas Sumde Betta, Tulungagung",
    origin_postal_code: parseInt(cfg.originPostal),
    origin_coordinate: {
      latitude: parseFloat(originLat),
      longitude: parseFloat(originLng),
    },

    destination_contact_name: order.name,
    destination_contact_phone: order.phone,
    destination_contact_email: order.email || "buyer@sumdebetta.com",
    destination_address: `${order.streetAddress}, ${order.rtRw}, Kel. ${order.village}, Kec. ${order.district}, Kota/Kab. ${order.city}, Prov. ${order.province}`,
    destination_postal_code: parseInt(order.postalCode || cfg.originPostal),

    courier_company: order.shippingCourier || "pos",
    courier_type: order.shippingService || "reg",
    delivery_type: "now",

    items: [
      {
        name: "Ikan Betta",
        description: "Paket Ikan Hidup",
        value: order.subtotal,
        quantity: 1,
        weight: weightGrams
      }
    ]
  };

  const startedAt = Date.now();
  const setting = await getFinanceShippingSetting();
  const res = await fetch(`${cfg.base}/orders`, {
    method: 'POST',
    headers: {
      'Authorization': cfg.apiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  
  const data = await res.json();
  const durationMs = Date.now() - startedAt;

  if (!res.ok || !data.success) {
    const rawMsg = data.error || data.message || 'Gagal memanggil kurir.';
    await recordBiteshipApiLog({
      endpointType: 'CREATE_ORDER',
      source,
      cacheStatus: 'ERROR',
      apiCost: 0,
      orderId: order.id,
      courierCode: payload.courier_company,
      postalCode: String(order.postalCode || ''),
      requestSummary: `${payload.courier_company}:${payload.courier_type}`,
      httpStatus: res.status,
      durationMs,
    });
    const msg = sanitizeShippingError(rawMsg, order.postalCode);
    throw new Error(msg);
  }

  const apiCost = await resolveExternalApiCost(setting, 'CREATE_ORDER');
  await recordBiteshipApiLog({
    endpointType: 'CREATE_ORDER',
    source,
    cacheStatus: 'MISS_API_HIT',
    apiCost,
    orderId: order.id,
    waybillId: data.courier?.waybill_id || data.courier?.tracking_id || null,
    courierCode: payload.courier_company,
    postalCode: String(order.postalCode || ''),
    requestSummary: `${payload.courier_company}:${payload.courier_type} (${weightGrams}g)`,
    httpStatus: res.status,
    durationMs,
  });

  return data;
}

function isSameTrackingStep(a, b) {
  if (!a || !b) return false;
  const statusSame = a.status === b.status;
  const noteSame =
    String(a.note ?? '').trim().toLowerCase() ===
    String(b.note ?? '').trim().toLowerCase();
  return statusSame && noteSame;
}

// Biteship's tracking history — terutama di sandbox/test atau retry kurir — sering
// mengembalikan status berulang (mis. "dropping_off" dan "on_hold" ping-pong
// bergantian di jam/menit yang sama), padahal timeline kurir yang normal
// hanya punya satu baris per milestone/drop-point.
// Gabungkan duplikat berurutan langsung (A -> A) maupun siklus bolak-balik (A -> B -> A -> B)
// yang status + catatannya identik, serta pertahankan timestamp terbaru di run tersebut.
// Aman untuk data kurir asli: scan asli selalu punya catatan lokasi/hub berbeda
// (mis. "[Surabaya Gateway]" vs "[Jakarta Gateway]"), sehingga perpindahan drop-point
// nyata tidak akan pernah ter-collapse.
export function collapseTrackingHistory(history) {
  if (!Array.isArray(history)) return [];
  const out = [];

  for (const h of history) {
    if (!h) continue;

    // 1. Duplikat berurutan langsung (A -> A)
    const prev = out[out.length - 1];
    if (isSameTrackingStep(prev, h)) {
      if (h.updated_at) prev.updated_at = h.updated_at;
      continue;
    }

    // 2. Siklus selang-seling 2-langkah / ping-pong (A -> B -> A -> B)
    // Sering terjadi pada simulator sandbox kurir yang bolak-balik dropping_off & on_hold
    const prevPrev = out[out.length - 2];
    if (prev && prevPrev && isSameTrackingStep(prevPrev, h)) {
      if (h.updated_at) prevPrev.updated_at = h.updated_at;
      out.splice(out.length - 2, 1);
      out.push(prevPrev);
      continue;
    }

    out.push({ ...h });
  }

  return out;
}

export async function getTrackingDetails(
  waybillId,
  courierCode,
  { source = 'public-track', orderId = null, bypassCache = false } = {}
) {
  const cfg = config();
  const cleanWaybill = String(waybillId || '').trim();
  const cleanCourier = String(courierCode || '').trim().toLowerCase();
  const cacheKey = `track:${cleanCourier}:${cleanWaybill}`;
  const setting = await getFinanceShippingSetting();
  const unitTrackingFee = getUnitFeeForEndpoint(setting, 'TRACKING');
  const cacheMinutes = Math.max(0, Number(setting.biteshipTrackingCacheMinutes) || 0);

  if (!bypassCache && cacheMinutes > 0) {
    const cached = await readBiteshipCache(cacheKey);
    if (cached && cached.payloadJson) {
      await recordBiteshipApiLog({
        endpointType: 'TRACKING',
        source,
        cacheStatus: cached.isTerminal ? 'TERMINAL_CACHE' : 'CACHE_HIT',
        apiCost: 0,
        savedCost: unitTrackingFee,
        orderId,
        waybillId: cleanWaybill,
        courierCode: cleanCourier,
        requestSummary: `${cleanCourier}:${cleanWaybill}`,
        httpStatus: 200,
        durationMs: 1,
      });
      return { ...cached.payloadJson, _cached: true };
    }
  }

  const startedAt = Date.now();
  const res = await fetch(`${cfg.base}/trackings/${cleanWaybill}/couriers/${cleanCourier}`, {
    method: 'GET',
    headers: {
      'Authorization': cfg.apiKey,
    },
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json();
  const durationMs = Date.now() - startedAt;

  if (!res.ok || !data.success) {
    await recordBiteshipApiLog({
      endpointType: 'TRACKING',
      source,
      cacheStatus: 'ERROR',
      apiCost: 0,
      orderId,
      waybillId: cleanWaybill,
      courierCode: cleanCourier,
      requestSummary: `${cleanCourier}:${cleanWaybill}`,
      httpStatus: res.status,
      durationMs,
    });
    throw new Error(data.error || 'Gagal melacak paket.');
  }

  // Bersihkan history dari duplikat beruntun sebelum sampai ke UI (payload kecil
  // + timeline terbaca seperti e-commerce normal, bukan tembok baris identik).
  const normalized = { ...data, history: collapseTrackingHistory(data.history) };
  const isTerminal = TERMINAL_TRACKING_STATUSES.has(String(normalized.status || '').toLowerCase());

  const apiCost = await resolveExternalApiCost(setting, 'TRACKING');
  await recordBiteshipApiLog({
    endpointType: 'TRACKING',
    source,
    cacheStatus: 'MISS_API_HIT',
    apiCost,
    savedCost: 0,
    orderId,
    waybillId: cleanWaybill,
    courierCode: cleanCourier,
    requestSummary: `${cleanCourier}:${cleanWaybill} (${normalized.status || '-'})`,
    httpStatus: res.status,
    durationMs,
  });

  if (cacheMinutes > 0 || isTerminal) {
    await writeBiteshipCache({
      cacheKey,
      endpointType: 'TRACKING',
      payloadJson: normalized,
      ttlMinutes: cacheMinutes,
      isTerminal,
    });
  }

  return normalized;
}

// Fetch a Biteship order by its shipment id (the `biteshipShipmentId` we
// stored at booking). Unlike getTrackingDetails, this works even before a
// waybill is assigned — the response carries top-level `status` plus
// `courier.waybill_id` / `courier.history`. Used by the reconcile cron to
// catch orders whose status webhook never arrived.
export async function getBiteshipOrder(
  biteshipOrderId,
  { source = 'reconcile-cron', orderId = null } = {}
) {
  const cfg = config();
  const setting = await getFinanceShippingSetting();
  const startedAt = Date.now();

  const res = await fetch(`${cfg.base}/orders/${biteshipOrderId}`, {
    method: 'GET',
    headers: { 'Authorization': cfg.apiKey },
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json();
  const durationMs = Date.now() - startedAt;

  if (!res.ok || !data.success) {
    await recordBiteshipApiLog({
      endpointType: 'ORDER_DETAIL',
      source,
      cacheStatus: 'ERROR',
      apiCost: 0,
      orderId,
      requestSummary: `order:${biteshipOrderId}`,
      httpStatus: res.status,
      durationMs,
    });
    throw new Error(data.error || 'Gagal mengambil detail order Biteship.');
  }

  const apiCost = await resolveExternalApiCost(setting, 'ORDER_DETAIL');
  await recordBiteshipApiLog({
    endpointType: 'ORDER_DETAIL',
    source,
    cacheStatus: 'MISS_API_HIT',
    apiCost,
    orderId,
    waybillId: data.courier?.waybill_id || data.waybill_id || null,
    courierCode: data.courier?.company || null,
    requestSummary: `order:${biteshipOrderId} (${data.status || '-'})`,
    httpStatus: res.status,
    durationMs,
  });

  return data;
}

/**
 * Otomatis memanggil kurir (booking shipment Biteship) saat pesanan lunas (PAID).
 * PENTING: Status pesanan TETAP 'PAID' (tidak diubah ke 'PROCESSING').
 * Status pesanan baru akan berpindah ke 'PROCESSING' saat resi dicetak oleh admin.
 *
 * @param {object|string} orderOrId Prisma order object (beserta items) atau order ID
 * @returns {Promise<object>} Order yang telah terupdate biteshipShipmentId & trackingNumber
 */
export async function autoBookOrderShipment(orderOrId) {
  let order = orderOrId;
  if (typeof orderOrId === 'string' || !orderOrId?.items) {
    const orderId = typeof orderOrId === 'string' ? orderOrId : orderOrId.id;
    order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { product: true, variant: true } } }
    });
  }

  if (!order) {
    throw new Error('Pesanan tidak ditemukan.');
  }

  // Idempotency guard: jika shipment sudah ada, jangan panggil ulang agar tidak duplikat di Biteship
  if (order.biteshipShipmentId) {
    console.log(`[AutoBook] Order ${order.id} sudah memiliki biteshipShipmentId=${order.biteshipShipmentId}.`);
    return order;
  }

  const totalQty = (order.items || []).reduce((sum, item) => {
    const unitCount = Math.max(1, parseInt(item.unitCount, 10) || parseInt(item.variant?.unitCount, 10) || 1);
    return sum + (item.quantity || 1) * unitCount;
  }, 0);
  const shipmentData = await createShipment(order, totalQty, { source: 'auto-book' });

  const freshWaybill =
    shipmentData.courier?.waybill_id ||
    shipmentData.courier?.tracking_id ||
    shipmentData.waybill_id ||
    null;

  const actualCost = Number(shipmentData.price ?? shipmentData.courier?.price ?? 0);

  const data = {
    biteshipShipmentId: shipmentData.id,
    biteshipStatus: shipmentData.status || 'allocated',
    ...(Number.isFinite(actualCost) && actualCost > 0 ? { actualShippingCost: Math.round(actualCost) } : {}),
    // Status pesanan sengaja TIDAK diubah — tetap PAID sesuai permintaan alur bisnis.
  };

  if (freshWaybill) {
    data.trackingNumber = freshWaybill;
  }

  const updated = await prisma.order.update({
    where: { id: order.id },
    data,
    include: { items: { include: { product: true } } }
  });

  console.log(`[AutoBook] Berhasil membuat shipment Biteship untuk order ${order.id}: shipmentId=${shipmentData.id}, waybill=${freshWaybill || 'PENDING'}, status=${updated.status}`);
  return updated;
}

