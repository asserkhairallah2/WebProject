# The Reading Nook — Library Management System

Full-stack bilingual (**English LTR / Arabic RTL**, **Light & Dark Mode**) Library Management System built with **HTML, CSS, Vanilla JavaScript (ES Modules)**, **Node.js + Express.js**, and **PostgreSQL**.

---

## Features

- **Public Catalog & Search**:
  - Browse featured books, new arrivals, popular titles, and 8 curated categories.
  - Bilingual search with PostgreSQL `normalize_text()` + `pg_trgm` GIN indexing (supports Arabic Alef/Hamza/Teh Marbuta normalization, titles, authors, ISBN, and shelf locations).
  - Filter by category and live shelf availability; sort by newest, title, author, popularity, publish year, or availability; paginated at 12 books per page.
- **Authentication & Role-Based Access Control**:
  - `httpOnly`, `SameSite=Strict` JWT cookie authentication with CSRF `Origin` verification and auth rate-limiting.
  - Three roles: **Member (`user`)**, **Librarian (`admin`)**, and **Super Admin (`super_admin`)**.
  - Instant account deactivation enforcement on active sessions.
- **Member Experience**:
  - Save/remove favorites, request available books for configurable durations (`7`, `14`, or `21` days — 100% free, no payments or fines).
  - Track requests, active loans, pickup deadlines, and return dates; cancel pending/approved requests or request book returns.
  - Real-time in-app notification bell with unread counter, due-soon reminders, and profile/password management.
- **Admin & Super Admin Workspace**:
  - **Dashboard**: 8 live KPI cards, 3 theme-aware & RTL-aware Chart.js visualizations, actionable request queue, and overdue alerts.
  - **Books & Covers**: Full CRUD, soft delete (preserving historical loans), featured toggles, and Multer book cover image upload (`JPG/PNG/WEBP`, max `2 MB`).
  - **Categories**: Bilingual (`EN`/`AR`) CRUD with non-empty deletion protection.
  - **Borrowings**: Status tabs (`All`, `Pending`, `Ready for pickup`, `Borrowed`, `Overdue`, `Return requested`, `History`), approve/reject with optional notes, mark physical pickup, and confirm physical return.
  - **Members**: Search/filter members, inspect borrowing history, flag overdue accounts, and enable/disable accounts.
  - **Super Admin**: Manage staff admin accounts and configure live library borrowing rules (`maxActiveBorrowings`, `borrowDurationOptions`, `pickupDeadlineDays`, `dueReminderDays`).
- **Automated Background Jobs**:
  - Hourly `node-cron` jobs guarded by PostgreSQL `pg_try_advisory_lock`: automatic pickup-window expiration (releasing reserved copies), overdue status marking, and one-time due-soon reminders.

---

## Project Structure

```text
WebProjectCode/
├── client/                  # Static frontend served by Express (HTML + CSS + Vanilla JS ES Modules)
│   ├── admin/               # Admin & Super Admin HTML entry points
│   ├── assets/
│   │   ├── css/             # Local @font-face rules + responsive logical-property stylesheet
│   │   ├── fonts/           # Self-hosted Outfit, Cairo, and IBM Plex Sans Arabic (.woff2)
│   │   ├── i18n/            # English (en.json) & Arabic (ar.json) UI dictionaries
│   │   ├── img/             # Official Light/Dark brand logos & multi-size favicons
│   │   ├── js/              # Core utilities, reusable components, public/member/admin modules
│   │   └── vendor/          # Self-hosted Chart.js UMD bundle
│   └── *.html               # Public & member HTML pages
├── database/
│   ├── migrations/          # Ordered SQL migrations (001..009)
│   └── seeds/               # Real 40-book bilingual catalog dataset (8 categories)
└── server/                  # Node.js + Express REST API & static host
    ├── scripts/             # migrate.js, seed.js, db-reset.js
    ├── src/
    │   ├── config/          # Environment validation & PostgreSQL connection pool
    │   ├── jobs/            # Advisory-locked scheduled borrowing maintenance jobs
    │   ├── middleware/      # Auth, CSRF Origin, Zod validation, rate-limit, Multer upload
    │   ├── routes/          # Auth, public, member, and admin/super-admin routers
    │   ├── services/        # Transactional raw-SQL business logic
    │   ├── utils/           # ApiError, JWT, password hashing, pagination, text normalization
    │   └── validators/      # Zod request schemas
    ├── tests/               # Jest + Supertest integration test suite
    └── uploads/covers/      # Uploaded book cover images
```

---

## Prerequisites & Setup

1. **Requirements**:
   - **Node.js** `v20+`
   - **PostgreSQL** `15+` running on `127.0.0.1:5432` with databases `library_db` and `library_test`

2. **Install Backend Dependencies**:
   ```powershell
   cd server
   npm install
   ```

3. **Configure Environment**:
   Copy `.env.example` to `.env` inside `server/` and adjust credentials if needed:
   ```powershell
   Copy-Item .env.example .env
   ```

4. **Run Migrations & Seed Data**:
   ```powershell
   npm run db:migrate
   npm run db:seed
   ```
   *(To drop, re-migrate, and re-seed from scratch during development: `npm run db:reset`)*

5. **Start the Server**:
   ```powershell
   npm run dev
   # or production mode:
   npm start
   ```
   Open **http://localhost:3000** in your browser.

---

## Running Automated Tests

The test suite runs against `TEST_DATABASE_URL` (`library_test`) using Jest + Supertest:

```powershell
cd server
npm test
```

---

## Seeded Development Accounts

> Provided for local testing and evaluation only (never displayed in the UI).

| Role | Email | Password | Notes |
| :--- | :--- | :--- | :--- |
| **Super Admin** | `nour@readingnook.local` | `AdminPass123` | Full access including Admins & Settings |
| **Admin** | `ahmed@readingnook.local` | `AdminPass123` | Books, Categories, Borrowings & Members |
| **Member** | `sara@example.com` | `MemberPass123` | Active loans, favorites & notifications |
| **Member** | `omar@example.com` | `MemberPass123` | Has overdue loan (tests overdue block) |
| **Member** | `mariam@example.com` | `MemberPass123` | At max active borrowing limit (3/3) |
| **Member** | `youssef@example.com` | `MemberPass123` | Pending borrowing request |
| **Member (Disabled)** | `karim@example.com` | `MemberPass123` | Disabled account (tests login block) |
