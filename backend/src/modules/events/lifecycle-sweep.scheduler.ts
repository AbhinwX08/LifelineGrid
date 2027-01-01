import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { sweepTimedOutAssignments } from '../allocation/allocation-fallback.service.js';
import { sweepExpiredReferrals } from '../referrals/referral.service.js';
import { REFERRAL_DEFAULT_TTL_MINUTES } from '../referrals/referral.types.js';
import {
  getRetentionPrunerHealth,
  pruneExpiredRetentionRecords,
} from './retention-pruner.service.js';
import { sweepLifecycleEscalations } from '../lifecycle/lifecycle-remediation.service.js';

export const DEFAULT_LIFECYCLE_SWEEP_INTERVAL_MS = 15_000;
export const DEFAULT_RETENTION_PRUNE_INTERVAL_MS = 3_600_000; // Hourly opportunistic prune
const LIFECYCLE_SWEEP_LOCK_KEY = 'lifeline:lifecycle_sweep:v1';

export interface LifecycleSweepResult {
  ran: boolean;
  skippedOverlap: boolean;
  skippedLockHeld: boolean;
  assignmentsTimedOut: number;
  referralsExpired: number;
  lifecycleEscalationsCreated?: number;
  tenantsProcessed: number;
  tenantsSkippedNoAdmin: number;
  tenantsFailed: number;
  retentionOutboxDeleted: number;
  retentionIdempotencyDeleted: number;
  error?: string;
}

/**
 * Multi-instance-safe background scheduler for:
 * 1) `sweepTimedOutAssignments` (uses existing `env.ALLOCATION_RESPONSE_TIMEOUT_SECONDS`).
 * 2) `sweepExpiredReferrals` (uses existing `REFERRAL_DEFAULT_TTL_MINUTES`).
 *
 * Cross-instance coordination uses PostgreSQL transaction-scoped advisory locks
 * (`pg_try_advisory_xact_lock`) — zero stale locks on crash/SIGKILL and zero new
 * infrastructure dependencies. Both underlying sweep functions also use atomic
 * compare-and-set guards (`FOR UPDATE SKIP LOCKED` / status predicates).
 */
