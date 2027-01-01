import type { NextFunction, Request, Response } from 'express';
import { z, type ZodType } from 'zod';
import { Errors } from '../errors/app-error.js';

export interface RequestValidationSchema {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

function formatIssues(error: z.ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.') || undefined,
    message: issue.message,
  }));
}

const UuidSchema = z.string().uuid();

/**
 * Reusable query schema for optional numeric pagination parameters.
 * Rejects non-numeric / NaN / negative values with HTTP 400 instead of letting
 * NaN reach PostgreSQL LIMIT/OFFSET clauses (500 INTERNAL_ERROR).
 */
export const OptionalPaginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(10_000).optional(),
  offset: z.coerce.number().int().min(0).max(100_000).optional(),
});

/**
 * Reusable Express param middleware validating that a path parameter is a well-formed UUID
 * before any database query or SQL `::uuid` cast runs.
 */
export function validateUuidParam(paramName: string) {
  return (_req: Request, _res: Response, next: NextFunction, value: unknown): void => {
    const parsed = UuidSchema.safeParse(value);
    if (!parsed.success) {
      next(
        Errors.badRequest('Invalid route parameters.', [
          { field: paramName, message: `${paramName} must be a valid UUID.` },
        ])
      );
      return;
    }
    next();
  };
}

/**
 * Standard Express middleware variant for `mergeParams` child routers whose
 * path parameter comes from a parent mount (e.g. `/missions/:missionId/...`).
 */
export function requireUuidParam(paramName: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = UuidSchema.safeParse(req.params[paramName]);
    if (!parsed.success) {
      next(
        Errors.badRequest('Invalid route parameters.', [
          { field: paramName, message: `${paramName} must be a valid UUID.` },
        ])
      );
      return;
    }
    next();
  };
}

export function validateRequest(schema: RequestValidationSchema) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (schema.body) {
      const parsed = schema.body.safeParse(req.body);
      if (!parsed.success) {
        next(Errors.badRequest('Invalid request body.', formatIssues(parsed.error)));
        return;
      }
      req.body = parsed.data;
    }

    if (schema.query) {
      const parsed = schema.query.safeParse(req.query);
      if (!parsed.success) {
        next(Errors.badRequest('Invalid query parameters.', formatIssues(parsed.error)));
        return;
      }
      res.locals['validatedQuery'] = parsed.data;
    }

    if (schema.params) {
      const parsed = schema.params.safeParse(req.params);
      if (!parsed.success) {
        next(Errors.badRequest('Invalid route parameters.', formatIssues(parsed.error)));
        return;
      }
      res.locals['validatedParams'] = parsed.data;
    }

    next();
  };
}
