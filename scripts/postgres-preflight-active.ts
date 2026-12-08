import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { localPostgresUrl } from '../server/db/local-url.ts';

if (process.env.ACUITY_PG_PREFLIGHT_ACTIVE!=='I_AUTHORIZE_DISPOSABLE_ONLY') throw new Error('Active test requires ACUITY_PG_PREFLIGHT_ACTIVE=I_AUTHORIZE_DISPOSABLE_ONLY.');
const value=process.env.ACUITY_PG_PREFLIGHT_URL;
const url=new URL(localPostgresUrl(value));
const database=url.pathname.slice(1);
if (!/(?:^|_)(?:disposable|scratch|throwaway)(?:_|$)/i.test(database)) throw new Error('Active test requires a dedicated disposable database name containing disposable, scratch, or throwaway.');
const pool=new Pool({connectionString:url.href,max:1,connectionTimeoutMillis:3000,application_name:'acuity-active-preflight-synthetic'});
const schema='acuity_preflight_'+randomUUID().replaceAll('-','');
const role='acuity_preflight_reader';
const client=await pool.connect();
let transaction=false;
try {
  const identity=(await client.query<{database:string;role:string;owner:string;is_owner:boolean;can_create_role:boolean;schema_count:number;relation_count:number;role_exists:boolean;schema_exists:boolean}>(`
    SELECT current_database() AS database,current_user AS role,owner.rolname AS owner,current_user=owner.rolname AS is_owner,
      r.rolsuper OR r.rolcreaterole AS can_create_role,
      (SELECT count(*)::integer FROM pg_namespace n WHERE n.nspname NOT IN ('pg_catalog','information_schema','public')
        AND n.nspname NOT LIKE 'pg_toast%') AS schema_count,
      (SELECT count(*)::integer FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE (n.nspname='public' OR (n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%'))
          AND c.relkind IN ('r','p','v','m','S','f')
          AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='e')) AS relation_count,
      EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1) AS role_exists,
      EXISTS(SELECT 1 FROM pg_namespace WHERE nspname=$2) AS schema_exists
    FROM pg_database db JOIN pg_roles owner ON owner.oid=db.datdba JOIN pg_roles r ON r.rolname=current_user
    WHERE db.datname=current_database()`,[role,schema])).rows[0];
  if(!identity||identity.database!==process.env.ACUITY_PG_PREFLIGHT_EXPECTED_DATABASE_NAME
    ||identity.role!==process.env.ACUITY_PG_PREFLIGHT_EXPECTED_DATABASE_OWNER||identity.owner!==identity.role||!identity.is_owner
    ||!identity.can_create_role||identity.schema_count!==0||identity.relation_count!==0||identity.role_exists||identity.schema_exists) {
    throw new Error('Active probe requires the explicitly confirmed database owner and a new empty disposable database.');
  }
  await client.query('BEGIN');transaction=true;
  await client.query('CREATE ROLE '+role+' NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS');
  await client.query('GRANT '+role+' TO CURRENT_USER');
  await client.query('CREATE SCHEMA '+schema);
  await client.query(`CREATE TABLE ${schema}.synthetic_rows(tenant text NOT NULL, value text NOT NULL)`);
  await client.query(`ALTER TABLE ${schema}.synthetic_rows ENABLE ROW LEVEL SECURITY`);
  await client.query(`ALTER TABLE ${schema}.synthetic_rows FORCE ROW LEVEL SECURITY`);
  await client.query(`CREATE POLICY synthetic_tenant ON ${schema}.synthetic_rows USING (tenant=current_setting('acuity.preflight_tenant',true))`);
  await client.query(`INSERT INTO ${schema}.synthetic_rows VALUES ('tenant-a','synthetic-a'),('tenant-b','synthetic-b')`);
  await client.query(`CREATE FUNCTION ${schema}.deny_mutation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,${schema} AS $$ BEGIN RAISE EXCEPTION 'synthetic immutable row'; END $$`);
  await client.query(`CREATE TRIGGER synthetic_immutable BEFORE UPDATE OR DELETE ON ${schema}.synthetic_rows FOR EACH ROW EXECUTE FUNCTION ${schema}.deny_mutation()`);
  await client.query('GRANT USAGE ON SCHEMA '+schema+' TO '+role);
  await client.query('GRANT SELECT, UPDATE ON '+schema+'.synthetic_rows TO '+role);
  await client.query('SET LOCAL ROLE '+role);
  await client.query("SET LOCAL acuity.preflight_tenant='tenant-a'");
  const visible=await client.query(`SELECT value FROM ${schema}.synthetic_rows`);
  if (visible.rowCount!==1||visible.rows[0].value!=='synthetic-a') throw new Error('Synthetic tenant RLS isolation did not pass.');
  await client.query('SAVEPOINT synthetic_update');
  try {
    await client.query(`UPDATE ${schema}.synthetic_rows SET value='changed' WHERE tenant='tenant-a'`);
    throw new Error('Synthetic immutable trigger allowed an update.');
  } catch(error) {
    await client.query('ROLLBACK TO SAVEPOINT synthetic_update');
    if (!(error instanceof Error)||!error.message.includes('synthetic immutable row')) throw error;
  }
  await client.query('RELEASE SAVEPOINT synthetic_update');
  await client.query('RESET ROLE');
  const guarded=await client.query(`SELECT c.relrowsecurity,c.relforcerowsecurity,
    EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid) AS has_policy,
    EXISTS(SELECT 1 FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal) AS has_trigger
    FROM pg_class c WHERE c.oid=$1::regclass`,[schema+'.synthetic_rows']);
  const definer=await client.query(`SELECT prosecdef FROM pg_proc WHERE oid=$1::regprocedure`,[schema+'.deny_mutation()']);
  if (!guarded.rows[0]?.relrowsecurity||!guarded.rows[0]?.relforcerowsecurity||!guarded.rows[0]?.has_policy||!guarded.rows[0]?.has_trigger||definer.rows[0]?.prosecdef!==true) {
    throw new Error('Synthetic RLS/function/trigger catalog checks did not pass.');
  }
  await client.query('ROLLBACK');transaction=false;
  process.stdout.write(JSON.stringify({status:'pass',syntheticRecords:2,rlsIsolation:true,forcedRls:true,securityDefiner:true,triggerCreation:true,cleanup:'transaction rollback'})+'\n');
} catch(error) {
  if (transaction) await client.query('ROLLBACK').catch(()=>{});
  process.stderr.write(JSON.stringify({status:'fail',error:error instanceof Error?error.message:'Active compatibility check failed.'})+'\n');
  process.exitCode=1;
} finally { client.release();await pool.end(); }
