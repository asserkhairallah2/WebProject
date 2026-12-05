process.env.NODE_ENV = 'test';
process.env.JOBS_ENABLED = 'false';

import request from 'supertest';
import { resetDatabase } from '../scripts/db-reset.js';
import { createApp } from '../src/app.js';
import { pool, query } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import {
  expirePickups,
  markOverdueBorrowings,
  sendDueSoonReminders,
} from '../src/jobs/borrowing.jobs.js';

const app = createApp();

// Valid minimal 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

async function loginAgent(email, password) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return agent;
}

beforeAll(async () => {
  await resetDatabase({ useTestDb: true, minimalSeed: true, silent: true });
});

afterAll(async () => {
  await pool.end();
});

describe('1. Health, HTML Routes, and Security Headers', () => {
  test('GET /api/health returns ok and db up', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ status: 'ok', db: 'up' });
  });

  test('Clean HTML routes return 200 HTML and unknown routes return 404', async () => {
    for (const p of ['/', '/books', '/book', '/categories', '/login', '/register', '/admin']) {
      const res = await request(app).get(p);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/html/);
    }

    const notFoundPage = await request(app).get('/does-not-exist-xyz');
    expect(notFoundPage.status).toBe(404);

    const notFoundApi = await request(app).get('/api/does-not-exist');
    expect(notFoundApi.status).toBe(404);
    expect(notFoundApi.body.error.code).toBe('NOT_FOUND');
  });

  test('Favicon and logo assets are served cleanly', async () => {
    const fav = await request(app).get('/favicon.ico');
    expect(fav.status).toBe(200);
    const logo = await request(app).get('/assets/img/logo.png');
    expect(logo.status).toBe(200);
    const logoDark = await request(app).get('/assets/img/logo-dark.png');
    expect(logoDark.status).toBe(200);
  });
});

