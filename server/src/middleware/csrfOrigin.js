import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function csrfOriginCheck(req, _res, next) {
  if (!STATE_CHANGING.has(req.method)) return next();

  const origin = req.get('origin');
  if (!origin) return next();

  const configuredOrigins = String(env.APP_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const allowed = new Set([
    ...configuredOrigins,
    `http://localhost:${env.PORT}`,
    `http://127.0.0.1:${env.PORT}`,
  ]);

  if (!allowed.has(origin)) {
    return next(new ApiError(403, 'CSRF_ORIGIN_MISMATCH', 'Cross-origin request blocked'));
  }
  next();
}
