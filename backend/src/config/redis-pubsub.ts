import crypto from 'node:crypto';
import { createClient, type RedisClientType } from 'redis';
import { z } from 'zod';
import { env } from './env.js';
import { logger } from './logger.js';
import { isRedisConfigured, sanitizeRedisErrorMessage } from './redis.js';

export const MAX_PUBSUB_PAYLOAD_BYTES = 16_384;
const MAX_SEEN_EVENT_IDS = 1_000;
const LOG_COOLDOWN_MS = 30_000;

export const INSTANCE_ID = crypto.randomUUID();

export interface EventDistributionHealth {
  mode: 'local_only' | 'redis_connected' | 'degraded';
  redisConfigured: boolean;
  publisherConnected: boolean;
  subscriberConnected: boolean;
  crossInstanceActive: boolean;
  localFallbackActive: boolean;
  pollingFallbackAvailable: boolean;
  message: string;
}

export const MissionBroadcastSchema = z
  .object({
    tenantId: z.string().min(1).max(128),
    missionId: z.string().min(1).max(128),
    eventId: z.string().min(1).max(128),
    eventType: z.string().min(1).max(128),
    visibilityScope: z.enum(['PUBLIC_STATUS', 'PATIENT_VISIBLE', 'CARE_TEAM', 'INTERNAL']),
    occurredAt: z.string().min(1).max(64),
  })
  .strict();

export type ValidatedMissionBroadcast = z.infer<typeof MissionBroadcastSchema>;

export const TrustnetShiftEventSchema = z
  .object({
    tenantId: z.string().min(1).max(128),
    ambulanceId: z.string().min(1).max(128),
    vehicleCode: z.string().min(1).max(64),
    status: z.enum(['VERIFIED_CURRENT', 'REPORTED', 'STALE', 'UNKNOWN', 'SUSPENDED']),
    validUntil: z.string().min(1).max(64),
  })
  .strict();

export type ValidatedTrustnetShiftEvent = z.infer<typeof TrustnetShiftEventSchema>;

const EnvelopeSchema = z
  .object({
    originInstanceId: z.string().min(1).max(128),
    channelKind: z.enum(['mission', 'trustnet', 'domain']),
    emittedAt: z.string().min(1).max(64),
    payload: z.unknown(),
  })
  .strict();

export const DomainBroadcastSchema = z
  .object({
    sequenceId: z.string().regex(/^\d+$/),
    eventId: z.string().min(1).max(128),
    tenantId: z.string().min(1).max(128),
    eventType: z.string().min(1).max(128),
    channelScope: z.enum(['TENANT', 'ROLE', 'ORG', 'USER', 'MISSION']),
    visibilityScope: z.enum(['PUBLIC_STATUS', 'PATIENT_VISIBLE', 'CARE_TEAM', 'INTERNAL']),
    careMissionId: z.string().min(1).max(128).nullable(),
    targetRole: z.string().min(1).max(64).nullable(),
    targetOrgId: z.string().min(1).max(128).nullable(),
    targetUserId: z.string().min(1).max(128).nullable(),
    payload: z.record(z.string(), z.unknown()),
    isSimulated: z.boolean(),
    occurredAt: z.string().min(1).max(64),
  })
  .strict();

export type ValidatedDomainBroadcast = z.infer<typeof DomainBroadcastSchema>;

export function buildEventChannels(
  nodeEnv: string = env.NODE_ENV,
  basePrefix: string = env.RATE_LIMIT_KEY_PREFIX
): { mission: string; trustnet: string; domain: string } {
  return {
    mission: `${basePrefix}:${nodeEnv}:events:mission`,
    trustnet: `${basePrefix}:${nodeEnv}:events:trustnet`,
    domain: `${basePrefix}:${nodeEnv}:events:domain`,
  };
}

export interface PubSubHandlers {
  onMissionEvent: (event: ValidatedMissionBroadcast) => void;
  onTrustnetEvent: (event: ValidatedTrustnetShiftEvent) => void;
  onDomainEvent?: (event: ValidatedDomainBroadcast) => void;
}

const lastLogTimestamps = new Map<string, number>();

function logThrottled(
  level: 'warn' | 'info',
  eventKey: string,
  payload: Record<string, unknown>,
  message: string
): void {
  const now = Date.now();
  const prev = lastLogTimestamps.get(eventKey) ?? 0;
  if (now - prev < LOG_COOLDOWN_MS) return;
  lastLogTimestamps.set(eventKey, now);
  if (level === 'warn') {
    logger.warn(payload, message);
  } else {
    logger.info(payload, message);
  }
}

