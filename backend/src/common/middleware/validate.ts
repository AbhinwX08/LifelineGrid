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
