/**
 * Real astronomical sunrise / sunset calculation using NOAA Solar Equations.
 * Produces deterministic, timezone-accurate local minutes-after-midnight values
 * from real latitude, longitude, date, and IANA timezone — zero mock defaults.
 */

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const ZENITH_OFFICIAL = 90.833; // Official sunrise/sunset zenith (includes refraction + solar radius)

function normalizeDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

function getDatePartsInZone(date: Date, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }

  const rawHour = Number.parseInt(map.hour ?? '0', 10);
  return {
    year: Number.parseInt(map.year ?? '2026', 10),
    month: Number.parseInt(map.month ?? '1', 10),
    day: Number.parseInt(map.day ?? '1', 10),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: Number.parseInt(map.minute ?? '0', 10),
  };
}

function getZoneOffsetMinutes(date: Date, timeZone: string): number {
  const local = getDatePartsInZone(date, timeZone);
  const localAsUtcMs = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute);
  const roundedUtcMs = Math.floor(date.getTime() / 60_000) * 60_000;
  return Math.round((localAsUtcMs - roundedUtcMs) / 60_000);
}

function dayOfYear(year: number, month: number, day: number): number {
  const n1 = Math.floor((275 * month) / 9);
  const n2 = Math.floor((month + 9) / 12);
  const n3 = 1 + Math.floor((year - 4 * Math.floor(year / 4) + 2) / 3);
  return n1 - n2 * n3 + day - 30;
}

function calcEventMinutesUtc(
  year: number,
  month: number,
  day: number,
  lat: number,
  lng: number,
  isSunrise: boolean
): number | null {
  const n = dayOfYear(year, month, day);
  const lngHour = lng / 15;
  const t = n + ((isSunrise ? 6 : 18) - lngHour) / 24;

  const M = 0.9856 * t - 3.289;
  const L = normalizeDeg(M + 1.916 * Math.sin(M * DEG_TO_RAD) + 0.02 * Math.sin(2 * M * DEG_TO_RAD) + 282.634);

  let RA = normalizeDeg(Math.atan(0.91764 * Math.tan(L * DEG_TO_RAD)) * RAD_TO_DEG);
  const lQuad = Math.floor(L / 90) * 90;
  const raQuad = Math.floor(RA / 90) * 90;
  RA = (RA + (lQuad - raQuad)) / 15;

  const sinDec = 0.39782 * Math.sin(L * DEG_TO_RAD);
  const cosDec = Math.cos(Math.asin(sinDec));

  const cosH =
    (Math.cos(ZENITH_OFFICIAL * DEG_TO_RAD) - sinDec * Math.sin(lat * DEG_TO_RAD)) /
    (cosDec * Math.cos(lat * DEG_TO_RAD));

  if (cosH > 1 || cosH < -1) return null; // Polar night / midnight sun

  const H = (isSunrise ? 360 - Math.acos(cosH) * RAD_TO_DEG : Math.acos(cosH) * RAD_TO_DEG) / 15;
  const T = H + RA - 0.06571 * t - 6.622;
  let ut = (T - lngHour) % 24;
  if (ut < 0) ut += 24;
  return ut * 60;
}

export interface SolarTimes {
  sunriseMinutes: number;
  sunsetMinutes: number;
  nowMinutes: number;
  timeZone: string;
}

export function getMinutesInZone(date: Date, timeZone: string): number {
  const { hour, minute } = getDatePartsInZone(date, timeZone);
  return hour * 60 + minute;
}

export function computeSolarTimes(
  lat: number | null | undefined,
  lng: number | null | undefined,
  date: Date,
  timeZone = 'Asia/Kolkata'
): SolarTimes | null {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return null;
  }

  let local: ReturnType<typeof getDatePartsInZone>;
  let offsetMin: number;
  try {
    local = getDatePartsInZone(date, timeZone);
    offsetMin = getZoneOffsetMinutes(date, timeZone);
  } catch {
    return null;
  }

  const riseUtc = calcEventMinutesUtc(local.year, local.month, local.day, lat, lng, true);
  const setUtc = calcEventMinutesUtc(local.year, local.month, local.day, lat, lng, false);
  if (riseUtc === null || setUtc === null) return null;

  const wrap = (m: number) => ((Math.round(m) % 1440) + 1440) % 1440;
  return {
    sunriseMinutes: wrap(riseUtc + offsetMin),
    sunsetMinutes: wrap(setUtc + offsetMin),
    nowMinutes: local.hour * 60 + local.minute,
    timeZone,
  };
}
