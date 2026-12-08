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
let transaction=false;
try {
  await pool.query('BEGIN');transaction=true;
  await pool.query('CREATE ROLE '+role+' NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS');
  await pool.query('GRANT '+role+' TO CURRENT_USER');
  await pool.query('CREATE SCHEMA '+schema);
  await pool.query(`CREATE TABLE ${schema}.synthetic_rows(tenant text NOT NULL, value text NOT NULL)`);
  await pool.query(`ALTER TABLE ${schema}.synthetic_rows ENABLE ROW LEVEL SECURITY`);
  await pool.query(`ALTER TABLE ${schema}.synthetic_rows FORCE ROW LEVEL SECURITY`);
  await pool.query(`CREATE POLICY synthetic_tenant ON ${schema}.synthetic_rows USING (tenant=current_setting('acuity.preflight_tenant',true))`);
  await pool.query(`INSERT INTO ${schema}.synthetic_rows VALUES ('tenant-a','synthetic-a'),('tenant-b','synthetic-b')`);
  await pool.query(`CREATE FUNCTION ${schema}.deny_mutation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,${schema} AS $$ BEGIN RAISE EXCEPTION 'synthetic immutable row'; END $$`);
  await pool.query(`CREATE TRIGGER synthetic_immutable BEFORE UPDATE OR DELETE ON ${schema}.synthetic_rows FOR EACH ROW EXECUTE FUNCTION ${schema}.deny_mutation()`);
  await pool.query('GRANT USAGE ON SCHEMA '+schema+' TO '+role);
  await pool.query('GRANT SELECT, UPDATE ON '+schema+'.synthetic_rows TO '+role);
  await pool.query('SET LOCAL ROLE '+role);
  await pool.query("SET LOCAL acuity.preflight_tenant='tenant-a'");
  const visible=await pool.query(`SELECT value FROM ${schema}.synthetic_rows`);
  if (visible.rowCount!==1||visible.rows[0].value!=='synthetic-a') throw new Error('Synthetic tenant RLS isolation did not pass.');
  await pool.query('SAVEPOINT synthetic_update');
  try {
    await pool.query(`UPDATE ${schema}.synthetic_rows SET value='changed' WHERE tenant='tenant-a'`);
    throw new Error('Synthetic immutable trigger allowed an update.');
  } catch(error) {
    await pool.query('ROLLBACK TO SAVEPOINT synthetic_update');
    if (!(error instanceof Error)||!error.message.includes('synthetic immutable row')) throw error;
  }
  await pool.query('RELEASE SAVEPOINT synthetic_update');
  await pool.query('RESET ROLE');
  const guarded=await pool.query(`SELECT c.relrowsecurity,c.relforcerowsecurity,
    EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid) AS has_policy,
    EXISTS(SELECT 1 FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal) AS has_trigger
    FROM pg_class c WHERE c.oid=$1::regclass`,[schema+'.synthetic_rows']);
  const definer=await pool.query(`SELECT prosecdef FROM pg_proc WHERE oid=$1::regprocedure`,[schema+'.deny_mutation()']);
  if (!guarded.rows[0]?.relrowsecurity||!guarded.rows[0]?.relforcerowsecurity||!guarded.rows[0]?.has_policy||!guarded.rows[0]?.has_trigger||definer.rows[0]?.prosecdef!==true) {
    throw new Error('Synthetic RLS/function/trigger catalog checks did not pass.');
  }
  await pool.query('ROLLBACK');transaction=false;
  process.stdout.write(JSON.stringify({status:'pass',syntheticRecords:2,rlsIsolation:true,forcedRls:true,securityDefiner:true,triggerCreation:true,cleanup:'transaction rollback'})+'\n');
} catch(error) {
  if (transaction) await pool.query('ROLLBACK').catch(()=>{});
  process.stderr.write(JSON.stringify({status:'fail',error:error instanceof Error?error.message:'Active compatibility check failed.'})+'\n');
  process.exitCode=1;
} finally { await pool.end(); }
