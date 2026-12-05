import pg from 'pg';
import { env } from './env.js';

const { Pool, types } = pg;

// Parse INT8 (bigint, OID 20) as JavaScript Number for safe IDs & COUNT(*) aggregates
types.setTypeParser(20, (val) => (val === null ? null : Number(val)));

const connectionString = env.NODE_ENV === 'test' ? env.TEST_DATABASE_URL : env.DATABASE_URL;

export const pool = new Pool({
  connectionString,
  max: 15,
  idleTimeoutMillis: 30000,
});

export async function query(text, params = []) {
  return pool.query(text, params);
}

export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
