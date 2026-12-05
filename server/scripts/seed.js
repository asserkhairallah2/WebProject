import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import { env } from '../src/config/env.js';
import { seedBooks, seedCategories } from '../../database/seeds/catalogData.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DAY_MS = 86_400_000;

export async function runSeed({ useTestDb = false, minimal = false, silent = false } = {}) {
  const connectionString = useTestDb ? env.TEST_DATABASE_URL : env.DATABASE_URL;
  const pool = new pg.Pool({ connectionString });
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Default settings
    const defaultSettings = [
      ['max_active_borrowings', 3],
      ['borrow_duration_options', [7, 14, 21]],
      ['pickup_deadline_days', 3],
      ['due_reminder_days', 2],
    ];
    for (const [key, val] of defaultSettings) {
      await client.query(
        `INSERT INTO settings (key, value)
         VALUES ($1, $2::jsonb)
         ON CONFLICT (key) DO NOTHING`,
        [key, JSON.stringify(val)]
      );
    }

    // 2. Super Admin from .env
    const superHash = await bcrypt.hash(env.SUPER_ADMIN_PASSWORD, 10);
    const superRes = await client.query(
      `INSERT INTO users (full_name, email, password_hash, role, is_active)
       VALUES ($1, $2, $3, 'super_admin', true)
       ON CONFLICT (email) DO UPDATE
         SET full_name = EXCLUDED.full_name,
             role = 'super_admin',
             is_active = true
       RETURNING id`,
      [env.SUPER_ADMIN_NAME, env.SUPER_ADMIN_EMAIL.toLowerCase(), superHash]
    );
    const superAdminId = Number(superRes.rows[0].id);

    // 3. Categories
    const categoryIdByName = new Map();
    for (const cat of seedCategories) {
      const existing = await client.query(
        'SELECT id FROM categories WHERE lower(btrim(name)) = lower(btrim($1))',
        [cat.name]
      );
      if (existing.rows.length) {
        const id = Number(existing.rows[0].id);
        await client.query(
          `UPDATE categories
           SET name_ar = $1, icon = $2, description = $3, description_ar = $4
           WHERE id = $5`,
          [cat.nameAr, cat.icon, cat.description, cat.descriptionAr, id]
        );
        categoryIdByName.set(cat.name, id);
      } else {
        const ins = await client.query(
          `INSERT INTO categories (name, name_ar, icon, description, description_ar)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id`,
          [cat.name, cat.nameAr, cat.icon, cat.description, cat.descriptionAr]
        );
        categoryIdByName.set(cat.name, Number(ins.rows[0].id));
      }
    }

    // 4. Books (idempotent by ISBN)
    const bookIdsByTitle = new Map();
    const existingBooksCount = await client.query('SELECT COUNT(*)::int AS c FROM books');
    if (existingBooksCount.rows[0].c === 0) {
      for (const b of seedBooks) {
        const categoryId = categoryIdByName.get(b.category);
        const ins = await client.query(
          `INSERT INTO books (
             title, author, category_id, isbn, description, publisher,
             publish_year, pages, language, shelf_location,
             total_copies, available_copies, is_featured, borrow_count
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$13)
           RETURNING id`,
          [
            b.title,
            b.author,
            categoryId,
            b.isbn,
            b.description,
            b.publisher,
            b.publishYear,
            b.pages,
            b.language,
            b.shelfLocation,
            b.totalCopies,
            b.isFeatured,
            b.borrowCount,
          ]
        );
        bookIdsByTitle.set(b.title, Number(ins.rows[0].id));
      }
    } else {
      const all = await client.query('SELECT id, title FROM books');
      for (const row of all.rows) {
        bookIdsByTitle.set(row.title, Number(row.id));
      }
    }

    if (!minimal) {
      // 5. Librarian Admin + sample members (idempotent)
      const memberPassHash = await bcrypt.hash('MemberPass123', 10);
      const adminPassHash = await bcrypt.hash('AdminPass123', 10);

      const adminRes = await client.query(
        `INSERT INTO users (full_name, email, password_hash, role, is_active, created_by)
         VALUES ('Ahmed Samir', 'ahmed@readingnook.local', $1, 'admin', true, $2)
         ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
         RETURNING id`,
        [adminPassHash, superAdminId]
      );
      const adminId = Number(adminRes.rows[0].id);

      const sampleMembers = [
        ['Sara Ahmed', 'sara@example.com', true],
        ['Omar Hassan', 'omar@example.com', true],
        ['Mariam Khaled', 'mariam@example.com', true],
        ['Youssef Ali', 'youssef@example.com', true],
        ['Karim Mostafa', 'karim@example.com', false],
      ];
      const userIdsByEmail = new Map();
      for (const [name, email, isActive] of sampleMembers) {
        const uRes = await client.query(
          `INSERT INTO users (full_name, email, password_hash, role, is_active)
           VALUES ($1, $2, $3, 'user', $4)
           ON CONFLICT (email) DO UPDATE SET is_active = EXCLUDED.is_active
           RETURNING id`,
          [name, email, memberPassHash, isActive]
        );
        userIdsByEmail.set(email, Number(uRes.rows[0].id));
      }

      // 6. Seed borrowings & notifications only if borrowings table is empty
      const borrowCountRes = await client.query('SELECT COUNT(*)::int AS c FROM borrowings');
      if (borrowCountRes.rows[0].c === 0) {
        const now = Date.now();
        const ts = (daysOffset) => new Date(now + daysOffset * DAY_MS).toISOString();

        const sara = userIdsByEmail.get('sara@example.com');
        const omar = userIdsByEmail.get('omar@example.com');
        const mariam = userIdsByEmail.get('mariam@example.com');
        const youssef = userIdsByEmail.get('youssef@example.com');
        const karim = userIdsByEmail.get('karim@example.com');

        const b1984 = bookIdsByTitle.get('1984');
        const bClean = bookIdsByTitle.get('Clean Code');
        const bAtomic = bookIdsByTitle.get('Atomic Habits');
        const bSapiens = bookIdsByTitle.get('Sapiens: A Brief History of Humankind');
        const bCosmos = bookIdsByTitle.get('Cosmos');
        const bAwlad = bookIdsByTitle.get('أولاد حارتنا');
        const bBayn = bookIdsByTitle.get('بين القصرين');
        const bAzazeel = bookIdsByTitle.get('عزازيل');
        const bPrince = bookIdsByTitle.get('The Little Prince');
        const bMocking = bookIdsByTitle.get('To Kill a Mockingbird');
        const bMawsim = bookIdsByTitle.get('موسم الهجرة إلى الشمال');

        const borrowingsSeed = [
          // Active reserved/out copies (we also decrement available_copies accordingly!)
          {
            userId: sara,
            bookId: b1984,
            status: 'approved',
            days: 14,
            req: ts(-1),
            app: ts(-0.2),
            deadline: ts(2.8),
            handledBy: adminId,
          },
          {
            userId: sara,
            bookId: bClean,
            status: 'borrowed',
            days: 21,
            req: ts(-20),
            app: ts(-19),
            deadline: ts(-16),
            picked: ts(-19),
            due: ts(2),
            handledBy: adminId,
          },
          {
            userId: omar,
            bookId: bSapiens,
            status: 'overdue',
            days: 7,
            req: ts(-16),
            app: ts(-15),
            deadline: ts(-12),
            picked: ts(-15),
            due: ts(-8),
            handledBy: adminId,
          },
          {
            userId: omar,
            bookId: bCosmos,
            status: 'return_requested',
            days: 14,
            req: ts(-18),
            app: ts(-17),
            deadline: ts(-14),
            picked: ts(-16),
            due: ts(-2),
            retReq: ts(-0.5),
            handledBy: adminId,
          },
          {
            userId: mariam,
            bookId: bAwlad,
            status: 'borrowed',
            days: 14,
            req: ts(-6),
            app: ts(-5),
            deadline: ts(-2),
            picked: ts(-5),
            due: ts(9),
            handledBy: adminId,
          },
          {
            userId: mariam,
            bookId: bBayn,
            status: 'borrowed',
            days: 7,
            req: ts(-6),
            app: ts(-6),
            deadline: ts(-3),
            picked: ts(-6),
            due: ts(1),
            handledBy: superAdminId,
          },
          // Pending requests (copies not deducted yet)
          {
            userId: mariam,
            bookId: bAzazeel,
            status: 'pending',
            days: 21,
            req: ts(-0.3),
          },
          {
            userId: youssef,
            bookId: bPrince,
            status: 'pending',
            days: 14,
            req: ts(-0.1),
          },
          // Historical completed loans across past 5 months for rich chart telemetry
          {
            userId: sara,
            bookId: bAtomic,
            status: 'returned',
            days: 14,
            req: ts(-48),
            app: ts(-47),
            picked: ts(-46),
            due: ts(-32),
            returned: ts(-34),
            closed: ts(-34),
            handledBy: adminId,
          },
          {
            userId: youssef,
            bookId: bMocking,
            status: 'returned',
            days: 14,
            req: ts(-78),
            app: ts(-77),
            picked: ts(-76),
            due: ts(-62),
            returned: ts(-64),
            closed: ts(-64),
            handledBy: adminId,
          },
          {
            userId: mariam,
            bookId: bMawsim,
            status: 'returned',
            days: 21,
            req: ts(-110),
            app: ts(-109),
            picked: ts(-108),
            due: ts(-87),
            returned: ts(-89),
            closed: ts(-89),
            handledBy: superAdminId,
          },
          {
            userId: omar,
            bookId: b1984,
            status: 'returned',
            days: 14,
            req: ts(-140),
            app: ts(-139),
            picked: ts(-138),
            due: ts(-124),
            returned: ts(-125),
            closed: ts(-125),
            handledBy: adminId,
          },
          {
            userId: sara,
            bookId: bSapiens,
            status: 'rejected',
            days: 7,
            req: ts(-85),
            closed: ts(-84),
            handledBy: adminId,
            note: 'All copies were reserved for the monthly history reading circle.',
          },
          {
            userId: karim,
            bookId: b1984,
            status: 'cancelled',
            days: 14,
            req: ts(-10),
            closed: ts(-9),
            cancelReason: 'account_disabled',
          },
          {
            userId: sara,
            bookId: bCosmos,
            status: 'expired',
            days: 7,
            req: ts(-33),
            app: ts(-33),
            deadline: ts(-30),
            closed: ts(-30),
            handledBy: adminId,
          },
        ];

        for (const item of borrowingsSeed) {
          const ins = await client.query(
            `INSERT INTO borrowings (
               user_id, book_id, status, duration_days, requested_at, approved_at,
               pickup_deadline, picked_up_at, due_date, return_requested_at,
               returned_at, closed_at, handled_by, admin_note, cancel_reason
             )
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
             RETURNING id`,
            [
              item.userId,
              item.bookId,
              item.status,
              item.days,
              item.req,
              item.app || null,
              item.deadline || null,
              item.picked || null,
              item.due || null,
              item.retReq || null,
              item.returned || null,
              item.closed || null,
              item.handledBy || null,
              item.note || null,
              item.cancelReason || null,
            ]
          );

          if (['approved', 'borrowed', 'overdue', 'return_requested'].includes(item.status)) {
            await client.query(
              'UPDATE books SET available_copies = available_copies - 1 WHERE id = $1 AND available_copies > 0',
              [item.bookId]
            );
          }

          if (item.userId === sara && item.status === 'approved') {
            await client.query(
              `INSERT INTO notifications (user_id, type, data, is_read, created_at)
               VALUES ($1, 'request_approved', $2::jsonb, false, $3)`,
              [
                sara,
                JSON.stringify({
                  borrowingId: Number(ins.rows[0].id),
                  bookId: b1984,
                  bookTitle: '1984',
                  pickupDeadline: item.deadline,
                }),
                item.app,
              ]
            );
          }
          if (item.userId === sara && item.status === 'borrowed') {
            await client.query('UPDATE borrowings SET reminder_sent_at = $1 WHERE id = $2', [
              ts(-0.1),
              Number(ins.rows[0].id),
            ]);
            await client.query(
              `INSERT INTO notifications (user_id, type, data, is_read, created_at)
               VALUES ($1, 'due_soon', $2::jsonb, false, $3)`,
              [
                sara,
                JSON.stringify({
                  borrowingId: Number(ins.rows[0].id),
                  bookId: bClean,
                  bookTitle: 'Clean Code',
                  dueDate: item.due,
                  daysLeft: 2,
                }),
                ts(-0.1),
              ]
            );
          }
        }

        // Favorites for Sara
        for (const favTitle of ['بين القصرين', 'Atomic Habits', 'The Little Prince']) {
          const favBookId = bookIdsByTitle.get(favTitle);
          if (favBookId) {
            await client.query(
              'INSERT INTO favorites (user_id, book_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
              [sara, favBookId]
            );
          }
        }
      }
    }

    await client.query('COMMIT');
    if (!silent) console.log('Database seeded successfully.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const useTestDb = process.argv.includes('--db=test') || env.NODE_ENV === 'test';
  runSeed({ useTestDb }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
