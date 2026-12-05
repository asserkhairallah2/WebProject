import { query } from '../config/db.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { getCookieOptions, verifyAuthToken } from '../utils/jwt.js';

function formatUser(row) {
  return {
    id: Number(row.id),
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export async function authenticate(req, res, next) {
  try {
    const token = req.cookies?.[env.COOKIE_NAME];
    if (!token) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication required');
    }

    let payload;
    try {
      payload = verifyAuthToken(token);
    } catch {
      res.clearCookie(env.COOKIE_NAME, { ...getCookieOptions(), maxAge: undefined });
      throw new ApiError(401, 'UNAUTHENTICATED', 'Invalid or expired session');
    }

    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Invalid session subject');
    }

    const { rows } = await query(
      'SELECT id, full_name, email, role, is_active, created_at FROM users WHERE id = $1',
      [userId]
    );
    if (!rows.length) {
      res.clearCookie(env.COOKIE_NAME, { ...getCookieOptions(), maxAge: undefined });
      throw new ApiError(401, 'UNAUTHENTICATED', 'Account no longer exists');
    }

    const user = rows[0];
    if (!user.is_active) {
      res.clearCookie(env.COOKIE_NAME, { ...getCookieOptions(), maxAge: undefined });
      throw new ApiError(401, 'ACCOUNT_DISABLED', 'This account has been disabled');
    }

    req.user = formatUser(user);
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const token = req.cookies?.[env.COOKIE_NAME];
    if (!token) {
      req.user = null;
      return next();
    }
    const payload = verifyAuthToken(token);
    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      req.user = null;
      return next();
    }
    const { rows } = await query(
      'SELECT id, full_name, email, role, is_active, created_at FROM users WHERE id = $1',
      [userId]
    );
    req.user = rows.length && rows[0].is_active ? formatUser(rows[0]) : null;
    next();
  } catch {
    req.user = null;
    next();
  }
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'UNAUTHENTICATED', 'Authentication required'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new ApiError(403, 'FORBIDDEN', 'Insufficient permissions'));
    }
    next();
  };
}
