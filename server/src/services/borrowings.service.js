import { query, withTransaction } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import { escapeLike, normalizeSearchText } from '../utils/normalize.js';
import { parsePagination } from '../utils/pagination.js';
import { createNotification } from './notifications.service.js';
import { getSettings } from './settings.service.js';

const BORROWING_SELECT_SQL = `
  br.id, br.user_id, br.book_id, br.status, br.duration_days,
  br.requested_at, br.approved_at, br.pickup_deadline, br.picked_up_at,
  br.due_date, br.reminder_sent_at, br.return_requested_at, br.returned_at,
  br.closed_at, br.handled_by, br.admin_note, br.cancel_reason,
  b.title AS book_title, b.author AS book_author, b.cover_url AS book_cover_url,
  b.deleted_at AS book_deleted_at, b.category_id AS book_category_id,
  u.full_name AS user_name, u.email AS user_email,
  hu.full_name AS handled_by_name
`;

export function mapBorrowing(row) {
  const dueDate = row.due_date ? new Date(row.due_date) : null;
  const isOverdue = Boolean(
    dueDate &&
      dueDate < new Date() &&
      ['borrowed', 'overdue', 'return_requested'].includes(row.status)
  );

  return {
    id: Number(row.id),
    status: row.status,
    durationDays: Number(row.duration_days),
    book: {
      id: Number(row.book_id),
      title: row.book_title,
      author: row.book_author,
      coverUrl: row.book_cover_url || null,
      isDeleted: Boolean(row.book_deleted_at),
      categoryId: Number(row.book_category_id || 1),
    },
    user: row.user_name
      ? {
          id: Number(row.user_id),
          fullName: row.user_name,
          email: row.user_email,
        }
      : undefined,
    handledBy: row.handled_by
      ? {
          id: Number(row.handled_by),
          fullName: row.handled_by_name || null,
        }
      : null,
    requestedAt: row.requested_at,
    approvedAt: row.approved_at || null,
    pickupDeadline: row.pickup_deadline || null,
    pickedUpAt: row.picked_up_at || null,
    dueDate: row.due_date || null,
    returnRequestedAt: row.return_requested_at || null,
    returnedAt: row.returned_at || null,
    closedAt: row.closed_at || null,
    adminNote: row.admin_note || null,
    cancelReason: row.cancel_reason || null,
    isOverdue,
  };
}

async function fetchBorrowingById(db, id) {
  const { rows } = await db.query(
    `SELECT ${BORROWING_SELECT_SQL}
     FROM borrowings br
     JOIN books b ON b.id = br.book_id
     JOIN users u ON u.id = br.user_id
     LEFT JOIN users hu ON hu.id = br.handled_by
     WHERE br.id = $1`,
    [id]
  );
  return rows.length ? mapBorrowing(rows[0]) : null;
}

