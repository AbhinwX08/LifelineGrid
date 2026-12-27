import { describe, expect, it } from 'vitest';
import {
  APP_TIMEZONE,
  APP_TIMEZONE_LABEL,
  formatIstClock,
  formatIstClockParts,
  formatIstDate,
  formatIstDateTime,
  formatIstDateTimeSeconds,
  formatIstTime,
  formatIstWeekdayDate,
  formatRelativeTime,
  getIstHour,
  parseTimestamp,
} from '../../frontend/src/utils/datetime';

describe('Centralized IST (Asia/Kolkata) datetime utilities', () => {
  it('uses Asia/Kolkata as the single authoritative timezone', () => {
    expect(APP_TIMEZONE).toBe('Asia/Kolkata');
    expect(APP_TIMEZONE_LABEL).toBe('IST');
  });

  it('converts UTC timestamps accurately to IST (+05:30) with 12-hour AM/PM formatting', () => {
    // 04:15:00 UTC === 09:45:00 AM IST (same day)
    const utcMorning = '2026-12-27T04:15:00.000Z';
    expect(formatIstDate(utcMorning)).toBe('27 Dec 2026');
    expect(formatIstTime(utcMorning)).toBe('09:45 AM IST');
    expect(formatIstClock(utcMorning)).toBe('09:45:00 AM IST');
    expect(formatIstDateTime(utcMorning)).toBe('27 Dec 2026, 09:45 AM IST');
    expect(formatIstDateTimeSeconds(utcMorning)).toBe('27 Dec 2026, 09:45:00 AM IST');
    expect(formatIstWeekdayDate(utcMorning)).toBe('Sun, 27 Dec 2026');
    expect(getIstHour(utcMorning)).toBe(9);
  });

  it('handles UTC-to-IST next-day calendar boundary correctly', () => {
    // 20:00:00 UTC on 27 Dec 2026 === 01:30:00 AM IST on 28 Dec 2026
    const lateUtc = '2026-12-27T20:00:00Z';
    expect(formatIstDate(lateUtc)).toBe('28 Dec 2026');
    expect(formatIstTime(lateUtc)).toBe('01:30 AM IST');
    expect(formatIstDateTime(lateUtc)).toBe('28 Dec 2026, 01:30 AM IST');
    expect(getIstHour(lateUtc)).toBe(1);
  });

  it('handles IST midnight and noon accurately (12:00 AM / 12:00 PM)', () => {
    // 18:30:00 UTC === 12:00:00 AM IST next day
    expect(formatIstDateTime('2026-12-27T18:30:00Z')).toBe('28 Dec 2026, 12:00 AM IST');
    expect(getIstHour('2026-12-27T18:30:00Z')).toBe(0);

    // 06:30:00 UTC === 12:00:00 PM IST same day
    expect(formatIstDateTime('2026-12-27T06:30:00Z')).toBe('27 Dec 2026, 12:00 PM IST');
    expect(getIstHour('2026-12-27T06:30:00Z')).toBe(12);
  });

  it('does not double-convert timestamps that already carry +05:30 offset', () => {
    const alreadyIst = '2026-12-27T09:45:00+05:30';
    const utcEquivalent = '2026-12-27T04:15:00Z';
    expect(formatIstDateTime(alreadyIst)).toBe(formatIstDateTime(utcEquivalent));
    expect(formatIstDateTime(alreadyIst)).toBe('27 Dec 2026, 09:45 AM IST');
    expect(formatIstDateTime(new Date(utcEquivalent))).toBe('27 Dec 2026, 09:45 AM IST');
  });

  it('treats naive SQL datetime strings without timezone suffix as UTC', () => {
    // Naive "2026-12-27 04:15:00" treated as UTC -> 09:45 AM IST
    expect(formatIstDateTime('2026-12-27 04:15:00')).toBe('27 Dec 2026, 09:45 AM IST');
  });

  it('returns identical year-round offset with no DST shift (summer vs winter)', () => {
    // June (no DST in IST) and December (no DST in IST) both add exactly +05:30
    expect(formatIstDateTime('2026-06-15T10:00:00Z')).toBe('15 Jun 2026, 03:30 PM IST');
    expect(formatIstDateTime('2026-12-15T10:00:00Z')).toBe('15 Dec 2026, 03:30 PM IST');
  });

  it('handles null, undefined, empty, and invalid timestamps gracefully', () => {
    expect(parseTimestamp(null)).toBeNull();
    expect(parseTimestamp(undefined)).toBeNull();
    expect(parseTimestamp('')).toBeNull();
    expect(parseTimestamp('not-a-date')).toBeNull();
    expect(formatIstDateTime(null)).toBe('Unavailable');
    expect(formatIstTime('bad', 'N/A')).toBe('N/A');
    expect(formatIstClockParts(undefined)).toEqual({
      time: '--:--:-- --',
      zone: 'IST',
      date: 'Unavailable',
    });
  });

  it('splits live top-bar clock parts consistently across dashboards', () => {
    const parts = formatIstClockParts('2026-12-27T18:29:45Z');
    expect(parts.time).toBe('11:59:45 PM');
    expect(parts.zone).toBe('IST');
    expect(parts.date).toBe('Sun, 27 Dec 2026');
  });

  it('computes relative time accurately from exact underlying epoch ms', () => {
    const base = new Date('2026-12-27T10:00:00Z').getTime();
    expect(formatRelativeTime('2026-12-27T09:59:30Z', base)).toBe('30s ago');
    expect(formatRelativeTime('2026-12-27T09:55:00Z', base)).toBe('5m ago');
    expect(formatRelativeTime('2026-12-27T07:00:00Z', base)).toBe('3h ago');
    expect(formatRelativeTime('2026-12-25T10:00:00Z', base)).toBe('2d ago');
    expect(formatRelativeTime('2026-12-27T10:05:00Z', base)).toBe('Just now');
  });
});
