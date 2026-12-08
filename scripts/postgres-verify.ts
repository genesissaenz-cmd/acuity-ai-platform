import { Pool } from 'pg';
import { postgresConnectionUrl,type PostgresConnectionMode } from '../server/db/connection-url.ts';
import { verifyPostgresSecurity } from '../server/db/postgres-verification.ts';

const mode=process.env.ACUITY_PG_VERIFY_MODE as PostgresConnectionMode|undefined ?? 'fixture';
if(!['fixture','replit-managed','external'].includes(mode)) throw new Error('Set ACUITY_PG_VERIFY_MODE to fixture, replit-managed, or external.');
const target=process.env.ACUITY_DATABASE_TARGET;
const key=target?.toUpperCase();
const migrationUrl=target?process.env[`ACUITY_MIGRATION_DATABASE_URL_${key}`]:process.env.ACUITY_MIGRATION_DATABASE_URL;
const runtimeUrl=mode==='replit-managed'?process.env.DATABASE_URL:target?process.env[`ACUITY_DATABASE_URL_${key}`]:process.env.DATABASE_URL;
const reportingUrl=target?process.env[`ACUITY_REPORTING_DATABASE_URL_${key}`]:process.env.ACUITY_REPORTING_DATABASE_URL;
if(!migrationUrl||!runtimeUrl||!reportingUrl) throw new Error('Set distinct migration, runtime, and reporting URLs for the same database target.');
const remote=process.env.ACUITY_PG_VERIFY_ALLOW_REMOTE==='READ_ONLY_ONLY';
if(mode!=='fixture'&&!remote) throw new Error('Remote verification requires ACUITY_PG_VERIFY_ALLOW_REMOTE=READ_ONLY_ONLY.');
const migrationConnection=postgresConnectionUrl(migrationUrl,mode);
if(mode==='external') {
  const allow=(process.env.ACUITY_DATABASE_HOST_ALLOWLIST??'').split(',').map(v=>v.trim().toLowerCase()).filter(Boolean);
  if(!allow.length||[migrationUrl,runtimeUrl,reportingUrl].some(value=>!allow.includes(new URL(value).hostname.toLowerCase()))) {
    throw new Error('All external database destinations must be in ACUITY_DATABASE_HOST_ALLOWLIST.');
  }
}
const runtimeConnection=postgresConnectionUrl(runtimeUrl,mode);
const reportingConnection=postgresConnectionUrl(reportingUrl,mode);
const pool=(connection:{connectionString:string;ssl?:false},name:string)=>new Pool({connectionString:connection.connectionString,
  ...('ssl' in connection?{ssl:connection.ssl}:{}),max:1,connectionTimeoutMillis:3000,application_name:name});
const migration=pool(migrationConnection,'acuity-read-only-migration-verify');
const runtime=pool(runtimeConnection,'acuity-read-only-runtime-verify');
const reporting=pool(reportingConnection,'acuity-read-only-reporting-verify');
try {
  const begin=await migration.query('BEGIN READ ONLY');
  void begin;
  const version=(await migration.query<{role:string;version:number;count:number;min:number;max:number;pgcrypto:boolean}>(`
    SELECT current_user AS role,current_setting('server_version_num')::integer AS version,
      (SELECT count(*)::integer FROM acuity_schema_migrations) AS count,
      (SELECT min(version)::integer FROM acuity_schema_migrations) AS min,
      (SELECT max(version)::integer FROM acuity_schema_migrations) AS max,
      EXISTS(SELECT 1 FROM pg_extension WHERE extname='pgcrypto') AS pgcrypto`)).rows[0];
  if(version.role!=='acuity_migrator'||version.version<160000||version.count!==9||version.min!==1||version.max!==9||!version.pgcrypto) {
    throw new Error('Migration history, PostgreSQL version, or pgcrypto verification failed.');
  }
  const roles=(await migration.query<{rolname:string;rolcanlogin:boolean;rolsuper:boolean;rolcreatedb:boolean;rolcreaterole:boolean;rolbypassrls:boolean}>(`
    SELECT rolname,rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolbypassrls FROM pg_roles
    WHERE rolname=ANY($1)`,[['acuity_db_owner','acuity_ledger_writer','acuity_runtime','acuity_migrator','acuity_reporting','acuity_backup','acuity_recovery']])).rows;
  if(roles.length!==7) throw new Error('Required Acuity roles are incomplete.');
  const roleMap=new Map(roles.map(role=>[role.rolname,role]));
  for(const name of ['acuity_db_owner','acuity_ledger_writer']) if(roleMap.get(name)?.rolcanlogin!==false) throw new Error('Owner and ledger roles must be NOLOGIN.');
  for(const name of ['acuity_runtime','acuity_migrator','acuity_reporting','acuity_backup','acuity_recovery']) {
    const role=roleMap.get(name);if(!role?.rolcanlogin||role.rolsuper||role.rolcreatedb||role.rolcreaterole) throw new Error('An application database login has unsafe role attributes.');
  }
  if(roleMap.get('acuity_backup')?.rolbypassrls!==true||['acuity_runtime','acuity_reporting','acuity_migrator','acuity_recovery'].some(name=>roleMap.get(name)?.rolbypassrls)) {
    throw new Error('Only the dedicated backup role may have BYPASSRLS.');
  }
  await migration.query('SET LOCAL ROLE acuity_db_owner');
  const contextSecret=(await migration.query("SELECT EXISTS(SELECT 1 FROM acuity_private.tenant_context_secret WHERE singleton) AS configured")).rows[0]?.configured;
  if(!contextSecret) throw new Error('PostgreSQL tenant-context secret is not configured.');
  await migration.query('ROLLBACK');
  const [runtimeStatus,reportingStatus]=await Promise.all([
    verifyPostgresSecurity(runtime,'acuity_runtime'),verifyPostgresSecurity(reporting,'acuity_reporting')
  ]);
  process.stdout.write(JSON.stringify({target:target??'local fixture',mode,postgresVersion:version.version,migrations:9,pgcrypto:true,
    roleSeparation:'pass',tenantContextSecretConfigured:true,runtime:runtimeStatus,reporting:reportingStatus,
    backupRestore:'unverified: provider retention and isolated restore must be exercised separately'},null,2)+'\n');
} catch(error) {
  await migration.query('ROLLBACK').catch(()=>{});
  throw error;
} finally { await Promise.all([migration.end(),runtime.end(),reporting.end()]); }
