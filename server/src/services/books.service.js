import { query, withTransaction } from '../config/db.js';
import { safeUnlinkCover } from '../middleware/upload.js';
import { ApiError } from '../utils/ApiError.js';
import { escapeLike, normalizeSearchText } from '../utils/normalize.js';
import { parsePagination } from '../utils/pagination.js';
import { listCategories } from './categories.service.js';
import { createNotification } from './notifications.service.js';
import { getSettings } from './settings.service.js';
import { getPublicStats } from './stats.service.js';

export const BOOK_SELECT_SQL = `
  b.id, b.title, b.author, b.category_id, b.isbn, b.description,
  b.cover_url, b.publisher, b.publish_year, b.pages, b.language,
  b.shelf_location, b.total_copies, b.available_copies, b.is_featured,
  b.borrow_count, b.deleted_at, b.created_at, b.updated_at,
  c.name AS category_name, c.name_ar AS category_name_ar, c.icon AS category_icon
`;

export function mapBookListItem(row) {
  return {
    id: Number(row.id),
    title: row.title,
    author: row.author,
    category: {
      id: Number(row.category_id),
      name: row.category_name,
      nameAr: row.category_name_ar || row.category_name,
      icon: row.category_icon || 'book',
    },
    coverUrl: row.cover_url || null,
    language: row.language || 'en',
    publishYear: row.publish_year ?? null,
    availableCopies: Number(row.available_copies),
    totalCopies: Number(row.total_copies),
    isAvailable: Number(row.available_copies) > 0,
    isFeatured: Boolean(row.is_featured),
    borrowCount: Number(row.borrow_count ?? 0),
    isFavorite: Boolean(row.is_favorite ?? false),
  };
}

