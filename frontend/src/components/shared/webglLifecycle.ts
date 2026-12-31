/**
 * Shared WebGL lifecycle guard for Lifeline Grid Three.js viewers.
 * - Prevents silent permanent black canvases on GPU context eviction (`webglcontextlost`).
 * - Restores cleanly when the browser fires `webglcontextrestored`.
 * - Tracks `document.hidden` (`visibilitychange`) so hidden tabs pause `requestAnimationFrame` work.
 */
export interface WebglLifecycleHandle {
  isPaused: () => boolean;
  dispose: () => void;
}

export function attachWebglLifecycleGuards(
  canvas: HTMLCanvasElement,
  handlers: {
    onContextLost: () => void;
    onContextRestored?: () => void;
    onVisibilityChange?: (hidden: boolean) => void;
  }
): WebglLifecycleHandle {
  let contextLost = false;
  let tabHidden = typeof document !== 'undefined' ? document.hidden : false;

  const handleContextLost = (event: Event) => {
    event.preventDefault();
    contextLost = true;
    handlers.onContextLost();
  };

  const handleContextRestored = () => {
    contextLost = false;
    handlers.onContextRestored?.();
  };

  const handleVisibilityChange = () => {
    tabHidden = document.hidden;
    handlers.onVisibilityChange?.(tabHidden);
  };

  canvas.addEventListener('webglcontextlost', handleContextLost, false);
  canvas.addEventListener('webglcontextrestored', handleContextRestored, false);
  document.addEventListener('visibilitychange', handleVisibilityChange);

  return {
    isPaused: () => contextLost || tabHidden,
    dispose: () => {
      canvas.removeEventListener('webglcontextlost', handleContextLost, false);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored, false);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    },
  };
}