export async function getBorrowingOptions(userId) {
  const [settings, stateRes] = await Promise.all([
    getSettings(),
    query(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('pending','approved','borrowed','overdue','return_requested'))::int AS active_count,
         BOOL_OR(status IN ('borrowed','overdue','return_requested') AND due_date < now()) AS has_overdue
       FROM borrowings
       WHERE user_id = $1`,
      [userId]
    ),
  ]);

  return {
    durationOptions: settings.borrowDurationOptions,
    maxActive: settings.maxActiveBorrowings,
    pickupDeadlineDays: settings.pickupDeadlineDays,
    activeCount: stateRes.rows[0].active_count,
    hasOverdue: Boolean(stateRes.rows[0].has_overdue),
  };
}

export async function createBorrowRequest(userId, { bookId, durationDays }) {
  const newId = await withTransaction(async (client) => {
    // 1. Lock user row to serialize concurrent borrow requests for this user
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);

    // 2. Check book exists and is not deleted
    const bookRes = await client.query(
      'SELECT id, available_copies, deleted_at FROM books WHERE id = $1',
      [bookId]
    );
    if (!bookRes.rows.length || bookRes.rows[0].deleted_at) {
      throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found');
    }

    const book = bookRes.rows[0];
    if (Number(book.available_copies) < 1) {
      throw new ApiError(409, 'BOOK_UNAVAILABLE', 'All copies are currently borrowed');
    }

    // 3. Check settings
    const settings = await getSettings(client);
    if (!settings.borrowDurationOptions.includes(Number(durationDays))) {
      throw new ApiError(409, 'INVALID_DURATION', 'Please choose a valid borrowing period');
    }

    // 4. Check overdue, active count, and duplicate active request
    const stateRes = await client.query(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('pending','approved','borrowed','overdue','return_requested'))::int AS active_count,
         BOOL_OR(status IN ('borrowed','overdue','return_requested') AND due_date < now()) AS has_overdue,
         BOOL_OR(book_id = $2 AND status IN ('pending','approved','borrowed','overdue','return_requested')) AS has_duplicate
       FROM borrowings
       WHERE user_id = $1`,
      [userId, bookId]
    );

    const state = stateRes.rows[0];
    if (state.has_duplicate) {
      throw new ApiError(
        409,
        'DUPLICATE_REQUEST',
        'You already have an active request for this book'
      );
    }
    if (state.has_overdue) {
      throw new ApiError(
        409,
        'HAS_OVERDUE',
        'You have an overdue book. Please return it before borrowing again'
      );
    }
    if (state.active_count >= settings.maxActiveBorrowings) {
      throw new ApiError(
        409,
        'BORROW_LIMIT_REACHED',
        `You have reached the limit of ${settings.maxActiveBorrowings} active books`,
        [{ max: settings.maxActiveBorrowings }]
      );
    }

    const ins = await client.query(
      `INSERT INTO borrowings (user_id, book_id, status, duration_days)
       VALUES ($1, $2, 'pending', $3)
       RETURNING id`,
      [userId, bookId, durationDays]
    );

    return Number(ins.rows[0].id);
  });

  return fetchBorrowingById( { query }, newId );
}

