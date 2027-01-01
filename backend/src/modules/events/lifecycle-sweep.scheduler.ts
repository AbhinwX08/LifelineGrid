import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { sweepTimedOutAssignments } from '../allocation/allocation-fallback.service.js';
import { sweepExpiredReferrals } from '../referrals/referral.service.js';
import { REFERRAL_DEFAULT_TTL_MINUTES } from '../referrals/referral.types.js';

export const DEFAULT_LIFECYCLE_SWEEP_INTERVAL_MS = 15_000;
const LIFECYCLE_SWEEP_LOCK_KEY = 'lifeline:lifecycle_sweep:v1';

export interface LifecycleSweepResult {
  ran: boolean;
  skippedOverlap: boolean;
  skippedLockHeld: boolean;
  assignmentsTimedOut: number;
  referralsExpired: number;
  tenantsProcessed: number;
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
  private totalErrors = 0;
  private readonly intervalMs: number;

  constructor(
    private readonly options: {
      intervalMs?: number;
      dbProvider?: () => Promise<DatabaseClient | null>;
    } = {}
  ) {
    this.intervalMs = options.intervalMs ?? DEFAULT_LIFECYCLE_SWEEP_INTERVAL_MS;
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
            };
          }
        }

        const tenantsRes = await client.query<{ id: string }>(`SELECT id FROM tenants ORDER BY created_at ASC`);
        let assignmentsTimedOut = 0;
        let referralsExpired = 0;
        let tenantsProcessed = 0;

        for (const tenant of tenantsRes.rows) {
          tenantsProcessed += 1;
          referralsExpired += await sweepExpiredReferrals(client, tenant.id, undefined, { now });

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
          if (!adminUser) continue;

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
          assignmentsTimedOut += timedOut.timedOutCount;
        }

        this.totalRuns += 1;
        this.totalAssignmentsTimedOut += assignmentsTimedOut;
        this.totalReferralsExpired += referralsExpired;
        this.lastRunAt = new Date().toISOString();
        this.lastError = null;

        return {
          ran: true,
          skippedOverlap: false,
          skippedLockHeld: false,
          assignmentsTimedOut,
          referralsExpired,
          tenantsProcessed,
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
      lastRunAt: this.lastRunAt,
      lastError: this.lastError,
      totalRuns: this.totalRuns,
      totalLockSkips: this.totalLockSkips,
      totalOverlapSkips: this.totalOverlapSkips,
      totalAssignmentsTimedOut: this.totalAssignmentsTimedOut,
      totalReferralsExpired: this.totalReferralsExpired,
      totalErrors: this.totalErrors,
    };
  }
}

export const lifecycleSweepScheduler = new LifecycleSweepScheduler();
