import { createApp } from './app.js';
import { pool } from './config/db.js';
import { env } from './config/env.js';
import { startScheduler, stopScheduler } from './jobs/scheduler.js';

const app = createApp();

const host = process.env.HOST || '0.0.0.0';
const server = app.listen(env.PORT, host, () => {
  console.log(`The Reading Nook server running at http://localhost:${env.PORT} (bound to ${host})`);
  startScheduler();
});

function shutdown() {
  stopScheduler();
  server.close(async () => {
    await pool.end().catch(() => {});
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