export async function listMyBorrowings(userId, queryObj = {}) {
  const pag = parsePagination(queryObj, 12, 50);
  const group = ['requests', 'current', 'history'].includes(queryObj.group)
    ? queryObj.group
    : null;

  let groupFilter = '';
  if (group === 'requests') {
    groupFilter = "AND br.status IN ('pending', 'approved')";
  } else if (group === 'current') {
    groupFilter = "AND br.status IN ('borrowed', 'overdue', 'return_requested')";
  } else if (group === 'history') {
    groupFilter = "AND br.status IN ('returned', 'rejected', 'cancelled', 'expired')";
  }

  const [countsRes, totalRes, listRes, settings] = await Promise.all([
    query(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('pending','approved'))::int AS requests_count,
         COUNT(*) FILTER (WHERE status IN ('borrowed','overdue','return_requested'))::int AS current_count,
         COUNT(*) FILTER (WHERE status IN ('returned','rejected','cancelled','expired'))::int AS history_count,
         COUNT(*) FILTER (WHERE status IN ('pending','approved','borrowed','overdue','return_requested'))::int AS active_count,
         BOOL_OR(status IN ('borrowed','overdue','return_requested') AND due_date < now()) AS has_overdue
       FROM borrowings
       WHERE user_id = $1`,
      [userId]
    ),
    query(`SELECT COUNT(*)::int AS total FROM borrowings br WHERE br.user_id = $1 ${groupFilter}`, [
      userId,
    ]),
    query(
      `SELECT ${BORROWING_SELECT_SQL}
       FROM borrowings br
       JOIN books b ON b.id = br.book_id
       JOIN users u ON u.id = br.user_id
       LEFT JOIN users hu ON hu.id = br.handled_by
       WHERE br.user_id = $1 ${groupFilter}
       ORDER BY br.requested_at DESC, br.id DESC
       LIMIT $2 OFFSET $3`,
      [userId, pag.limit, pag.offset]
    ),
    getSettings(),
  ]);

  const c = countsRes.rows[0];
  return {
    data: listRes.rows.map(mapBorrowing),
    meta: pag.meta(totalRes.rows[0].total, {
      counts: {
        requests: c.requests_count,
        current: c.current_count,
        history: c.history_count,
      },
      activeCount: c.active_count,
      maxActive: settings.maxActiveBorrowings,
      hasOverdue: Boolean(c.has_overdue),
    }),
  };
}

export async function cancelMyBorrowing(userId, borrowingId) {
  const id = Number(borrowingId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
  }

  await withTransaction(async (client) => {
    const res = await client.query(
      'SELECT id, user_id, book_id, status FROM borrowings WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (!res.rows.length || Number(res.rows[0].user_id) !== userId) {
      throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
    }
    const prevStatus = res.rows[0].status;
    if (!['pending', 'approved'].includes(prevStatus)) {
      throw new ApiError(
        409,
        'INVALID_STATUS_TRANSITION',
        'Only pending or awaiting-pickup requests can be cancelled'
      );
    }

    await client.query(
      `UPDATE borrowings
       SET status = 'cancelled',
           cancel_reason = 'user_cancelled',
           closed_at = now()
       WHERE id = $1`,
      [id]
    );

    if (prevStatus === 'approved') {
      await client.query(
        'UPDATE books SET available_copies = LEAST(total_copies, available_copies + 1) WHERE id = $1',
        [res.rows[0].book_id]
      );
    }
  });

  return fetchBorrowingById({ query }, id);
}

export async function requestReturnMyBorrowing(userId, borrowingId) {
  const id = Number(borrowingId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
  }

  await withTransaction(async (client) => {
    const res = await client.query(
      'SELECT id, user_id, status FROM borrowings WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (!res.rows.length || Number(res.rows[0].user_id) !== userId) {
      throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
    }
    if (!['borrowed', 'overdue'].includes(res.rows[0].status)) {
      throw new ApiError(
        409,
        'INVALID_STATUS_TRANSITION',
        'Return can only be requested for borrowed or overdue books'
      );
    }

    await client.query(
      `UPDATE borrowings
       SET status = 'return_requested',
           return_requested_at = now()
       WHERE id = $1`,
      [id]
    );
  });

  return fetchBorrowingById({ query }, id);
}

export async function listAdminBorrowings(queryObj = {}) {
  const pag = parsePagination(queryObj, 20, 100);
  const conditions = [];
  const params = [];

  if (queryObj.status && queryObj.status !== 'all') {
    if (queryObj.status === 'history') {
      conditions.push("br.status IN ('returned','rejected','cancelled','expired')");
    } else {
      params.push(String(queryObj.status));
      conditions.push(`br.status = $${params.length}`);
    }
  }

  if (queryObj.userId) {
    const uid = Number(queryObj.userId);
    if (Number.isInteger(uid) && uid > 0) {
      params.push(uid);
      conditions.push(`br.user_id = $${params.length}`);
    }
  }

  if (queryObj.bookId) {
    const bid = Number(queryObj.bookId);
    if (Number.isInteger(bid) && bid > 0) {
      params.push(bid);
      conditions.push(`br.book_id = $${params.length}`);
    }
  }

  if (queryObj.q && String(queryObj.q).trim()) {
    const norm = normalizeSearchText(queryObj.q);
    if (norm) {
      params.push(`%${escapeLike(norm)}%`);
      conditions.push(
        `(b.search_text ILIKE $${params.length} ESCAPE '\\' OR normalize_text(u.full_name || ' ' || u.email) ILIKE $${params.length} ESCAPE '\\')`
      );
    }
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countsRes, totalRes, listRes] = await Promise.all([
    query(`
      SELECT
        COUNT(*)::int AS all_count,
        COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
        COUNT(*) FILTER (WHERE status = 'approved')::int AS approved,
        COUNT(*) FILTER (WHERE status = 'borrowed')::int AS borrowed,
        COUNT(*) FILTER (WHERE status = 'overdue')::int AS overdue,
        COUNT(*) FILTER (WHERE status = 'return_requested')::int AS return_requested,
        COUNT(*) FILTER (WHERE status IN ('returned','rejected','cancelled','expired'))::int AS history
      FROM borrowings
    `),
    query(
      `SELECT COUNT(*)::int AS total
       FROM borrowings br
       JOIN books b ON b.id = br.book_id
       JOIN users u ON u.id = br.user_id
       ${whereSql}`,
      params
    ),
    query(
      `SELECT ${BORROWING_SELECT_SQL}
       FROM borrowings br
       JOIN books b ON b.id = br.book_id
       JOIN users u ON u.id = br.user_id
       LEFT JOIN users hu ON hu.id = br.handled_by
       ${whereSql}
       ORDER BY
         CASE WHEN br.status = 'overdue' THEN 0
              WHEN br.status = 'pending' THEN 1
              WHEN br.status = 'return_requested' THEN 2
              WHEN br.status = 'approved' THEN 3
              WHEN br.status = 'borrowed' THEN 4
              ELSE 5 END ASC,
         br.requested_at DESC,
         br.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pag.limit, pag.offset]
    ),
  ]);

  const c = countsRes.rows[0];
  return {
    data: listRes.rows.map(mapBorrowing),
    meta: pag.meta(totalRes.rows[0].total, {
      counts: {
        all: c.all_count,
        pending: c.pending,
        approved: c.approved,
        borrowed: c.borrowed,
        overdue: c.overdue,
        return_requested: c.return_requested,
        history: c.history,
      },
    }),
  };
}

