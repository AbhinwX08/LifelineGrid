export const SIMULATION_VIDEO_SRC = '/assets/brand/lifeline-grid-simulation.mp4';
export const SEEK_STEP_SECONDS = 10;

/** Formats seconds into a clean mm:ss (or h:mm:ss) timestamp for real HTML video controls. */
export function formatPlaybackTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  }
  return `${m}:${ss}`;
}

/** Clamps a seek target safely inside [0, duration]. */
export function clampSeekTime(targetSeconds: number, durationSeconds: number): number {
  if (!Number.isFinite(targetSeconds) || targetSeconds <= 0) return 0;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return targetSeconds;
  return Math.min(durationSeconds, targetSeconds);
}
