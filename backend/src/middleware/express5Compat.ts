import type { NextFunction, Request, Response } from 'express';

/**
 * Restaura dos comportamientos de Express 4 de los que depende la app:
 * - `req.query` estable (en Express 5 es un getter que re-parsea en cada acceso,
 *   y lo que hpp escribe en él se pierde).
 * - `req.body` como `{}` cuando la petición no trae cuerpo.
 *
 * Debe montarse después del parser de JSON y antes de hpp.
 */
export function express5Compat(req: Request, _res: Response, next: NextFunction): void {
  Object.defineProperty(req, 'query', {
    value: req.query,
    writable: true,
    enumerable: true,
    configurable: true,
  });
  req.body ??= {};
  next();
}
