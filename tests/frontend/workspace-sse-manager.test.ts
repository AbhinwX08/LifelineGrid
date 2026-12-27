import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeAllWorkspaceSseStreams,
  getActiveWorkspaceSseStreamCount,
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
});
