import { Pool } from 'pg';
import { localPostgresUrl } from '../server/db/local-url.ts';
import { postgresTenantContextSecret } from '../server/config.ts';
import { migratePostgres, setPostgresTenantContextSecret } from '../server/db/postgres.ts';

const url=process.env.ACUITY_MIGRATION_DATABASE_URL;
if (!url) throw new Error('Set ACUITY_MIGRATION_DATABASE_URL to the dedicated local migration login.');
const secret=postgresTenantContextSecret(process.env.ACUITY_DB_CONTEXT_SECRET);
const pool=new Pool({connectionString:localPostgresUrl(url),connectionTimeoutMillis:5000,max:2,application_name:'acuity-migrator'});
try {
  const applied=await migratePostgres(pool);
  await setPostgresTenantContextSecret(pool,secret);
  console.log(JSON.stringify({appliedMigrations:applied,tenantContextSecretConfigured:true}));
} finally { await pool.end(); }
