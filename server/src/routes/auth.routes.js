import { Router } from 'express';
import { env } from '../config/env.js';
import { authenticate, optionalAuth } from '../middleware/authenticate.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { loginUser, registerUser } from '../services/auth.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getCookieOptions, signAuthToken } from '../utils/jwt.js';
import { loginSchema, registerSchema } from '../validators/schemas.js';

export const authRouter = Router();

authRouter.post(
  '/register',
  authRateLimiter,
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const user = await registerUser(req.body);
    const token = signAuthToken(user);
    res.cookie(env.COOKIE_NAME, token, getCookieOptions());
    res.status(201).json({ data: { user } });
  })
);

authRouter.post(
  '/login',
  authRateLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const user = await loginUser(req.body);
    const token = signAuthToken(user);
    res.cookie(env.COOKIE_NAME, token, getCookieOptions());
    res.json({ data: { user } });
  })
);

authRouter.post(
  '/logout',
  authenticate,
  asyncHandler(async (_req, res) => {
    res.clearCookie(env.COOKIE_NAME, { ...getCookieOptions(), maxAge: undefined });
    res.status(204).end();
  })
);

authRouter.get(
  '/me',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const user = req.user
      ? {
          id: req.user.id,
          fullName: req.user.fullName,
          email: req.user.email,
          role: req.user.role,
          createdAt: req.user.createdAt,
        }
      : null;
    res.json({ data: { user } });
  })
);
