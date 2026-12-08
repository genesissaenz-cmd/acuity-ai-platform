import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { localPostgresUrl } from '../server/db/local-url.ts';

const url=process.env.ACUITY_LOCAL_POSTGRES_URL;
if (!url) process.exit(0);
const pool=new Pool({connectionString:localPostgresUrl(url),connectionTimeoutMillis:5000,max:1,application_name:'acuity-test-role-setup'});
try {
  await pool.query(await readFile(new URL('../migrations/postgresql/bootstrap_roles.sql',import.meta.url),'utf8'));
  await pool.query("ALTER ROLE acuity_runtime PASSWORD 'acuity-local-fixture-test-only-password'");
  await pool.query("ALTER ROLE acuity_migrator PASSWORD 'acuity-local-fixture-migration-only-password'");
  await pool.query("ALTER ROLE acuity_reporting PASSWORD 'acuity-local-fixture-reporting-only-password'");
  await pool.query("ALTER ROLE acuity_backup PASSWORD 'acuity-local-fixture-backup-only-password'");
  await pool.query("ALTER ROLE acuity_recovery PASSWORD 'acuity-local-fixture-recovery-only-password'");
} finally { await pool.end(); }
