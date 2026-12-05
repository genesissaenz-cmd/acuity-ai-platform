import { Pool } from 'pg';
import { migratePostgres } from '../server/db/postgres.ts';
import { transferSqliteFixtures } from '../server/db/postgres-transfer.ts';

const [action, sourcePath] = process.argv.slice(2);
const connectionString = process.env.ACUITY_LOCAL_POSTGRES_URL;
if (!connectionString || !['migrate','transfer-fixtures'].includes(action ?? '') || (action === 'transfer-fixtures' && !sourcePath)) {
  throw new Error('Set ACUITY_LOCAL_POSTGRES_URL and specify migrate or transfer-fixtures <SQLite file>.');
}
const url = new URL(connectionString);
if (!['postgres:','postgresql:'].includes(url.protocol) || !['localhost','127.0.0.1','[::1]'].includes(url.hostname)) {
  throw new Error('This development migration command requires a loopback PostgreSQL URL.');
}

const pool = new Pool({ connectionString, connectionTimeoutMillis:5_000, max:2 });
try {
  const migrations = await migratePostgres(pool);
  console.log(JSON.stringify({ appliedMigrations:migrations }));
  if (action === 'transfer-fixtures') console.log(JSON.stringify({ transferred:await transferSqliteFixtures(sourcePath,pool) }));
} finally { await pool.end(); }
