/**
 * Pure event & daily live shift schedule resolver.
 * Seluruh evaluasi jadwal harian dikunci ke WIB (Asia/Jakarta, UTC+7)
 * agar konsisten di server UTC maupun browser di zona waktu berbeda.
 */

export const EVENT_TIMEZONE = 'Asia/Jakarta';

export const DAY_NAMES_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export const DAY_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export const DEFAULT_ACTIVE_DAYS = [1, 2, 3, 4, 5, 6]; // Senin - Sabtu (Minggu libur)

export const DEFAULT_SHIFTS = [
  { label: 'Siang', startTime: '11:00', endTime: '13:00' },
  { label: 'Sore', startTime: '15:00', endTime: '17:00' },
  { label: 'Malam', startTime: '20:00', endTime: '22:00' },
];

const WEEKDAY_MAP = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/**
 * Ambil komponen tanggal & waktu saat ini di zona waktu Asia/Jakarta.
 */
export function getJakartaTimeParts(date = new Date()) {
  const safeDate = date instanceof Date ? date : new Date(date);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: EVENT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(safeDate);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const second = Number(map.second);
  const weekdayIndex = WEEKDAY_MAP[map.weekday] ?? 0;

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    weekdayIndex,
    hour,
    minute,
    second,
    totalMinutes: hour * 60 + minute,
  };
}

/**
 * Parse format "HH:mm" menjadi menit sejak 00:00 (0..1439).
 */
