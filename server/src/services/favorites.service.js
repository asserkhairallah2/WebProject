import { query } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import { parsePagination } from '../utils/pagination.js';
import { mapBookListItem, BOOK_SELECT_SQL } from './books.service.js';

export async function listUserFavorites(userId, queryObj = {}) {
  const pag = parsePagination(queryObj, 12, 48);

  const countRes = await query(
    `SELECT COUNT(*)::int AS total
     FROM favorites f
     JOIN books b ON b.id = f.book_id
     WHERE f.user_id = $1 AND b.deleted_at IS NULL`,
    [userId]
  );

  const listRes = await query(
    `SELECT ${BOOK_SELECT_SQL}, true AS is_favorite
     FROM favorites f
     JOIN books b ON b.id = f.book_id
     JOIN categories c ON c.id = b.category_id
     WHERE f.user_id = $1 AND b.deleted_at IS NULL
     ORDER BY f.created_at DESC, b.id DESC
     LIMIT $2 OFFSET $3`,
    [userId, pag.limit, pag.offset]
  );

  return {
    data: listRes.rows.map(mapBookListItem),
    meta: pag.meta(countRes.rows[0].total),
  };
}

export async function addBookToFavorites(userId, bookId) {
  const id = Number(bookId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
  }

  const bookRes = await query('SELECT id FROM books WHERE id = $1 AND deleted_at IS NULL', [id]);
  if (!bookRes.rows.length) {
    throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
  }

  await query(
    'INSERT INTO favorites (user_id, book_id) VALUES ($1, $2) ON CONFLICT (user_id, book_id) DO NOTHING',
    [userId, id]
  );
}

export async function removeBookFromFavorites(userId, bookId) {
  const id = Number(bookId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
  }

  await query('DELETE FROM favorites WHERE user_id = $1 AND book_id = $2', [userId, id]);
}
