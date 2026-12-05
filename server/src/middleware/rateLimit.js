import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: (req) => {
    if (env.NODE_ENV === 'test' && req.get('x-test-ratelimit') !== '1') {
      return 10_000;
    }
    return 15;
  },
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(new ApiError(429, 'TOO_MANY_REQUESTS', 'Too many attempts. Please try again later.'));
  },
});
