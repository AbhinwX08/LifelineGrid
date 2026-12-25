export interface ErrorDetail {
  field?: string;
  message: string;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: ErrorDetail[];
  public readonly isOperational: boolean;

  constructor(options: {
    statusCode: number;
    code: string;
    message: string;
    details?: ErrorDetail[];
    isOperational?: boolean;
  }) {
    super(options.message);
    this.name = 'AppError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
    Error.captureStackTrace(this, this.constructor);
  }
}

export const Errors = {
  badRequest: (message: string, details?: ErrorDetail[]) =>
    new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message, details }),
  unauthorized: (message = 'Authentication required.') =>
    new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message }),
  forbidden: (message = 'You do not have permission to access this resource.') =>
    new AppError({ statusCode: 403, code: 'FORBIDDEN', message }),
  notFound: (message = 'The requested resource was not found.') =>
    new AppError({ statusCode: 404, code: 'NOT_FOUND', message }),
  conflict: (message: string) =>
    new AppError({ statusCode: 409, code: 'CONFLICT', message }),
  notImplemented: (message = 'This module endpoint is scaffolded and scheduled for a future phase.') =>
    new AppError({ statusCode: 501, code: 'NOT_IMPLEMENTED', message }),
  internal: (message = 'An unexpected internal error occurred.') =>
    new AppError({ statusCode: 500, code: 'INTERNAL_ERROR', message, isOperational: false }),
};
