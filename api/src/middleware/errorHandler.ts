import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { describeError } from '../utils/describeError';

/**
 * Custom error class for API errors
 * Extends Error to add statusCode and isOperational flag
 */
export class AppError extends Error {
  public statusCode: number;
  public isOperational: boolean;
  public code?: string;

  constructor(message: string, statusCode: number, code?: string) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    this.code = code;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * 404 Not Found handler
 * Creates an AppError for unmatched routes
 */
export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  const error = new AppError(`Not Found: ${req.originalUrl}`, 404);
  next(error);
}

/**
 * Global error handler middleware
 * Express error handlers must have 4 parameters
 */
export function errorHandler(
  err: Error & Partial<AppError>,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const statusCode = err.statusCode || 500;
  const message = err.message || 'Internal Server Error';

  // Log error for debugging (only in development)
  if (!env.isProduction) {
    console.error('Error:', {
      message: err.message,
      stack: err.stack,
      statusCode,
    });
  } else if (!err.isOperational) {
    // Log unexpected errors in production
    console.error('Unexpected Error:', describeError(err), err.stack);
  }

  res.status(statusCode).json({
    error: message,
    ...(err.code && { code: err.code }),
    ...(!env.isProduction && { stack: err.stack }),
  });
}
