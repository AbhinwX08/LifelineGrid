import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PITCH_3D,
  MAX_PITCH_3D,
  SHARED_MAP_STYLES,
  getStyleUrl,
  computeGeoBounds,
  isInTricityBounds,
  isValidCoord,
  validLngLat,
} from '../../frontend/src/components/map/shared/map3dCore';

describe('shared map3dCore geospatial utilities', () => {
  it('exposes valid shared 3D styles and camera defaults', () => {
    expect(SHARED_MAP_STYLES.length).toBeGreaterThanOrEqual(2);
    expect(getStyleUrl('vector_dark')).toContain('openfreemap.org');
    expect(getStyleUrl('dark_ops')).toContain('cartocdn.com');
    expect(DEFAULT_PITCH_3D).toBeGreaterThan(0);
    expect(DEFAULT_PITCH_3D).toBeLessThanOrEqual(MAX_PITCH_3D);
  });

  it('rejects null, NaN, out-of-range, and null-island [0,0] coordinates', () => {
    expect(isValidCoord(30.7333, 76.7794)).toBe(true);
    expect(isValidCoord(null, 76.7794)).toBe(false);
    expect(isValidCoord(30.7333, undefined)).toBe(false);
    expect(isValidCoord(Number.NaN, 76.7794)).toBe(false);
    expect(isValidCoord(95, 76.7794)).toBe(false);
    expect(isValidCoord(30.7333, 190)).toBe(false);
    expect(isValidCoord(0, 0)).toBe(false);
    expect(isValidCoord(0, 0, false)).toBe(true);
  });

  it('converts valid lat/lng to GeoJSON [lng, lat] order', () => {
    expect(validLngLat(30.765, 76.775)).toEqual([76.775, 30.765]);
    expect(validLngLat(0, 0)).toBeNull();
    expect(validLngLat(null, null)).toBeNull();
  });

  it('distinguishes Tricity bounds and prefers Tricity when computing mixed bounds', () => {
    expect(isInTricityBounds(30.7333, 76.7794)).toBe(true);
    expect(isInTricityBounds(12.9716, 77.5946)).toBe(false);

    const bounds = computeGeoBounds(
      [
        [76.72, 30.70],
        [76.84, 30.76],
        [77.59, 12.97], // legacy outlier
      ],
      true
    );
    expect(bounds).toEqual([
      [76.72, 30.70],
      [76.84, 30.76],
    ]);

    const fallbackBounds = computeGeoBounds([[77.59, 12.97]], true);
    expect(fallbackBounds).toEqual([
      [77.59, 12.97],
      [77.59, 12.97],
    ]);

    expect(computeGeoBounds([])).toBeNull();
  });
});