export function mapBookDetails(row) {
  return {
    ...mapBookListItem(row),
    isbn: row.isbn || null,
    description: row.description || null,
    publisher: row.publisher || null,
    pages: row.pages ?? null,
    shelfLocation: row.shelf_location || null,
    deletedAt: row.deleted_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const SORT_WHITELIST = {
  newest: 'b.created_at DESC, b.id DESC',
  title: 'lower(b.title) ASC, b.id ASC',
  author: 'lower(b.author) ASC, b.id ASC',
  popular: 'b.borrow_count DESC, b.id ASC',
  year: 'b.publish_year DESC NULLS LAST, b.id DESC',
  available: 'b.available_copies DESC, b.id ASC',
};

export async function listPublicBooks(queryObj = {}, currentUser = null) {
  const pag = parsePagination(queryObj, 12, 48);
  const conditions = ['b.deleted_at IS NULL'];
  const params = [];

  if (queryObj.q && String(queryObj.q).trim()) {
    const norm = normalizeSearchText(queryObj.q);
    if (norm) {
      params.push(`%${escapeLike(norm)}%`);
      conditions.push(
        `(b.search_text || ' ' || COALESCE(normalize_text(b.shelf_location), '')) ILIKE $${params.length} ESCAPE '\\'`
      );
    }
  }

  if (queryObj.category && String(queryObj.category).trim()) {
    const catId = Number(queryObj.category);
    if (Number.isInteger(catId) && catId > 0) {
      params.push(catId);
      conditions.push(`b.category_id = $${params.length}`);
    }
  }

  if (queryObj.available === 'true' || queryObj.available === '1') {
    conditions.push('b.available_copies > 0');
  }

  const sortKey = SORT_WHITELIST[queryObj.sort] ? queryObj.sort : 'newest';
  const orderBy = SORT_WHITELIST[sortKey];
  const whereSql = conditions.join(' AND ');

  const countRes = await query(`SELECT COUNT(*)::int AS total FROM books b WHERE ${whereSql}`, params);

  const memberUserId = currentUser?.role === 'user' ? currentUser.id : null;
  const favSelect = memberUserId
    ? `EXISTS (SELECT 1 FROM favorites f WHERE f.user_id = $${params.length + 3} AND f.book_id = b.id) AS is_favorite`
    : 'false AS is_favorite';

  const listParams = memberUserId
    ? [...params, pag.limit, pag.offset, memberUserId]
    : [...params, pag.limit, pag.offset];

  const listRes = await query(
    `SELECT ${BOOK_SELECT_SQL}, ${favSelect}
     FROM books b
     JOIN categories c ON c.id = b.category_id
     WHERE ${whereSql}
     ORDER BY ${orderBy}
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    listParams
  );

  return {
    data: listRes.rows.map(mapBookListItem),
    meta: pag.meta(countRes.rows[0].total),
  };
}

export async function getHomeData(currentUser = null) {
  const memberUserId = currentUser?.role === 'user' ? currentUser.id : null;
  const favSelect = memberUserId
    ? 'EXISTS (SELECT 1 FROM favorites f WHERE f.user_id = $1 AND f.book_id = b.id) AS is_favorite'
    : 'false AS is_favorite';
  const qp = memberUserId ? [memberUserId] : [];

  const [featuredRes, latestRes, popularRes, categories, stats] = await Promise.all([
    query(
      `SELECT ${BOOK_SELECT_SQL}, ${favSelect}
       FROM books b JOIN categories c ON c.id = b.category_id
       WHERE b.deleted_at IS NULL AND b.is_featured = true
       ORDER BY b.borrow_count DESC, b.id ASC
       LIMIT 8`,
      qp
    ),
    query(
      `SELECT ${BOOK_SELECT_SQL}, ${favSelect}
       FROM books b JOIN categories c ON c.id = b.category_id
       WHERE b.deleted_at IS NULL
       ORDER BY b.created_at DESC, b.id DESC
       LIMIT 8`,
      qp
    ),
    query(
      `SELECT ${BOOK_SELECT_SQL}, ${favSelect}
       FROM books b JOIN categories c ON c.id = b.category_id
       WHERE b.deleted_at IS NULL
       ORDER BY b.borrow_count DESC, b.id ASC
       LIMIT 8`,
      qp
    ),
    listCategories(),
    getPublicStats(),
  ]);

  return {
    featured: featuredRes.rows.map(mapBookListItem),
    latest: latestRes.rows.map(mapBookListItem),
    popular: popularRes.rows.map(mapBookListItem),
    categories,
    stats,
  };
}

export async function getBookDetails(bookId, currentUser = null) {
  const id = Number(bookId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
  }

  const { rows } = await query(
    `SELECT ${BOOK_SELECT_SQL}
     FROM books b
     JOIN categories c ON c.id = b.category_id
     WHERE b.id = $1 AND b.deleted_at IS NULL`,
    [id]
  );

  if (!rows.length) {
    throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
  }

  const book = mapBookDetails(rows[0]);

  // Related books in same category
  const relatedRes = await query(
    `SELECT ${BOOK_SELECT_SQL}
     FROM books b JOIN categories c ON c.id = b.category_id
     WHERE b.deleted_at IS NULL AND b.category_id = $1 AND b.id <> $2
     ORDER BY b.borrow_count DESC, b.id ASC
     LIMIT 4`,
    [book.category.id, book.id]
  );
  book.relatedBooks = relatedRes.rows.map(mapBookListItem);

  if (!currentUser) {
    book.isFavorite = false;
    book.activeRequest = null;
    book.canBorrow = false;
    book.reason = 'NOT_LOGGED_IN';
    return book;
  }

  if (currentUser.role !== 'user') {
    book.isFavorite = false;
    book.activeRequest = null;
    book.canBorrow = false;
    book.reason = 'STAFF_ACCOUNT';
    return book;
  }

  const [favRes, activeReqRes, userStateRes, settings] = await Promise.all([
    query('SELECT 1 FROM favorites WHERE user_id = $1 AND book_id = $2', [currentUser.id, book.id]),
    query(
      `SELECT id, status, duration_days, requested_at, approved_at, pickup_deadline, picked_up_at, due_date, return_requested_at
       FROM borrowings
       WHERE user_id = $1 AND book_id = $2
         AND status IN ('pending','approved','borrowed','overdue','return_requested')
       LIMIT 1`,
      [currentUser.id, book.id]
    ),
    query(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('pending','approved','borrowed','overdue','return_requested'))::int AS active_count,
         BOOL_OR(status IN ('borrowed','overdue','return_requested') AND due_date < now()) AS has_overdue
       FROM borrowings
       WHERE user_id = $1`,
      [currentUser.id]
    ),
    getSettings(),
  ]);

  book.isFavorite = favRes.rows.length > 0;
  const activeRow = activeReqRes.rows[0] || null;
  book.activeRequest = activeRow
    ? {
        id: Number(activeRow.id),
        status: activeRow.status,
        durationDays: Number(activeRow.duration_days),
        requestedAt: activeRow.requested_at,
        approvedAt: activeRow.approved_at,
        pickupDeadline: activeRow.pickup_deadline,
        pickedUpAt: activeRow.picked_up_at,
        dueDate: activeRow.due_date,
        returnRequestedAt: activeRow.return_requested_at,
        isOverdue: Boolean(activeRow.due_date && new Date(activeRow.due_date) < new Date()),
      }
    : null;

  const { active_count: activeCount, has_overdue: hasOverdue } = userStateRes.rows[0];
  let canBorrow = true;
  let reason = null;

  if (book.activeRequest) {
    canBorrow = false;
    reason = 'DUPLICATE_REQUEST';
  } else if (book.availableCopies < 1) {
    canBorrow = false;
    reason = 'BOOK_UNAVAILABLE';
  } else if (hasOverdue) {
    canBorrow = false;
    reason = 'HAS_OVERDUE';
  } else if (activeCount >= settings.maxActiveBorrowings) {
    canBorrow = false;
    reason = 'BORROW_LIMIT_REACHED';
  }

  book.canBorrow = canBorrow;
  book.reason = reason;
  book.maxActiveBorrowings = settings.maxActiveBorrowings;
  book.borrowDurationOptions = settings.borrowDurationOptions;
  book.pickupDeadlineDays = settings.pickupDeadlineDays;
  return book;
}

