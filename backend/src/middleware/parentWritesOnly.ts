import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { requireParentOrg } from './auth.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Method-aware guard for routers that a child PIN session may READ but not
 * mutate (tasks, rewards, punishments, categories, calendar feed).
 *
 * - GET/HEAD/OPTIONS pass through.
 * - A write whose "METHOD path" matches an `allow` entry passes (the actions
 *   the kid UI legitimately performs: redeem/undo a reward, reorder tasks).
 * - Any other write from a child PIN JWT gets 403 (not 401, so the frontend
 *   does not treat it as an expired session and log the kid out).
 * - Any other write from a non-child caller must be a verified parent
 *   (better-auth session or parent PIN JWT with a live session) via
 *   requireParentOrg.
 *
 * `req.path` is relative to the mount point (e.g. '/12/redeem' under
 * /api/rewards). Mount it AFTER requireChild so userRole/childId are resolved.
 */
export const parentWritesOnly = (
  options: { allow?: Array<{ method: string; path: RegExp }> } = {}
): RequestHandler => {
  const allow = options.allow ?? [];
  return (req: Request, res: Response, next: NextFunction) => {
    if (SAFE_METHODS.has(req.method)) return next();
    if (allow.some(a => a.method === req.method && a.path.test(req.path))) return next();
    if (req.userRole === 'child') {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Esta acción solo está disponible para el padre/madre.',
      });
    }
    return requireParentOrg(req, res, next);
  };
};
