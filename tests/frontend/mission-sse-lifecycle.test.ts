import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeAllMissionSseStreams,
  getActiveMissionSseCount,
  subscribeMissionSse,
  type EventSourceLike,
  type MissionSseRuntime,
  type SseConnectionState,
  type SseMissionEvent,
} from '../../frontend/src/hooks/missionSseManager';

class FakeEventSource implements EventSourceLike {
  onopen: ((ev: Event) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  closed = false;
  closeCount = 0;
  private listeners = new Map<string, Array<(ev: MessageEvent<string>) => void>>();

  constructor(public readonly url: string) {}

  addEventListener(type: string, listener: (ev: MessageEvent<string>) => void): void {
    const existing = this.listeners.get(type) ?? [];
    existing.push(listener);
    this.listeners.set(type, existing);
  }

  emitOpen(): void {
    this.onopen?.(new Event('open'));
  }

  emitError(): void {
    this.onerror?.(new Event('error'));
  }

  emitMissionEvent(payload: unknown): void {
    const handlers = this.listeners.get('mission_event') ?? [];
    const ev = { data: JSON.stringify(payload) } as MessageEvent<string>;
    for (const h of handlers) h(ev);
  }

  close(): void {
    this.closed = true;
    this.closeCount += 1;
  }
}

function createFakeRuntime() {
  const sources: FakeEventSource[] = [];
  const timers: Array<{ id: ReturnType<typeof setTimeout>; fn: () => void; ms: number; cleared: boolean }> = [];
  const windowListeners = new Map<string, Set<() => void>>();
  let online = true;
  let nextTimerId = 1;

  const runtime: MissionSseRuntime = {
    createEventSource: (url) => {
      const src = new FakeEventSource(url);
      sources.push(src);
      return src;
    },
    isOnline: () => online,
    addWindowListener: (type, listener) => {
      const set = windowListeners.get(type) ?? new Set();
      set.add(listener);
      windowListeners.set(type, set);
    },
    removeWindowListener: (type, listener) => {
      windowListeners.get(type)?.delete(listener);
    },
    setTimer: (fn, ms) => {
      const id = nextTimerId++ as unknown as ReturnType<typeof setTimeout>;
      timers.push({ id, fn, ms, cleared: false });
      return id;
    },
    clearTimer: (handle) => {
      const entry = timers.find((t) => t.id === handle);
      if (entry) entry.cleared = true;
    },
  };

  return {
    runtime,
    sources,
    timers,
    windowListeners,
    setOnline: (value: boolean) => {
      online = value;
    },
    triggerWindow: (type: 'online' | 'offline') => {
      for (const listener of windowListeners.get(type) ?? []) listener();
    },
    runPendingTimers: () => {
      const pending = timers.filter((t) => !t.cleared);
      for (const t of pending) {
        t.cleared = true;
        t.fn();
      }
    },
  };
}

function sampleEvent(eventId: string, missionId = 'mission-1'): SseMissionEvent {
  return {
    tenantId: 'tenant-1',
    missionId,
    eventId,
    eventType: 'MISSION_UPDATED',
    visibilityScope: 'INTERNAL',
    occurredAt: '2026-12-26T12:00:00.000Z',
  };
}

describe('Phase 1B: EventSource lifecycle & auth-boundary cleanup', () => {
  afterEach(() => {
    closeAllMissionSseStreams();
    vi.restoreAllMocks();
  });

  it('opens an authorized mission stream, transitions to LIVE CONNECTION, and deduplicates events', () => {
    const fake = createFakeRuntime();
    const events: SseMissionEvent[] = [];
    const states: SseConnectionState[] = [];
    const timestamps: string[] = [];

    const unsub = subscribeMissionSse(
      { userId: 'clinician-1', missionId: 'm-1', url: '/api/v1/missions/m-1/stream', runtime: fake.runtime },
      {
        onEvent: (e) => events.push(e),
        onStateChange: (s) => states.push(s),
        onEventTimestamp: (t) => timestamps.push(t),
      }
    );

    expect(fake.sources).toHaveLength(1);
    expect(states).toEqual(['RECONNECTING']);

    fake.sources[0]!.emitOpen();
    expect(states).toEqual(['RECONNECTING', 'LIVE CONNECTION']);

    fake.sources[0]!.emitMissionEvent(sampleEvent('evt-1', 'm-1'));
    fake.sources[0]!.emitMissionEvent(sampleEvent('evt-1', 'm-1')); // duplicate ignored
    fake.sources[0]!.emitMissionEvent(sampleEvent('evt-2', 'm-1'));

    expect(events.map((e) => e.eventId)).toEqual(['evt-1', 'evt-2']);
    expect(timestamps).toHaveLength(2);

    unsub();
    expect(fake.sources[0]!.closed).toBe(true);
    expect(getActiveMissionSseCount()).toBe(0);
    expect(fake.windowListeners.get('offline')?.size ?? 0).toBe(0);
    expect(fake.windowListeners.get('online')?.size ?? 0).toBe(0);
  });

  it('closes active connection immediately on logout and cancels pending reconnect timers', () => {
    const fake = createFakeRuntime();
    const received: SseMissionEvent[] = [];

    subscribeMissionSse(
      { userId: 'clinician-1', missionId: 'm-1', url: '/api/v1/missions/m-1/stream', runtime: fake.runtime },
      {
        onEvent: (e) => received.push(e),
        onStateChange: () => {},
        onEventTimestamp: () => {},
      }
    );

    const firstSource = fake.sources[0]!;
    firstSource.emitError(); // queues a reconnect timer
    expect(fake.timers).toHaveLength(1);
    expect(fake.timers[0]!.cleared).toBe(false);

    // Simulate logout boundary
    closeAllMissionSseStreams();

    expect(firstSource.closed).toBe(true);
    expect(fake.timers[0]!.cleared).toBe(true);
    expect(getActiveMissionSseCount()).toBe(0);

    // Even if a stale timer callback or late message tries to fire, nothing happens
    fake.runPendingTimers();
    expect(fake.sources).toHaveLength(1);
    firstSource.emitMissionEvent(sampleEvent('evt-stale', 'm-1'));
    expect(received).toHaveLength(0);
  });

  it('closes Clinician stream before Patient or another Clinician session becomes active and drops stale callbacks', () => {
    const fake = createFakeRuntime();
    const clin1Events: SseMissionEvent[] = [];
    const clin2Events: SseMissionEvent[] = [];

    subscribeMissionSse(
      { userId: 'clinician-1', missionId: 'm-1', url: '/api/v1/missions/m-1/stream', runtime: fake.runtime },
      {
        onEvent: (e) => clin1Events.push(e),
        onStateChange: () => {},
        onEventTimestamp: () => {},
      }
    );
    const clin1Source = fake.sources[0]!;

    // Simulate account switch: Clinician -> Patient (auth boundary closes old stream)
    closeAllMissionSseStreams();
    expect(clin1Source.closed).toBe(true);
    expect(getActiveMissionSseCount()).toBe(0);

    // Late message from old Clinician socket cannot reach UI
    clin1Source.emitMissionEvent(sampleEvent('evt-old-clin', 'm-1'));
    expect(clin1Events).toHaveLength(0);

    // Now switch to Clinician 2 on the same mission ID: gets a brand-new isolated EventSource
    subscribeMissionSse(
      { userId: 'clinician-2', missionId: 'm-1', url: '/api/v1/missions/m-1/stream', runtime: fake.runtime },
      {
        onEvent: (e) => clin2Events.push(e),
        onStateChange: () => {},
        onEventTimestamp: () => {},
      }
    );
    expect(fake.sources).toHaveLength(2);
    fake.sources[1]!.emitOpen();
    fake.sources[1]!.emitMissionEvent(sampleEvent('evt-new-clin', 'm-1'));
    expect(clin2Events.map((e) => e.eventId)).toEqual(['evt-new-clin']);
    expect(clin1Events).toHaveLength(0);
  });

  it('ref-counts multiple mounts on the same mission to prevent duplicates and protect sibling subscribers on unmount', () => {
    const fake = createFakeRuntime();
    const subAEvents: SseMissionEvent[] = [];
    const subBEvents: SseMissionEvent[] = [];
    const subBStates: SseConnectionState[] = [];

    const unsubA = subscribeMissionSse(
      { userId: 'clinician-1', missionId: 'm-shared', url: '/api/v1/missions/m-shared/stream', runtime: fake.runtime },
      { onEvent: (e) => subAEvents.push(e), onStateChange: () => {}, onEventTimestamp: () => {} }
    );
    const unsubB = subscribeMissionSse(
      { userId: 'clinician-1', missionId: 'm-shared', url: '/api/v1/missions/m-shared/stream', runtime: fake.runtime },
      { onEvent: (e) => subBEvents.push(e), onStateChange: (s) => subBStates.push(s), onEventTimestamp: () => {} }
    );

    // Single EventSource shared by both components
    expect(fake.sources).toHaveLength(1);
    fake.sources[0]!.emitOpen();
    fake.sources[0]!.emitMissionEvent(sampleEvent('evt-1', 'm-shared'));
    expect(subAEvents).toHaveLength(1);
    expect(subBEvents).toHaveLength(1);

    // Unmounting A does NOT close the shared connection for B
    unsubA();
    expect(fake.sources[0]!.closed).toBe(false);
    expect(getActiveMissionSseCount()).toBe(1);

    fake.sources[0]!.emitMissionEvent(sampleEvent('evt-2', 'm-shared'));
    expect(subAEvents).toHaveLength(1);
    expect(subBEvents).toHaveLength(2);
    expect(subBStates.length).toBeGreaterThanOrEqual(2);

    // Unmounting B closes the connection cleanly
    unsubB();
    expect(fake.sources[0]!.closed).toBe(true);
    expect(getActiveMissionSseCount()).toBe(0);
  });

  it('transitions cleanly to POLLING FALLBACK after bounded retries and reports CONNECTION UNAVAILABLE offline', () => {
    const fake = createFakeRuntime();
    const states: SseConnectionState[] = [];

    subscribeMissionSse(
      { userId: 'dispatcher-1', missionId: 'm-2', url: '/api/v1/missions/m-2/stream', runtime: fake.runtime },
      { onEvent: () => {}, onStateChange: (s) => states.push(s), onEventTimestamp: () => {} }
    );

    // Trigger 5 consecutive errors with bounded backoff retries
    for (let i = 0; i < 4; i += 1) {
      fake.sources[fake.sources.length - 1]!.emitError();
      fake.runPendingTimers();
    }
    fake.sources[fake.sources.length - 1]!.emitError();

    expect(states[states.length - 1]).toBe('POLLING FALLBACK');

    // Offline event closes socket and reports CONNECTION UNAVAILABLE
    fake.setOnline(false);
    fake.triggerWindow('offline');
    expect(states[states.length - 1]).toBe('CONNECTION UNAVAILABLE');
  });
});