export class BoundedDeduplicator {
  private readonly seen = new Set<string>();
  constructor(private readonly maxSize: number) {}

  public hasSeenOrAdd(key: string): boolean {
    if (this.seen.has(key)) return true;
    if (this.seen.size >= this.maxSize) {
      const oldest = this.seen.values().next().value;
      if (oldest !== undefined) this.seen.delete(oldest);
    }
    this.seen.add(key);
    return false;
  }

  public clear(): void {
    this.seen.clear();
  }
}

export interface PubSubTransport {
  publish: (channel: string, message: string) => Promise<void>;
  subscribe: (channel: string, handler: (message: string) => void) => Promise<void>;
  unsubscribe?: (channel: string) => Promise<void>;
  isPublisherConnected: () => boolean;
  isSubscriberConnected: () => boolean;
  isConfigured: () => boolean;
  close?: () => Promise<void>;
}

/**
 * Coordinates optional Redis Pub/Sub distribution for mission & TRUSTNET events.
 * Uses originInstanceId to prevent self-echo and republishing loops, validates
 * all incoming payloads against strict Zod schemas, and bounds payload size.
 */
export class EventPubSubBridge {
  public readonly instanceId: string;
  public readonly channels: { mission: string; trustnet: string; domain: string };
  private readonly handlers: PubSubHandlers;
  private readonly seenMissionEventIds = new BoundedDeduplicator(MAX_SEEN_EVENT_IDS);
  private readonly seenDomainEventIds = new BoundedDeduplicator(MAX_SEEN_EVENT_IDS);
  private transport: PubSubTransport | null = null;
  private subscribedChannels = new Set<string>();
  private started = false;

  constructor(options: {
    instanceId?: string;
    channels?: { mission: string; trustnet: string; domain?: string };
    handlers: PubSubHandlers;
    transport?: PubSubTransport | null;
  }) {
    this.instanceId = options.instanceId ?? INSTANCE_ID;
    const defaults = buildEventChannels();
    this.channels = options.channels
      ? {
          mission: options.channels.mission,
          trustnet: options.channels.trustnet,
          domain: options.channels.domain ?? `${options.channels.mission.replace(/:mission$/, '')}:domain`,
        }
      : defaults;
    this.handlers = options.handlers;
    this.transport = options.transport ?? null;
  }

  public setTransport(transport: PubSubTransport | null): void {
    this.transport = transport;
    this.subscribedChannels.clear();
    this.started = false;
  }

  public async start(): Promise<void> {
    if (!this.transport || !this.transport.isConfigured()) return;
    if (this.started && this.subscribedChannels.size === 3) return;
    this.started = true;

    const pairs: Array<['mission' | 'trustnet' | 'domain', string]> = [
      ['mission', this.channels.mission],
      ['trustnet', this.channels.trustnet],
      ['domain', this.channels.domain],
    ];

    for (const [kind, channel] of pairs) {
      if (this.subscribedChannels.has(channel)) continue;
      try {
        await this.transport.subscribe(channel, (raw) => {
          this.handleIncomingMessage(kind, raw);
        });
        this.subscribedChannels.add(channel);
      } catch (err) {
        logThrottled(
          'warn',
          `pubsub-sub-err-${kind}`,
          { channelKind: kind, reason: sanitizeRedisErrorMessage(err) },
          'Redis Pub/Sub subscription failed; continuing with local EventEmitter fallback'
        );
      }
    }
  }

