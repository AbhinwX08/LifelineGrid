/**
 * Centralized Indian Standard Time (IST / Asia/Kolkata) formatting utilities.
 *
 * All user-visible operational dates, times, clocks, audit entries, and timestamps
 * across LifelineGrid MUST flow through this module. API/database contracts remain
 * unchanged (ISO-8601 / UTC); conversion occurs strictly at display time.
 *
 * IST is permanently UTC+05:30 and does not observe daylight saving time.
 */

export const APP_TIMEZONE = 'Asia/Kolkata' as const;
export const APP_TIMEZONE_LABEL = 'IST' as const;

export type TimestampInput = string | number | Date | null | undefined;

const NAIVE_SQL_OR_ISO_REGEX =
  /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?$/;

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: APP_TIMEZONE,
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
});

const hour24Formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: APP_TIMEZONE,
  hour: '2-digit',
  hourCycle: 'h23',
});

/**
 * Safely parses an ISO-8601 string, UTC timestamp string, Unix ms number, or Date
 * into a Date instance representing the exact underlying instant.
 *
 * - Naive SQL/ISO strings without a timezone designator (e.g. "2026-12-27 04:15:00")
 *   are interpreted as UTC rather than browser-local time.
 * - Existing Date objects and offset-bearing ISO strings (e.g. "+05:30" or "Z")
 *   preserve their exact instant, avoiding double conversion.
 */
export function parseTimestamp(value: TimestampInput): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const trimmed = value.trim();
  if (!trimmed) return null;

  // Date-only string YYYY-MM-DD — anchor at UTC midnight so it stays unambiguous;
  // callers displaying pure calendar dates should note IST is UTC+05:30 (same calendar day).
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // Naive datetime without trailing Z or ±HH:MM offset -> interpret as UTC.
  const normalized = NAIVE_SQL_OR_ISO_REGEX.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}Z`
    : trimmed;

  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

interface IstParts {
  weekday: string;
  day: string;
  month: string;
  year: string;
  hour: string;
  minute: string;
  second: string;
  dayPeriod: string;
}

function getIstParts(date: Date): IstParts {
  const parts = partsFormatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  return {
    weekday: map.weekday ?? '',
    day: map.day ?? '',
    month: map.month ?? '',
    year: map.year ?? '',
    hour: (map.hour ?? '12').padStart(2, '0'),
    minute: (map.minute ?? '00').padStart(2, '0'),
    second: (map.second ?? '00').padStart(2, '0'),
    dayPeriod: (map.dayPeriod ?? 'AM').toUpperCase(),
  };
}

/**
 * Formats a date in IST as: `27 Dec 2026`
 */
export function formatIstDate(value: TimestampInput, fallback = 'Unavailable'): string {
  const d = parseTimestamp(value);
  if (!d) return fallback;
  const p = getIstParts(d);
  return `${p.day} ${p.month} ${p.year}`;
}

/**
 * Formats a date with weekday in IST as: `Sun, 27 Dec 2026`
 */
export function formatIstWeekdayDate(value: TimestampInput, fallback = 'Unavailable'): string {
  const d = parseTimestamp(value);
  if (!d) return fallback;
  const p = getIstParts(d);
  return `${p.weekday}, ${p.day} ${p.month} ${p.year}`;
}

/**
 * Formats a time in 12-hour IST as: `09:45 AM IST`
 */
export function formatIstTime(value: TimestampInput, fallback = 'Unavailable'): string {
  const d = parseTimestamp(value);
  if (!d) return fallback;
  const p = getIstParts(d);
  return `${p.hour}:${p.minute} ${p.dayPeriod} ${APP_TIMEZONE_LABEL}`;
}

/**
 * Formats a live clock time with seconds in 12-hour IST as: `09:45:12 AM IST`
 */
export function formatIstClock(value: TimestampInput, fallback = 'Unavailable'): string {
  const d = parseTimestamp(value);
  if (!d) return fallback;
  const p = getIstParts(d);
  return `${p.hour}:${p.minute}:${p.second} ${p.dayPeriod} ${APP_TIMEZONE_LABEL}`;
}

/**
 * Splits a live IST clock value into numeric time + zone label for styled top-bar clocks.
 */
export function formatIstClockParts(value: TimestampInput): {
  time: string;
  zone: typeof APP_TIMEZONE_LABEL;
  date: string;
} {
  const d = parseTimestamp(value);
  if (!d) {
    return { time: '--:--:-- --', zone: APP_TIMEZONE_LABEL, date: 'Unavailable' };
  }
  const p = getIstParts(d);
  return {
    time: `${p.hour}:${p.minute}:${p.second} ${p.dayPeriod}`,
    zone: APP_TIMEZONE_LABEL,
    date: `${p.weekday}, ${p.day} ${p.month} ${p.year}`,
  };
}

/**
 * Formats a combined date + time in IST as: `27 Dec 2026, 09:45 AM IST`
 */
export function formatIstDateTime(value: TimestampInput, fallback = 'Unavailable'): string {
  const d = parseTimestamp(value);
  if (!d) return fallback;
  const p = getIstParts(d);
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${p.dayPeriod} ${APP_TIMEZONE_LABEL}`;
}

/**
 * Formats a combined date + time with seconds in IST as: `27 Dec 2026, 09:45:12 AM IST`
 */
export function formatIstDateTimeSeconds(value: TimestampInput, fallback = 'Unavailable'): string {
  const d = parseTimestamp(value);
  if (!d) return fallback;
  const p = getIstParts(d);
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute}:${p.second} ${p.dayPeriod} ${APP_TIMEZONE_LABEL}`;
}

/**
 * Returns the current hour (0–23) in IST for timezone-accurate greetings.
 */
export function getIstHour(value: TimestampInput): number {
  const d = parseTimestamp(value);
  if (!d) return 0;
  const raw = hour24Formatter.format(d);
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return 0;
  return parsed === 24 ? 0 : parsed;
}

/**
 * Computes a relative elapsed label (e.g. "5m ago", "Just now") from a timestamp
 * using the exact underlying instant (timezone-agnostic).
 */
export function formatRelativeTime(value: TimestampInput, nowMs = Date.now()): string {
  const d = parseTimestamp(value);
  if (!d) return 'Unavailable';
  const diffSec = Math.floor((nowMs - d.getTime()) / 1000);
  if (diffSec < 0) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}
