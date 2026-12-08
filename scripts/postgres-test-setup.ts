import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { localPostgresUrl } from '../server/db/local-url.ts';
import { migratePostgres,setPostgresTenantContextSecret } from '../server/db/postgres.ts';
import { PostgresDatabase } from '../server/db/postgres-database.ts';

const targets=[['postgres tests',process.env.ACUITY_LOCAL_POSTGRES_URL],['collection tests',process.env.ACUITY_COLLECTION_POSTGRES_URL],
  ['lifecycle tests',process.env.ACUITY_LIFECYCLE_POSTGRES_URL],['browser tests',process.env.ACUITY_BROWSER_ADMIN_POSTGRES_URL],
  ['hosted tests',process.env.ACUITY_HOSTED_TEST_ADMIN_URL]].filter((entry):entry is [string,string]=>Boolean(entry[1]));
if(!targets.length) process.exit(0);
const contextSecret='local hosted runtime database tenant context secret 2026';
const bootstrap=await readFile(new URL('../migrations/postgresql/bootstrap_roles.sql',import.meta.url),'utf8');
const completed=new Set<string>();
const strictDisposable=process.env.ACUITY_POSTGRES_DISPOSABLE==='1'
  && process.env.ACUITY_POSTGRES_TEST_CONFIRMATION==='I_APPROVE_LOCAL_DISPOSABLE_POSTGRES';
for(const [label,url] of targets) {
  const normalized=localPostgresUrl(url);
  const database=new URL(normalized).pathname;
  if(completed.has(database)) continue;
  const pool=new Pool({connectionString:normalized,connectionTimeoutMillis:5000,max:1,application_name:'acuity-disposable-test-setup'});
  try {
    if(strictDisposable){
      const identity=(await pool.query<{database:string;role:string;owner:string;server:string|null}>(`
        SELECT current_database() AS database,current_user AS role,owner.rolname AS owner,inet_server_addr()::text AS server
        FROM pg_database db JOIN pg_roles owner ON owner.oid=db.datdba WHERE db.datname=current_database()`)).rows[0];
      if(!identity||identity.database!==database.slice(1)||identity.role!==identity.owner
        ||!(identity.server?.startsWith('127.')||identity.server==='::1')){
        throw new Error(`Strict test database ${database.slice(1)} must be owned by the connecting role on a loopback server.`);
      }
      const guard=(await pool.query<{present:boolean}>("SELECT to_regnamespace('acuity_local_test_guard') IS NOT NULL AS present")).rows[0]?.present;
      if(guard){
        const marker=(await pool.query<{marker:string}>('SELECT marker FROM acuity_local_test_guard.database_marker')).rows;
        if(marker.length!==1||marker[0].marker!=='synthetic-local-postgres-test-database-v1'){
          throw new Error(`Strict test database ${database.slice(1)} has an invalid disposable marker.`);
        }
      }else{
        const occupied=(await pool.query<{schemas:number;relations:number}>(`
          SELECT (SELECT count(*)::integer FROM pg_namespace n WHERE n.nspname NOT IN ('pg_catalog','information_schema','public')
              AND n.nspname NOT LIKE 'pg_toast%') AS schemas,
            (SELECT count(*)::integer FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
              WHERE (n.nspname='public' OR (n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%'))
                AND c.relkind IN ('r','p','v','m','S','f')
                AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='e')) AS relations`)).rows[0];
        if(occupied.schemas!==0||occupied.relations!==0)throw new Error(`Unmarked strict test database ${database.slice(1)} is not empty; refusing to reset it.`);
        await pool.query('CREATE SCHEMA acuity_local_test_guard');
        await pool.query('CREATE TABLE acuity_local_test_guard.database_marker(marker text PRIMARY KEY)');
        await pool.query("INSERT INTO acuity_local_test_guard.database_marker VALUES ('synthetic-local-postgres-test-database-v1')");
      }
      const schemas=(await pool.query<{name:string}>(`SELECT nspname AS name FROM pg_namespace
        WHERE nspname NOT IN ('pg_catalog','information_schema','public','acuity_local_test_guard') AND nspname NOT LIKE 'pg_toast%'`)).rows;
      for(const schema of schemas)await pool.query('DROP SCHEMA "'+schema.name.replaceAll('"','""')+'" CASCADE');
      await pool.query('DROP SCHEMA public CASCADE');
      await pool.query('CREATE SCHEMA public AUTHORIZATION pg_database_owner');
    }
    await pool.query(bootstrap);
    await pool.query("ALTER ROLE acuity_runtime PASSWORD 'acuity-local-fixture-test-only-password'");
    await pool.query("ALTER ROLE acuity_migrator PASSWORD 'acuity-local-fixture-migration-only-password'");
    await pool.query("ALTER ROLE acuity_reporting PASSWORD 'acuity-local-fixture-reporting-only-password'");
    await pool.query("ALTER ROLE acuity_backup PASSWORD 'acuity-local-fixture-backup-only-password'");
    await pool.query("ALTER ROLE acuity_recovery PASSWORD 'acuity-local-fixture-recovery-only-password'");
    await migratePostgres(pool);
    await setPostgresTenantContextSecret(pool,contextSecret);
    const history=(await pool.query<{count:number;min:number;max:number}>(
      'SELECT count(*)::integer AS count,min(version)::integer AS min,max(version)::integer AS max FROM acuity_schema_migrations')).rows[0];
    if(history.count!==9||history.min!==1||history.max!==9)throw new Error(`Migration history verification failed for ${database.slice(1)}.`);
    const runtimeUrl=new URL(normalized);runtimeUrl.username='acuity_runtime';runtimeUrl.password='acuity-local-fixture-test-only-password';
    const reportingUrl=new URL(normalized);reportingUrl.username='acuity_reporting';reportingUrl.password='acuity-local-fixture-reporting-only-password';
    const runtime=await PostgresDatabase.open(runtimeUrl.href,{contextSecret});
    const reporting=await PostgresDatabase.open(reportingUrl.href,{contextSecret,expectedRole:'acuity_reporting'});
    try{await runtime.verifySecurity();await reporting.verifySecurity();}
    finally{await Promise.all([runtime.close(),reporting.close()]);}
    completed.add(database);
    process.stdout.write(JSON.stringify({fixtureDatabase:database.slice(1),setup:'roles, migrations 001-009, runtime/reporting grants, forced RLS and ledger verified',source:label})+'\n');
  } finally { await pool.end(); }
}