  public handleIncomingMessage(
    expectedKind: 'mission' | 'trustnet' | 'domain',
    raw: string
  ): boolean {
    if (Buffer.byteLength(raw, 'utf8') > MAX_PUBSUB_PAYLOAD_BYTES) {
      logThrottled(
        'warn',
        'pubsub-oversized',
        { channelKind: expectedKind, maxBytes: MAX_PUBSUB_PAYLOAD_BYTES },
        'Rejected oversized Redis Pub/Sub event payload'
      );
      return false;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      logThrottled(
        'warn',
        'pubsub-malformed-json',
        { channelKind: expectedKind },
        'Rejected malformed JSON Redis Pub/Sub payload'
      );
      return false;
    }

    const envRes = EnvelopeSchema.safeParse(parsedJson);
    if (!envRes.success) {
      logThrottled(
        'warn',
        'pubsub-invalid-envelope',
        { channelKind: expectedKind },
        'Rejected invalid Redis Pub/Sub event envelope'
      );
      return false;
    }

    const envelope = envRes.data;
    if (envelope.channelKind !== expectedKind) {
      logThrottled(
        'warn',
        'pubsub-channel-mismatch',
        { expectedKind, receivedKind: envelope.channelKind },
        'Rejected Redis Pub/Sub event with mismatched channelKind'
      );
      return false;
    }

    // Ignore events originating from this process to avoid duplicate local delivery & loops.
    if (envelope.originInstanceId === this.instanceId) {
      return false;
    }

    if (expectedKind === 'mission') {
      const missionRes = MissionBroadcastSchema.safeParse(envelope.payload);
      if (!missionRes.success) {
        logThrottled(
          'warn',
          'pubsub-invalid-mission',
          { channelKind: 'mission' },
          'Rejected invalid mission event payload from Redis Pub/Sub'
        );
        return false;
      }
      if (this.seenMissionEventIds.hasSeenOrAdd(missionRes.data.eventId)) {
        return false;
      }
      this.handlers.onMissionEvent(missionRes.data);
      return true;
    }

    if (expectedKind === 'domain') {
      const domainRes = DomainBroadcastSchema.safeParse(envelope.payload);
      if (!domainRes.success) {
        logThrottled(
          'warn',
          'pubsub-invalid-domain',
          { channelKind: 'domain' },
          'Rejected invalid domain event payload from Redis Pub/Sub'
        );
        return false;
      }
      if (this.seenDomainEventIds.hasSeenOrAdd(domainRes.data.eventId)) {
        return false;
      }
      this.handlers.onDomainEvent?.(domainRes.data);
      return true;
    }

    const trustnetRes = TrustnetShiftEventSchema.safeParse(envelope.payload);
    if (!trustnetRes.success) {
      logThrottled(
        'warn',
        'pubsub-invalid-trustnet',
        { channelKind: 'trustnet' },
        'Rejected invalid TRUSTNET event payload from Redis Pub/Sub'
      );
      return false;
    }
    this.handlers.onTrustnetEvent(trustnetRes.data);
    return true;
  }

  public async publishMissionEvent(event: ValidatedMissionBroadcast): Promise<boolean> {
    const validated = MissionBroadcastSchema.safeParse(event);
    if (!validated.success) {
      logThrottled(
        'warn',
        'pubsub-publish-invalid-mission',
        { channelKind: 'mission' },
        'Skipped publishing invalid mission event payload to Redis Pub/Sub'
      );
      return false;
    }
    this.seenMissionEventIds.hasSeenOrAdd(validated.data.eventId);
    return this.publishEnvelope('mission', this.channels.mission, validated.data);
  }

  public async publishTrustnetEvent(event: ValidatedTrustnetShiftEvent): Promise<boolean> {
    const validated = TrustnetShiftEventSchema.safeParse(event);
    if (!validated.success) {
      logThrottled(
        'warn',
        'pubsub-publish-invalid-trustnet',
        { channelKind: 'trustnet' },
        'Skipped publishing invalid TRUSTNET event payload to Redis Pub/Sub'
      );
      return false;
    }
    return this.publishEnvelope('trustnet', this.channels.trustnet, validated.data);
  }

  public async publishDomainEvent(event: ValidatedDomainBroadcast): Promise<boolean> {
    const validated = DomainBroadcastSchema.safeParse(event);
    if (!validated.success) {
      logThrottled(
        'warn',
        'pubsub-publish-invalid-domain',
        { channelKind: 'domain' },
        'Skipped publishing invalid domain event payload to Redis Pub/Sub'
      );
      return false;
    }
    this.seenDomainEventIds.hasSeenOrAdd(validated.data.eventId);
    return this.publishEnvelope('domain', this.channels.domain, validated.data);
  }

  private async publishEnvelope(
    channelKind: 'mission' | 'trustnet' | 'domain',
    channel: string,
    payload: unknown
  ): Promise<boolean> {
    if (!this.transport || !this.transport.isConfigured() || !this.transport.isPublisherConnected()) {
      return false;
    }

    const serialized = JSON.stringify({
      originInstanceId: this.instanceId,
      channelKind,
      emittedAt: new Date().toISOString(),
      payload,
    });

    if (Buffer.byteLength(serialized, 'utf8') > MAX_PUBSUB_PAYLOAD_BYTES) {
      logThrottled(
        'warn',
        'pubsub-publish-oversized',
        { channelKind, maxBytes: MAX_PUBSUB_PAYLOAD_BYTES },
        'Skipped publishing oversized event to Redis Pub/Sub'
      );
      return false;
    }

    try {
      await this.transport.publish(channel, serialized);
      return true;
    } catch (err) {
      logThrottled(
        'warn',
        `pubsub-pub-err-${channelKind}`,
        { channelKind, reason: sanitizeRedisErrorMessage(err) },
        'Redis Pub/Sub publish failed; local EventEmitter delivery unaffected'
      );
      return false;
    }
  }

