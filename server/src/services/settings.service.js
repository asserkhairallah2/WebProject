import { pool, withTransaction } from '../config/db.js';

const DEFAULTS = {
  maxActiveBorrowings: 3,
  borrowDurationOptions: [7, 14, 21],
  pickupDeadlineDays: 3,
  dueReminderDays: 2,
};

export async function getSettings(db = pool) {
  const { rows } = await db.query('SELECT key, value FROM settings');
  const map = new Map(rows.map((r) => [r.key, r.value]));

  return {
    maxActiveBorrowings: Number(map.get('max_active_borrowings') ?? DEFAULTS.maxActiveBorrowings),
    borrowDurationOptions: Array.isArray(map.get('borrow_duration_options'))
      ? map.get('borrow_duration_options').map(Number)
      : DEFAULTS.borrowDurationOptions,
    pickupDeadlineDays: Number(map.get('pickup_deadline_days') ?? DEFAULTS.pickupDeadlineDays),
    dueReminderDays: Number(map.get('due_reminder_days') ?? DEFAULTS.dueReminderDays),
  };
}

export async function updateSettings(adminId, payload) {
  return withTransaction(async (client) => {
    const entries = [
      ['max_active_borrowings', payload.maxActiveBorrowings],
      ['borrow_duration_options', payload.borrowDurationOptions],
      ['pickup_deadline_days', payload.pickupDeadlineDays],
      ['due_reminder_days', payload.dueReminderDays],
    ];

    for (const [key, value] of entries) {
      await client.query(
        `INSERT INTO settings (key, value, updated_by, updated_at)
         VALUES ($1, $2::jsonb, $3, now())
         ON CONFLICT (key) DO UPDATE
           SET value = EXCLUDED.value,
               updated_by = EXCLUDED.updated_by,
               updated_at = now()`,
        [key, JSON.stringify(value), adminId]
      );
    }

    return getSettings(client);
  });
}
