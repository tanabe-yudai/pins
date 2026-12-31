import { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Forward errors from an async route handler to the error middleware
 * (Express 4 does not handle rejected promises)
 */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}
