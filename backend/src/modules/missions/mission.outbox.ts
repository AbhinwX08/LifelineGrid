import { EventEmitter } from 'node:events';
import {
  publishMissionEventToBus,
  registerEventPubSubHandlers,
} from '../../config/redis-pubsub.js';

export interface OutboxBroadcast {
  tenantId: string;
  missionId: string;
  eventId: string;
  eventType: string;
  visibilityScope: 'PUBLIC_STATUS' | 'PATIENT_VISIBLE' | 'CARE_TEAM' | 'INTERNAL';
  occurredAt: string;
}

export const MAX_SSE_CONNECTIONS = 100;

class MissionOutboxBus extends EventEmitter {
  private readonly closeHandlers = new Set<() => void>();

  public publish(event: OutboxBroadcast): void {
    // Legacy per-mission SSE stream (GET /missions/:missionId/stream) only.
    // Workspace SSE events with real monotonic sequenceIds are enqueued transactionally
    // into `domain_outbox_events` via `enqueueDomainEvent(tx, ...)` at each producer site.
    this.emit(`mission:${event.missionId}`, event);
    publishMissionEventToBus(event);
  }

  /**
   * Delivers a validated event received from Redis Pub/Sub to local SSE subscribers
   * WITHOUT republishing back to Redis.
   */
  public deliverRemote(event: OutboxBroadcast): void {
    this.emit(`mission:${event.missionId}`, event);
  }

  public subscribe(missionId: string, listener: (event: OutboxBroadcast) => void): () => void {
    const channel = `mission:${missionId}`;
    this.on(channel, listener);
    return () => {
      this.off(channel, listener);
    };
  }

  public registerStreamCloser(close: () => void): () => void {
    this.closeHandlers.add(close);
    return () => {
      this.closeHandlers.delete(close);
    };
  }

  public getActiveStreamCount(): number {
    return this.closeHandlers.size;
  }

  public shutdownAllStreams(): void {
    for (const close of Array.from(this.closeHandlers)) {
      try {
        close();
      } catch {
        // Ignore already-closed sockets during shutdown
      }
    }
    this.closeHandlers.clear();
  }
}

export const missionOutboxBus = new MissionOutboxBus();
missionOutboxBus.setMaxListeners(200);

registerEventPubSubHandlers({
  onMissionEvent: (event) => missionOutboxBus.deliverRemote(event),
});