export async function getAdminBorrowingById(borrowingId) {
  const id = Number(borrowingId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
  }
  const item = await fetchBorrowingById({ query }, id);
  if (!item) {
    throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
  }
  return item;
}

export async function approveBorrowing(adminId, borrowingId) {
  const id = Number(borrowingId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
  }

  await withTransaction(async (client) => {
    const reqRes = await client.query(
      `SELECT br.id, br.user_id, br.book_id, br.status, b.title AS book_title
       FROM borrowings br
       JOIN books b ON b.id = br.book_id
       WHERE br.id = $1
       FOR UPDATE OF br`,
      [id]
    );

    if (!reqRes.rows.length) {
      throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
    }

    const row = reqRes.rows[0];
    if (row.status !== 'pending') {
      throw new ApiError(
        409,
        'INVALID_STATUS_TRANSITION',
        'Only pending requests can be approved'
      );
    }

    // Atomically decrement available_copies only if available_copies > 0 and not deleted
    const decRes = await client.query(
      `UPDATE books
       SET available_copies = available_copies - 1
       WHERE id = $1 AND deleted_at IS NULL AND available_copies > 0
       RETURNING id`,
      [row.book_id]
    );

    if (!decRes.rows.length) {
      throw new ApiError(409, 'BOOK_UNAVAILABLE', 'No copies available to approve this request');
    }

    const settings = await getSettings(client);
    const updRes = await client.query(
      `UPDATE borrowings
       SET status = 'approved',
           approved_at = now(),
           pickup_deadline = now() + ($2::int * interval '1 day'),
           handled_by = $3
       WHERE id = $1
       RETURNING pickup_deadline`,
      [id, settings.pickupDeadlineDays, adminId]
    );

    await createNotification(client, Number(row.user_id), 'request_approved', {
      borrowingId: id,
      bookId: Number(row.book_id),
      bookTitle: row.book_title,
      pickupDeadline: updRes.rows[0].pickup_deadline,
    });
  });

  return fetchBorrowingById({ query }, id);
}

