import type { NextFunction, Request, Response } from 'express';
import { logger } from '../../config/logger.js';
import { AppError } from '../errors/app-error.js';
import { sendError } from '../http/api-response.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  const requestId =
    typeof res.locals['requestId'] === 'string' ? res.locals['requestId'] : 'unknown';

  if (err instanceof AppError) {
    if (!err.isOperational) {
      logger.error({ err, requestId, path: req.originalUrl }, 'Non-operational application error');
    } else {
      logger.warn(
        { code: err.code, statusCode: err.statusCode, requestId, path: req.originalUrl },
        err.message
      );
    }

    sendError(res, err.statusCode, err.code, err.message, err.details);
    return;
  }

  // Handle malformed JSON payloads produced by express.json()
  if (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    (err as { type?: unknown }).type === 'entity.parse.failed'
  ) {
    sendError(res, 400, 'INVALID_JSON', 'Request body contains malformed JSON.');
    return;
  }

  logger.error({ err, requestId, path: req.originalUrl }, 'Unhandled server error');
  sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected internal error occurred.');
}
