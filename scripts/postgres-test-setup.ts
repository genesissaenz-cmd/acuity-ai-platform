import { readFile } from 'node:fs/promises';
import { lstatSync,realpathSync,statSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';
import { localPostgresUrl } from '../server/db/local-url.ts';
import { migratePostgres,setPostgresTenantContextSecret } from '../server/db/postgres.ts';
import { PostgresDatabase } from '../server/db/postgres-database.ts';
import { verifyOwnedPostgresTestCluster } from './postgres-test-cluster.ts';

const targets=[['postgres tests','ACUITY_LOCAL_POSTGRES_URL','acuity_regression_disposable'],
  ['collection tests','ACUITY_COLLECTION_POSTGRES_URL','acuity_collection_disposable'],
  ['lifecycle tests','ACUITY_LIFECYCLE_POSTGRES_URL','acuity_lifecycle_disposable'],
  ['browser tests','ACUITY_BROWSER_ADMIN_POSTGRES_URL','acuity_browser_disposable'],
  ['hosted tests','ACUITY_HOSTED_TEST_ADMIN_URL','acuity_hosted_disposable']] as const;
const clusterRoot=process.env.ACUITY_POSTGRES_TEST_DATA_DIRECTORY;
const nonce=process.env.ACUITY_POSTGRES_TEST_CLUSTER_NONCE;
const controlUrl=process.env.ACUITY_POSTGRES_TEST_CONTROL_URL;
const port=Number(process.env.ACUITY_POSTGRES_TEST_CLUSTER_PORT);
const systemIdentifier=process.env.ACUITY_POSTGRES_TEST_SYSTEM_IDENTIFIER;
const dataDirectory=clusterRoot?join(clusterRoot,'data'):undefined;
const adminPassword=process.env.ACUITY_POSTGRES_TEST_ADMIN_PASSWORD;
const rolePasswords={runtime:process.env.ACUITY_POSTGRES_TEST_RUNTIME_PASSWORD,migrator:process.env.ACUITY_POSTGRES_TEST_MIGRATOR_PASSWORD,
  reporting:process.env.ACUITY_POSTGRES_TEST_REPORTING_PASSWORD,backup:process.env.ACUITY_POSTGRES_TEST_BACKUP_PASSWORD,
  recovery:process.env.ACUITY_POSTGRES_TEST_RECOVERY_PASSWORD};
if(!clusterRoot||!nonce||!controlUrl||!Number.isInteger(port)||!systemIdentifier||!dataDirectory||!adminPassword
  ||Object.values(rolePasswords).some(value=>!value||! /^[A-Za-z0-9_-]{43}$/.test(value)))
  throw new Error('PostgreSQL role setup is private to the strict harness-owned temporary cluster.');
const root=realpathSync(clusterRoot);
const rootStat=lstatSync(root);
if(rootStat.isSymbolicLink()||!rootStat.isDirectory()||rootStat.uid!==process.getuid?.()||(rootStat.mode&0o077)!==0)
  throw new Error('PostgreSQL role setup refuses a cluster directory not owned by the current harness user.');
const identity=JSON.parse(await readFile(join(root,'harness-owner.json'),'utf8')) as {nonce:string;root:string;data:string;createdBy:number;port:number;postmasterPid?:number;systemIdentifier?:string};
if(identity.nonce!==nonce||identity.root!==root||identity.data!==dataDirectory||identity.port!==port
  ||identity.systemIdentifier!==systemIdentifier||!identity.postmasterPid)
  throw new Error('PostgreSQL role setup refused a mismatched cluster ownership record.');

const normalizedControl=localPostgresUrl(controlUrl);
const parsedControl=new URL(normalizedControl);
if(parsedControl.hostname!=='127.0.0.1'||Number(parsedControl.port)!==port||decodeURIComponent(parsedControl.username)!=='acuity_test_admin'
  ||decodeURIComponent(parsedControl.password)!==adminPassword||parsedControl.pathname!=='/postgres')
  throw new Error('PostgreSQL role setup refused a control connection outside its owned cluster.');
async function verifyClusterOwnership(){
  const guardPool=new Pool({connectionString:normalizedControl,connectionTimeoutMillis:3000,max:1,application_name:'acuity-test-cluster-ownership-check'});
  try {await verifyOwnedPostgresTestCluster(guardPool,{root,nonce,expectedAdmin:'acuity_test_admin',expectedPort:port,
      expectedDataDirectory:dataDirectory!,expectedSystemIdentifier:systemIdentifier!,rootIdentity:{dev:rootStat.dev,ino:rootStat.ino}});}
  finally {await guardPool.end();}
}
await verifyClusterOwnership();

const contextSecret='local hosted runtime database tenant context secret 2026';
const bootstrap=await readFile(new URL('../migrations/postgresql/bootstrap_roles.sql',import.meta.url),'utf8');
const completed=new Set<string>();
for(const [label,key,expectedName] of targets) {
  const value=process.env[key];
  if(!value)throw new Error(`The owned PostgreSQL test cluster did not provide ${key}.`);
  const normalized=localPostgresUrl(value);
  const parsed=new URL(normalized);
  const database=decodeURIComponent(parsed.pathname.slice(1));
  if(parsed.hostname!=='127.0.0.1'||Number(parsed.port)!==port||decodeURIComponent(parsed.username)!=='acuity_test_admin'
    ||decodeURIComponent(parsed.password)!==adminPassword||database!==expectedName)
    throw new Error(`${key} does not point to the harness-owned disposable cluster.`);
  if(completed.has(database))continue;
  const pool=new Pool({connectionString:normalized,connectionTimeoutMillis:5000,max:1,application_name:'acuity-owned-disposable-test-setup'});
  try {
    const dbIdentity=(await pool.query<{database:string;role:string;owner:string;server:string|null}>(`
      SELECT current_database() AS database,current_user AS role,owner.rolname AS owner,inet_server_addr()::text AS server
      FROM pg_database db JOIN pg_roles owner ON owner.oid=db.datdba WHERE db.datname=current_database()`)).rows[0];
    if(!dbIdentity||dbIdentity.database!==database||dbIdentity.role!=='acuity_test_admin'||dbIdentity.owner!=='acuity_test_admin'
      ||dbIdentity.server?.split('/')[0]!=='127.0.0.1')throw new Error('The test database is outside the harness-owned PostgreSQL cluster.');
    const guard=(await pool.query<{present:boolean}>("SELECT to_regnamespace('acuity_local_test_guard') IS NOT NULL AS present")).rows[0]?.present;
    if(guard){
      const marker=(await pool.query<{marker:string}>('SELECT marker FROM acuity_local_test_guard.database_marker')).rows;
      if(marker.length!==1||marker[0].marker!=='synthetic-local-postgres-test-database-v1')throw new Error('The test database marker is invalid.');
    } else {
      const occupied=(await pool.query<{schemas:number;relations:number}>(`
        SELECT (SELECT count(*)::integer FROM pg_namespace n WHERE n.nspname NOT IN ('pg_catalog','information_schema','public')
            AND n.nspname NOT LIKE 'pg_toast%') AS schemas,
          (SELECT count(*)::integer FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE (n.nspname='public' OR (n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%'))
              AND c.relkind IN ('r','p','v','m','S','f')
              AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='e')) AS relations`)).rows[0];
      if(occupied.schemas!==0||occupied.relations!==0)throw new Error(`Unmarked strict test database ${database} is not empty; refusing to reset it.`);
      await pool.query('CREATE SCHEMA acuity_local_test_guard');
      await pool.query('CREATE TABLE acuity_local_test_guard.database_marker(marker text PRIMARY KEY)');
      await pool.query("INSERT INTO acuity_local_test_guard.database_marker VALUES ('synthetic-local-postgres-test-database-v1')");
    }
    const schemas=(await pool.query<{name:string}>(`SELECT nspname AS name FROM pg_namespace
      WHERE nspname NOT IN ('pg_catalog','information_schema','public','acuity_local_test_guard') AND nspname NOT LIKE 'pg_toast%'`)).rows;
    for(const schema of schemas)await pool.query('DROP SCHEMA "'+schema.name.replaceAll('"','""')+'" CASCADE');
    await pool.query('DROP SCHEMA public CASCADE');
    await pool.query('CREATE SCHEMA public AUTHORIZATION pg_database_owner');
    await verifyClusterOwnership();
    await pool.query(bootstrap);
    await verifyClusterOwnership();
    await pool.query(`ALTER ROLE acuity_runtime PASSWORD '${rolePasswords.runtime}'`);
    await pool.query(`ALTER ROLE acuity_migrator PASSWORD '${rolePasswords.migrator}'`);
    await pool.query(`ALTER ROLE acuity_reporting PASSWORD '${rolePasswords.reporting}'`);
    await pool.query(`ALTER ROLE acuity_backup PASSWORD '${rolePasswords.backup}'`);
    await pool.query(`ALTER ROLE acuity_recovery PASSWORD '${rolePasswords.recovery}'`);
    await migratePostgres(pool);
    await setPostgresTenantContextSecret(pool,contextSecret);
    await pool.query('BEGIN READ ONLY');
    try {
      await pool.query('SET LOCAL ROLE acuity_db_owner');
      const history=(await pool.query<{count:number;min:number;max:number}>(
        'SELECT count(*)::integer AS count,min(version)::integer AS min,max(version)::integer AS max FROM acuity_schema_migrations')).rows[0];
      if(history.count!==9||history.min!==1||history.max!==9)throw new Error(`Migration history verification failed for ${database}.`);
      await pool.query('ROLLBACK');
    } catch(error) {await pool.query('ROLLBACK').catch(()=>{});throw error;}
    const runtimeUrl=new URL(normalized);runtimeUrl.username='acuity_runtime';runtimeUrl.password=rolePasswords.runtime;
    const reportingUrl=new URL(normalized);reportingUrl.username='acuity_reporting';reportingUrl.password=rolePasswords.reporting;
    const runtime=await PostgresDatabase.open(runtimeUrl.href,{contextSecret});
    const reporting=await PostgresDatabase.open(reportingUrl.href,{contextSecret,expectedRole:'acuity_reporting'});
    try{await runtime.verifySecurity();await reporting.verifySecurity();}
    finally{await Promise.all([runtime.close(),reporting.close()]);}
    completed.add(database);
    process.stdout.write(JSON.stringify({fixtureDatabase:database,setup:'owned cluster, roles, migrations 001-009, runtime/reporting grants, forced RLS and ledger verified',source:label})+'\n');
  } finally {await pool.end();}
}
