import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { env } from '../src/config/env.js';
import { runMigrations } from './migrate.js';
import { runSeed } from './seed.js';

export async function resetDatabase({ useTestDb = false, minimalSeed = false, silent = false } = {}) {
  if (env.NODE_ENV === 'production' && !useTestDb) {
    throw new Error('Refusing to reset database in production environment!');
  }

  const connectionString = useTestDb ? env.TEST_DATABASE_URL : env.DATABASE_URL;
  const pool = new pg.Pool({ connectionString });
  try {
    await pool.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  } finally {
    await pool.end();
  }

  await runMigrations({ useTestDb, silent });
  await runSeed({ useTestDb, minimal: minimalSeed, silent });
  if (!silent) console.log(`Database reset completed (${useTestDb ? 'test' : 'dev'}).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const useTestDb = process.argv.includes('--db=test');
  resetDatabase({ useTestDb }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