export async function listAdminBooks(queryObj = {}) {
  const pag = parsePagination(queryObj, 20, 100);
  const includeDeleted = queryObj.includeDeleted === 'true' || queryObj.includeDeleted === '1';
  const conditions = [];
  const params = [];

  if (!includeDeleted) {
    conditions.push('b.deleted_at IS NULL');
  }

  if (queryObj.q && String(queryObj.q).trim()) {
    const norm = normalizeSearchText(queryObj.q);
    if (norm) {
      params.push(`%${escapeLike(norm)}%`);
      conditions.push(
        `(b.search_text || ' ' || COALESCE(normalize_text(b.shelf_location), '')) ILIKE $${params.length} ESCAPE '\\'`
      );
    }
  }

  if (queryObj.category && String(queryObj.category).trim()) {
    const catId = Number(queryObj.category);
    if (Number.isInteger(catId) && catId > 0) {
      params.push(catId);
      conditions.push(`b.category_id = $${params.length}`);
    }
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRes = await query(`SELECT COUNT(*)::int AS total FROM books b ${whereSql}`, params);
  const listRes = await query(
    `SELECT ${BOOK_SELECT_SQL}
     FROM books b
     JOIN categories c ON c.id = b.category_id
     ${whereSql}
     ORDER BY b.deleted_at IS NOT NULL ASC, b.id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pag.limit, pag.offset]
  );

  return {
    data: listRes.rows.map(mapBookDetails),
    meta: pag.meta(countRes.rows[0].total),
  };
}

export async function getAdminBookById(bookId) {
  const id = Number(bookId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
  }
  const { rows } = await query(
    `SELECT ${BOOK_SELECT_SQL}
     FROM books b JOIN categories c ON c.id = b.category_id
     WHERE b.id = $1`,
    [id]
  );
  if (!rows.length) {
    throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
  }
  return mapBookDetails(rows[0]);
}

export async function createBook(payload) {
  const catRes = await query('SELECT id FROM categories WHERE id = $1', [payload.categoryId]);
  if (!catRes.rows.length) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid category', [
      { field: 'categoryId', code: 'INVALID_CATEGORY' },
    ]);
  }

  if (payload.isbn) {
    const isbnRes = await query(
      'SELECT id FROM books WHERE isbn = $1 AND deleted_at IS NULL',
      [payload.isbn]
    );
    if (isbnRes.rows.length) {
      throw new ApiError(409, 'ISBN_TAKEN', 'Another book already uses this ISBN');
    }
  }

  const { rows } = await query(
    `INSERT INTO books (
       title, author, category_id, isbn, description, publisher,
       publish_year, pages, language, shelf_location,
       total_copies, available_copies, is_featured
     )
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12)
     RETURNING id`,
    [
      payload.title,
      payload.author,
      payload.categoryId,
      payload.isbn,
      payload.description,
      payload.publisher,
      payload.publishYear,
      payload.pages,
      payload.language,
      payload.shelfLocation,
      payload.totalCopies,
      payload.isFeatured,
    ]
  );

  return getAdminBookById(rows[0].id);
}

export async function updateBook(bookId, payload) {
  const id = Number(bookId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
  }

  const updatedId = await withTransaction(async (client) => {
    const existingRes = await client.query(
      'SELECT id, total_copies, available_copies, deleted_at FROM books WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (!existingRes.rows.length) {
      throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
    }

    const catRes = await client.query('SELECT id FROM categories WHERE id = $1', [
      payload.categoryId,
    ]);
    if (!catRes.rows.length) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid category', [
        { field: 'categoryId', code: 'INVALID_CATEGORY' },
      ]);
    }

    if (payload.isbn) {
      const isbnRes = await client.query(
        'SELECT id FROM books WHERE isbn = $1 AND id <> $2 AND deleted_at IS NULL',
        [payload.isbn, id]
      );
      if (isbnRes.rows.length) {
        throw new ApiError(409, 'ISBN_TAKEN', 'Another book already uses this ISBN');
      }
    }

    const old = existingRes.rows[0];
    const copiesOut = Number(old.total_copies) - Number(old.available_copies);
    if (payload.totalCopies < copiesOut) {
      throw new ApiError(
        409,
        'COPIES_BELOW_BORROWED',
        `Total copies cannot be less than copies currently borrowed (${copiesOut})`,
        [{ field: 'totalCopies', out: copiesOut }]
      );
    }

    const newAvailable = payload.totalCopies - copiesOut;

    await client.query(
      `UPDATE books
       SET title = $1,
           author = $2,
           category_id = $3,
           isbn = $4,
           description = $5,
           publisher = $6,
           publish_year = $7,
           pages = $8,
           language = $9,
           shelf_location = $10,
           total_copies = $11,
           available_copies = $12,
           is_featured = $13
       WHERE id = $14`,
      [
        payload.title,
        payload.author,
        payload.categoryId,
        payload.isbn,
        payload.description,
        payload.publisher,
        payload.publishYear,
        payload.pages,
        payload.language,
        payload.shelfLocation,
        payload.totalCopies,
        newAvailable,
        payload.isFeatured,
        id,
      ]
    );
    return id;
  });

  return getAdminBookById(updatedId);
}

export async function softDeleteBook(adminId, bookId) {
  const id = Number(bookId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
  }

  await withTransaction(async (client) => {
    const bookRes = await client.query(
      'SELECT id, title, total_copies, available_copies, deleted_at FROM books WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (!bookRes.rows.length || bookRes.rows[0].deleted_at) {
      throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
    }

    const book = bookRes.rows[0];

    // Check active copies out or approved
    const outRes = await client.query(
      `SELECT COUNT(*)::int AS c
       FROM borrowings
       WHERE book_id = $1 AND status IN ('approved','borrowed','overdue','return_requested')`,
      [id]
    );

    if (outRes.rows[0].c > 0 || Number(book.total_copies) > Number(book.available_copies)) {
      throw new ApiError(
        409,
        'BOOK_HAS_ACTIVE_BORROWINGS',
        'This book cannot be deleted while copies are borrowed or awaiting pickup'
      );
    }

    // Cancel any pending requests on this book and notify users
    const cancelledRes = await client.query(
      `UPDATE borrowings
       SET status = 'cancelled',
           cancel_reason = 'book_deleted',
           closed_at = now(),
           handled_by = $2
       WHERE book_id = $1 AND status = 'pending'
       RETURNING id, user_id`,
      [id, adminId]
    );

    for (const row of cancelledRes.rows) {
      await createNotification(client, Number(row.user_id), 'request_cancelled', {
        borrowingId: Number(row.id),
        bookId: id,
        bookTitle: book.title,
      });
    }

    await client.query('UPDATE books SET deleted_at = now() WHERE id = $1', [id]);
  });
}

export async function updateBookCover(bookId, newCoverUrl) {
  const id = Number(bookId);
  if (!Number.isInteger(id) || id <= 0) {
    safeUnlinkCover(newCoverUrl);
    throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
  }

  const existing = await query('SELECT id, cover_url FROM books WHERE id = $1', [id]);
  if (!existing.rows.length) {
    safeUnlinkCover(newCoverUrl);
    throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
  }

  const oldCover = existing.rows[0].cover_url;
  try {
    await query('UPDATE books SET cover_url = $1 WHERE id = $2', [newCoverUrl, id]);
  } catch (err) {
    safeUnlinkCover(newCoverUrl);
    throw err;
  }

  if (oldCover && oldCover !== newCoverUrl) {
    safeUnlinkCover(oldCover);
  }
  return { coverUrl: newCoverUrl };
}

export async function deleteBookCover(bookId) {
  const id = Number(bookId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
  }

  const existing = await query('SELECT id, cover_url FROM books WHERE id = $1', [id]);
  if (!existing.rows.length) {
    throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
  }

  const oldCover = existing.rows[0].cover_url;
  await query('UPDATE books SET cover_url = NULL WHERE id = $1', [id]);
  if (oldCover) safeUnlinkCover(oldCover);
}