  public getHealth(): EventDistributionHealth {
    if (!this.transport || !this.transport.isConfigured()) {
      return {
        mode: 'local_only',
        redisConfigured: false,
        publisherConnected: false,
        subscriberConnected: false,
        crossInstanceActive: false,
        localFallbackActive: true,
        pollingFallbackAvailable: true,
        message:
          'In-process EventEmitter only (REDIS_URL not configured). Cross-instance SSE distribution unavailable; frontend polling remains available.',
      };
    }

    const publisherConnected = this.transport.isPublisherConnected();
    const subscriberConnected = this.transport.isSubscriberConnected();

    if (publisherConnected && subscriberConnected) {
      return {
        mode: 'redis_connected',
        redisConfigured: true,
        publisherConnected: true,
        subscriberConnected: true,
        crossInstanceActive: true,
        localFallbackActive: true,
        pollingFallbackAvailable: true,
        message:
          'Redis Pub/Sub publisher and subscriber connected for cross-instance SSE distribution.',
      };
    }

    return {
      mode: 'degraded',
      redisConfigured: true,
      publisherConnected,
      subscriberConnected,
      crossInstanceActive: false,
      localFallbackActive: true,
      pollingFallbackAvailable: true,
      message:
        'Redis Pub/Sub is configured but publisher or subscriber is unavailable; local EventEmitter and polling fallback active (single-instance only).',
    };
  }

  public async stop(): Promise<void> {
    const transport = this.transport;
    if (transport?.unsubscribe) {
      for (const channel of Array.from(this.subscribedChannels)) {
        try {
          await transport.unsubscribe(channel);
        } catch {
          // Ignore unsubscribe errors during shutdown.
        }
      }
    }
    this.subscribedChannels.clear();
    this.started = false;
    this.seenMissionEventIds.clear();
    if (transport?.close) {
      await transport.close();
    }
  }
}

// -----------------------------------------------------------------------------
// Real node-redis Pub/Sub client pair (dedicated publisher + subscriber)
// -----------------------------------------------------------------------------
let pubClient: RedisClientType | null = null;
let subClient: RedisClientType | null = null;
let pubSubHandlers: PubSubHandlers = {
  onMissionEvent: () => {},
  onTrustnetEvent: () => {},
  onDomainEvent: () => {},
};
let realBridge: EventPubSubBridge | null = null;
const registeredSubHandlers = new Set<string>();

function createManagedClient(role: 'publisher' | 'subscriber'): RedisClientType {
  const client = createClient({
    url: env.REDIS_URL,
    socket: {
      connectTimeout: 3_000,
      reconnectStrategy: (retries) => Math.min(retries * 250, 5_000),
    },
  }) as RedisClientType;

  let connectedOnce = false;
  client.on('ready', () => {
    const isReconnect = connectedOnce;
    connectedOnce = true;
    logThrottled(
      'info',
      `pubsub-${role}-ready`,
      { role, reconnected: isReconnect },
      isReconnect
        ? `Redis Pub/Sub ${role} reconnected`
        : `Redis Pub/Sub ${role} connected`
    );
  });

  client.on('error', (err) => {
    logThrottled(
      'warn',
      `pubsub-${role}-error`,
      { role, reason: sanitizeRedisErrorMessage(err) },
      `Redis Pub/Sub ${role} error; local EventEmitter fallback remains active`
    );
  });

  return client;
}

async function closeClientSafely(client: RedisClientType | null): Promise<void> {
  if (!client) return;
  try {
    if (client.isOpen) {
      await Promise.race([
        client.quit(),
        new Promise<void>((resolve) => {
          setTimeout(() => {
            client.destroy?.();
            resolve();
          }, 1_500).unref();
        }),
      ]);
    }
  } catch {
    try {
      client.destroy?.();
    } catch {
      // Ignore cleanup errors.
    }
  }
}

