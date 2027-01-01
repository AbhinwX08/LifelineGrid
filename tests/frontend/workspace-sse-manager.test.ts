import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeAllWorkspaceSseStreams,
  getActiveWorkspaceSseStreamCount,
  getWorkspaceCursor,
  seedWorkspaceCursor,
  subscribeWorkspaceSse,
  type WorkspaceDomainEvent,
  type WorkspaceEventSourceLike,
  type WorkspaceSseRuntime,
} from '../../frontend/src/hooks/workspaceSseManager';

class FakeEventSource implements WorkspaceEventSourceLike {
  public onopen: ((ev: Event) => void) | null = null;
  public onerror: ((ev: Event) => void) | null = null;
  public closed = false;
  public readonly url: string;
  private listeners = new Map<string, Array<(ev: MessageEvent<string>) => void>>();

  constructor(url: string) {
    this.url = url;
  }

  addEventListener(type: string, listener: (ev: MessageEvent<string>) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  emit(type: string, data: unknown) {
    const list = this.listeners.get(type) ?? [];
    for (const fn of list) {
      fn({ data: JSON.stringify(data) } as MessageEvent<string>);
    }
  }

  close() {
    this.closed = true;
  }
}

function makeEvent(seq: string, eventId: string): WorkspaceDomainEvent {
  return {
    sequenceId: seq,
    eventId,
    tenantId: 't1',
    eventType: 'patient.vitals.updated',
    channelScope: 'MISSION',
    visibilityScope: 'PATIENT_VISIBLE',
    careMissionId: 'm1',
    targetRole: null,
    targetOrgId: null,
    targetUserId: null,
    payload: { hr: 80 },
    isSimulated: true,
    occurredAt: new Date().toISOString(),
  };
}

describe('workspaceSseManager (multiplexed SSE lifecycle)', () => {
  afterEach(() => {
    closeAllWorkspaceSseStreams();
  });

  it('ref-counts a single EventSource per user, deduplicates eventIds, and passes lastEventId on reconnect', () => {
    const sources: FakeEventSource[] = [];
    const timers: Array<() => void> = [];
    const runtime: WorkspaceSseRuntime = {
      createEventSource: (url) => {
        const s = new FakeEventSource(url);
        sources.push(s);
        return s;
      },
      isOnline: () => true,
      setTimer: (fn) => {
        timers.push(fn);
        return timers.length as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimer: () => {},
    };

    const eventsA: WorkspaceDomainEvent[] = [];
    const eventsB: WorkspaceDomainEvent[] = [];
    const resync = vi.fn();

    const unsubA = subscribeWorkspaceSse(
      { userId: 'u1', baseUrl: '/api/v1/events/stream' },
      { onEvent: (e) => eventsA.push(e), onResyncRequired: resync },
      runtime
    );
    const unsubB = subscribeWorkspaceSse(
      { userId: 'u1', baseUrl: '/api/v1/events/stream' },
      { onEvent: (e) => eventsB.push(e) },
      runtime
    );

    expect(sources.length).toBe(1);
    expect(getActiveWorkspaceSseStreamCount()).toBe(1);

    sources[0]!.onopen?.({} as Event);
    sources[0]!.emit('domain_event', makeEvent('42', 'evt-42'));
    sources[0]!.emit('domain_event', makeEvent('42', 'evt-42')); // duplicate ignored
    expect(eventsA).toHaveLength(1);
    expect(eventsB).toHaveLength(1);

    // Simulate drop & reconnect — URL carries lastEventId=42
    sources[0]!.onerror?.({} as Event);
    expect(timers.length).toBe(1);
    timers.shift()!();
    expect(sources.length).toBe(2);
    expect(sources[1]!.url).toContain('lastEventId=42');

    // resync_required forwards latest sequenceId
    sources[1]!.emit('resync_required', { latestSequenceId: '500' });
    expect(resync).toHaveBeenCalledWith('500');

    // Unsubscribing one subscriber keeps the shared socket open
    unsubA();
    expect(sources[1]!.closed).toBe(false);
    expect(getActiveWorkspaceSseStreamCount()).toBe(1);

    // Unsubscribing the last closes cleanly
    unsubB();
    expect(sources[1]!.closed).toBe(true);
    expect(getActiveWorkspaceSseStreamCount()).toBe(0);
  });

  it('closes all active streams synchronously on auth boundary', () => {
    const sources: FakeEventSource[] = [];
    const runtime: WorkspaceSseRuntime = {
      createEventSource: (url) => {
        const s = new FakeEventSource(url);
        sources.push(s);
        return s;
      },
      isOnline: () => true,
    };

    subscribeWorkspaceSse(
      { userId: 'u1', baseUrl: '/api/v1/events/stream' },
      { onEvent: () => {} },
      runtime
    );
    subscribeWorkspaceSse(
      { userId: 'u2', baseUrl: '/api/v1/events/stream' },
      { onEvent: () => {} },
      runtime
    );
    expect(getActiveWorkspaceSseStreamCount()).toBe(2);

    closeAllWorkspaceSseStreams();
    expect(getActiveWorkspaceSseStreamCount()).toBe(0);
    expect(sources.every((s) => s.closed)).toBe(true);
  });

  it('seeds snapshot cursor before SSE connect, ignores invalid cursors, and clears on auth boundary', () => {
    const sources: FakeEventSource[] = [];
    const runtime: WorkspaceSseRuntime = {
      createEventSource: (url) => {
        const s = new FakeEventSource(url);
        sources.push(s);
        return s;
      },
      isOnline: () => true,
    };

    expect(seedWorkspaceCursor('u-snap', 'invalid-cursor')).toBe(false);
    expect(seedWorkspaceCursor('u-snap', '128')).toBe(true);
    expect(getWorkspaceCursor('u-snap')).toBe('128');

    const unsub = subscribeWorkspaceSse(
      { userId: 'u-snap', baseUrl: '/api/v1/events/stream' },
      { onEvent: () => {} },
      runtime
    );
    expect(sources[0]!.url).toContain('lastEventId=128');
    unsub();

    // Seed pending cursor and confirm auth boundary clears it cleanly
    seedWorkspaceCursor('u-snap', '256');
    expect(getWorkspaceCursor('u-snap')).toBe('256');
    closeAllWorkspaceSseStreams();
    expect(getWorkspaceCursor('u-snap')).toBeNull();
  });

  it('does not advance cursor when a subscriber handler throws so event replays on reconnect', () => {
    const sources: FakeEventSource[] = [];
    const timers: Array<() => void> = [];
    const runtime: WorkspaceSseRuntime = {
      createEventSource: (url) => {
        const s = new FakeEventSource(url);
        sources.push(s);
        return s;
      },
      isOnline: () => true,
      setTimer: (fn) => {
        timers.push(fn);
        return timers.length as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimer: () => {},
    };

    let shouldThrow = true;
    const received: string[] = [];
    subscribeWorkspaceSse(
      { userId: 'u-err', baseUrl: '/api/v1/events/stream' },
      {
        onEvent: (ev) => {
          if (shouldThrow) throw new Error('transient apply failure');
          received.push(ev.eventId);
        },
      },
      runtime
    );

    seedWorkspaceCursor('u-err', '10');
    sources[0]!.emit('domain_event', makeEvent('11', 'evt-11'));
    expect(getWorkspaceCursor('u-err')).toBe('10');

    // Drop & reconnect: still uses safe cursor 10 (NOT 11!)
    shouldThrow = false;
    sources[0]!.onerror?.({} as Event);
    timers.shift()!();
    expect(sources[1]!.url).toContain('lastEventId=10');

    // Retry succeeds and advances cursor to 11
    sources[1]!.emit('domain_event', makeEvent('11', 'evt-11'));
    expect(received).toEqual(['evt-11']);
    expect(getWorkspaceCursor('u-err')).toBe('11');
  });

  it('sends C3 PROCESSED ack only after subscriber success, FAILED on throw, and deduplicates processed acks', async () => {
    const sources: FakeEventSource[] = [];
    const acks: Array<{ eventId: string; consumerId: string; status: string; failureCategory?: string | null }> = [];
    const runtime: WorkspaceSseRuntime = {
      createEventSource: (url) => {
        const s = new FakeEventSource(url);
        sources.push(s);
        return s;
      },
      isOnline: () => true,
      onAcknowledge: async (payload) => {
        acks.push(payload);
      },
    };

    let shouldThrow = true;
    subscribeWorkspaceSse(
      { userId: 'u-ack', baseUrl: '/api/v1/events/stream', workspaceType: 'DISPATCHER', consumerId: 'tab-fixed-1' },
      {
        onEvent: () => {
          if (shouldThrow) throw new Error('boom');
        },
      },
      runtime
    );

    sources[0]!.emit('domain_event', makeEvent('21', 'evt-21'));
    await new Promise((r) => setTimeout(r, 10));
    expect(acks).toEqual([
      expect.objectContaining({
        eventId: 'evt-21',
        consumerId: 'tab-fixed-1',
        status: 'FAILED',
        failureCategory: 'HANDLER_ERROR',
      }),
    ]);

    shouldThrow = false;
    sources[0]!.emit('domain_event', makeEvent('21', 'evt-21'));
    sources[0]!.emit('domain_event', makeEvent('21', 'evt-21')); // duplicate frame ignored
    await new Promise((r) => setTimeout(r, 10));
    expect(acks).toHaveLength(2);
    expect(acks[1]).toEqual(
      expect.objectContaining({
        eventId: 'evt-21',
        consumerId: 'tab-fixed-1',
        status: 'PROCESSED',
      })
    );
  });

  it('buffers failed C3 ACKs in bounded non-PII sessionStorage, flushes on reconnect, and clears on logout', async () => {
    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() {
        return store.size;
      },
    } as Storage;
    vi.stubGlobal('window', {
      sessionStorage: fakeStorage,
      addEventListener: () => {},
      removeEventListener: () => {},
    });

    try {
      const sources: FakeEventSource[] = [];
      const delivered: Array<{ eventId: string; status: string }> = [];
      let failAck = true;
      const runtime: WorkspaceSseRuntime = {
        createEventSource: (url) => {
          const s = new FakeEventSource(url);
          sources.push(s);
          return s;
        },
        isOnline: () => true,
        onAcknowledge: async (payload) => {
          if (failAck) throw new Error('network down');
          delivered.push({ eventId: payload.eventId, status: payload.status });
        },
        setTimer: () => 1 as unknown as ReturnType<typeof setTimeout>,
        clearTimer: () => {},
      };

      const unsub1 = subscribeWorkspaceSse(
        { userId: 'u-persist', baseUrl: '/api/v1/events/stream', workspaceType: 'ADMIN', consumerId: 'tab-p1' },
        { onEvent: () => {} },
        runtime
      );
      sources[0]!.emit('domain_event', {
        ...makeEvent('99', 'evt-persist-99'),
        payload: { secret: 'MUST_NOT_BE_STORED', hr: 120 },
      });
      await new Promise((r) => setTimeout(r, 10));

      const raw = store.get('lifeline:pending_browser_acks:v1');
      expect(raw).toBeTruthy();
      expect(raw).not.toContain('MUST_NOT_BE_STORED');
      expect(raw).toContain('evt-persist-99');

      // Simulate reload: teardown subscriber without logout, then resubscribe & open stream
      unsub1();
      failAck = false;
      subscribeWorkspaceSse(
        { userId: 'u-persist', baseUrl: '/api/v1/events/stream', workspaceType: 'ADMIN', consumerId: 'tab-p2' },
        { onEvent: () => {} },
        runtime
      );
      sources[1]!.onopen?.({} as Event);
      await new Promise((r) => setTimeout(r, 10));

      expect(delivered).toEqual([{ eventId: 'evt-persist-99', status: 'PROCESSED' }]);
      expect(store.get('lifeline:pending_browser_acks:v1')).toBeUndefined();

      // Verify logout clears persisted queue synchronously
      store.set(
        'lifeline:pending_browser_acks:v1',
        JSON.stringify([{ eventId: 'evt-stale', consumerId: 'tab-p2', status: 'PROCESSED' }])
      );
      closeAllWorkspaceSseStreams();
      expect(store.get('lifeline:pending_browser_acks:v1')).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