export async function rejectBorrowing(adminId, borrowingId, note = null) {
  const id = Number(borrowingId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
  }

  await withTransaction(async (client) => {
    const reqRes = await client.query(
      `SELECT br.id, br.user_id, br.book_id, br.status, b.title AS book_title
       FROM borrowings br
       JOIN books b ON b.id = br.book_id
       WHERE br.id = $1
       FOR UPDATE OF br`,
      [id]
    );

    if (!reqRes.rows.length) {
      throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
    }

    const row = reqRes.rows[0];
    if (row.status !== 'pending') {
      throw new ApiError(
        409,
        'INVALID_STATUS_TRANSITION',
        'Only pending requests can be rejected'
      );
    }

    await client.query(
      `UPDATE borrowings
       SET status = 'rejected',
           closed_at = now(),
           handled_by = $2,
           admin_note = $3
       WHERE id = $1`,
      [id, adminId, note]
    );

    await createNotification(client, Number(row.user_id), 'request_rejected', {
      borrowingId: id,
      bookId: Number(row.book_id),
      bookTitle: row.book_title,
      note: note || undefined,
    });
  });

  return fetchBorrowingById({ query }, id);
}

export async function markBorrowingPickedUp(adminId, borrowingId) {
  const id = Number(borrowingId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
  }

  await withTransaction(async (client) => {
    const reqRes = await client.query(
      `SELECT br.id, br.user_id, br.book_id, br.status, br.duration_days, b.title AS book_title
       FROM borrowings br
       JOIN books b ON b.id = br.book_id
       WHERE br.id = $1
       FOR UPDATE OF br`,
      [id]
    );

    if (!reqRes.rows.length) {
      throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
    }

    const row = reqRes.rows[0];
    if (row.status !== 'approved') {
      throw new ApiError(
        409,
        'INVALID_STATUS_TRANSITION',
        'Only approved requests can be marked as picked up'
      );
    }

    const updRes = await client.query(
      `UPDATE borrowings
       SET status = 'borrowed',
           picked_up_at = now(),
           due_date = now() + ($2::int * interval '1 day'),
           handled_by = $3
       WHERE id = $1
       RETURNING due_date`,
      [id, Number(row.duration_days), adminId]
    );

    await client.query('UPDATE books SET borrow_count = borrow_count + 1 WHERE id = $1', [
      row.book_id,
    ]);

    await createNotification(client, Number(row.user_id), 'book_picked_up', {
      borrowingId: id,
      bookId: Number(row.book_id),
      bookTitle: row.book_title,
      dueDate: updRes.rows[0].due_date,
    });
  });

  return fetchBorrowingById({ query }, id);
}

export async function confirmBorrowingReturn(adminId, borrowingId, note = null) {
  const id = Number(borrowingId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
  }

  await withTransaction(async (client) => {
    const reqRes = await client.query(
      `SELECT br.id, br.user_id, br.book_id, br.status, b.title AS book_title
       FROM borrowings br
       JOIN books b ON b.id = br.book_id
       WHERE br.id = $1
       FOR UPDATE OF br`,
      [id]
    );

    if (!reqRes.rows.length) {
      throw new ApiError(404, 'NOT_FOUND', 'Borrowing request not found');
    }

    const row = reqRes.rows[0];
    if (!['borrowed', 'overdue', 'return_requested'].includes(row.status)) {
      throw new ApiError(
        409,
        'INVALID_STATUS_TRANSITION',
        'Only active borrowed books can be confirmed as returned'
      );
    }

    await client.query(
      `UPDATE borrowings
       SET status = 'returned',
           returned_at = now(),
           closed_at = now(),
           handled_by = $2,
           admin_note = COALESCE($3, admin_note)
       WHERE id = $1`,
      [id, adminId, note]
    );

    await client.query(
      `UPDATE books
       SET available_copies = LEAST(total_copies, available_copies + 1)
       WHERE id = $1`,
      [row.book_id]
    );

    await createNotification(client, Number(row.user_id), 'return_confirmed', {
      borrowingId: id,
      bookId: Number(row.book_id),
      bookTitle: row.book_title,
    });
  });

  return fetchBorrowingById({ query }, id);
}
