import { describe, expect, it } from 'vitest';
import {
  SEEK_STEP_SECONDS,
  SIMULATION_VIDEO_SRC,
  clampSeekTime,
  formatPlaybackTime,
} from '../../frontend/src/components/public/about/videoPlayerUtils';

describe('Platform simulation real HTML video player utilities', () => {
  it('points to the exact supplied MP4 asset under public brand assets', () => {
    expect(SIMULATION_VIDEO_SRC).toBe('/assets/brand/lifeline-grid-simulation.mp4');
    expect(SEEK_STEP_SECONDS).toBe(10);
  });

  it('formats elapsed and total playback timestamps accurately', () => {
    expect(formatPlaybackTime(0)).toBe('0:00');
    expect(formatPlaybackTime(9.9)).toBe('0:09');
    expect(formatPlaybackTime(51.66)).toBe('0:51');
    expect(formatPlaybackTime(125)).toBe('2:05');
    expect(formatPlaybackTime(3661)).toBe('1:01:01');
    expect(formatPlaybackTime(-5)).toBe('0:00');
    expect(formatPlaybackTime(Number.NaN)).toBe('0:00');
  });

  it('clamps 10-second backward/forward seeks safely within [0, duration]', () => {
    expect(clampSeekTime(-10, 51.66)).toBe(0);
    expect(clampSeekTime(15, 51.66)).toBe(15);
    expect(clampSeekTime(60, 51.66)).toBe(51.66);
    expect(clampSeekTime(Number.NaN, 51.66)).toBe(0);
  });
});
