import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

function parseDurationMs(spec) {
  const m = /^(\d+)([smhd])$/.exec(String(spec).trim());
  if (!m) return 7 * 86_400_000;
  const n = Number(m[1]);
  const unit = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2]];
  return n * unit;
}

export function signAuthToken(user) {
  return jwt.sign({ sub: String(user.id), role: user.role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

export function verifyAuthToken(token) {
  return jwt.verify(token, env.JWT_SECRET);
}

export function getCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: env.NODE_ENV === 'production',
    maxAge: parseDurationMs(env.JWT_EXPIRES_IN),
    path: '/',
  };
}