function getOrCreateBridge(): EventPubSubBridge {
  if (realBridge) return realBridge;

  const transport: PubSubTransport | null = isRedisConfigured()
    ? {
        isConfigured: isRedisConfigured,
        isPublisherConnected: () => Boolean(pubClient && pubClient.isReady),
        isSubscriberConnected: () => Boolean(subClient && subClient.isReady),
        async publish(channel: string, message: string) {
          if (!pubClient || !pubClient.isReady) throw new Error('REDIS_PUBLISHER_UNAVAILABLE');
          await pubClient.publish(channel, message);
        },
        async subscribe(channel: string, handler: (message: string) => void) {
          if (!subClient || !subClient.isReady) throw new Error('REDIS_SUBSCRIBER_UNAVAILABLE');
          if (registeredSubHandlers.has(channel)) return;
          await subClient.subscribe(channel, (msg) => handler(msg));
          registeredSubHandlers.add(channel);
        },
        async unsubscribe(channel: string) {
          registeredSubHandlers.delete(channel);
          if (subClient && subClient.isReady) {
            await subClient.unsubscribe(channel);
          }
        },
        async close() {
          const p = pubClient;
          const s = subClient;
          pubClient = null;
          subClient = null;
          registeredSubHandlers.clear();
          await Promise.all([closeClientSafely(p), closeClientSafely(s)]);
        },
      }
    : null;

  realBridge = new EventPubSubBridge({
    handlers: {
      onMissionEvent: (ev) => pubSubHandlers.onMissionEvent(ev),
      onTrustnetEvent: (ev) => pubSubHandlers.onTrustnetEvent(ev),
      onDomainEvent: (ev) => pubSubHandlers.onDomainEvent?.(ev),
    },
    transport,
  });

  return realBridge;
}

export function registerEventPubSubHandlers(handlers: Partial<PubSubHandlers>): void {
  pubSubHandlers = { ...pubSubHandlers, ...handlers };
}

export async function startEventPubSub(): Promise<void> {
  if (!isRedisConfigured()) return;

  if (!pubClient) {
    pubClient = createManagedClient('publisher');
    void pubClient.connect().catch((err) => {
      logThrottled(
        'warn',
        'pubsub-pub-connect-fail',
        { reason: sanitizeRedisErrorMessage(err) },
        'Redis Pub/Sub publisher initial connect failed; local fallback active'
      );
    });
  }

  if (!subClient) {
    subClient = createManagedClient('subscriber');
    subClient.on('ready', () => {
      const bridge = getOrCreateBridge();
      void bridge.start();
    });
    void subClient.connect().catch((err) => {
      logThrottled(
        'warn',
        'pubsub-sub-connect-fail',
        { reason: sanitizeRedisErrorMessage(err) },
        'Redis Pub/Sub subscriber initial connect failed; local fallback active'
      );
    });
  }

  // Avoid spurious REDIS_SUBSCRIBER_UNAVAILABLE warnings while initial async TCP connect is in flight;
  // the subClient 'ready' handler invokes bridge.start() as soon as the socket is ready.
  if (subClient?.isReady) {
    const bridge = getOrCreateBridge();
    await bridge.start();
  }
}

export function publishMissionEventToBus(event: ValidatedMissionBroadcast): void {
  if (!isRedisConfigured()) return;
  void getOrCreateBridge().publishMissionEvent(event);
}

export function publishTrustnetEventToBus(event: ValidatedTrustnetShiftEvent): void {
  if (!isRedisConfigured()) return;
  void getOrCreateBridge().publishTrustnetEvent(event);
}

export function publishDomainEventToBus(event: ValidatedDomainBroadcast): void {
  if (!isRedisConfigured()) return;
  void getOrCreateBridge().publishDomainEvent(event);
}

/**
 * Awaited Redis Pub/Sub publish for the transactional outbox relay.
 * Returns truthful delivery status so the relay NEVER marks an event published
 * while Redis is configured but unavailable or rejecting publishes.
 */
export async function publishDomainEventToBusAsync(
  event: ValidatedDomainBroadcast
): Promise<{ redisConfigured: boolean; delivered: boolean; reason?: string }> {
  if (!isRedisConfigured()) {
    return { redisConfigured: false, delivered: true };
  }
  const bridge = getOrCreateBridge();
  const health = bridge.getHealth();
  if (!health.publisherConnected) {
    return {
      redisConfigured: true,
      delivered: false,
      reason: 'REDIS_PUBLISHER_UNAVAILABLE',
    };
  }
  try {
    const ok = await bridge.publishDomainEvent(event);
    return ok
      ? { redisConfigured: true, delivered: true }
      : { redisConfigured: true, delivered: false, reason: 'REDIS_PUBLISH_REJECTED' };
  } catch (err) {
    return {
      redisConfigured: true,
      delivered: false,
      reason: sanitizeRedisErrorMessage(err),
    };
  }
}

export function getEventDistributionHealth(): EventDistributionHealth {
  return getOrCreateBridge().getHealth();
}

export async function closeEventPubSub(): Promise<void> {
  if (!realBridge) return;
  await realBridge.stop();
  realBridge = null;
}
