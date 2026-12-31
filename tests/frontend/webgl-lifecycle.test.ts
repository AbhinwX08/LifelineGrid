import { describe, expect, it, vi } from 'vitest';
import { attachWebglLifecycleGuards } from '../../frontend/src/components/shared/webglLifecycle';

function makeFakeEmitter() {
  const listeners = new Map<string, Set<EventListener>>();
  return {
    addEventListener: (type: string, fn: EventListener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: EventListener) => {
      listeners.get(type)?.delete(fn);
    },
    emit: (type: string, event: Event) => {
      for (const fn of listeners.get(type) ?? []) fn(event);
    },
    count: (type: string) => listeners.get(type)?.size ?? 0,
  };
}

describe('attachWebglLifecycleGuards', () => {
  it('pauses on webglcontextlost, calls preventDefault, and resumes on webglcontextrestored', () => {
    const fakeCanvas = makeFakeEmitter();
    const fakeDoc = Object.assign(makeFakeEmitter(), { hidden: false });
    const prevDoc = globalThis.document;
    // @ts-expect-error minimal test stub
    globalThis.document = fakeDoc;

    const onContextLost = vi.fn();
    const onContextRestored = vi.fn();
    const handle = attachWebglLifecycleGuards(fakeCanvas as unknown as HTMLCanvasElement, {
      onContextLost,
      onContextRestored,
    });

    try {
      expect(handle.isPaused()).toBe(false);

      let prevented = false;
      fakeCanvas.emit('webglcontextlost', {
        preventDefault: () => {
          prevented = true;
        },
      } as unknown as Event);

      expect(prevented).toBe(true);
      expect(onContextLost).toHaveBeenCalledTimes(1);
      expect(handle.isPaused()).toBe(true);

      fakeCanvas.emit('webglcontextrestored', {} as Event);
      expect(onContextRestored).toHaveBeenCalledTimes(1);
      expect(handle.isPaused()).toBe(false);

      fakeDoc.hidden = true;
      fakeDoc.emit('visibilitychange', {} as Event);
      expect(handle.isPaused()).toBe(true);

      fakeDoc.hidden = false;
      fakeDoc.emit('visibilitychange', {} as Event);
      expect(handle.isPaused()).toBe(false);

      handle.dispose();
      expect(fakeCanvas.count('webglcontextlost')).toBe(0);
      expect(fakeCanvas.count('webglcontextrestored')).toBe(0);
      expect(fakeDoc.count('visibilitychange')).toBe(0);
    } finally {
      globalThis.document = prevDoc;
    }
  });
});
