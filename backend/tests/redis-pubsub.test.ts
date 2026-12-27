import { createClient } from 'redis';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import {
  EventPubSubBridge,
  MAX_PUBSUB_PAYLOAD_BYTES,
  buildEventChannels,
  getEventDistributionHealth,
  type PubSubTransport,
  type ValidatedMissionBroadcast,
  type ValidatedTrustnetShiftEvent,
} from '../src/config/redis-pubsub.js';
import { missionOutboxBus } from '../src/modules/missions/mission.outbox.js';
import {
  publishTrustnetShiftEvent,
  trustnetEventBus,
} from '../src/modules/trustnet/trustnet.service.js';

function createInMemoryPubSubNetwork() {
  const subscribers = new Map<string, Array<(msg: string) => void>>();
  return {
    createTransport(state: {
      configured?: boolean;
      pubConnected?: boolean;
      subConnected?: boolean;
      failPublish?: boolean;
    }): {
      transport: PubSubTransport;
      closeSpy: ReturnType<typeof vi.fn>;
      unsubSpy: ReturnType<typeof vi.fn>;
      getSubCount: (channel: string) => number;
    } {
      const closeSpy = vi.fn(async () => {});
      const unsubSpy = vi.fn(async (channel: string) => {
        subscribers.delete(channel);
      });
      const transport: PubSubTransport = {
        isConfigured: () => state.configured ?? true,
        isPublisherConnected: () => state.pubConnected ?? true,
        isSubscriberConnected: () => state.subConnected ?? true,
        async publish(channel, message) {
          if (state.failPublish) throw new Error('REDIS_PUBLISH_FAILED');
          for (const handler of subscribers.get(channel) ?? []) {
            handler(message);
          }
        },
        async subscribe(channel, handler) {
          const list = subscribers.get(channel) ?? [];
          list.push(handler);
          subscribers.set(channel, list);
        },
        unsubscribe: unsubSpy,
        close: closeSpy,
      };
      return {
        transport,
        closeSpy,
        unsubSpy,
        getSubCount: (ch) => (subscribers.get(ch) ?? []).length,
      };
    },
  };
}

const sampleMissionEvent: ValidatedMissionBroadcast = {
  tenantId: 'tenant-1',
  missionId: 'mission-100',
  eventId: 'evt-1001',
  eventType: 'MISSION_ACCEPTED',
  visibilityScope: 'PATIENT_VISIBLE',
  occurredAt: '2026-12-26T06:00:00.000Z',
};

const sampleTrustnetEvent: ValidatedTrustnetShiftEvent = {
  tenantId: 'tenant-1',
  ambulanceId: 'amb-1',
  vehicleCode: 'AMB-101',
  status: 'VERIFIED_CURRENT',
  validUntil: '2026-12-26T08:00:00.000Z',
};

