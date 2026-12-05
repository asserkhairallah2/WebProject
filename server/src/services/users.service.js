import { query, withTransaction } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import { escapeLike, normalizeSearchText } from '../utils/normalize.js';
import { parsePagination } from '../utils/pagination.js';
import { comparePassword, hashPassword } from '../utils/password.js';
import { mapBorrowing } from './borrowings.service.js';
import { createNotification } from './notifications.service.js';

export async function getUserProfile(userId) {
  const [userRes, summaryRes] = await Promise.all([
    query('SELECT id, full_name, email, role, created_at FROM users WHERE id = $1', [userId]),
    query(
      `SELECT
         (SELECT COUNT(*)::int FROM borrowings
          WHERE user_id = $1 AND status IN ('pending','approved','borrowed','overdue','return_requested')) AS active_count,
         (SELECT COUNT(*)::int FROM borrowings
          WHERE user_id = $1 AND status IN ('borrowed','overdue','return_requested','returned')) AS total_borrowed,
         (SELECT COUNT(*)::int FROM favorites f
          JOIN books b ON b.id = f.book_id
          WHERE f.user_id = $1 AND b.deleted_at IS NULL) AS favorites_count`,
      [userId]
    ),
  ]);

  if (!userRes.rows.length) {
    throw new ApiError(404, 'NOT_FOUND', 'User not found');
  }

  const u = userRes.rows[0];
  const s = summaryRes.rows[0];

  return {
    user: {
      id: Number(u.id),
      fullName: u.full_name,
      email: u.email,
      role: u.role,
      createdAt: u.created_at,
    },
    summary: {
      activeCount: s.active_count,
      totalBorrowed: s.total_borrowed,
      favoritesCount: s.favorites_count,
    },
  };
}

export async function updateUserProfile(userId, { fullName, email }) {
  const dup = await query('SELECT id FROM users WHERE email = $1 AND id <> $2', [email, userId]);
  if (dup.rows.length) {
    throw new ApiError(409, 'EMAIL_TAKEN', 'This email is already registered');
  }

  const { rows } = await query(
    `UPDATE users
     SET full_name = $1, email = $2
     WHERE id = $3
     RETURNING id, full_name, email, role, created_at`,
    [fullName, email, userId]
  );

  return {
    id: Number(rows[0].id),
    fullName: rows[0].full_name,
    email: rows[0].email,
    role: rows[0].role,
    createdAt: rows[0].created_at,
  };
}

export async function changeUserPassword(userId, { currentPassword, newPassword }) {
  const { rows } = await query('SELECT id, password_hash FROM users WHERE id = $1', [userId]);
  if (!rows.length) {
    throw new ApiError(404, 'NOT_FOUND', 'User not found');
  }

  const matches = await comparePassword(currentPassword, rows[0].password_hash);
  if (!matches) {
    throw new ApiError(409, 'WRONG_CURRENT_PASSWORD', 'Current password is incorrect');
  }

  const sameAsOld = await comparePassword(newPassword, rows[0].password_hash);
  if (sameAsOld) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'New password must differ from current password', [
      { field: 'newPassword', code: 'PASSWORD_SAME_AS_OLD' },
    ]);
  }

  const newHash = await hashPassword(newPassword);
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, userId]);
}

