import cron from 'node-cron';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import { runAllBorrowingJobs } from './borrowing.jobs.js';

const ADVISORY_LOCK_KEY = 948271;
let scheduledTask = null;

export async function executeJobsWithLock() {
  const client = await pool.connect();
  try {
    const lockRes = await client.query('SELECT pg_try_advisory_lock($1) AS acquired', [
      ADVISORY_LOCK_KEY,
    ]);
    if (!lockRes.rows[0].acquired) return null;

    try {
      return await runAllBorrowingJobs(new Date());
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY]).catch(() => {});
    }
  } finally {
    client.release();
  }
}

export function startScheduler() {
  if (!env.JOBS_ENABLED || env.NODE_ENV === 'test') return;

  // Run once on startup
  executeJobsWithLock().catch((err) => {
    console.error('[Jobs] Initial run failed:', err.message);
  });

  scheduledTask = cron.schedule(env.JOBS_CRON, () => {
    executeJobsWithLock().catch((err) => {
      console.error('[Jobs] Scheduled run failed:', err.message);
    });
  });
}

export function stopScheduler() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}
