import { query } from '../config/db.js';
import { mapBorrowing } from './borrowings.service.js';

export async function getPublicStats() {
  const { rows } = await query(`
    SELECT
      (SELECT COUNT(*)::int FROM books WHERE deleted_at IS NULL) AS books_count,
      (SELECT COALESCE(SUM(total_copies), 0)::int FROM books WHERE deleted_at IS NULL) AS total_copies,
      (SELECT COUNT(*)::int FROM users WHERE role = 'user' AND is_active = true) AS members_count,
      (SELECT COUNT(*)::int FROM categories) AS categories_count
  `);

  const r = rows[0];
  return {
    booksCount: r.books_count,
    totalCopies: r.total_copies,
    membersCount: r.members_count,
    categoriesCount: r.categories_count,
  };
}

export async function getAdminStats() {
  const [cardsRes, monthlyRes, catRes, statusRes, latestRes, overdueRes] = await Promise.all([
    query(`
      SELECT
        (SELECT COUNT(*)::int FROM books WHERE deleted_at IS NULL) AS titles,
        (SELECT COALESCE(SUM(total_copies), 0)::int FROM books WHERE deleted_at IS NULL) AS total_copies,
        (SELECT COALESCE(SUM(available_copies), 0)::int FROM books WHERE deleted_at IS NULL) AS available_copies,
        (SELECT COALESCE(SUM(total_copies - available_copies), 0)::int FROM books WHERE deleted_at IS NULL) AS borrowed_copies,
        (SELECT COUNT(*)::int FROM categories) AS categories,
        (SELECT COUNT(*)::int FROM users WHERE role = 'user') AS users,
        (SELECT COUNT(*)::int FROM borrowings WHERE status = 'pending') AS pending_requests,
        (SELECT COUNT(*)::int FROM borrowings
         WHERE status IN ('borrowed','overdue','return_requested') AND due_date < now()) AS overdue
    `),
    query(`
      WITH months AS (
        SELECT date_trunc('month', now()) - (n * interval '1 month') AS m
        FROM generate_series(5, 0, -1) AS n
      )
      SELECT
        to_char(months.m, 'YYYY-MM') AS month,
        COUNT(br.id)::int AS count
      FROM months
      LEFT JOIN borrowings br
        ON br.picked_up_at >= months.m
       AND br.picked_up_at < (months.m + interval '1 month')
      GROUP BY months.m
      ORDER BY months.m ASC
    `),
    query(`
      SELECT c.name AS category, COALESCE(c.name_ar, c.name) AS category_ar,
             COUNT(b.id) FILTER (WHERE b.deleted_at IS NULL)::int AS count
      FROM categories c
      LEFT JOIN books b ON b.category_id = c.id
      GROUP BY c.id
      ORDER BY count DESC, c.id ASC
    `),
    query(`
      SELECT status, COUNT(*)::int AS count
      FROM borrowings
      GROUP BY status
    `),
    query(`
      SELECT
        br.id, br.user_id, br.book_id, br.status, br.duration_days,
        br.requested_at, br.approved_at, br.pickup_deadline, br.picked_up_at,
        br.due_date, br.return_requested_at, br.returned_at, br.closed_at,
        br.handled_by, br.admin_note, br.cancel_reason,
        b.title AS book_title, b.author AS book_author, b.cover_url AS book_cover_url,
        b.deleted_at AS book_deleted_at, b.category_id AS book_category_id,
        u.full_name AS user_name, u.email AS user_email
      FROM borrowings br
      JOIN books b ON b.id = br.book_id
      JOIN users u ON u.id = br.user_id
      ORDER BY
        CASE
          WHEN br.status = 'overdue' OR (br.status IN ('borrowed', 'return_requested') AND br.due_date < now()) THEN 0
          WHEN br.status = 'pending' THEN 1
          WHEN br.status = 'return_requested' THEN 2
          WHEN br.status = 'approved' THEN 3
          WHEN br.status = 'borrowed' THEN 4
          ELSE 5
        END ASC,
        br.requested_at DESC,
        br.id DESC
      LIMIT 10
    `),
    query(`
      SELECT
        br.id, br.user_id, br.book_id, br.status, br.duration_days,
        br.requested_at, br.approved_at, br.pickup_deadline, br.picked_up_at,
        br.due_date, br.return_requested_at, br.returned_at, br.closed_at,
        br.handled_by, br.admin_note, br.cancel_reason,
        b.title AS book_title, b.author AS book_author, b.cover_url AS book_cover_url,
        b.deleted_at AS book_deleted_at, b.category_id AS book_category_id,
        u.full_name AS user_name, u.email AS user_email
      FROM borrowings br
      JOIN books b ON b.id = br.book_id
      JOIN users u ON u.id = br.user_id
      WHERE br.status IN ('borrowed', 'overdue', 'return_requested')
        AND br.due_date < now()
      ORDER BY br.due_date ASC
    `),
  ]);

  const c = cardsRes.rows[0];
  const allStatuses = [
    'pending',
    'approved',
    'borrowed',
    'overdue',
    'return_requested',
    'returned',
    'rejected',
    'cancelled',
    'expired',
  ];
  const statusMap = new Map(statusRes.rows.map((r) => [r.status, r.count]));

  return {
    cards: {
      titles: c.titles,
      totalCopies: c.total_copies,
      availableCopies: c.available_copies,
      borrowedCopies: c.borrowed_copies,
      categories: c.categories,
      users: c.users,
      pendingRequests: c.pending_requests,
      overdue: c.overdue,
    },
    charts: {
      borrowingsByMonth: monthlyRes.rows.map((r) => ({ month: r.month, count: r.count })),
      booksByCategory: catRes.rows.map((r) => ({
        category: r.category,
        categoryAr: r.category_ar,
        count: r.count,
      })),
      statusDistribution: allStatuses.map((s) => ({ status: s, count: statusMap.get(s) || 0 })),
    },
    latestRequests: latestRes.rows.map(mapBorrowing),
    overdueList: overdueRes.rows.map(mapBorrowing),
  };
}
