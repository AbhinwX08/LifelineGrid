import type { Response } from 'express';
import type { ErrorDetail } from '../errors/app-error.js';

export interface ApiMeta {
  requestId: string;
  timestamp: string;
  version: string;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ErrorDetail[];
  };
  meta: ApiMeta;
}

function buildMeta(res: Response): ApiMeta {
  const requestId =
    typeof res.locals['requestId'] === 'string' ? res.locals['requestId'] : 'unknown';

  return {
    requestId,
    timestamp: new Date().toISOString(),
    version: 'v1',
  };
}

export function sendSuccess<T>(res: Response, statusCode: number, data: T): Response {
  const body: ApiSuccessEnvelope<T> = {
    success: true,
    data,
    meta: buildMeta(res),
  };
  return res.status(statusCode).json(body);
}

export function sendError(
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  details?: ErrorDetail[]
): Response {
  const body: ApiErrorEnvelope = {
    success: false,
    error: {
      code,
      message,
      ...(details && details.length > 0 ? { details } : {}),
    },
    meta: buildMeta(res),
  };
  return res.status(statusCode).json(body);
}
