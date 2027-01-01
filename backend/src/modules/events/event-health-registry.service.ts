import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { getDatabaseClient } from '../../config/database.js';
import { logger } from '../../config/logger.js';

export const DEFAULT_HEARTBEAT_INTERVAL_MS = 15_000;
export const DEFAULT_STALE_AFTER_MS = 60_000;
export const DEFAULT_STOPPED_RETENTION_HOURS = 24;
export const DEFAULT_INSTANCE_LIST_LIMIT = 50;

export type InstanceRuntimeStatus = 'HEALTHY' | 'DEGRADED' | 'DRAINING' | 'STOPPED';
export type InstanceFreshnessState = 'ACTIVE' | 'STALE' | 'DRAINING' | 'STOPPED';

export interface LocalInstanceDiagnostics {
  activeSseStreams: number;
  relay: {
    active: boolean;
    totalRelayed: number;
    totalErrors: number;
    totalRecoveredClaims: number;
    lastTickAt: string | null;
  };
  replay: {
    replayRequestsTotal: number;
    resyncRequiredTotal: number;
  };
  sweep: {
    active: boolean;
    totalRuns: number;
    totalErrors: number;
    totalLockSkips: number;
    totalAssignmentsTimedOut: number;
    totalReferralsExpired: number;
    totalTenantsSkippedNoAdmin: number;
    totalTenantsFailed: number;
    retentionOutboxDeleted: number;
    retentionIdempotencyDeleted: number;
  };
  redis: {
    redisConfigured: boolean;
    publisherConnected: boolean;
    subscriberConnected: boolean;
  };
  lastErrorCategory?: string | null;
}

export interface EventRuntimeInstanceDto {
  instanceId: string;
  instanceRole: string;
  appVersion: string;
  status: InstanceRuntimeStatus;
  freshness: InstanceFreshnessState;
  isCurrentInstance: boolean;
  startedAt: string;
  lastHeartbeatAt: string;
  heartbeatAgeSeconds: number;
  activeSseStreams: number;
  relayActive: boolean;
  relayTotalRelayed: number;
  relayTotalErrors: number;
  relayTotalRecoveredClaims: number;
  relayLastTickAt: string | null;
  replayRequestsTotal: number;
  resyncRequiredTotal: number;
  sweepActive: boolean;
  sweepTotalRuns: number;
  sweepTotalErrors: number;
  sweepTotalLockSkips: number;
  sweepTotalAssignmentsTimedOut: number;
  sweepTotalReferralsExpired: number;
  sweepTotalTenantsSkippedNoAdmin: number;
  sweepTotalTenantsFailed: number;
  retentionTotalOutboxDeleted: number;
  retentionTotalIdempotencyDeleted: number;
  redisConfigured: boolean;
  redisPublisherConnected: boolean;
  redisSubscriberConnected: boolean;
  lastErrorCategory: string | null;
}

export interface DistributedEventHealthSummary {
  instanceId: string;
  staleThresholdSeconds: number;
  globalMetrics: {
    metricScope: 'TENANT_DURABLE_AND_PLATFORM_INSTANCES';
    dlqReplaysRequestedTotal: number | null;
    lastDlqReplayRequestedAt: string | null;
    instancesActiveCount: number | null;
    instancesStaleCount: number | null;
    instancesDrainingCount: number | null;
    instancesStoppedCount: number | null;
    instancesTotalCount: number | null;
    summedInstanceDiagnostics: {
      metricScope: 'SUM_OF_REPORTED_INSTANCES';
      activeSseStreamsActiveInstances: number | null;
      replayRequestsTotal: number | null;
      resyncRequiredTotal: number | null;
      relayTotalRelayed: number | null;
      relayTotalErrors: number | null;
      relayTotalRecoveredClaims: number | null;
      sweepTotalRuns: number | null;
      sweepTotalErrors: number | null;
      sweepTotalLockSkips: number | null;
      sweepTotalAssignmentsTimedOut: number | null;
      sweepTotalReferralsExpired: number | null;
      sweepTotalTenantsSkippedNoAdmin: number | null;
      sweepTotalTenantsFailed: number | null;
      retentionTotalOutboxDeleted: number | null;
      retentionTotalIdempotencyDeleted: number | null;
      note: string;
    };
  };
  instances: EventRuntimeInstanceDto[];
  dataQuality: {
    instanceRegistryAvailable: boolean;
    auditMetricsAvailable: boolean;
    partialReporting: boolean;
    staleInstancesCount: number;
    unavailableSources: string[];
  };
}

