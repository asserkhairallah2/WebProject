import { query } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import { comparePassword, hashPassword } from '../utils/password.js';

function mapAuthUser(row) {
  return {
    id: Number(row.id),
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
  };
}

export async function registerUser({ fullName, email, password }) {
  const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rows.length) {
    throw new ApiError(409, 'EMAIL_TAKEN', 'This email is already registered');
  }

  const passwordHash = await hashPassword(password);
  const { rows } = await query(
    `INSERT INTO users (full_name, email, password_hash, role, is_active)
     VALUES ($1, $2, $3, 'user', true)
     RETURNING id, full_name, email, role, created_at`,
    [fullName, email, passwordHash]
  );

  return mapAuthUser(rows[0]);
}

export async function loginUser({ email, password }) {
  const { rows } = await query(
    'SELECT id, full_name, email, password_hash, role, is_active, created_at FROM users WHERE email = $1',
    [email]
  );

  if (!rows.length) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
  }

  const user = rows[0];
  const valid = await comparePassword(password, user.password_hash);
  if (!valid) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
  }

  if (!user.is_active) {
    throw new ApiError(401, 'ACCOUNT_DISABLED', 'This account has been disabled');
  }

  return mapAuthUser(user);
}