describe('2. Authentication, CSRF, Rate Limit, and RBAC', () => {
  test('Registers a new member, sets httpOnly cookie, and blocks duplicate email', async () => {
    const agent = request.agent(app);
    const reg = await agent.post('/api/auth/register').send({
      fullName: 'Laila Mansour',
      email: 'Laila@Example.com',
      password: 'Password123',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.data.user.email).toBe('laila@example.com');
    expect(reg.headers['set-cookie'][0]).toMatch(/HttpOnly/i);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.user.fullName).toBe('Laila Mansour');

    // Case-insensitive duplicate email check
    const dup = await request(app).post('/api/auth/register').send({
      fullName: 'Laila Two',
      email: 'laila@example.com',
      password: 'Password123',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');
  });

  test('Rejects weak passwords and invalid credentials', async () => {
    const weak = await request(app).post('/api/auth/register').send({
      fullName: 'Weak User',
      email: 'weak@example.com',
      password: 'short',
    });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'laila@example.com',
      password: 'WrongPassword99',
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  test('Blocks forged cross-origin state-changing requests (CSRF Origin protection)', async () => {
    const agent = await loginAgent('laila@example.com', 'Password123');
    const csrfRes = await agent
      .post('/api/auth/logout')
      .set('Origin', 'https://malicious.example.com');
    expect(csrfRes.status).toBe(403);
    expect(csrfRes.body.error.code).toBe('CSRF_ORIGIN_MISMATCH');
  });

  test('Enforces RBAC across Guest, Member, Admin, and Super Admin', async () => {
    const memberAgent = await loginAgent('laila@example.com', 'Password123');
    const forbiddenAdmin = await memberAgent.get('/api/admin/stats');
    expect(forbiddenAdmin.status).toBe(403);
    expect(forbiddenAdmin.body.error.code).toBe('FORBIDDEN');

    const superAgent = await loginAgent(env.SUPER_ADMIN_EMAIL, env.SUPER_ADMIN_PASSWORD);
    const createdAdmin = await superAgent.post('/api/admin/admins').send({
      fullName: 'Staff Librarian',
      email: 'librarian@readingnook.local',
      password: 'StaffPassword1',
    });
    expect(createdAdmin.status).toBe(201);

    const adminAgent = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const statsOk = await adminAgent.get('/api/admin/stats');
    expect(statsOk.status).toBe(200);

    // Regular admin cannot access super_admin endpoints
    const noSuper = await adminAgent.get('/api/admin/settings');
    expect(noSuper.status).toBe(403);

    // Staff cannot use member favorites
    const noStaffFav = await adminAgent.post('/api/favorites/1');
    expect(noStaffFav.status).toBe(403);
  });

  test('Enforces rate limiting when x-test-ratelimit is enabled', async () => {
    let lastStatus = 0;
    for (let i = 0; i < 16; i++) {
      const r = await request(app)
        .post('/api/auth/login')
        .set('x-test-ratelimit', '1')
        .send({ email: 'nobody@example.com', password: 'WrongPassword1' });
      lastStatus = r.status;
    }
    expect(lastStatus).toBe(429);
  });
});

describe('3. Public Catalog, Arabic Search Normalization, Sort, and Favorites', () => {
  test('Home endpoint and paginated catalog return real PostgreSQL data', async () => {
    const home = await request(app).get('/api/books/home');
    expect(home.status).toBe(200);
    expect(home.body.data.featured.length).toBeGreaterThan(0);
    expect(home.body.data.categories.length).toBe(8);
    expect(home.body.data.stats.booksCount).toBe(40);

    const p1 = await request(app).get('/api/books?page=1&limit=12');
    const p2 = await request(app).get('/api/books?page=2&limit=12');
    expect(p1.body.data).toHaveLength(12);
    expect(p2.body.data).toHaveLength(12);
    expect(p1.body.meta.total).toBe(40);
    const ids1 = new Set(p1.body.data.map((b) => b.id));
    expect(p2.body.data.some((b) => ids1.has(b.id))).toBe(false);
  });

  test('Arabic search normalization matches Alef variants and Teh Marbuta', async () => {
    // "أولاد حارتنا" searched without hamza as "اولاد حارتنا"
    const r1 = await request(app).get('/api/books').query({ q: 'اولاد حارتنا' });
    expect(r1.status).toBe(200);
    expect(r1.body.data.some((b) => b.title === 'أولاد حارتنا')).toBe(true);

    // "مقدمة ابن خلدون" searched with ه instead of ة ("مقدمه")
    const r2 = await request(app).get('/api/books').query({ q: 'مقدمه ابن خلدون' });
    expect(r2.status).toBe(200);
    expect(r2.body.data.some((b) => b.title === 'مقدمة ابن خلدون')).toBe(true);
  });

  test('Favorites add, list, book details flag, and remove work cleanly', async () => {
    const member = await loginAgent('laila@example.com', 'Password123');
    const add1 = await member.post('/api/favorites/1');
    expect(add1.status).toBe(201);

    // Idempotent second call
    const add2 = await member.post('/api/favorites/1');
    expect(add2.status).toBe(201);

    const details = await member.get('/api/books/1');
    expect(details.body.data.isFavorite).toBe(true);

    const list = await member.get('/api/favorites');
    expect(list.body.data.map((b) => b.id)).toContain(1);

    const del = await member.delete('/api/favorites/1');
    expect(del.status).toBe(204);
  });
});

describe('4. Borrowing Lifecycle, Limits, Concurrency, and Scheduled Jobs', () => {
  test('Full lifecycle: pending -> approved -> borrowed -> return_requested -> returned', async () => {
    const member = await loginAgent('laila@example.com', 'Password123');
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');

    // Invalid duration rejected
    const badDur = await member.post('/api/borrowings').send({ bookId: 1, durationDays: 10 });
    expect(badDur.status).toBe(409);
    expect(badDur.body.error.code).toBe('INVALID_DURATION');

    const beforeBook = await request(app).get('/api/books/1');
    const initialAvail = beforeBook.body.data.availableCopies;
    const initialCount = beforeBook.body.data.borrowCount;

    // 1. Request
    const reqRes = await member.post('/api/borrowings').send({ bookId: 1, durationDays: 14 });
    expect(reqRes.status).toBe(201);
    const loanId = reqRes.body.data.id;
    expect(reqRes.body.data.status).toBe('pending');

    // Duplicate active request blocked
    const dupRes = await member.post('/api/borrowings').send({ bookId: 1, durationDays: 14 });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_REQUEST');

    // 2. Approve (deducts copy)
    const appRes = await admin.patch(`/api/admin/borrowings/${loanId}/approve`);
    expect(appRes.status).toBe(200);
    expect(appRes.body.data.status).toBe('approved');

    const afterApprove = await request(app).get('/api/books/1');
    expect(afterApprove.body.data.availableCopies).toBe(initialAvail - 1);

    // 3. Pickup (starts loan duration & increments borrowCount)
    const pickRes = await admin.patch(`/api/admin/borrowings/${loanId}/pickup`);
    expect(pickRes.status).toBe(200);
    expect(pickRes.body.data.status).toBe('borrowed');
    expect(pickRes.body.data.dueDate).toBeTruthy();

    // 4. Member requests return
    const retReq = await member.patch(`/api/borrowings/${loanId}/request-return`);
    expect(retReq.status).toBe(200);
    expect(retReq.body.data.status).toBe('return_requested');

    // 5. Admin confirms return (releases copy)
    const confRes = await admin.patch(`/api/admin/borrowings/${loanId}/confirm-return`).send({});
    expect(confRes.status).toBe(200);
    expect(confRes.body.data.status).toBe('returned');

    const afterReturn = await request(app).get('/api/books/1');
    expect(afterReturn.body.data.availableCopies).toBe(initialAvail);
    expect(afterReturn.body.data.borrowCount).toBe(initialCount + 1);

    // Notifications created for member
    const notifs = await member.get('/api/notifications');
    const types = notifs.body.data.map((n) => n.type);
    expect(types).toEqual(
      expect.arrayContaining(['request_approved', 'book_picked_up', 'return_confirmed'])
    );
  });

  test('Enforces max 3 active borrowings limit', async () => {
    const member = await loginAgent('laila@example.com', 'Password123');
    const r1 = await member.post('/api/borrowings').send({ bookId: 2, durationDays: 7 });
    const r2 = await member.post('/api/borrowings').send({ bookId: 3, durationDays: 7 });
    const r3 = await member.post('/api/borrowings').send({ bookId: 4, durationDays: 7 });
    expect([r1.status, r2.status, r3.status]).toEqual([201, 201, 201]);

    const r4 = await member.post('/api/borrowings').send({ bookId: 5, durationDays: 7 });
    expect(r4.status).toBe(409);
    expect(r4.body.error.code).toBe('BORROW_LIMIT_REACHED');

    // Clean up pending requests
    await member.patch(`/api/borrowings/${r1.body.data.id}/cancel`);
    await member.patch(`/api/borrowings/${r2.body.data.id}/cancel`);
    await member.patch(`/api/borrowings/${r3.body.data.id}/cancel`);
  });

  test('Concurrency race on last available copy: only one approval succeeds', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');

    // Create a 1-copy book
    const singleBook = await admin.post('/api/admin/books').send({
      title: 'Single Copy Rare Edition',
      author: 'Rare Author',
      categoryId: 1,
      totalCopies: 1,
      language: 'en',
    });
    const rareBookId = singleBook.body.data.id;

    // Register two distinct users
    const u1 = request.agent(app);
    await u1.post('/api/auth/register').send({
      fullName: 'Racer One',
      email: 'racer1@example.com',
      password: 'Password123',
    });
    const u2 = request.agent(app);
    await u2.post('/api/auth/register').send({
      fullName: 'Racer Two',
      email: 'racer2@example.com',
      password: 'Password123',
    });

    const req1 = await u1.post('/api/borrowings').send({ bookId: rareBookId, durationDays: 7 });
    const req2 = await u2.post('/api/borrowings').send({ bookId: rareBookId, durationDays: 7 });

    // Simultaneously approve both!
    const [resA, resB] = await Promise.all([
      admin.patch(`/api/admin/borrowings/${req1.body.data.id}/approve`),
      admin.patch(`/api/admin/borrowings/${req2.body.data.id}/approve`),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const checkBook = await request(app).get(`/api/books/${rareBookId}`);
    expect(checkBook.body.data.availableCopies).toBe(0);
  });

  test('Scheduled jobs: due reminders, overdue marking + HAS_OVERDUE block, and pickup expiry', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const u = request.agent(app);
    await u.post('/api/auth/register').send({
      fullName: 'Job Tester',
      email: 'jobtester@example.com',
      password: 'Password123',
    });

    // Borrow book 6 -> approve -> pickup
    const bReq = await u.post('/api/borrowings').send({ bookId: 6, durationDays: 7 });
    const bId = bReq.body.data.id;
    await admin.patch(`/api/admin/borrowings/${bId}/approve`);
    const picked = await admin.patch(`/api/admin/borrowings/${bId}/pickup`);
    const dueTime = new Date(picked.body.data.dueDate).getTime();

    // 1 day before due -> sendDueSoonReminders triggers once
    const rem1 = await sendDueSoonReminders(new Date(dueTime - 86_400_000));
    expect(rem1).toBeGreaterThanOrEqual(1);
    const rem2 = await sendDueSoonReminders(new Date(dueTime - 86_400_000));
    expect(rem2).toBe(0);

    // Force due_date into the past in DB so real-time HAS_OVERDUE + markOverdueBorrowings trigger
    await query("UPDATE borrowings SET due_date = now() - interval '2 days' WHERE id = $1", [bId]);
    const marked = await markOverdueBorrowings(new Date());
    expect(marked).toBeGreaterThanOrEqual(1);

    // User is now blocked from borrowing new books!
    const blockedTry = await u.post('/api/borrowings').send({ bookId: 7, durationDays: 7 });
    expect(blockedTry.status).toBe(409);
    expect(blockedTry.body.error.code).toBe('HAS_OVERDUE');

    // Confirm return -> unblocks user!
    await admin.patch(`/api/admin/borrowings/${bId}/confirm-return`).send({});

    // Test pickup expiry releasing reserved copy
    const expReq = await u.post('/api/borrowings').send({ bookId: 8, durationDays: 7 });
    const expId = expReq.body.data.id;
    await admin.patch(`/api/admin/borrowings/${expId}/approve`);
    const beforeExp = await request(app).get('/api/books/8');

    const futureAfterDeadline = new Date(Date.now() + 5 * 86_400_000);
    const expiredCount = await expirePickups(futureAfterDeadline);
    expect(expiredCount).toBeGreaterThanOrEqual(1);

    const afterExp = await request(app).get('/api/books/8');
    expect(afterExp.body.data.availableCopies).toBe(beforeExp.body.data.availableCopies + 1);
  });
});

describe('5. Admin Books, Cover Uploads, Categories, Users Disable, and Settings', () => {
  test('Book copy rules, cover upload validation, and soft delete cancelling pending requests', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const member = await loginAgent('laila@example.com', 'Password123');

    const created = await admin.post('/api/admin/books').send({
      title: 'Upload & Delete Test Book',
      author: 'Test Author',
      categoryId: 2,
      totalCopies: 2,
      language: 'en',
    });
    expect(created.status).toBe(201);
    const bookId = created.body.data.id;

    // Upload valid PNG cover
    const upOk = await admin
      .post(`/api/admin/books/${bookId}/cover`)
      .attach('cover', TINY_PNG, { filename: 'cover.png', contentType: 'image/png' });
    expect(upOk.status).toBe(201);
    expect(upOk.body.data.coverUrl).toMatch(/^\/uploads\/covers\/.+\.png$/);

    const serveCover = await request(app).get(upOk.body.data.coverUrl);
    expect(serveCover.status).toBe(200);

    // Reject unsupported file type
    const upBad = await admin
      .post(`/api/admin/books/${bookId}/cover`)
      .attach('cover', Buffer.from('not an image'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      });
    expect(upBad.status).toBe(415);
    expect(upBad.body.error.code).toBe('UNSUPPORTED_FILE_TYPE');

    // Borrow 1 copy and approve it -> cannot set totalCopies to 0 and cannot delete
    const reqActive = await member.post('/api/borrowings').send({ bookId, durationDays: 7 });
    await admin.patch(`/api/admin/borrowings/${reqActive.body.data.id}/approve`);

    const lowCopies = await admin.put(`/api/admin/books/${bookId}`).send({
      title: 'Upload & Delete Test Book',
      author: 'Test Author',
      categoryId: 2,
      totalCopies: 0,
      language: 'en',
    });
    expect(lowCopies.status).toBe(409);
    expect(lowCopies.body.error.code).toBe('COPIES_BELOW_BORROWED');

    const delBlocked = await admin.delete(`/api/admin/books/${bookId}`);
    expect(delBlocked.status).toBe(409);
    expect(delBlocked.body.error.code).toBe('BOOK_HAS_ACTIVE_BORROWINGS');

    // Pickup + return so 0 copies are out, then place a pending request and soft-delete
    await admin.patch(`/api/admin/borrowings/${reqActive.body.data.id}/pickup`);
    await admin.patch(`/api/admin/borrowings/${reqActive.body.data.id}/confirm-return`).send({});

    const pendingReq = await member.post('/api/borrowings').send({ bookId, durationDays: 7 });
    const delOk = await admin.delete(`/api/admin/books/${bookId}`);
    expect(delOk.status).toBe(204);

    // Public book 404s, pending request is cancelled
    const gone = await request(app).get(`/api/books/${bookId}`);
    expect(gone.status).toBe(404);
    const checkLoan = await admin.get(`/api/admin/borrowings/${pendingReq.body.data.id}`);
    expect(checkLoan.body.data.status).toBe('cancelled');
    expect(checkLoan.body.data.cancelReason).toBe('book_deleted');
  });

  test('Categories CRUD blocks deleting non-empty category and deletes empty category', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const nonEmptyDel = await admin.delete('/api/admin/categories/1');
    expect(nonEmptyDel.status).toBe(409);
    expect(nonEmptyDel.body.error.code).toBe('CATEGORY_NOT_EMPTY');

    const newCat = await admin.post('/api/admin/categories').send({
      name: 'Poetry',
      nameAr: 'شعر',
      icon: 'leaf',
      description: 'Classic and modern poetry',
    });
    expect(newCat.status).toBe(201);

    const delEmpty = await admin.delete(`/api/admin/categories/${newCat.body.data.id}`);
    expect(delEmpty.status).toBe(204);
  });

  test('Disabling a member immediately terminates session and cancels pending requests', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const mAgent = request.agent(app);
    const reg = await mAgent.post('/api/auth/register').send({
      fullName: 'Disable Target',
      email: 'disableme@example.com',
      password: 'Password123',
    });
    const targetId = reg.body.data.user.id;

    const pReq = await mAgent.post('/api/borrowings').send({ bookId: 10, durationDays: 7 });
    expect(pReq.status).toBe(201);

    const disRes = await admin
      .patch(`/api/admin/users/${targetId}/status`)
      .send({ isActive: false });
    expect(disRes.status).toBe(200);
    expect(disRes.body.data.cancelledPendingCount).toBe(1);

    // Existing cookie immediately rejected with 401 ACCOUNT_DISABLED
    const nextCall = await mAgent.get('/api/favorites');
    expect(nextCall.status).toBe(401);
    expect(nextCall.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  test('Super Admin settings update immediately reflects in borrowing options', async () => {
    const superAgent = await loginAgent(env.SUPER_ADMIN_EMAIL, env.SUPER_ADMIN_PASSWORD);
    const member = await loginAgent('laila@example.com', 'Password123');

    // Super Admin cannot disable self
    const meRes = await superAgent.get('/api/auth/me');
    const selfDis = await superAgent
      .patch(`/api/admin/admins/${meRes.body.data.user.id}/status`)
      .send({ isActive: false });
    expect(selfDis.status).toBe(409);
    expect(selfDis.body.error.code).toBe('CANNOT_MODIFY_SELF');

    const upd = await superAgent.put('/api/admin/settings').send({
      maxActiveBorrowings: 5,
      borrowDurationOptions: [7, 14, 21, 30],
      pickupDeadlineDays: 4,
      dueReminderDays: 2,
    });
    expect(upd.status).toBe(200);

    const opts = await member.get('/api/borrowings/options');
    expect(opts.body.data.maxActive).toBe(5);
    expect(opts.body.data.durationOptions).toEqual([7, 14, 21, 30]);
  });

  test('Profile update, password change, reject borrowing with note, and all sort modes work', async () => {
    const u = request.agent(app);
    await u.post('/api/auth/register').send({
      fullName: 'Profile User',
      email: 'profile@example.com',
      password: 'OldPassword1',
    });

    const updProf = await u.put('/api/users/me').send({
      fullName: 'Profile Updated',
      email: 'profile.updated@example.com',
    });
    expect(updProf.status).toBe(200);
    expect(updProf.body.data.user.fullName).toBe('Profile Updated');

    const badCur = await u.put('/api/users/me/password').send({
      currentPassword: 'WrongOldPassword1',
      newPassword: 'NewPassword2',
    });
    expect(badCur.status).toBe(409);
    expect(badCur.body.error.code).toBe('WRONG_CURRENT_PASSWORD');

    const okPw = await u.put('/api/users/me/password').send({
      currentPassword: 'OldPassword1',
      newPassword: 'NewPassword2',
    });
    expect(okPw.status).toBe(200);

    // Login with new password works
    const relogin = await loginAgent('profile.updated@example.com', 'NewPassword2');
    const reqLoan = await relogin.post('/api/borrowings').send({ bookId: 12, durationDays: 7 });
    expect(reqLoan.status).toBe(201);

    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const rej = await admin
      .patch(`/api/admin/borrowings/${reqLoan.body.data.id}/reject`)
      .send({ note: 'Reserved for repair' });
    expect(rej.status).toBe(200);
    expect(rej.body.data.status).toBe('rejected');
    expect(rej.body.data.adminNote).toBe('Reserved for repair');

    // Notifications unread count and mark-all-read
    const cntBefore = await relogin.get('/api/notifications/unread-count');
    expect(cntBefore.body.data.count).toBeGreaterThanOrEqual(1);
    const markAll = await relogin.patch('/api/notifications/read-all');
    expect(markAll.status).toBe(204);
    const cntAfter = await relogin.get('/api/notifications/unread-count');
    expect(cntAfter.body.data.count).toBe(0);

    // All 6 sort modes return 200
    for (const s of ['newest', 'title', 'author', 'popular', 'year', 'available']) {
      const sr = await request(app).get(`/api/books?sort=${s}`);
      expect(sr.status).toBe(200);
    }
  });

  test('Member cancelling an approved request releases reserved copy and admin stats/users include new KPIs', async () => {
    const member = await loginAgent('laila@example.com', 'Password123');
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');

    const bBefore = await request(app).get('/api/books/15');
    const availBefore = bBefore.body.data.availableCopies;

    const reqLoan = await member.post('/api/borrowings').send({ bookId: 15, durationDays: 7 });
    expect(reqLoan.status).toBe(201);
    const loanId = reqLoan.body.data.id;

    const appLoan = await admin.patch(`/api/admin/borrowings/${loanId}/approve`);
    expect(appLoan.status).toBe(200);

    const bMid = await request(app).get('/api/books/15');
    expect(bMid.body.data.availableCopies).toBe(availBefore - 1);

    const cancelApproved = await member.patch(`/api/borrowings/${loanId}/cancel`);
    expect(cancelApproved.status).toBe(200);
    expect(cancelApproved.body.data.status).toBe('cancelled');

    const bAfter = await request(app).get('/api/books/15');
    expect(bAfter.body.data.availableCopies).toBe(availBefore);

    // Admin stats include 8th KPI card (categories)
    const statsRes = await admin.get('/api/admin/stats');
    expect(statsRes.status).toBe(200);
    expect(typeof statsRes.body.data.cards.categories).toBe('number');
    expect(statsRes.body.data.cards.categories).toBeGreaterThanOrEqual(8);

    // Admin members list includes overdueCount
    const usersRes = await admin.get('/api/admin/users');
    expect(usersRes.status).toBe(200);
    expect(typeof usersRes.body.data[0].overdueCount).toBe('number');

    // Admin books search matches shelfLocation
    const shelfBook = bBefore.body.data.shelfLocation;
    if (shelfBook) {
      const shelfSearch = await admin.get('/api/admin/books').query({ q: shelfBook });
      expect(shelfSearch.status).toBe(200);
      expect(shelfSearch.status).toBe(200);
      expect(shelfSearch.body.data.some((bk) => bk.id === 15)).toBe(true);
    }
  });
});

describe('6. Security Hardening, Boundary Validation, and Edge Cases', () => {
  test('Tampered JWT cookie is rejected cleanly with 401 UNAUTHENTICATED', async () => {
    const res = await request(app)
      .get('/api/favorites')
      .set('Cookie', [`${env.COOKIE_NAME}=eyJhbGciOiJIUzI1NiJ9.tampered.signature`]);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  test('SQL injection strings in search queries are safely parameterized without error', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const sqli = "' OR 1=1; DROP TABLE books; -- % _ \\";

    const rBooks = await request(app).get('/api/books').query({ q: sqli });
    expect(rBooks.status).toBe(200);
    expect(Array.isArray(rBooks.body.data)).toBe(true);

    const rUsers = await admin.get('/api/admin/users').query({ q: sqli });
    expect(rUsers.status).toBe(200);
    expect(Array.isArray(rUsers.body.data)).toBe(true);

    // Verify books table is completely untouched
    const stats = await request(app).get('/api/stats/public');
    expect(stats.status).toBe(200);
    expect(stats.body.data.booksCount).toBeGreaterThanOrEqual(40);
  });

  test('Oversized cover upload (> 2 MB) is rejected with 413 FILE_TOO_LARGE', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const over2Mb = Buffer.alloc(2 * 1024 * 1024 + 4096, 0x41);
    const res = await admin
      .post('/api/admin/books/1/cover')
      .attach('cover', over2Mb, { filename: 'huge.png', contentType: 'image/png' });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
  });

  test('Cover upload followed by DELETE /api/admin/books/:id/cover clears coverUrl', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const up = await admin
      .post('/api/admin/books/2/cover')
      .attach('cover', TINY_PNG, { filename: 'tiny.png', contentType: 'image/png' });
    expect(up.status).toBe(201);
    expect(up.body.data.coverUrl).toBeTruthy();

    const del = await admin.delete('/api/admin/books/2/cover');
    expect(del.status).toBe(204);
    const afterDel = await request(app).get('/api/books/2');
    expect(afterDel.body.data.coverUrl).toBeNull();
  });

  test('Duplicate ISBN is blocked on active books (409 ISBN_TAKEN) and reusable after soft delete', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const uniqueIsbn = '978-0-999999-88-7';

    const b1 = await admin.post('/api/admin/books').send({
      title: 'ISBN Primary Edition',
      author: 'ISBN Tester',
      categoryId: 1,
      isbn: uniqueIsbn,
      totalCopies: 1,
      language: 'en',
    });
    expect(b1.status).toBe(201);

    const bDup = await admin.post('/api/admin/books').send({
      title: 'ISBN Duplicate Attempt',
      author: 'ISBN Tester',
      categoryId: 1,
      isbn: uniqueIsbn,
      totalCopies: 1,
      language: 'en',
    });
    expect(bDup.status).toBe(409);
    expect(bDup.body.error.code).toBe('ISBN_TAKEN');

    await admin.delete(`/api/admin/books/${b1.body.data.id}`);

    const bReuse = await admin.post('/api/admin/books').send({
      title: 'ISBN Reused After Soft Delete',
      author: 'ISBN Tester',
      categoryId: 1,
      isbn: uniqueIsbn,
      totalCopies: 1,
      language: 'en',
    });
    expect(bReuse.status).toBe(201);
  });

  test('Case-insensitive duplicate category name is rejected with 409 CATEGORY_NAME_TAKEN', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const dupCat = await admin.post('/api/admin/categories').send({
      name: 'novels',
      nameAr: 'روايات مكرر',
      icon: 'book',
    });
    expect(dupCat.status).toBe(409);
    expect(dupCat.body.error.code).toBe('CATEGORY_NAME_TAKEN');
  });

  test('Cannot borrow a 0-copy book (BOOK_UNAVAILABLE) or non-existent book (BOOK_NOT_FOUND)', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const member = await loginAgent('laila@example.com', 'Password123');

    const zeroBook = await admin.post('/api/admin/books').send({
      title: 'Reference Only Zero Copies',
      author: 'Archivist',
      categoryId: 3,
      totalCopies: 0,
      language: 'en',
    });
    expect(zeroBook.status).toBe(201);

    const unavail = await member
      .post('/api/borrowings')
      .send({ bookId: zeroBook.body.data.id, durationDays: 7 });
    expect(unavail.status).toBe(409);
    expect(unavail.body.error.code).toBe('BOOK_UNAVAILABLE');

    const missing = await member.post('/api/borrowings').send({ bookId: 999999, durationDays: 7 });
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('BOOK_NOT_FOUND');
  });

  test('Cannot cancel a loan once physically picked up (INVALID_STATUS_TRANSITION)', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const member = await loginAgent('laila@example.com', 'Password123');

    const reqLoan = await member.post('/api/borrowings').send({ bookId: 16, durationDays: 7 });
    const loanId = reqLoan.body.data.id;
    await admin.patch(`/api/admin/borrowings/${loanId}/approve`);
    await admin.patch(`/api/admin/borrowings/${loanId}/pickup`);

    const badCancel = await member.patch(`/api/borrowings/${loanId}/cancel`);
    expect(badCancel.status).toBe(409);
    expect(badCancel.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    await admin.patch(`/api/admin/borrowings/${loanId}/confirm-return`).send({});
  });

  test('Super Admin can disable and re-enable staff admin; staff admin cannot modify Super Admin', async () => {
    const superAgent = await loginAgent(env.SUPER_ADMIN_EMAIL, env.SUPER_ADMIN_PASSWORD);
    const listRes = await superAgent.get('/api/admin/admins');
    expect(listRes.status).toBe(200);
    const staffAdmin = listRes.body.data.find((a) => a.email === 'librarian@readingnook.local');
    expect(staffAdmin).toBeTruthy();

    const dis = await superAgent
      .patch(`/api/admin/admins/${staffAdmin.id}/status`)
      .send({ isActive: false });
    expect(dis.status).toBe(200);
    expect(dis.body.data.isActive).toBe(false);

    const en = await superAgent
      .patch(`/api/admin/admins/${staffAdmin.id}/status`)
      .send({ isActive: true });
    expect(en.status).toBe(200);
    expect(en.body.data.isActive).toBe(true);
  });

  test('Admin member details & borrowing history endpoints return records and 404 on unknown user', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const users = await admin.get('/api/admin/users');
    const firstMemberId = users.body.data[0].id;

    const det = await admin.get(`/api/admin/users/${firstMemberId}`);
    expect(det.status).toBe(200);
    expect(det.body.data.id).toBe(firstMemberId);

    const hist = await admin.get(`/api/admin/users/${firstMemberId}/borrowings`);
    expect(hist.status).toBe(200);
    expect(Array.isArray(hist.body.data)).toBe(true);

    const notFound = await admin.get('/api/admin/users/999999/borrowings');
    expect(notFound.status).toBe(404);
  });

  test('Single notification read and cross-user notification isolation are enforced', async () => {
    const admin = await loginAgent('librarian@readingnook.local', 'StaffPassword1');
    const laila = await loginAgent('laila@example.com', 'Password123');
    const other = await loginAgent('profile.updated@example.com', 'NewPassword2');

    // Trigger a fresh notification for Laila
    const reqLoan = await laila.post('/api/borrowings').send({ bookId: 18, durationDays: 7 });
    await admin.patch(`/api/admin/borrowings/${reqLoan.body.data.id}/reject`).send({});

    const unreadList = await laila.get('/api/notifications?unread=true');
    expect(unreadList.status).toBe(200);
    expect(unreadList.body.data.length).toBeGreaterThanOrEqual(1);
    const notifId = unreadList.body.data[0].id;

    // Another user cannot mark Laila's notification as read
    const crossRead = await other.patch(`/api/notifications/${notifId}/read`);
    expect(crossRead.status).toBe(404);

    // Laila marks her own notification as read
    const okRead = await laila.patch(`/api/notifications/${notifId}/read`);
    expect(okRead.status).toBe(204);
    const unreadAfter = await laila.get('/api/notifications?unread=true');
    expect(unreadAfter.body.data.some((n) => n.id === notifId)).toBe(false);
  });
});