describe('LG-006: Redis Pub/Sub cross-instance SSE distribution', () => {
  it('delivers local mission and TRUSTNET events when Redis is absent', () => {
    const receivedMission: ValidatedMissionBroadcast[] = [];
    const unsubMission = missionOutboxBus.subscribe(sampleMissionEvent.missionId, (ev) =>
      receivedMission.push(ev)
    );
    missionOutboxBus.publish(sampleMissionEvent);
    unsubMission();
    expect(receivedMission).toHaveLength(1);
    expect(receivedMission[0]).toEqual(sampleMissionEvent);

    const receivedTrustnet: ValidatedTrustnetShiftEvent[] = [];
    const onShift = (ev: ValidatedTrustnetShiftEvent) => receivedTrustnet.push(ev);
    trustnetEventBus.on('shift_updated', onShift);
    publishTrustnetShiftEvent(sampleTrustnetEvent);
    trustnetEventBus.off('shift_updated', onShift);
    expect(receivedTrustnet).toHaveLength(1);
    expect(receivedTrustnet[0]).toEqual(sampleTrustnetEvent);
  });

  it('distributes mission & TRUSTNET events across two bridges without self-echo, duplicates, or loops', async () => {
    const net = createInMemoryPubSubNetwork();
    const stateA = { configured: true, pubConnected: true, subConnected: true };
    const stateB = { configured: true, pubConnected: true, subConnected: true };
    const tA = net.createTransport(stateA);
    const tB = net.createTransport(stateB);

    const aMission = vi.fn();
    const aTrustnet = vi.fn();
    const bMission = vi.fn();
    const bTrustnet = vi.fn();

    const bridgeA = new EventPubSubBridge({
      instanceId: 'instance-A',
      handlers: { onMissionEvent: aMission, onTrustnetEvent: aTrustnet },
      transport: tA.transport,
    });
    const bridgeB = new EventPubSubBridge({
      instanceId: 'instance-B',
      handlers: { onMissionEvent: bMission, onTrustnetEvent: bTrustnet },
      transport: tB.transport,
    });

    await bridgeA.start();
    // Repeated start must NOT accumulate duplicate subscriptions
    await bridgeA.start();
    await bridgeB.start();
    expect(tA.getSubCount(bridgeA.channels.mission)).toBe(2);

    // Publish from A -> B receives once, A does NOT self-echo
    await bridgeA.publishMissionEvent(sampleMissionEvent);
    expect(aMission).toHaveBeenCalledTimes(0);
    expect(bMission).toHaveBeenCalledTimes(1);
    expect(bMission).toHaveBeenCalledWith(sampleMissionEvent);

    // Duplicate eventId delivered to B is dropped
    await bridgeA.publishMissionEvent(sampleMissionEvent);
    expect(bMission).toHaveBeenCalledTimes(1);

    // TRUSTNET event from A -> B receives once, A does NOT self-echo
    await bridgeA.publishTrustnetEvent(sampleTrustnetEvent);
    expect(aTrustnet).toHaveBeenCalledTimes(0);
    expect(bTrustnet).toHaveBeenCalledTimes(1);
    expect(bTrustnet).toHaveBeenCalledWith(sampleTrustnetEvent);

    // Graceful shutdown unsubscribes and closes transport
    await bridgeA.stop();
    await bridgeB.stop();
    expect(tA.unsubSpy).toHaveBeenCalledTimes(3); // mission, trustnet, and domain channels
    expect(tA.closeSpy).toHaveBeenCalledTimes(1);
    expect(tB.closeSpy).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed JSON, invalid envelopes, channel mismatch, extra PII fields, and oversized payloads', async () => {
    const onMission = vi.fn();
    const onTrustnet = vi.fn();
    const bridge = new EventPubSubBridge({
      instanceId: 'receiver-1',
      handlers: { onMissionEvent: onMission, onTrustnetEvent: onTrustnet },
    });

    // Malformed JSON
    expect(bridge.handleIncomingMessage('mission', '{bad json')).toBe(false);
    // Invalid envelope
    expect(bridge.handleIncomingMessage('mission', JSON.stringify({ hello: 'world' }))).toBe(false);
    // Mismatched channelKind
    expect(
      bridge.handleIncomingMessage(
        'mission',
        JSON.stringify({
          originInstanceId: 'other',
          channelKind: 'trustnet',
          emittedAt: '2026-12-26T06:00:00.000Z',
          payload: sampleTrustnetEvent,
        })
      )
    ).toBe(false);
    // Invalid mission payload
    expect(
      bridge.handleIncomingMessage(
        'mission',
        JSON.stringify({
          originInstanceId: 'other',
          channelKind: 'mission',
          emittedAt: '2026-12-26T06:00:00.000Z',
          payload: { ...sampleMissionEvent, visibilityScope: 'SUPER_ADMIN_LEAK' },
        })
      )
    ).toBe(false);
    // TRUSTNET strict schema rejects extra personal/clinical fields
    expect(
      bridge.handleIncomingMessage(
        'trustnet',
        JSON.stringify({
          originInstanceId: 'other',
          channelKind: 'trustnet',
          emittedAt: '2026-12-26T06:00:00.000Z',
          payload: { ...sampleTrustnetEvent, patientName: 'Should Never Leak' },
        })
      )
    ).toBe(false);
    // Oversized payload
    const oversized = JSON.stringify({ pad: 'x'.repeat(MAX_PUBSUB_PAYLOAD_BYTES + 100) });
    expect(bridge.handleIncomingMessage('mission', oversized)).toBe(false);

    expect(onMission).not.toHaveBeenCalled();
    expect(onTrustnet).not.toHaveBeenCalled();
  });

  it('isolates mission and TRUSTNET channels by environment and namespace prefix', () => {
    const dev = buildEventChannels('development', 'lifeline-grid');
    const prod = buildEventChannels('production', 'lifeline-grid');
    const testCh = buildEventChannels('test', 'lifeline-grid');

    expect(new Set([dev.mission, dev.trustnet, prod.mission, prod.trustnet, testCh.mission, testCh.trustnet]).size).toBe(6);
    expect(dev.mission).toContain('events:mission');
    expect(dev.trustnet).toContain('events:trustnet');
  });

  it('reports eventDistribution health transitions truthfully (local_only, degraded, redis_connected)', () => {
    const state = { configured: false, pubConnected: false, subConnected: false };
    const net = createInMemoryPubSubNetwork();
    const { transport } = net.createTransport(state);

    const bridge = new EventPubSubBridge({
      handlers: { onMissionEvent: () => {}, onTrustnetEvent: () => {} },
      transport,
    });

    // 1. Redis absent
    expect(bridge.getHealth()).toMatchObject({
      mode: 'local_only',
      redisConfigured: false,
      crossInstanceActive: false,
      localFallbackActive: true,
      pollingFallbackAvailable: true,
    });

    // 2. Publisher connected, subscriber disconnected -> MUST report degraded
    state.configured = true;
    state.pubConnected = true;
    state.subConnected = false;
    expect(bridge.getHealth()).toMatchObject({
      mode: 'degraded',
      redisConfigured: true,
      publisherConnected: true,
      subscriberConnected: false,
      crossInstanceActive: false,
      localFallbackActive: true,
    });

    // 3. Both connected -> redis_connected
    state.subConnected = true;
    expect(bridge.getHealth()).toMatchObject({
      mode: 'redis_connected',
      redisConfigured: true,
      publisherConnected: true,
      subscriberConnected: true,
      crossInstanceActive: true,
    });

    // 4. Both disconnected -> degraded
    state.pubConnected = false;
    state.subConnected = false;
    expect(bridge.getHealth()).toMatchObject({
      mode: 'degraded',
      crossInstanceActive: false,
      localFallbackActive: true,
    });
  });

  it('returns separate eventDistribution and rateLimiting health in /api/v1/health/ready without leaking channels or secrets', async () => {
    const hasRedis = Boolean(process.env['REDIS_URL']);
    const localHealth = getEventDistributionHealth();
    if (hasRedis) {
      expect(['redis_connected', 'degraded']).toContain(localHealth.mode);
      expect(localHealth.redisConfigured).toBe(true);
    } else {
      expect(localHealth.mode).toBe('local_only');
      expect(localHealth.crossInstanceActive).toBe(false);
    }

    const app = createApp();
    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(200);
    if (hasRedis) {
      expect(['redis', 'degraded']).toContain(res.body.data.rateLimiting.store);
      expect(['redis_connected', 'degraded']).toContain(res.body.data.eventDistribution.mode);
    } else {
      expect(res.body.data.rateLimiting.store).toBe('memory');
      expect(res.body.data.eventDistribution.mode).toBe('local_only');
    }
    expect(res.body.data.eventDistribution.pollingFallbackAvailable).toBe(true);
    const bodyText = JSON.stringify(res.body);
    expect(bodyText).not.toContain('redis://');
    expect(bodyText).not.toContain('events:mission');
    expect(bodyText).not.toContain('events:trustnet');
  });

  it('continues local operation without throwing when Redis publish fails', async () => {
    const net = createInMemoryPubSubNetwork();
    const { transport } = net.createTransport({
      configured: true,
      pubConnected: true,
      subConnected: true,
      failPublish: true,
    });
    const bridge = new EventPubSubBridge({
      instanceId: 'pub-fail-instance',
      handlers: { onMissionEvent: () => {}, onTrustnetEvent: () => {} },
      transport,
    });
    await expect(bridge.publishMissionEvent(sampleMissionEvent)).resolves.toBe(false);
  });

  // Executable in CI/staging whenever REDIS_URL is configured; honestly skipped when absent.
  it.skipIf(!process.env['REDIS_URL'])(
    'real Redis Pub/Sub distributes validated mission and TRUSTNET events across independent clients',
    async () => {
      const redisUrl = process.env['REDIS_URL']!;
      const pubA = createClient({ url: redisUrl });
      const subB = createClient({ url: redisUrl });
      await Promise.all([pubA.connect(), subB.connect()]);

      try {
        const ch = buildEventChannels('test', `lifeline-grid-ci-${Date.now()}`);
        const received: ValidatedMissionBroadcast[] = [];

        const makeTransport = (isA: boolean): PubSubTransport => ({
          isConfigured: () => true,
          isPublisherConnected: () => (isA ? pubA.isReady : false),
          isSubscriberConnected: () => (!isA ? subB.isReady : false),
          async publish(channel, message) {
            await pubA.publish(channel, message);
          },
          async subscribe(channel, handler) {
            await subB.subscribe(channel, (msg) => handler(msg));
          },
          async unsubscribe(channel) {
            await subB.unsubscribe(channel);
          },
        });

        const bridgeA = new EventPubSubBridge({
          instanceId: 'ci-A',
          channels: ch,
          handlers: { onMissionEvent: () => {}, onTrustnetEvent: () => {} },
          transport: makeTransport(true),
        });
        const bridgeB = new EventPubSubBridge({
          instanceId: 'ci-B',
          channels: ch,
          handlers: {
            onMissionEvent: (ev) => received.push(ev),
            onTrustnetEvent: () => {},
          },
          transport: makeTransport(false),
        });

        await bridgeB.start();
        await bridgeA.publishMissionEvent(sampleMissionEvent);
        await new Promise((resolve) => setTimeout(resolve, 150));

        expect(received).toHaveLength(1);
        expect(received[0]).toEqual(sampleMissionEvent);

        await bridgeB.stop();
        await bridgeA.stop();
      } finally {
        await Promise.all([pubA.quit(), subB.quit()]);
      }
    }
  );
});
