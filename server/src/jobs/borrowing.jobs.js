import { withTransaction } from '../config/db.js';
import { createNotification } from '../services/notifications.service.js';
import { getSettings } from '../services/settings.service.js';

export async function expirePickups(referenceNow = new Date()) {
  const nowIso = new Date(referenceNow).toISOString();

  return withTransaction(async (client) => {
    const expiredRes = await client.query(
      `UPDATE borrowings br
       SET status = 'expired',
           closed_at = $1::timestamptz
       FROM books b
       WHERE br.book_id = b.id
         AND br.status = 'approved'
         AND br.pickup_deadline IS NOT NULL
         AND br.pickup_deadline < $1::timestamptz
       RETURNING br.id, br.user_id, br.book_id, b.title AS book_title`,
      [nowIso]
    );

    for (const row of expiredRes.rows) {
      await client.query(
        'UPDATE books SET available_copies = LEAST(total_copies, available_copies + 1) WHERE id = $1',
        [row.book_id]
      );
      await createNotification(client, Number(row.user_id), 'request_expired', {
        borrowingId: Number(row.id),
        bookId: Number(row.book_id),
        bookTitle: row.book_title,
      });
    }

    return expiredRes.rows.length;
  });
}

export async function markOverdueBorrowings(referenceNow = new Date()) {
  const nowIso = new Date(referenceNow).toISOString();

  return withTransaction(async (client) => {
    const overdueRes = await client.query(
      `UPDATE borrowings br
       SET status = 'overdue'
       FROM books b
       WHERE br.book_id = b.id
         AND br.status = 'borrowed'
         AND br.due_date IS NOT NULL
         AND br.due_date < $1::timestamptz
       RETURNING br.id, br.user_id, br.book_id, br.due_date, b.title AS book_title`,
      [nowIso]
    );

    for (const row of overdueRes.rows) {
      await createNotification(client, Number(row.user_id), 'overdue', {
        borrowingId: Number(row.id),
        bookId: Number(row.book_id),
        bookTitle: row.book_title,
        dueDate: row.due_date,
      });
    }

    return overdueRes.rows.length;
  });
}

export async function sendDueSoonReminders(referenceNow = new Date()) {
  const nowDate = new Date(referenceNow);
  const nowIso = nowDate.toISOString();

  return withTransaction(async (client) => {
    const settings = await getSettings(client);
    if (settings.dueReminderDays <= 0) return 0;

    const dueSoonRes = await client.query(
      `UPDATE borrowings br
       SET reminder_sent_at = $1::timestamptz
       FROM books b
       WHERE br.book_id = b.id
         AND br.status = 'borrowed'
         AND br.reminder_sent_at IS NULL
         AND br.due_date IS NOT NULL
         AND br.due_date >= $1::timestamptz
         AND br.due_date <= ($1::timestamptz + ($2::int * interval '1 day'))
         AND NOT EXISTS (
           SELECT 1 FROM notifications n
           WHERE n.user_id = br.user_id
             AND n.type = 'due_soon'
             AND (n.data->>'borrowingId')::bigint = br.id
         )
       RETURNING br.id, br.user_id, br.book_id, br.due_date, b.title AS book_title`,
      [nowIso, settings.dueReminderDays]
    );

    for (const row of dueSoonRes.rows) {
      const daysLeft = Math.max(
        1,
        Math.ceil((new Date(row.due_date).getTime() - nowDate.getTime()) / 86_400_000)
      );
      await createNotification(client, Number(row.user_id), 'due_soon', {
        borrowingId: Number(row.id),
        bookId: Number(row.book_id),
        bookTitle: row.book_title,
        dueDate: row.due_date,
        daysLeft,
      });
    }

    return dueSoonRes.rows.length;
  });
}

export async function runAllBorrowingJobs(referenceNow = new Date()) {
  const expired = await expirePickups(referenceNow);
  const overdue = await markOverdueBorrowings(referenceNow);
  const reminded = await sendDueSoonReminders(referenceNow);
  return { expired, overdue, reminded };
}