interface InstanceRow {
  instance_id: string;
  instance_role: string;
  app_version: string;
  status: InstanceRuntimeStatus;
  started_at: string | Date;
  last_heartbeat_at: string | Date;
  active_sse_streams: number;
  relay_active: boolean;
  relay_total_relayed: string;
  relay_total_errors: string;
  relay_total_recovered_claims: string;
  relay_last_tick_at: string | Date | null;
  replay_requests_total: string;
  resync_required_total: string;
  sweep_active: boolean;
  sweep_total_runs: string;
  sweep_total_errors: string;
  sweep_total_lock_skips: string;
  sweep_total_assignments_timed_out: string;
  sweep_total_referrals_expired: string;
  sweep_total_tenants_skipped_no_admin: string;
  sweep_total_tenants_failed: string;
  retention_total_outbox_deleted: string;
  retention_total_idempotency_deleted: string;
  redis_configured: boolean;
  redis_publisher_connected: boolean;
  redis_subscriber_connected: boolean;
  last_error_category: string | null;
}

function toIso(v: string | Date | null | undefined): string | null {
  if (!v) return null;
  return v instanceof Date ? v.toISOString() : String(v);
}

function safeNonNegInt(n: number | undefined | null): number {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

export function classifyInstanceStatus(diag: LocalInstanceDiagnostics): InstanceRuntimeStatus {
  if (diag.redis.redisConfigured && (!diag.redis.publisherConnected || !diag.redis.subscriberConnected)) {
    return 'DEGRADED';
  }
  if (diag.sweep.totalTenantsFailed > 0 && diag.lastErrorCategory) {
    return 'DEGRADED';
  }
  return 'HEALTHY';
}

export function classifyInstanceFreshness(
  status: InstanceRuntimeStatus,
  lastHeartbeatAtMs: number,
  nowMs: number,
  staleAfterMs: number
): InstanceFreshnessState {
  if (status === 'STOPPED') return 'STOPPED';
  if (status === 'DRAINING') return 'DRAINING';
  return nowMs - lastHeartbeatAtMs > staleAfterMs ? 'STALE' : 'ACTIVE';
}

/**
 * Coordinates per-instance heartbeats and read-only distributed health aggregation
 * backed by PostgreSQL (`event_runtime_instances`, migration 0032) and `audit_events`.
 *
 * Each API instance owns strictly its own row (`instance_id` PK) and writes monotonic
 * cumulative counters via UPSERT — zero shared-row contention or double-counting.
 */
export class EventHealthRegistry {
  public readonly instanceId: string;
  private readonly instanceRole: string;
  private readonly appVersion: string;
  private readonly startedAtIso: string;
  private readonly intervalMs: number;
  private readonly staleAfterMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private diagnosticsProvider: (() => LocalInstanceDiagnostics) | null = null;
  private dbProvider: () => Promise<DatabaseClient | null>;

  constructor(options: {
    instanceId?: string;
    instanceRole?: string;
    appVersion?: string;
    intervalMs?: number;
    staleAfterMs?: number;
    dbProvider?: () => Promise<DatabaseClient | null>;
  } = {}) {
    this.instanceId = options.instanceId ?? `api-${crypto.randomUUID()}`;
    this.instanceRole = options.instanceRole ?? 'API';
    this.appVersion = (options.appVersion ?? process.env['npm_package_version'] ?? '1.0.0').slice(0, 48);
    this.startedAtIso = new Date().toISOString();
    this.intervalMs = options.intervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
    this.staleAfterMs = options.staleAfterMs ?? DEFAULT_STALE_AFTER_MS;
    this.dbProvider = options.dbProvider ?? getDatabaseClient;
  }

  public setDiagnosticsProvider(provider: () => LocalInstanceDiagnostics): void {
    this.diagnosticsProvider = provider;
  }

  public start(provider?: () => LocalInstanceDiagnostics): void {
    if (provider) this.diagnosticsProvider = provider;
    if (this.timer) return;
    setImmediate(() => {
      void this.tickHeartbeat();
    });
    this.timer = setInterval(() => {
      void this.tickHeartbeat();
    }, this.intervalMs);
    this.timer.unref?.();
  }

  public stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  private async tickHeartbeat(): Promise<void> {
    if (!this.diagnosticsProvider) return;
    try {
      const db = await this.dbProvider();
      if (!db) return;
      await this.recordHeartbeat(db, this.diagnosticsProvider());
      await this.pruneStoppedInstances(db, DEFAULT_STOPPED_RETENTION_HOURS);
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : 'unknown' },
        'Event runtime heartbeat skipped (database may be unavailable or pre-migration 0032)'
      );
    }
  }

  public async recordHeartbeat(
    db: DatabaseClient,
    diagnostics: LocalInstanceDiagnostics,
    options?: { statusOverride?: InstanceRuntimeStatus; now?: Date }
  ): Promise<InstanceRuntimeStatus> {
    const status = options?.statusOverride ?? classifyInstanceStatus(diagnostics);
    const nowIso = (options?.now ?? new Date()).toISOString();

    await db.query(
      `INSERT INTO event_runtime_instances (
         instance_id, instance_role, app_version, status,
         started_at, last_heartbeat_at,
         active_sse_streams,
         relay_active, relay_total_relayed, relay_total_errors, relay_total_recovered_claims, relay_last_tick_at,
         replay_requests_total, resync_required_total,
         sweep_active, sweep_total_runs, sweep_total_errors, sweep_total_lock_skips,
         sweep_total_assignments_timed_out, sweep_total_referrals_expired,
         sweep_total_tenants_skipped_no_admin, sweep_total_tenants_failed,
         retention_total_outbox_deleted, retention_total_idempotency_deleted,
         redis_configured, redis_publisher_connected, redis_subscriber_connected,
         last_error_category, updated_at
       ) VALUES (
         $1,$2,$3,$4,$5::timestamptz,$6::timestamptz,
         $7,$8,$9,$10,$11,$12::timestamptz,
         $13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$6::timestamptz
       )
       ON CONFLICT (instance_id) DO UPDATE SET
         status = EXCLUDED.status,
         last_heartbeat_at = EXCLUDED.last_heartbeat_at,
         active_sse_streams = EXCLUDED.active_sse_streams,
         relay_active = EXCLUDED.relay_active,
         relay_total_relayed = EXCLUDED.relay_total_relayed,
         relay_total_errors = EXCLUDED.relay_total_errors,
         relay_total_recovered_claims = EXCLUDED.relay_total_recovered_claims,
         relay_last_tick_at = EXCLUDED.relay_last_tick_at,
         replay_requests_total = EXCLUDED.replay_requests_total,
         resync_required_total = EXCLUDED.resync_required_total,
         sweep_active = EXCLUDED.sweep_active,
         sweep_total_runs = EXCLUDED.sweep_total_runs,
         sweep_total_errors = EXCLUDED.sweep_total_errors,
         sweep_total_lock_skips = EXCLUDED.sweep_total_lock_skips,
         sweep_total_assignments_timed_out = EXCLUDED.sweep_total_assignments_timed_out,
         sweep_total_referrals_expired = EXCLUDED.sweep_total_referrals_expired,
         sweep_total_tenants_skipped_no_admin = EXCLUDED.sweep_total_tenants_skipped_no_admin,
         sweep_total_tenants_failed = EXCLUDED.sweep_total_tenants_failed,
         retention_total_outbox_deleted = EXCLUDED.retention_total_outbox_deleted,
         retention_total_idempotency_deleted = EXCLUDED.retention_total_idempotency_deleted,
         redis_configured = EXCLUDED.redis_configured,
         redis_publisher_connected = EXCLUDED.redis_publisher_connected,
         redis_subscriber_connected = EXCLUDED.redis_subscriber_connected,
         last_error_category = EXCLUDED.last_error_category,
         updated_at = EXCLUDED.updated_at`,
      [
        this.instanceId,
        this.instanceRole,
        this.appVersion,
        status,
        this.startedAtIso,
        nowIso,
        safeNonNegInt(diagnostics.activeSseStreams),
        Boolean(diagnostics.relay.active),
        safeNonNegInt(diagnostics.relay.totalRelayed),
        safeNonNegInt(diagnostics.relay.totalErrors),
        safeNonNegInt(diagnostics.relay.totalRecoveredClaims),
        diagnostics.relay.lastTickAt,
        safeNonNegInt(diagnostics.replay.replayRequestsTotal),
        safeNonNegInt(diagnostics.replay.resyncRequiredTotal),
        Boolean(diagnostics.sweep.active),
        safeNonNegInt(diagnostics.sweep.totalRuns),
        safeNonNegInt(diagnostics.sweep.totalErrors),
        safeNonNegInt(diagnostics.sweep.totalLockSkips),
        safeNonNegInt(diagnostics.sweep.totalAssignmentsTimedOut),
        safeNonNegInt(diagnostics.sweep.totalReferralsExpired),
        safeNonNegInt(diagnostics.sweep.totalTenantsSkippedNoAdmin),
        safeNonNegInt(diagnostics.sweep.totalTenantsFailed),
        safeNonNegInt(diagnostics.sweep.retentionOutboxDeleted),
        safeNonNegInt(diagnostics.sweep.retentionIdempotencyDeleted),
        Boolean(diagnostics.redis.redisConfigured),
        Boolean(diagnostics.redis.publisherConnected),
        Boolean(diagnostics.redis.subscriberConnected),
        diagnostics.lastErrorCategory ? diagnostics.lastErrorCategory.slice(0, 64) : null,
      ]
    );

    return status;
  }

  public async markStatusOnShutdown(
    status: 'DRAINING' | 'STOPPED',
    explicitDb?: DatabaseClient
  ): Promise<void> {
    if (!this.diagnosticsProvider) return;
    try {
      const db = explicitDb ?? (await this.dbProvider());
      if (!db) return;
      await this.recordHeartbeat(db, this.diagnosticsProvider(), { statusOverride: status });
    } catch {
      // Shutdown must never hang or crash if DB is already closing.
    }
  }

  public async pruneStoppedInstances(
    db: DatabaseClient,
    olderThanHours = DEFAULT_STOPPED_RETENTION_HOURS,
    now: Date = new Date()
  ): Promise<number> {
    const cutoffIso = new Date(now.getTime() - olderThanHours * 3_600_000).toISOString();
    const res = await db.query<{ instance_id: string }>(
      `DELETE FROM event_runtime_instances
       WHERE status = 'STOPPED'
         AND last_heartbeat_at < $1::timestamptz
       RETURNING instance_id`,
      [cutoffIso]
    );
    return res.rowCount ?? res.rows.length;
  }

  public async getDistributedHealth(
    db: DatabaseClient | null,
    tenantId: string,
    options?: { now?: Date; limit?: number }
  ): Promise<DistributedEventHealthSummary> {
    const now = options?.now ?? new Date();
    const nowMs = now.getTime();
    const limit = Math.min(Math.max(Math.floor(options?.limit ?? DEFAULT_INSTANCE_LIST_LIMIT), 1), 200);
    const unavailableSources: string[] = [];

    let dlqReplaysRequestedTotal: number | null = null;
    let lastDlqReplayRequestedAt: string | null = null;
    let auditMetricsAvailable = false;

    let instanceRegistryAvailable = false;
    let instances: EventRuntimeInstanceDto[] = [];

    if (!db) {
      unavailableSources.push('DATABASE_UNAVAILABLE', 'INSTANCE_REGISTRY_UNAVAILABLE', 'AUDIT_METRICS_UNAVAILABLE');
    } else {
      // 1) Tenant-scoped durable DLQ replay audit count (immutable across restarts/instances).
      try {
        const auditRes = await db.query<{ cnt: string; last_ts: string | Date | null }>(
          `SELECT COUNT(*)::text AS cnt, MAX(event_timestamp) AS last_ts
           FROM audit_events
           WHERE tenant_id = $1
             AND action = 'OUTBOX_DLQ_REPLAY_REQUESTED'`,
          [tenantId]
        );
        dlqReplaysRequestedTotal = Number(auditRes.rows[0]?.cnt ?? '0');
        lastDlqReplayRequestedAt = toIso(auditRes.rows[0]?.last_ts);
        auditMetricsAvailable = true;
      } catch {
        unavailableSources.push('AUDIT_METRICS_UNAVAILABLE');
      }

      // 2) Platform-wide runtime instance heartbeats (bounded read, zero PII/secrets).
      try {
        const instRes = await db.query<InstanceRow>(
          `SELECT instance_id, instance_role, app_version, status,
                  started_at, last_heartbeat_at,
                  active_sse_streams,
                  relay_active, relay_total_relayed, relay_total_errors,
                  relay_total_recovered_claims, relay_last_tick_at,
                  replay_requests_total, resync_required_total,
                  sweep_active, sweep_total_runs, sweep_total_errors,
                  sweep_total_lock_skips, sweep_total_assignments_timed_out,
                  sweep_total_referrals_expired, sweep_total_tenants_skipped_no_admin,
                  sweep_total_tenants_failed,
                  retention_total_outbox_deleted, retention_total_idempotency_deleted,
                  redis_configured, redis_publisher_connected, redis_subscriber_connected,
                  last_error_category
           FROM event_runtime_instances
           ORDER BY last_heartbeat_at DESC
           LIMIT $1`,
          [limit]
        );

        instances = instRes.rows.map((r) => {
          const startedIso = toIso(r.started_at) ?? now.toISOString();
          const hbIso = toIso(r.last_heartbeat_at) ?? now.toISOString();
          const hbMs = new Date(hbIso).getTime();
          const freshness = classifyInstanceFreshness(r.status, hbMs, nowMs, this.staleAfterMs);
          return {
            instanceId: r.instance_id,
            instanceRole: r.instance_role,
            appVersion: r.app_version,
            status: r.status,
            freshness,
            isCurrentInstance: r.instance_id === this.instanceId,
            startedAt: startedIso,
            lastHeartbeatAt: hbIso,
            heartbeatAgeSeconds: Math.max(0, Math.round((nowMs - hbMs) / 1000)),
            activeSseStreams: Number(r.active_sse_streams ?? 0),
            relayActive: Boolean(r.relay_active),
            relayTotalRelayed: Number(r.relay_total_relayed ?? '0'),
            relayTotalErrors: Number(r.relay_total_errors ?? '0'),
            relayTotalRecoveredClaims: Number(r.relay_total_recovered_claims ?? '0'),
            relayLastTickAt: toIso(r.relay_last_tick_at),
            replayRequestsTotal: Number(r.replay_requests_total ?? '0'),
            resyncRequiredTotal: Number(r.resync_required_total ?? '0'),
            sweepActive: Boolean(r.sweep_active),
            sweepTotalRuns: Number(r.sweep_total_runs ?? '0'),
            sweepTotalErrors: Number(r.sweep_total_errors ?? '0'),
            sweepTotalLockSkips: Number(r.sweep_total_lock_skips ?? '0'),
            sweepTotalAssignmentsTimedOut: Number(r.sweep_total_assignments_timed_out ?? '0'),
            sweepTotalReferralsExpired: Number(r.sweep_total_referrals_expired ?? '0'),
            sweepTotalTenantsSkippedNoAdmin: Number(r.sweep_total_tenants_skipped_no_admin ?? '0'),
            sweepTotalTenantsFailed: Number(r.sweep_total_tenants_failed ?? '0'),
            retentionTotalOutboxDeleted: Number(r.retention_total_outbox_deleted ?? '0'),
            retentionTotalIdempotencyDeleted: Number(r.retention_total_idempotency_deleted ?? '0'),
            redisConfigured: Boolean(r.redis_configured),
            redisPublisherConnected: Boolean(r.redis_publisher_connected),
            redisSubscriberConnected: Boolean(r.redis_subscriber_connected),
            lastErrorCategory: r.last_error_category,
          };
        });
        instanceRegistryAvailable = true;
      } catch {
        unavailableSources.push('INSTANCE_REGISTRY_UNAVAILABLE');
      }
    }

    const active = instances.filter((i) => i.freshness === 'ACTIVE');
    const stale = instances.filter((i) => i.freshness === 'STALE');
    const draining = instances.filter((i) => i.freshness === 'DRAINING');
    const stopped = instances.filter((i) => i.freshness === 'STOPPED');
    const sum = (fn: (i: EventRuntimeInstanceDto) => number) =>
      instanceRegistryAvailable ? instances.reduce((acc, i) => acc + fn(i), 0) : null;

    return {
      instanceId: this.instanceId,
      staleThresholdSeconds: Math.round(this.staleAfterMs / 1000),
      globalMetrics: {
        metricScope: 'TENANT_DURABLE_AND_PLATFORM_INSTANCES',
        dlqReplaysRequestedTotal,
        lastDlqReplayRequestedAt,
        instancesActiveCount: instanceRegistryAvailable ? active.length : null,
        instancesStaleCount: instanceRegistryAvailable ? stale.length : null,
        instancesDrainingCount: instanceRegistryAvailable ? draining.length : null,
        instancesStoppedCount: instanceRegistryAvailable ? stopped.length : null,
        instancesTotalCount: instanceRegistryAvailable ? instances.length : null,
        summedInstanceDiagnostics: {
          metricScope: 'SUM_OF_REPORTED_INSTANCES',
          activeSseStreamsActiveInstances: instanceRegistryAvailable
            ? active.reduce((acc, i) => acc + i.activeSseStreams, 0)
            : null,
          replayRequestsTotal: sum((i) => i.replayRequestsTotal),
          resyncRequiredTotal: sum((i) => i.resyncRequiredTotal),
          relayTotalRelayed: sum((i) => i.relayTotalRelayed),
          relayTotalErrors: sum((i) => i.relayTotalErrors),
          relayTotalRecoveredClaims: sum((i) => i.relayTotalRecoveredClaims),
          sweepTotalRuns: sum((i) => i.sweepTotalRuns),
          sweepTotalErrors: sum((i) => i.sweepTotalErrors),
          sweepTotalLockSkips: sum((i) => i.sweepTotalLockSkips),
          sweepTotalAssignmentsTimedOut: sum((i) => i.sweepTotalAssignmentsTimedOut),
          sweepTotalReferralsExpired: sum((i) => i.sweepTotalReferralsExpired),
          sweepTotalTenantsSkippedNoAdmin: sum((i) => i.sweepTotalTenantsSkippedNoAdmin),
          sweepTotalTenantsFailed: sum((i) => i.sweepTotalTenantsFailed),
          retentionTotalOutboxDeleted: sum((i) => i.retentionTotalOutboxDeleted),
          retentionTotalIdempotencyDeleted: sum((i) => i.retentionTotalIdempotencyDeleted),
          note: 'Summed strictly across currently reported instance rows. Terminated and pruned instances are excluded; outbox backlog and DLQ replay audit counts remain durable global totals.',
        },
      },
      instances,
      dataQuality: {
        instanceRegistryAvailable,
        auditMetricsAvailable,
        partialReporting:
          !instanceRegistryAvailable || !auditMetricsAvailable || stale.length > 0,
        staleInstancesCount: stale.length,
        unavailableSources,
      },
    };
  }
}

export const eventHealthRegistry = new EventHealthRegistry();