export function parseTimeToMinutes(timeStr) {
  if (typeof timeStr !== 'string') return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * Format menit menjadi "HH:mm".
 */
export function formatMinutesToHHMM(totalMinutes) {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Normalisasi array hari aktif (0=Minggu .. 6=Sabtu).
 */
export function normalizeActiveDays(rawDays) {
  let list = rawDays;
  if (typeof rawDays === 'string') {
    try {
      list = JSON.parse(rawDays);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  const valid = new Set();
  for (const d of list) {
    const num = Number(d);
    if (Number.isInteger(num) && num >= 0 && num <= 6) {
      valid.add(num);
    }
  }
  return Array.from(valid).sort((a, b) => a - b);
}

/**
 * Normalisasi dan urutkan daftar shift berdasarkan startTime.
 */
export function normalizeShifts(rawShifts) {
  let list = rawShifts;
  if (typeof rawShifts === 'string') {
    try {
      list = JSON.parse(rawShifts);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];

  const cleaned = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const label = String(item.label || '').trim().slice(0, 40);
    const startMin = parseTimeToMinutes(item.startTime);
    const endMin = parseTimeToMinutes(item.endTime);
    if (!label || startMin === null || endMin === null || startMin === endMin) {
      continue;
    }
    cleaned.push({
      label,
      startTime: formatMinutesToHHMM(startMin),
      endTime: formatMinutesToHHMM(endMin),
      startMin,
      endMin,
      crossesMidnight: endMin < startMin,
    });
  }

  return cleaned.sort((a, b) => a.startMin - b.startMin);
}

/**
 * Ringkas jadwal hari aktif menjadi teks human-readable (misal "Senin - Sabtu • Minggu Libur").
 */
export function formatActiveDaysSummary(rawDays) {
  const days = normalizeActiveDays(rawDays);
  if (days.length === 0) return 'Belum ada hari aktif';
  if (days.length === 7) return 'Setiap Hari';
  if (days.length === 6 && !days.includes(0)) return 'Senin - Sabtu • Minggu Libur';
  if (days.length === 5 && !days.includes(0) && !days.includes(6)) return 'Senin - Jumat';
  return days.map((d) => DAY_SHORT_ID[d]).join(', ');
}

function formatDurationMinutes(diffMinutes) {
  if (diffMinutes <= 0) return 'sebentar lagi';
  const hours = Math.floor(diffMinutes / 60);
  const mins = diffMinutes % 60;
  if (hours === 0) return `${mins} menit lagi`;
  if (mins === 0) return `${hours} jam lagi`;
  return `${hours} jam ${mins} menit lagi`;
}

/**
 * Evaluasi status lengkap sebuah event (baik ONCE maupun DAILY_SHIFT) pada waktu `now`.
 */
export function resolveEventStatus(event, now = new Date()) {
  const safeNow = now instanceof Date ? now : new Date(now);
  const start = event?.startDate ? new Date(event.startDate) : null;
  const end = event?.endDate ? new Date(event.endDate) : null;

  if (!event?.isActive) {
    return {
      state: 'INACTIVE',
      isVisibleOnHome: false,
      isLive: false,
      isDailyShift: event?.scheduleMode === 'DAILY_SHIFT',
      badgeLabel: 'Nonaktif',
      scheduleInfo: 'Event tidak aktif',
      ctaText: event?.buttonText || 'Lihat Event',
      currentShift: null,
      nextShift: null,
      todayShifts: [],
      activeDays: [],
      priorityScore: 0,
    };
  }

  // Event satu kali (ONCE)
  if (event.scheduleMode !== 'DAILY_SHIFT') {
    if (end && end < safeNow) {
      return {
        state: 'ENDED',
        isVisibleOnHome: false,
        isLive: false,
        isDailyShift: false,
        badgeLabel: 'Selesai',
        scheduleInfo: 'Periode event telah berakhir',
        ctaText: event.buttonText || 'Lihat Event',
        currentShift: null,
        nextShift: null,
        todayShifts: [],
        activeDays: [],
        priorityScore: 0,
      };
    }

    if (start && start > safeNow) {
      return {
        state: 'UPCOMING',
        isVisibleOnHome: true,
        isLive: false,
        isDailyShift: false,
        badgeLabel: 'Segera Hadir',
        scheduleInfo: `Mulai ${start.toLocaleDateString('id-ID', {
          timeZone: EVENT_TIMEZONE,
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })} WIB`,
        ctaText: event.buttonText || 'Lihat Event',
        currentShift: null,
        nextShift: null,
        todayShifts: [],
        activeDays: [],
        priorityScore: 20,
      };
    }

    return {
      state: 'ACTIVE',
      isVisibleOnHome: true,
      isLive: false,
      isDailyShift: false,
      badgeLabel: event.subtitle || 'Promo Kurasi Farm',
      scheduleInfo: end
        ? `Berlaku s/d ${end.toLocaleDateString('id-ID', {
            timeZone: EVENT_TIMEZONE,
            day: 'numeric',
            month: 'short',
          })}`
        : 'Promo sedang berlangsung',
      ctaText: event.buttonText || 'Eksplorasi Event',
      currentShift: null,
      nextShift: null,
      todayShifts: [],
      activeDays: [],
      priorityScore: 60,
    };
  }

  // Event harian multi-shift (DAILY_SHIFT)
  const activeDays = normalizeActiveDays(event.activeDays);
  const shifts = normalizeShifts(event.shifts);

  if (end && end < safeNow) {
    return {
      state: 'ENDED',
      isVisibleOnHome: false,
      isLive: false,
      isDailyShift: true,
      badgeLabel: 'Periode Selesai',
      scheduleInfo: 'Periode jadwal live telah berakhir',
      ctaText: event.buttonText || 'Lihat Akun',
      currentShift: null,
      nextShift: null,
      todayShifts: [],
      activeDays,
      priorityScore: 0,
    };
  }

  if (start && start > safeNow) {
    return {
      state: 'UPCOMING',
      isVisibleOnHome: true,
      isLive: false,
      isDailyShift: true,
      badgeLabel: 'Jadwal Segera Dimulai',
      scheduleInfo: `Mulai ${start.toLocaleDateString('id-ID', {
        timeZone: EVENT_TIMEZONE,
        day: 'numeric',
        month: 'short',
      })} • ${formatActiveDaysSummary(activeDays)}`,
      ctaText: event.buttonText || 'Lihat Jadwal',
      currentShift: null,
      nextShift: null,
      todayShifts: [],
      activeDays,
      priorityScore: 25,
    };
  }

  if (activeDays.length === 0 || shifts.length === 0) {
    return {
      state: 'UNSCHEDULED',
      isVisibleOnHome: false,
      isLive: false,
      isDailyShift: true,
      badgeLabel: 'Belum Terjadwal',
      scheduleInfo: 'Lengkapi hari aktif dan jam shift',
      ctaText: event.buttonText || 'Lihat Akun',
      currentShift: null,
      nextShift: null,
      todayShifts: [],
      activeDays,
      priorityScore: 0,
    };
  }

  const nowWIB = getJakartaTimeParts(safeNow);
  const todayDay = nowWIB.weekdayIndex;
  const yesterdayDay = (todayDay + 6) % 7;
  const nowMin = nowWIB.totalMinutes;
  const isTodayActive = activeDays.includes(todayDay);
  const isYesterdayActive = activeDays.includes(yesterdayDay);

  // 1. Cek apakah ada shift yang SEDANG LIVE saat ini
  let currentShift = null;
  if (isTodayActive) {
    currentShift = shifts.find((s) =>
      s.crossesMidnight
        ? nowMin >= s.startMin
        : nowMin >= s.startMin && nowMin < s.endMin
    ) || null;
  }

  // Cek shift lintas tengah malam dari kemarin
  if (!currentShift && isYesterdayActive) {
    currentShift = shifts.find((s) => s.crossesMidnight && nowMin < s.endMin) || null;
  }

  // Hitung ringkasan status seluruh shift hari ini
  const todayShifts = shifts.map((s) => {
    if (!isTodayActive) {
      return { ...s, status: 'OFF' };
    }
    if (currentShift && currentShift.label === s.label && currentShift.startTime === s.startTime) {
      return { ...s, status: 'LIVE' };
    }
    if (!s.crossesMidnight && nowMin >= s.endMin) {
      return { ...s, status: 'DONE' };
    }
    return { ...s, status: 'UPCOMING' };
  });

  if (currentShift) {
    const nextToday = isTodayActive
      ? shifts.find((s) => s.startMin > nowMin && s.startTime !== currentShift.startTime) || null
      : null;

    return {
      state: 'LIVE_NOW',
      isVisibleOnHome: true,
      isLive: true,
      isDailyShift: true,
      badgeLabel: `Sedang Live • Shift ${currentShift.label}`,
      scheduleInfo: `Live berlangsung pukul ${currentShift.startTime} - ${currentShift.endTime} WIB`,
      ctaText: event.buttonText || 'Tonton Live Sekarang',
      currentShift,
      nextShift: nextToday ? { ...nextToday, dayOffset: 0, dayName: DAY_NAMES_ID[todayDay] } : null,
      todayShifts,
      activeDays,
      priorityScore: 100,
    };
  }

  // 2. Tidak sedang live: cari kemunculan terdekat (hari ini -> besok -> hari aktif berikutnya)
  for (let offset = 0; offset <= 7; offset += 1) {
    const targetDay = (todayDay + offset) % 7;
    if (!activeDays.includes(targetDay)) continue;

    const candidateShift = offset === 0
      ? shifts.find((s) => s.startMin > nowMin)
      : shifts[0];

    if (!candidateShift) continue;

    const nextShift = {
      ...candidateShift,
      dayOffset: offset,
      dayName: DAY_NAMES_ID[targetDay],
    };

    if (offset === 0) {
      const diffMin = candidateShift.startMin - nowMin;
      const countdownHint = diffMin <= 180 ? ` (${formatDurationMinutes(diffMin)})` : '';
      return {
        state: 'UPCOMING_TODAY',
        isVisibleOnHome: true,
        isLive: false,
        isDailyShift: true,
        badgeLabel: `Tayang Hari Ini • Shift ${candidateShift.label}`,
        scheduleInfo: `Mulai pukul ${candidateShift.startTime} - ${candidateShift.endTime} WIB${countdownHint}`,
        ctaText: 'Lihat Akun Live',
        currentShift: null,
        nextShift,
        todayShifts,
        activeDays,
        priorityScore: 70,
      };
    }

    if (offset === 1) {
      const badgeLabel = !isTodayActive
        ? (todayDay === 0 ? 'Libur Minggu • Hadir Besok' : 'Hari Ini Libur • Hadir Besok')
        : 'Live Selesai • Hadir Besok';
      return {
        state: 'NEXT_TOMORROW',
        isVisibleOnHome: true,
        isLive: false,
        isDailyShift: true,
        badgeLabel,
        scheduleInfo: `Hadir kembali besok (${DAY_NAMES_ID[targetDay]}) shift ${candidateShift.label} pukul ${candidateShift.startTime} WIB`,
        ctaText: 'Kunjungi Profil Live',
        currentShift: null,
        nextShift,
        todayShifts,
        activeDays,
        priorityScore: 45,
      };
    }

    const isSundayOffToday = !isTodayActive && todayDay === 0;
    return {
      state: 'NEXT_DAY',
      isVisibleOnHome: true,
      isLive: false,
      isDailyShift: true,
      badgeLabel: isSundayOffToday
        ? `Libur Hari Minggu • Hadir ${DAY_NAMES_ID[targetDay]}`
        : `Sesi Selesai • Hadir ${DAY_NAMES_ID[targetDay]}`,
      scheduleInfo: `Hadir kembali ${DAY_NAMES_ID[targetDay]} shift ${candidateShift.label} pukul ${candidateShift.startTime} WIB`,
      ctaText: 'Kunjungi Profil Live',
      currentShift: null,
      nextShift,
      todayShifts,
      activeDays,
      priorityScore: 40,
    };
  }

  return {
    state: 'ENDED',
    isVisibleOnHome: false,
    isLive: false,
    isDailyShift: true,
    badgeLabel: 'Selesai',
    scheduleInfo: 'Jadwal tidak aktif',
    ctaText: event.buttonText || 'Lihat Event',
    currentShift: null,
    nextShift: null,
    todayShifts,
    activeDays,
    priorityScore: 0,
  };
}

/**
 * Filter & urutkan event untuk Hero Carousel:
 * Live sekarang paling depan, diikuti event aktif / tayang hari ini / hadir besok.
 */
export function sortEventsForHero(events = [], now = new Date(), maxSlides = 6) {
  const safeNow = now instanceof Date ? now : new Date(now);
  return events
    .map((event) => ({
      event,
      resolved: resolveEventStatus(event, safeNow),
    }))
    .filter((entry) => entry.resolved.isVisibleOnHome)
    .sort((a, b) => {
      if (b.resolved.priorityScore !== a.resolved.priorityScore) {
        return b.resolved.priorityScore - a.resolved.priorityScore;
      }
      const pDiff = (b.event.priority || 0) - (a.event.priority || 0);
      if (pDiff !== 0) return pDiff;
      return new Date(b.event.createdAt) - new Date(a.event.createdAt);
    })
    .slice(0, maxSlides)
    .map((entry) => entry.event);
}
