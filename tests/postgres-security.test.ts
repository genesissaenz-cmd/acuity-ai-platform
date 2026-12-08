import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Pool } from 'pg';
import { localPostgresUrl } from '../server/db/local-url.ts';
import { migratePostgres, setPostgresTenantContextSecret } from '../server/db/postgres.ts';
import { PostgresDatabase } from '../server/db/postgres-database.ts';
import { UsageLedger } from '../server/usage-ledger.ts';

const base=process.env.ACUITY_LOCAL_POSTGRES_URL;
const contextSecret='fixture-only tenant context signing secret for PostgreSQL tests';
test('restricted PostgreSQL role enforces privileges, signed RLS scope, pool isolation, and ledger append-only access',
  {skip:!base},async t=>{
  const admin=new Pool({connectionString:localPostgresUrl(base),max:1});
  if(process.env.ACUITY_POSTGRES_DISPOSABLE==='1') {
    await admin.query('ALTER ROLE acuity_db_owner LOGIN');
    await admin.query('ALTER ROLE acuity_runtime BYPASSRLS CREATEDB');
    await admin.query('ALTER ROLE acuity_reporting INHERIT');
    await admin.query('GRANT pg_read_all_data TO acuity_runtime');
    const bootstrap=await readFile(new URL('../migrations/postgresql/bootstrap_roles.sql',import.meta.url),'utf8');
    await assert.rejects(admin.query(bootstrap),/Unexpected membership on an Acuity database role/);
    await admin.query('REVOKE pg_read_all_data FROM acuity_runtime');
  }
  await admin.query(await readFile(new URL('../migrations/postgresql/bootstrap_roles.sql',import.meta.url),'utf8'));
  await admin.query("ALTER ROLE acuity_runtime PASSWORD 'acuity-local-fixture-test-only-password'");
  const schema='acuity_security_'+randomUUID().replaceAll('-','');
  await admin.query('CREATE SCHEMA '+schema+' AUTHORIZATION acuity_db_owner');
  const url=new URL(localPostgresUrl(base));
  url.searchParams.set('options','-c search_path='+schema);
  const migratorUrl=new URL(url.href);
  migratorUrl.username='acuity_migrator';
  migratorUrl.password='acuity-local-fixture-migration-only-password';
  const migration=new Pool({connectionString:migratorUrl.href,max:1});
  await migratePostgres(migration);
  await setPostgresTenantContextSecret(migration,contextSecret);
  assert.equal((await migration.query('SELECT current_user AS role')).rows[0].role,'acuity_migrator');
  await assert.rejects(migration.query('CREATE TABLE '+schema+'.migrator_ddl(id integer)'));
  assert.equal((await admin.query(`SELECT has_schema_privilege('acuity_migrator',$1,'CREATE') AS allowed`,[schema])).rows[0].allowed,false);
  await admin.query(`INSERT INTO ${schema}.institutions(id,value) VALUES ('tenant-a','{}'),('tenant-b','{}')`);
  await admin.query(`INSERT INTO ${schema}.conversations(tenant,actor,id,value) VALUES ('tenant-a','operator','private-a','{}'),('tenant-b','operator','private-b','{}')`);
  await admin.query(`INSERT INTO ${schema}.executions(tenant,actor,id,started,payload) VALUES ('tenant-a','operator','security-check',now(),'{}')`);
  await migration.end();
  const runtimeUrl=new URL(url.href);
  runtimeUrl.username='acuity_runtime';
  runtimeUrl.password='acuity-local-fixture-test-only-password';
  if(process.env.ACUITY_POSTGRES_DISPOSABLE==='1') {
    await admin.query('GRANT pg_read_all_data TO acuity_runtime');
    await assert.rejects(PostgresDatabase.open(runtimeUrl.href,{contextSecret}),/restricted acuity_runtime role/);
    await admin.query('REVOKE pg_read_all_data FROM acuity_runtime');
    await admin.query('ALTER ROLE acuity_runtime BYPASSRLS');
    await assert.rejects(PostgresDatabase.open(runtimeUrl.href,{contextSecret}),/restricted acuity_runtime role/);
    await admin.query('ALTER ROLE acuity_runtime NOBYPASSRLS');
  }
  const reportingUrl=new URL(url.href);
  reportingUrl.username='acuity_reporting';
  reportingUrl.password='acuity-local-fixture-reporting-only-password';
  const backupUrl=new URL(url.href);
  backupUrl.username='acuity_backup';
  backupUrl.password='acuity-local-fixture-backup-only-password';
  const recoveryUrl=new URL(url.href);
  recoveryUrl.username='acuity_recovery';
  recoveryUrl.password='acuity-local-fixture-recovery-only-password';
  const raw=new Pool({connectionString:runtimeUrl.href,max:4});
  const db=await PostgresDatabase.open(runtimeUrl.href,{max:1,contextSecret});
  const reporting=new Pool({connectionString:reportingUrl.href,max:1});
  const backup=new Pool({connectionString:backupUrl.href,max:1});
  const recovery=new Pool({connectionString:recoveryUrl.href,max:1});
  const reportDb=await PostgresDatabase.open(reportingUrl.href,{max:1,contextSecret,expectedRole:'acuity_reporting'});
  t.after(async()=>{await reportDb.close();await db.close();await Promise.all([raw.end(),reporting.end(),backup.end(),recovery.end()]);await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();});

  const role=(await raw.query(`SELECT r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls,
      has_schema_privilege(current_user,$1,'CREATE') AS schema_create,
      has_table_privilege(current_user,$2,'INSERT') AS ledger_insert,
      has_table_privilege(current_user,$2,'UPDATE') AS ledger_update,
      has_table_privilege(current_user,$3,'UPDATE') AS rate_update,
      has_table_privilege(current_user,$5,'SELECT') AS migration_ledger_read,
      has_function_privilege(current_user,$4,'EXECUTE') AS ledger_append
    FROM pg_roles r WHERE r.rolname=current_user`,[schema,schema+'.usage_ledger',schema+'.usage_rate_cards',
      schema+'.acuity_append_usage_event(text,text,text,text,text,bigint,text,text,text,integer,integer,integer,date,timestamp with time zone,text,bigint,bigint)',
      schema+'.acuity_schema_migrations'])).rows[0];
  assert.equal(role.rolsuper,false);
  assert.equal(role.rolcreatedb,false);
  assert.equal(role.rolcreaterole,false);
  assert.equal(role.rolbypassrls,false);
  assert.equal(role.schema_create,false);
  assert.equal(role.ledger_insert,false);
  assert.equal(role.ledger_update,false);
  assert.equal(role.rate_update,false);
  assert.equal(role.migration_ledger_read,false);
  assert.equal(role.ledger_append,true);
  await assert.rejects(PostgresDatabase.open(migratorUrl.href,{contextSecret}),/restricted acuity_runtime role/);
  const roles=(await admin.query(`SELECT rolname,rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolbypassrls
    FROM pg_roles WHERE rolname=ANY($1)`,[['acuity_db_owner','acuity_migrator','acuity_runtime','acuity_ledger_writer','acuity_reporting','acuity_backup','acuity_recovery']])).rows;
  const byName=new Map(roles.map(item=>[item.rolname,item]));
  assert.equal(byName.get('acuity_db_owner')!.rolcanlogin,false);
  assert.equal(byName.get('acuity_ledger_writer')!.rolcanlogin,false);
  assert.equal(byName.get('acuity_migrator')!.rolcanlogin,true);
  assert.equal(byName.get('acuity_runtime')!.rolcanlogin,true);
  assert.equal(byName.get('acuity_reporting')!.rolcanlogin,true);
  assert.equal(byName.get('acuity_reporting')!.rolbypassrls,false);
  assert.equal(byName.get('acuity_backup')!.rolcanlogin,true);
  assert.equal(byName.get('acuity_backup')!.rolbypassrls,true);
  assert.equal(byName.get('acuity_recovery')!.rolcanlogin,true);
  assert.equal(byName.get('acuity_recovery')!.rolbypassrls,false);
  await assert.rejects(raw.query('CREATE TABLE '+schema+'.runtime_ddl(id integer)'));
  await assert.rejects(raw.query('SET ROLE acuity_db_owner'));
  await assert.rejects(raw.query('ALTER TABLE '+schema+'.usage_ledger DISABLE TRIGGER ALL'));
  await assert.rejects(raw.query('GRANT acuity_db_owner TO acuity_runtime'));
  assert.equal((await raw.query('SELECT count(*)::integer AS n FROM '+schema+'.institutions')).rows[0].n,0);
  await raw.query("SELECT set_config('acuity.tenant_context','[\"tenant-a\"]',false)");
  assert.equal((await raw.query('SELECT acuity_private.tenant_allowed($1) AS allowed',['tenant-a'])).rows[0].allowed,false);
  await raw.query("SELECT set_config('acuity.tenant_context','','false'),set_config('acuity.tenant_nonce','','false'),set_config('acuity.tenant_signature','','false')");
  await assert.rejects(raw.query('SELECT acuity_private.set_tenant_context($1,$2,$3)',
    ['["tenant-a"]','00000000-0000-4000-8000-000000000000','0'.repeat(64)]));
  const expiredNonce=(Date.now()-61000)+':'+randomUUID();
  const expiredPayload='["tenant-a"]';
  const expiredSignature=createHmac('sha256',contextSecret).update(Buffer.byteLength(expiredPayload)+':'+expiredPayload+expiredNonce).digest('hex');
  await assert.rejects(raw.query('SELECT acuity_private.set_tenant_context($1,$2,$3)',[expiredPayload,expiredNonce,expiredSignature]),/expired tenant context/);
  await assert.rejects(raw.query(`INSERT INTO ${schema}.conversations(tenant,actor,id,value) VALUES ('tenant-a','operator','missing-scope','{}')`));
  await assert.rejects(admin.query(`INSERT INTO ${schema}.conversations(tenant,actor,id,value) VALUES ('tenant-missing','operator','bad-root','{}')`),{code:'23503'});

  const tenantA=await db.withTenantContext('tenant-a',()=>db.prepare('SELECT id FROM institutions ORDER BY id').all());
  const tenantB=await db.withTenantContext('tenant-b',()=>db.prepare('SELECT id FROM institutions ORDER BY id').all());
  assert.deepEqual(tenantA.map(row=>row.id),['tenant-a']);
  assert.deepEqual(tenantB.map(row=>row.id),['tenant-b']);
  assert.equal((await db.prepare('SELECT count(*)::integer AS n FROM institutions').get())!.n,0,
    'transaction-local tenant context must not survive pooled connection reuse');
  const concurrent=await Promise.all(['tenant-a','tenant-b'].map(tenant=>db.withTenantContext(tenant,
    ()=>db.prepare('SELECT id FROM institutions ORDER BY id').all())));
  assert.deepEqual(concurrent.map(rows=>rows.map(row=>row.id)),[['tenant-a'],['tenant-b']]);
  await assert.rejects(db.transaction(async()=>{
    await db.withTenantContext('tenant-a',()=>db.prepare("INSERT INTO conversations(tenant,actor,id,value) VALUES ('tenant-b','operator','forged','{}')").run());
  },{tenant:'tenant-a'}));
  await assert.rejects(db.transaction(async()=>{
    await db.prepare("INSERT INTO conversations(tenant,actor,id,value) VALUES ('tenant-a','operator','rollback-only','{}')").run();
    throw new Error('fixture rollback');
  },{tenant:'tenant-a'}),/fixture rollback/);
  assert.equal((await db.withTenantContext('tenant-a',()=>db.prepare('SELECT count(*) AS n FROM conversations').get()))!.n,'1');
  await assert.rejects(raw.query('UPDATE '+schema+'.usage_ledger SET amount_micros=0'));
  await assert.rejects(raw.query('DELETE FROM '+schema+'.usage_ledger'));
  await assert.rejects(raw.query('TRUNCATE '+schema+'.usage_ledger'));
  await assert.rejects(raw.query('UPDATE '+schema+'.usage_rate_cards SET input_rate_micros_per_mtok=0'));
  const appended=await db.withTenantContext('tenant-a',()=>db.appendUsageEvent({tenant:'tenant-a',subjectHash:'a'.repeat(64),
    execution:'security-check',eventKey:'usage:0',kind:'usage',amountMicros:17,currency:'USD',model:'fixture/model',rateCardId:'fixture-rate',
    inputTokens:1,outputTokens:2,cachedTokens:0,rateDate:'2026-12-01',occurredAt:new Date().toISOString()}));
  assert.equal(appended,true);
  const securityEvent={tenant:'tenant-a',subjectHash:'a'.repeat(64),execution:'security-check',eventKey:'bad-negative',kind:'usage',
    amountMicros:-1,currency:'USD',model:'fixture/model',rateCardId:'fixture-rate',inputTokens:1,outputTokens:2,cachedTokens:0,
    rateDate:'2026-12-01',occurredAt:new Date().toISOString()};
  await assert.rejects(db.withTenantContext('tenant-a',()=>db.appendUsageEvent(securityEvent)),/invalid usage ledger event/);
  await assert.rejects(db.withTenantContext('tenant-a',()=>db.appendUsageEvent({...securityEvent,subjectHash:'actor@example.com',eventKey:'bad-subject',amountMicros:1})),/invalid usage ledger event/);
  await assert.rejects(db.withTenantContext('tenant-a',()=>db.appendUsageEvent({...securityEvent,eventKey:'bad-release',kind:'release',amountMicros:1})),/invalid usage ledger event/);
  const ledger=new UsageLedger(db,'fixture-only pseudonym signing secret');
  const event={tenant:'tenant-a',actor:'operator',execution:'security-check',eventKey:'idempotency-check',kind:'usage' as const,
    amountMicros:17,currency:'USD' as const,model:'fixture/model',rateCardId:'fixture-rate',input:1,output:2,cached:0,rateDate:'2026-12-01',
    occurredAt:new Date().toISOString()};
  await db.withTenantContext('tenant-a',()=>db.transaction(()=>ledger.append(event),{tenant:'tenant-a'}));
  await db.withTenantContext('tenant-a',()=>db.transaction(()=>ledger.append({...event,occurredAt:new Date(Date.now()+1000).toISOString()}),{tenant:'tenant-a'}));
  await assert.rejects(db.withTenantContext('tenant-a',()=>db.transaction(()=>ledger.append({...event,amountMicros:18}),{tenant:'tenant-a'})),/conflicts with a different event/);
  const reservation={...securityEvent,eventKey:'reservation-check',kind:'reservation',amountMicros:5,inputTokens:0,outputTokens:0};
  await db.withTenantContext('tenant-a',()=>db.appendUsageEvent(reservation));
  await assert.rejects(db.withTenantContext('tenant-a',()=>db.appendUsageEvent({...reservation,eventKey:'over-release',kind:'release',amountMicros:-6})),/usage release exceeds outstanding reservation/);
  const release={...reservation,eventKey:'release-check',kind:'release',amountMicros:-5};
  await db.withTenantContext('tenant-a',()=>db.appendUsageEvent(release));
  await db.withTenantContext('tenant-a',()=>db.appendUsageEvent(release));
  await admin.query(`INSERT INTO ${schema}.executions(tenant,actor,id,started,payload) VALUES ('tenant-a','operator','security-race',now(),'{}')`);
  await db.withTenantContext('tenant-a',()=>db.appendUsageEvent({...reservation,execution:'security-race',eventKey:'race-reservation',amountMicros:10}));
  const appendRaceRelease=async(eventKey:string)=>{
    const client=await raw.connect();
    try {
      await client.query('BEGIN');
      const payload='["tenant-a"]';
      const nonce=Date.now()+':'+randomUUID();
      const signature=createHmac('sha256',contextSecret).update(Buffer.byteLength(payload)+':'+payload+nonce).digest('hex');
      await client.query('SELECT acuity_private.set_tenant_context($1,$2,$3)',[payload,nonce,signature]);
      await client.query(`SELECT acuity_append_usage_event(
        $1::text,$2::text,$3::text,$4::text,$5::text,$6::bigint,$7::text,$8::text,$9::text,
        $10::integer,$11::integer,$12::integer,$13::date,$14::timestamptz,$15::text,$16::bigint,$17::bigint)`,
        ['tenant-a','a'.repeat(64),'security-race',eventKey,'release',-7,'USD','fixture/model','fixture-rate',0,0,0,
          '2026-12-01',new Date().toISOString(),null,null,null]);
      await client.query('COMMIT');
      return 'inserted';
    } catch(error) {
      await client.query('ROLLBACK').catch(()=>{});
      return (error as {code?:string}).code;
    } finally {client.release();}
  };
  const raceResults=await Promise.all([appendRaceRelease('race-release-a'),appendRaceRelease('race-release-b')]);
  assert.deepEqual([...raceResults].sort(),['22023','inserted']);
  assert.equal(Number((await db.withTenantContext('tenant-a',()=>db.prepare(`SELECT SUM(amount_micros) AS amount FROM usage_ledger
    WHERE tenant=? AND execution=? AND kind IN ('reservation','release')`).get('tenant-a','security-race')))?.amount),3);
  assert.equal((await raw.query('SELECT count(*)::integer AS n FROM '+schema+'.usage_ledger')).rows[0].n,0);
  assert.equal((await db.withTenantContext('tenant-a',()=>db.prepare('SELECT count(*)::integer AS n FROM usage_ledger').get()))!.n,6);
  assert.equal((await reporting.query('SELECT count(*)::integer AS n FROM '+schema+'.institutions')).rows[0].n,0);
  assert.deepEqual((await reportDb.withTenantContext('tenant-a',()=>reportDb.prepare('SELECT id FROM institutions ORDER BY id').all())).map(row=>row.id),['tenant-a']);
  assert.equal((await reportDb.prepare('SELECT count(*)::integer AS n FROM institutions').get())!.n,0,
    'read-only reporting context is also transaction-local');
  await assert.rejects(reporting.query('INSERT INTO '+schema+'.conversations(tenant,actor,id,value) VALUES (\'tenant-a\',\'reporter\',\'write\',\'{}\')'));
  assert.deepEqual((await backup.query('SELECT id FROM '+schema+'.institutions ORDER BY id')).rows.map(row=>row.id),['tenant-a','tenant-b'],
    'the authorized backup role alone bypasses tenant RLS for consistent snapshots');
  await assert.rejects(backup.query('UPDATE '+schema+'.institutions SET value=\'{}\' WHERE id=\'tenant-a\''));
  await recovery.query('SET ROLE acuity_db_owner');
  assert.equal((await recovery.query('SELECT current_user AS role')).rows[0].role,'acuity_db_owner');
  await recovery.query('RESET ROLE');
  assert.equal((await recovery.query('SELECT current_user AS role')).rows[0].role,'acuity_recovery');
});
