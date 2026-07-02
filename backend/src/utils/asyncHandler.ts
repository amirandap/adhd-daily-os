import type { NextFunction, Request, RequestHandler, Response } from 'express';

type AsyncRouteHandler = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<unknown>;

/**
 * Wraps an async Express route handler so thrown errors / rejected promises
 * are forwarded to `next(err)` instead of every handler repeating:
 *   try { ... } catch (error) { console.error(...); res.status(500).json({ error: '...' }); }
 *
 * Relies on the global error-handling middleware registered in server.ts,
 * which logs the error and responds with a generic 500 JSON error.
 *
 * Expected business-logic responses (400/404/409, etc.) should still be
 * returned explicitly inside the handler — only unexpected/DB errors should
 * propagate (throw) so they get logged + turned into a 500 by the global
 * handler.
 */
export function asyncHandler(fn: AsyncRouteHandler): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}