export async function listMembersForAdmin(queryObj = {}) {
  const pag = parsePagination(queryObj, 20, 100);
  const conditions = ["u.role = 'user'"];
  const params = [];

  if (queryObj.status === 'active') {
    conditions.push('u.is_active = true');
  } else if (queryObj.status === 'disabled') {
    conditions.push('u.is_active = false');
  }

  if (queryObj.q && String(queryObj.q).trim()) {
    const norm = normalizeSearchText(queryObj.q);
    if (norm) {
      params.push(`%${escapeLike(norm)}%`);
      conditions.push(`normalize_text(u.full_name || ' ' || u.email) ILIKE $${params.length} ESCAPE '\\'`);
    }
  }

  const whereSql = conditions.join(' AND ');
  const countRes = await query(`SELECT COUNT(*)::int AS total FROM users u WHERE ${whereSql}`, params);

  const listRes = await query(
    `SELECT
       u.id, u.full_name, u.email, u.is_active, u.created_at,
       COUNT(br.id) FILTER (WHERE br.status IN ('pending','approved','borrowed','overdue','return_requested'))::int AS active_borrowings,
       COUNT(br.id) FILTER (WHERE br.status IN ('borrowed','overdue','return_requested','returned'))::int AS total_borrowed,
       COUNT(br.id) FILTER (WHERE br.status IN ('borrowed','overdue','return_requested') AND br.due_date < now())::int AS overdue_count,
       BOOL_OR(br.status IN ('borrowed','overdue','return_requested') AND br.due_date < now()) AS has_overdue
     FROM users u
     LEFT JOIN borrowings br ON br.user_id = u.id
     WHERE ${whereSql}
     GROUP BY u.id
     ORDER BY u.created_at DESC, u.id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pag.limit, pag.offset]
  );

  return {
    data: listRes.rows.map((r) => ({
      id: Number(r.id),
      fullName: r.full_name,
      email: r.email,
      isActive: r.is_active,
      createdAt: r.created_at,
      activeBorrowings: r.active_borrowings,
      totalBorrowed: r.total_borrowed,
      overdueCount: r.overdue_count,
      hasOverdue: Boolean(r.has_overdue),
    })),
    meta: pag.meta(countRes.rows[0].total),
  };
}

export async function getMemberDetailsForAdmin(memberId) {
  const id = Number(memberId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Member not found');
  }

  const { rows } = await query(
    `SELECT
       u.id, u.full_name, u.email, u.role, u.is_active, u.created_at,
       COUNT(br.id) FILTER (WHERE br.status IN ('pending','approved','borrowed','overdue','return_requested'))::int AS active_borrowings,
       COUNT(br.id) FILTER (WHERE br.status IN ('borrowed','overdue','return_requested','returned'))::int AS total_borrowed
     FROM users u
     LEFT JOIN borrowings br ON br.user_id = u.id
     WHERE u.id = $1 AND u.role = 'user'
     GROUP BY u.id`,
    [id]
  );

  if (!rows.length) {
    throw new ApiError(404, 'NOT_FOUND', 'Member not found');
  }

  const r = rows[0];
  return {
    id: Number(r.id),
    fullName: r.full_name,
    email: r.email,
    isActive: r.is_active,
    createdAt: r.created_at,
    activeBorrowings: r.active_borrowings,
    totalBorrowed: r.total_borrowed,
  };
}

export async function getMemberBorrowingsForAdmin(memberId, queryObj = {}) {
  const id = Number(memberId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Member not found');
  }

  const exists = await query("SELECT id FROM users WHERE id = $1 AND role = 'user'", [id]);
  if (!exists.rows.length) {
    throw new ApiError(404, 'NOT_FOUND', 'Member not found');
  }

  const pag = parsePagination(queryObj, 20, 100);
  const countRes = await query('SELECT COUNT(*)::int AS total FROM borrowings WHERE user_id = $1', [
    id,
  ]);

  const listRes = await query(
    `SELECT
       br.id, br.user_id, br.book_id, br.status, br.duration_days,
       br.requested_at, br.approved_at, br.pickup_deadline, br.picked_up_at,
       br.due_date, br.return_requested_at, br.returned_at, br.closed_at,
       br.handled_by, br.admin_note, br.cancel_reason,
       b.title AS book_title, b.author AS book_author, b.cover_url AS book_cover_url,
       b.deleted_at AS book_deleted_at, b.category_id AS book_category_id,
       hu.full_name AS handled_by_name
     FROM borrowings br
     JOIN books b ON b.id = br.book_id
     LEFT JOIN users hu ON hu.id = br.handled_by
     WHERE br.user_id = $1
     ORDER BY br.requested_at DESC, br.id DESC
     LIMIT $2 OFFSET $3`,
    [id, pag.limit, pag.offset]
  );

  return {
    data: listRes.rows.map(mapBorrowing),
    meta: pag.meta(countRes.rows[0].total),
  };
}

export async function setMemberStatus(adminId, memberId, isActive) {
  const id = Number(memberId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Member not found');
  }
  if (id === adminId) {
    throw new ApiError(409, 'CANNOT_MODIFY_SELF', 'You cannot change your own account status');
  }

  return withTransaction(async (client) => {
    const userRes = await client.query(
      'SELECT id, full_name, email, role, is_active, created_at FROM users WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (!userRes.rows.length || userRes.rows[0].role !== 'user') {
      throw new ApiError(404, 'NOT_FOUND', 'Member not found');
    }

    await client.query('UPDATE users SET is_active = $1 WHERE id = $2', [isActive, id]);

    let cancelledPendingCount = 0;
    if (!isActive) {
      const cancelledRes = await client.query(
        `UPDATE borrowings br
         SET status = 'cancelled',
             cancel_reason = 'account_disabled',
             closed_at = now(),
             handled_by = $2
         FROM books b
         WHERE br.book_id = b.id
           AND br.user_id = $1
           AND br.status = 'pending'
         RETURNING br.id, br.book_id, b.title AS book_title`,
        [id, adminId]
      );
      cancelledPendingCount = cancelledRes.rows.length;

      for (const row of cancelledRes.rows) {
        await createNotification(client, id, 'request_cancelled', {
          borrowingId: Number(row.id),
          bookId: Number(row.book_id),
          bookTitle: row.book_title,
        });
      }
    }

    const u = userRes.rows[0];
    return {
      id: Number(u.id),
      fullName: u.full_name,
      email: u.email,
      isActive,
      cancelledPendingCount,
    };
  });
}

export async function listStaffAdmins() {
  const { rows } = await query(
    `SELECT u.id, u.full_name, u.email, u.role, u.is_active, u.created_at,
            cu.full_name AS created_by_name
     FROM users u
     LEFT JOIN users cu ON cu.id = u.created_by
     WHERE u.role IN ('admin', 'super_admin')
     ORDER BY CASE WHEN u.role = 'super_admin' THEN 0 ELSE 1 END, u.created_at ASC`
  );

  return rows.map((r) => ({
    id: Number(r.id),
    fullName: r.full_name,
    email: r.email,
    role: r.role,
    isActive: r.is_active,
    createdByName: r.created_by_name || null,
    createdAt: r.created_at,
  }));
}

export async function createStaffAdmin(superAdminId, { fullName, email, password }) {
  const dup = await query('SELECT id FROM users WHERE email = $1', [email]);
  if (dup.rows.length) {
    throw new ApiError(409, 'EMAIL_TAKEN', 'This email is already registered');
  }

  const passwordHash = await hashPassword(password);
  const { rows } = await query(
    `INSERT INTO users (full_name, email, password_hash, role, is_active, created_by)
     VALUES ($1, $2, $3, 'admin', true, $4)
     RETURNING id, full_name, email, role, is_active, created_at`,
    [fullName, email, passwordHash, superAdminId]
  );

  const r = rows[0];
  return {
    id: Number(r.id),
    fullName: r.full_name,
    email: r.email,
    role: r.role,
    isActive: r.is_active,
    createdAt: r.created_at,
  };
}

export async function setStaffAdminStatus(superAdminId, targetAdminId, isActive) {
  const id = Number(targetAdminId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Admin not found');
  }

  if (id === superAdminId) {
    throw new ApiError(409, 'CANNOT_MODIFY_SELF', 'You cannot change your own account status');
  }

  const existing = await query('SELECT id, role FROM users WHERE id = $1', [id]);
  if (!existing.rows.length || !['admin', 'super_admin'].includes(existing.rows[0].role)) {
    throw new ApiError(404, 'NOT_FOUND', 'Admin not found');
  }
  if (existing.rows[0].role === 'super_admin') {
    throw new ApiError(403, 'FORBIDDEN', 'Super Admin status cannot be modified');
  }

  const { rows } = await query(
    `UPDATE users SET is_active = $1 WHERE id = $2
     RETURNING id, full_name, email, role, is_active, created_at`,
    [isActive, id]
  );

  const r = rows[0];
  return {
    id: Number(r.id),
    fullName: r.full_name,
    email: r.email,
    role: r.role,
    isActive: r.is_active,
    createdAt: r.created_at,
  };
}
