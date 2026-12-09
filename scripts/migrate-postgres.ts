import { Pool } from 'pg';
import { postgresTenantContextSecret } from '../server/config.ts';
import { postgresConnectionUrl,type PostgresConnectionMode } from '../server/db/connection-url.ts';
import { migratePostgres, setPostgresTenantContextSecret } from '../server/db/postgres.ts';

const mode=process.env.ACUITY_PG_MIGRATION_MODE as PostgresConnectionMode|undefined ?? 'fixture';
if (!['fixture','replit-managed','external','render-internal'].includes(mode)) throw new Error('Set ACUITY_PG_MIGRATION_MODE to fixture, replit-managed, external, or render-internal.');
const target=process.env.ACUITY_DATABASE_TARGET;
if (mode!=='fixture'&&(!['development','staging','production'].includes(target??'')||process.env.ACUITY_PG_MIGRATION_CONFIRMATION!=='I_APPROVE_EXPLICIT_MIGRATION')) {
  throw new Error('Hosted migrations require a named target and ACUITY_PG_MIGRATION_CONFIRMATION=I_APPROVE_EXPLICIT_MIGRATION.');
}
if(mode==='replit-managed'&&process.env.REPLIT_DEPLOYMENT!=='1') throw new Error('Replit-managed migrations can only run inside Replit.');
if(mode==='render-internal'&&(process.env.RENDER!=='true'||!process.env.RENDER_SERVICE_ID)) throw new Error('Render internal migrations can only run inside a Render service.');
const url=mode==='fixture'?process.env.ACUITY_MIGRATION_DATABASE_URL:process.env[`ACUITY_MIGRATION_DATABASE_URL_${target!.toUpperCase()}`];
if (!url) throw new Error('Set the migration-only database URL for the selected target.');
const connection=postgresConnectionUrl(url,mode);
if(mode==='external'||mode==='render-internal') {
  const host=new URL(connection.connectionString).hostname.toLowerCase();
  const allowed=(process.env.ACUITY_DATABASE_HOST_ALLOWLIST??'').split(',').map(item=>item.trim().toLowerCase()).filter(Boolean);
  if(!allowed.includes(host)) throw new Error('External migration host is outside ACUITY_DATABASE_HOST_ALLOWLIST.');
}
const secret=postgresTenantContextSecret(process.env.ACUITY_DB_CONTEXT_SECRET);
const pool=new Pool({connectionString:connection.connectionString,...('ssl' in connection?{ssl:connection.ssl}:{}),connectionTimeoutMillis:5000,max:2,application_name:'acuity-explicit-migrator'});
try {
  const identity=(await pool.query<{role:string;version:number;owner_set:boolean;schema_create:boolean;super:boolean;create_db:boolean;create_role:boolean;bypass:boolean;membership_count:number}>(`
    SELECT current_user AS role,current_setting('server_version_num')::integer AS version,
      pg_has_role(current_user,'acuity_db_owner','SET') AS owner_set,
      has_schema_privilege('acuity_db_owner',current_schema(),'CREATE') AS schema_create,
      r.rolsuper AS super,r.rolcreatedb AS create_db,r.rolcreaterole AS create_role,r.rolbypassrls AS bypass,
      (SELECT count(*)::integer FROM pg_auth_members WHERE member=r.oid) AS membership_count
    FROM pg_roles r WHERE r.rolname=current_user`)).rows[0];
  if(!identity||identity.role!=='acuity_migrator'||identity.version<160000||!identity.owner_set||!identity.schema_create||identity.super||identity.create_db||identity.create_role||identity.bypass||identity.membership_count!==1) {
    throw new Error('Migration login must be the isolated acuity_migrator role with PostgreSQL 16+, owner SET membership, and no elevated attributes.');
  }
  const applied=await migratePostgres(pool);
  await setPostgresTenantContextSecret(pool,secret);
  await pool.query('BEGIN READ ONLY');
  try {
    await pool.query('SET LOCAL ROLE acuity_db_owner');
    const versions=(await pool.query<{version:number}>('SELECT version FROM acuity_schema_migrations ORDER BY version')).rows.map(row=>Number(row.version));
    if(versions.length!==9||versions.some((version,index)=>version!==index+1)) throw new Error('Post-migration version verification failed.');
    await pool.query('ROLLBACK');
    console.log(JSON.stringify({target:target??'local fixture',appliedMigrations:applied,verifiedMigrationCount:versions.length,tenantContextSecretConfigured:true}));
  } catch(error) {
    await pool.query('ROLLBACK').catch(()=>{});
    throw error;
  }
} finally { await pool.end(); }