export class LifecycleSweepScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private lastRunAt: string | null = null;
  private lastError: string | null = null;
  private totalRuns = 0;
  private totalLockSkips = 0;
  private totalOverlapSkips = 0;
  private totalAssignmentsTimedOut = 0;
  private totalReferralsExpired = 0;
  private totalLifecycleEscalationsCreated = 0;
  private totalTenantsSkippedNoAdmin = 0;
  private totalTenantsFailed = 0;
  private totalErrors = 0;
  private lastRetentionPruneAtMs = 0;
  private lastRetentionPruneAt: string | null = null;
  private totalRetentionOutboxDeleted = 0;
  private totalRetentionIdempotencyDeleted = 0;
  private readonly intervalMs: number;
  private readonly retentionIntervalMs: number;

  constructor(
    private readonly options: {
      intervalMs?: number;
      retentionIntervalMs?: number;
      dbProvider?: () => Promise<DatabaseClient | null>;
    } = {}
  ) {
    this.intervalMs = options.intervalMs ?? DEFAULT_LIFECYCLE_SWEEP_INTERVAL_MS;
    this.retentionIntervalMs = options.retentionIntervalMs ?? DEFAULT_RETENTION_PRUNE_INTERVAL_MS;
  }

  public start(): void {
    if (this.timer) return;
    // Catch up any missed runs immediately after backend restart (non-blocking).
    setImmediate(() => {
      void this.runOnce();
    });
    this.timer = setInterval(() => {
      void this.runOnce();
    }, this.intervalMs);
    this.timer.unref?.();
    logger.info(
      {
        intervalMs: this.intervalMs,
        assignmentTimeoutSeconds: env.ALLOCATION_RESPONSE_TIMEOUT_SECONDS,
        referralDefaultTtlMinutes: REFERRAL_DEFAULT_TTL_MINUTES,
      },
      'Lifecycle sweep scheduler started'
    );
  }

  public stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    logger.info(
      {
        totalRuns: this.totalRuns,
        totalAssignmentsTimedOut: this.totalAssignmentsTimedOut,
        totalReferralsExpired: this.totalReferralsExpired,
        totalErrors: this.totalErrors,
      },
      'Lifecycle sweep scheduler stopped'
    );
  }

  public async runOnce(
    explicitDb?: DatabaseClient,
    options?: { now?: Date; assignmentTimeoutSeconds?: number }
  ): Promise<LifecycleSweepResult> {
    if (this.running) {
      this.totalOverlapSkips += 1;
      return {
        ran: false,
        skippedOverlap: true,
        skippedLockHeld: false,
        assignmentsTimedOut: 0,
        referralsExpired: 0,
        tenantsProcessed: 0,
        tenantsSkippedNoAdmin: 0,
        tenantsFailed: 0,
        retentionOutboxDeleted: 0,
        retentionIdempotencyDeleted: 0,
      };
    }

    this.running = true;
    const now = options?.now ?? new Date();

    try {
      const db =
        explicitDb ??
        (this.options.dbProvider ? await this.options.dbProvider() : await getDatabaseClient());
      if (!db) {
        return {
          ran: false,
          skippedOverlap: false,
          skippedLockHeld: false,
          assignmentsTimedOut: 0,
          referralsExpired: 0,
          tenantsProcessed: 0,
          tenantsSkippedNoAdmin: 0,
          tenantsFailed: 0,
          retentionOutboxDeleted: 0,
          retentionIdempotencyDeleted: 0,
        };
      }

      const executeSweep = async (client: DatabaseClient): Promise<LifecycleSweepResult> => {
        if (client.engine === 'postgres') {
          const lockRes = await client.query<{ locked: boolean }>(
            `SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS locked`,
            [LIFECYCLE_SWEEP_LOCK_KEY]
          );
          if (!lockRes.rows[0]?.locked) {
            this.totalLockSkips += 1;
            return {
              ran: false,
              skippedOverlap: false,
              skippedLockHeld: true,
              assignmentsTimedOut: 0,
              referralsExpired: 0,
              tenantsProcessed: 0,
              tenantsSkippedNoAdmin: 0,
              tenantsFailed: 0,
              retentionOutboxDeleted: 0,
              retentionIdempotencyDeleted: 0,
            };
          }
        }

        const tenantsRes = await client.query<{ id: string }>(`SELECT id FROM tenants ORDER BY created_at ASC`);
        let assignmentsTimedOut = 0;
        let referralsExpired = 0;
        let lifecycleEscalationsCreated = 0;
        let tenantsProcessed = 0;
        let tenantsSkippedNoAdmin = 0;
        let tenantsFailed = 0;

        for (const tenant of tenantsRes.rows) {
          tenantsProcessed += 1;
          const useSavepoint = client.engine === 'postgres';
          if (useSavepoint) {
            await client.query('SAVEPOINT sp_tenant_sweep');
          }
          try {
            const tenantRefsExpired = await sweepExpiredReferrals(client, tenant.id, undefined, { now });

            // Resolve an active ADMIN actor for this tenant so assignment_decisions &
            // audit_events FK constraints remain strictly satisfied (no synthetic user inserted).
            const adminRes = await client.query<{ id: string; email: string; display_name: string }>(
              `SELECT u.id, u.email, u.display_name
               FROM users u
               JOIN user_roles ur ON ur.user_id = u.id
               JOIN roles r ON r.id = ur.role_id
               WHERE u.tenant_id = $1 AND r.code = 'ADMIN' AND u.status = 'ACTIVE'
               ORDER BY u.created_at ASC
               LIMIT 1`,
              [tenant.id]
            );
            const adminUser = adminRes.rows[0];
            if (!adminUser) {
              tenantsSkippedNoAdmin += 1;
              logger.warn(
                { tenantId: tenant.id },
                'Lifecycle sweep skipped assignment timeouts: tenant has no active ADMIN user'
              );
              referralsExpired += tenantRefsExpired;
              if (useSavepoint) {
                await client.query('RELEASE SAVEPOINT sp_tenant_sweep');
              }
              continue;
            }

            const systemPrincipal: AuthenticatedPrincipal = {
              userId: adminUser.id,
              tenantId: tenant.id,
              role: 'ADMIN',
              roles: ['ADMIN'],
              workspaceType: 'ADMIN',
              email: adminUser.email,
              displayName: `${adminUser.display_name} [SCHEDULED_SWEEP]`,
              permissions: [],
              jurisdictionCodes: [],
              cityCodes: [],
              memberships: [],
              sessionId: 'lifecycle-sweep-scheduler',
            };

            const timedOut = await sweepTimedOutAssignments(client, systemPrincipal, {
              now,
              timeoutSeconds: options?.assignmentTimeoutSeconds ?? env.ALLOCATION_RESPONSE_TIMEOUT_SECONDS,
            });
            referralsExpired += tenantRefsExpired;
            assignmentsTimedOut += timedOut.timedOutCount;

            // L5: Idempotent overdue-item escalation sweep (isolated sub-savepoint so pre-0034 DBs keep working).
            if (useSavepoint) {
              await client.query('SAVEPOINT sp_l5_escalations');
            }
            try {
              const escResult = await sweepLifecycleEscalations(client, tenant.id, { now });
              lifecycleEscalationsCreated += escResult.createdCount;
              if (useSavepoint) {
                await client.query('RELEASE SAVEPOINT sp_l5_escalations');
              }
            } catch {
              if (useSavepoint) {
                await client.query('ROLLBACK TO SAVEPOINT sp_l5_escalations');
                await client.query('RELEASE SAVEPOINT sp_l5_escalations');
              }
            }

            if (useSavepoint) {
              await client.query('RELEASE SAVEPOINT sp_tenant_sweep');
            }
          } catch (tenantErr) {
            tenantsFailed += 1;
            if (useSavepoint) {
              await client.query('ROLLBACK TO SAVEPOINT sp_tenant_sweep');
              await client.query('RELEASE SAVEPOINT sp_tenant_sweep');
            }
            logger.warn(
              {
                tenantId: tenant.id,
                err: tenantErr instanceof Error ? tenantErr.message.slice(0, 200) : 'tenant sweep error',
              },
              'Lifecycle sweep isolated tenant failure; continuing remaining tenants'
            );
          }
        }

        this.totalRuns += 1;
        this.totalAssignmentsTimedOut += assignmentsTimedOut;
        this.totalReferralsExpired += referralsExpired;
        this.totalLifecycleEscalationsCreated += lifecycleEscalationsCreated;
        this.totalTenantsSkippedNoAdmin += tenantsSkippedNoAdmin;
        this.totalTenantsFailed += tenantsFailed;
        this.lastRunAt = new Date().toISOString();
        this.lastError = null;

        let retentionOutboxDeleted = 0;
        let retentionIdempotencyDeleted = 0;
        const nowMs = now.getTime();
        if (
          env.RETENTION_PRUNING_ENABLED &&
          nowMs - this.lastRetentionPruneAtMs >= this.retentionIntervalMs
        ) {
          const pruned = await pruneExpiredRetentionRecords(client, { now });
          if (pruned.ran) {
            this.lastRetentionPruneAtMs = nowMs;
            this.lastRetentionPruneAt = now.toISOString();
            retentionOutboxDeleted = pruned.outboxRowsDeleted;
            retentionIdempotencyDeleted = pruned.idempotencyRowsDeleted;
            this.totalRetentionOutboxDeleted += retentionOutboxDeleted;
            this.totalRetentionIdempotencyDeleted += retentionIdempotencyDeleted;
          }
        }

        return {
          ran: true,
          skippedOverlap: false,
          skippedLockHeld: false,
          assignmentsTimedOut,
          referralsExpired,
          lifecycleEscalationsCreated,
          tenantsProcessed,
          tenantsSkippedNoAdmin,
          tenantsFailed,
          retentionOutboxDeleted,
          retentionIdempotencyDeleted,
        };
      };

      return db.engine === 'postgres' ? await db.withTransaction(executeSweep) : await executeSweep(db);
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 240) : 'Lifecycle sweep failed';
      this.totalErrors += 1;
      this.lastError = msg;
      logger.warn({ err: msg }, 'Lifecycle sweep scheduler cycle failed; will retry next tick');
      return {
        ran: false,
        skippedOverlap: false,
        skippedLockHeld: false,
        assignmentsTimedOut: 0,
        referralsExpired: 0,
        tenantsProcessed: 0,
        tenantsSkippedNoAdmin: 0,
        tenantsFailed: 0,
        retentionOutboxDeleted: 0,
        retentionIdempotencyDeleted: 0,
        error: msg,
      };
    } finally {
      this.running = false;
    }
  }

  public getHealth() {
    return {
      active: Boolean(this.timer),
      intervalMs: this.intervalMs,
      assignmentTimeoutSeconds: env.ALLOCATION_RESPONSE_TIMEOUT_SECONDS,
      referralDefaultTtlMinutes: REFERRAL_DEFAULT_TTL_MINUTES,
      coordination: 'postgres_advisory_xact_lock',
      attributionMode: 'first_active_admin_with_scheduled_sweep_tag',
      referralAttributionRole: 'SYSTEM',
      lastRunAt: this.lastRunAt,
      lastError: this.lastError,
      totalRuns: this.totalRuns,
      totalLockSkips: this.totalLockSkips,
      totalOverlapSkips: this.totalOverlapSkips,
      totalAssignmentsTimedOut: this.totalAssignmentsTimedOut,
      totalReferralsExpired: this.totalReferralsExpired,
      totalLifecycleEscalationsCreated: this.totalLifecycleEscalationsCreated,
      totalTenantsSkippedNoAdmin: this.totalTenantsSkippedNoAdmin,
      totalTenantsFailed: this.totalTenantsFailed,
      totalErrors: this.totalErrors,
      retention: {
        ...getRetentionPrunerHealth(),
        lastPruneAt: this.lastRetentionPruneAt,
      },
    };
  }
}

export const lifecycleSweepScheduler = new LifecycleSweepScheduler();
