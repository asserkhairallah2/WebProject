import { query } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import { parsePagination } from '../utils/pagination.js';

function mapNotification(row) {
  return {
    id: Number(row.id),
    type: row.type,
    data: row.data || {},
    isRead: row.is_read,
    createdAt: row.created_at,
  };
}

export async function createNotification(dbClient, userId, type, data = {}) {
  const { rows } = await dbClient.query(
    `INSERT INTO notifications (user_id, type, data)
     VALUES ($1, $2, $3::jsonb)
     RETURNING id, type, data, is_read, created_at`,
    [userId, type, JSON.stringify(data)]
  );
  return mapNotification(rows[0]);
}

export async function listUserNotifications(userId, queryObj = {}) {
  const pag = parsePagination(queryObj, 20, 50);
  const unreadOnly =
    queryObj.unreadOnly === 'true' ||
    queryObj.unreadOnly === '1' ||
    queryObj.unread === 'true' ||
    queryObj.unread === '1';

  const where = unreadOnly ? 'user_id = $1 AND is_read = false' : 'user_id = $1';

  const countRes = await query(`SELECT COUNT(*)::int AS total FROM notifications WHERE ${where}`, [
    userId,
  ]);
  const listRes = await query(
    `SELECT id, type, data, is_read, created_at
     FROM notifications
     WHERE ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT $2 OFFSET $3`,
    [userId, pag.limit, pag.offset]
  );

  return {
    data: listRes.rows.map(mapNotification),
    meta: pag.meta(countRes.rows[0].total),
  };
}

export async function getUnreadNotificationCount(userId) {
  const { rows } = await query(
    'SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND is_read = false',
    [userId]
  );
  return { count: rows[0].count };
}

export async function markNotificationRead(userId, notificationId) {
  const id = Number(notificationId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Notification not found');
  }
  const { rowCount } = await query(
    'UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2',
    [id, userId]
  );
  if (!rowCount) {
    throw new ApiError(404, 'NOT_FOUND', 'Notification not found');
  }
}

export async function markAllNotificationsRead(userId) {
  await query(
    'UPDATE notifications SET is_read = true WHERE user_id = $1 AND is_read = false',
    [userId]
  );
}
