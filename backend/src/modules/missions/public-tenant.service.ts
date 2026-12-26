import type { Request } from 'express';
import type { DatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../common/errors/app-error.js';

export interface ResolvedPublicTenant {
  tenantId: string;
  tenantCode: string;
  jurisdictionCode: string;
  isDemo: boolean;
}

const FORBIDDEN_CLIENT_TENANT_KEYS = ['tenantId', 'tenant_id', 'tenantCode', 'tenant_code'] as const;
const FORBIDDEN_CLIENT_TENANT_HEADERS = ['x-tenant-id', 'x-tenant-code'] as const;

/**
 * Rejects any attempt by an unauthenticated public caller to select or override
 * tenant identity via headers, query parameters, or request body.
 */
export function assertNoClientTenantOverride(req: Request): void {
  const headerHit = FORBIDDEN_CLIENT_TENANT_HEADERS.find((name) => {
    const val = req.header(name);
    return typeof val === 'string' && val.trim().length > 0;
  });

  const queryHit =
    req.query && typeof req.query === 'object'
      ? FORBIDDEN_CLIENT_TENANT_KEYS.find((k) => {
          const val = (req.query as Record<string, unknown>)[k];
          return val !== undefined && val !== null && String(val).trim().length > 0;
        })
      : undefined;

  const bodyHit =
    req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? FORBIDDEN_CLIENT_TENANT_KEYS.find((k) => {
          const val = (req.body as Record<string, unknown>)[k];
          return val !== undefined && val !== null && String(val).trim().length > 0;
        })
      : undefined;

  if (headerHit || queryHit || bodyHit) {
    logger.warn(
      {
        path: req.path,
        method: req.method,
        rejectedChannel: headerHit ? 'header' : queryHit ? 'query' : 'body',
      },
      'Rejected client-supplied tenant identifier on public endpoint'
    );
    throw new AppError({
      statusCode: 400,
      code: 'CLIENT_TENANT_NOT_ALLOWED',
      message: 'Public requests must not specify a tenant identifier.',
    });
  }
}

/**
 * Resolves the active public-intake tenant strictly from server-side configuration.
 *
 * Security rules (SEC-04):
 * - In production, DEFAULT_PUBLIC_TENANT_CODE must be explicitly configured; otherwise fails closed (503).
 * - Never falls back to an arbitrary private tenant.
 * - In non-production only, falls back to an ACTIVE demo tenant (`tenant_code = 'demo-metro' AND is_demo = TRUE`)
 *   when DEFAULT_PUBLIC_TENANT_CODE is unset.
 * - Never exposes tenantId or tenantCode in public API responses.
 */
export async function resolvePublicTenant(db: DatabaseClient): Promise<ResolvedPublicTenant> {
  const configuredCode = (process.env['DEFAULT_PUBLIC_TENANT_CODE'] ?? env.DEFAULT_PUBLIC_TENANT_CODE ?? '').trim();
  const configuredJurisdiction = (
    process.env['DEFAULT_PUBLIC_JURISDICTION_CODE'] ?? env.DEFAULT_PUBLIC_JURISDICTION_CODE ?? ''
  ).trim();
  const nodeEnv = process.env['NODE_ENV'] ?? env.NODE_ENV;

  if (!configuredCode) {
    if (nodeEnv === 'production') {
      logger.warn(
        { reason: 'DEFAULT_PUBLIC_TENANT_CODE_UNSET' },
        'Public tenant resolution failed closed because DEFAULT_PUBLIC_TENANT_CODE is not configured'
      );
      throw new AppError({
        statusCode: 503,
        code: 'PUBLIC_TENANT_NOT_CONFIGURED',
        message: 'Public emergency intake is not configured for this environment. Contact official emergency services (112/108) directly.',
      });
    }

    const demoRes = await db.query<{
      id: string;
      tenant_code: string;
      jurisdiction_code: string;
      is_demo: boolean;
    }>(
      `SELECT id, tenant_code, jurisdiction_code, is_demo
       FROM tenants
       WHERE tenant_code = 'demo-metro' AND status = 'ACTIVE' AND is_demo = TRUE
       LIMIT 1`
    );

    const demo = demoRes.rows[0];
    if (!demo) {
      logger.warn(
        { reason: 'DEFAULT_DEMO_TENANT_UNAVAILABLE' },
        'Public tenant resolution failed closed; no active demo tenant found'
      );
      throw new AppError({
        statusCode: 503,
        code: 'PUBLIC_TENANT_NOT_CONFIGURED',
        message: 'Public emergency intake is currently unavailable. Contact official emergency services (112/108) directly.',
      });
    }

    return {
      tenantId: demo.id,
      tenantCode: demo.tenant_code,
      jurisdictionCode: configuredJurisdiction || demo.jurisdiction_code,
      isDemo: Boolean(demo.is_demo),
    };
  }

  const res = await db.query<{
    id: string;
    tenant_code: string;
    jurisdiction_code: string;
    status: string;
    is_demo: boolean;
  }>(
    `SELECT id, tenant_code, jurisdiction_code, status, is_demo
     FROM tenants
     WHERE tenant_code = $1
     LIMIT 1`,
    [configuredCode]
  );

  const tenant = res.rows[0];
  if (!tenant || tenant.status !== 'ACTIVE') {
    logger.warn(
      { reason: 'CONFIGURED_PUBLIC_TENANT_INVALID_OR_INACTIVE' },
      'Public tenant resolution failed closed for configured DEFAULT_PUBLIC_TENANT_CODE'
    );
    throw new AppError({
      statusCode: 503,
      code: 'PUBLIC_TENANT_NOT_CONFIGURED',
      message: 'Public emergency intake is currently unavailable. Contact official emergency services (112/108) directly.',
    });
  }

  return {
    tenantId: tenant.id,
    tenantCode: tenant.tenant_code,
    jurisdictionCode: configuredJurisdiction || tenant.jurisdiction_code,
    isDemo: Boolean(tenant.is_demo),
  };
}
