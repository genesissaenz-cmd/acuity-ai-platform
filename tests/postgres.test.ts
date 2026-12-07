import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { Pool } from 'pg';
import { migratePostgres, PostgresExecutionRepository } from '../server/db/postgres.ts';
import { transferSqliteFixtures } from '../server/db/postgres-transfer.ts';
import { Store, type Identity, type Run } from '../server/store.ts';

const connectionString = process.env.ACUITY_LOCAL_POSTGRES_URL;
if (connectionString) {
  const url = new URL(connectionString);
  if (!['postgres:','postgresql:'].includes(url.protocol) || !['localhost','127.0.0.1','[::1]'].includes(url.hostname)) {
    throw new Error('PostgreSQL fixture tests require a loopback server.');
  }
}
const skip = connectionString ? false : 'Set ACUITY_LOCAL_POSTGRES_URL for PostgreSQL server tests.';
const first = { tenant:'fixture-alpha',user:'operator',role:'admin' } satisfies Identity;
const second = { ...first,tenant:'fixture-beta' };

function sample(identity:Identity, name:string, fields:Partial<Run> = {}):Run {
  return { id:name, task:'Synthetic planning', status:'queued', parentId:null,
    tenant:identity.tenant,actor:identity.user,conversationId:'conversation',
    mode:'fixture', reservation:0, started:new Date().toISOString(), skills:[], invoked:[], tools:[], sources:[],
    sections:[], usage:[], duration:0, error:null, ...fields };
}

async function postgres(t:TestContext) {
  const schema = 'acuity_test_'+randomUUID().replaceAll('-','');
  const admin = new Pool({ connectionString,connectionTimeoutMillis:5000,max:1 });
  t.after(async () => { try { await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE'); } finally { await admin.end(); } });
  await admin.query('CREATE SCHEMA '+schema);
  const pool = new Pool({ connectionString,options:'-c search_path='+schema,connectionTimeoutMillis:5000,max:6 });
  t.after(() => pool.end());
  return pool;
}

test('PostgreSQL versions, concurrent migration, tenant foreign keys and rollback',{skip},async t => {
  const pool = await postgres(t);
  const updates = await Promise.all([migratePostgres(pool),migratePostgres(pool)]);
  assert.deepEqual(updates.flat().sort((a,b) => a-b),[1,2,3,4,5]);
  assert.deepEqual(await migratePostgres(pool),[]);
  await pool.query("INSERT INTO institutions VALUES ('a','{}'), ('b','{}')");
  await pool.query("INSERT INTO institution_members VALUES ('a','member','{}'), ('b','member','{}')");
  await assert.rejects(pool.query("INSERT INTO institution_members VALUES ('a','member','{}')"),{code:'23505'});
  await assert.rejects(pool.query("INSERT INTO assistant_profiles VALUES ('missing','assistant','{}')"),{code:'23503'});
  await pool.query("INSERT INTO evaluation_scenarios VALUES ('a','scenario','{}')");
  await assert.rejects(pool.query("INSERT INTO evaluation_results (tenant,id,scenario,value) VALUES ('b','result','scenario','{}')"),{code:'23503'});
});

test('PostgreSQL admission serializes reservations, handles duplicates, and scopes history',{skip},async t => {
  const pool = await postgres(t);
  await migratePostgres(pool);
  const repo = new PostgresExecutionRepository(pool);
  const metered = { mode:'openai',reservation:0.7 } as const;
  const admitted = await Promise.all([
    repo.reserve(first,sample(first,'a',metered),1),
    repo.reserve(first,sample(first,'b',metered),1),
    repo.reserve(second,sample(second,'a',metered),1)
  ]);
  assert.equal(admitted.slice(0,2).filter(Boolean).length,1);
  assert.equal(admitted[2],true);
  const [run] = await repo.list(first);
  assert.equal((await repo.reserve(first,run,1) as Run).id,run.id);
  assert.equal(await repo.update(first,{...run,status:'completed'}),true);
  assert.equal(await repo.update(first,{...run,status:'failed'}),false);
  assert.equal((await repo.recentConversationRuns(first,'conversation',3))[0].id,run.id);
  assert.equal((await repo.conversationRuns(second,'conversation'))[0].tenant,second.tenant);
  assert.deepEqual(await repo.list({...first,user:'another-actor'}),[]);
  assert.equal(await repo.get({...first,user:'another-actor'},run.id),null);

  const capacityIdentity = { ...first,tenant:'fixture-capacity' };
  const outcomes = await Promise.all([1,2,3].map(value =>
    repo.reserve(capacityIdentity,sample(capacityIdentity,'run-'+value),0)));
  assert.equal(outcomes.filter(Boolean).length,2);
});

test('SQLite fixture transfer preserves historical records, rejects repeats, and rolls back failures',{skip},async t => {
  const pool = await postgres(t);
  await migratePostgres(pool);
  const directory = await mkdtemp(join(tmpdir(),'acuity-pg-transfer-'));
  t.after(() => rm(directory,{recursive:true,force:true}));
  const path = join(directory,'fixtures.sqlite');
  const source = new Store(path);
  const historical = sample(first,'historical',{status:'completed',sections:[{heading:'Synthetic result',body:'Test only',sourceIds:['demo-policy']}]});
  source.seed(first.tenant);
  assert.equal(source.reserve(first,historical,0),true);
  source.db.prepare('INSERT INTO conversations VALUES (?,?,?,?)')
    .run(first.tenant,first.user,'conversation',JSON.stringify({id:'conversation',title:'Synthetic plan'}));
  source.db.prepare('INSERT INTO studio_audit VALUES (?,?)').run(first.tenant,'{"action":"fixture.created"}');
  source.db.prepare('INSERT INTO evaluation_results VALUES (?,?,?,?)').run(first.tenant,'result','scenario','{"status":"pass"}');
  await assert.rejects(transferSqliteFixtures(path,pool),{code:'23503'});
  assert.equal((await pool.query('SELECT count(*)::integer AS n FROM executions')).rows[0].n,0);
  source.db.prepare('INSERT INTO evaluation_scenarios VALUES (?,?,?)').run(first.tenant,'scenario','{"revision":1}');
  source.db.close();
  const counts = await transferSqliteFixtures(path,pool);
  assert.equal(counts.executions,1);
  assert.equal(counts.knowledge,2);
  assert.equal(counts.evaluation_results,1);
  assert.deepEqual(await new PostgresExecutionRepository(pool).get(first,'historical'),historical);
  await assert.rejects(transferSqliteFixtures(path,pool),/empty target/);
});

test('PostgreSQL institution, member, and assistant quotas survive concurrent admission and recovery',{skip},async t => {
  const pool = await postgres(t);
  assert.match((await pool.query<{server_version:string}>('SHOW server_version')).rows[0].server_version,/^\d+\.\d+/);
  await migratePostgres(pool);
  const repo:import('../server/db/postgres.ts').ExecutionRepository = new PostgresExecutionRepository(pool);
  const assistant:NonNullable<Run['assistant']> = {
    id:'synthetic-assistant',version:1,name:'Synthetic',description:'A fixture',domain:'Marketing',instructions:'Use synthetic data',
    roles:['admin'],users:[],skills:[],tools:[],references:[],maxSteps:1,model:'fixture',
    approval:false,useHistory:false,dailyRuns:1,dailySpend:0
  };
  const limited = { tenantRuns:3,userRuns:1,assistantRuns:1 };
  const peer = { ...first,user:'peer' };
  const results = await Promise.all([
    repo.reserve(first,sample(first,'assisted-1',{assistant}),0,limited),
    repo.reserve(peer,sample(peer,'assisted-2',{assistant}),0,limited)
  ]);
  assert.equal(results.filter(Boolean).length,1);
  const admitted = results[0] ? first : peer;
  assert.equal(await repo.reserve(admitted,sample(admitted,'user-exhausted'),0,limited),false);
  const prior = (await repo.list(admitted))[0];
  assert.equal(await repo.update(admitted,{...prior,status:'completed'}),true);
  const stale = new Date(Date.now()-130_000).toISOString();
  const pending = sample(first,'stale-queued',{started:stale,mode:'openai',reservation:0.15,transitions:[{status:'queued',at:stale}]});
  const running = sample(peer,'stale-running',{started:stale,status:'running',mode:'openai',reservation:0.2});
  assert.equal(await repo.reserve(first,pending,1),true);
  assert.equal(await repo.reserve(peer,running,1),true);
  await repo.recover();
  assert.deepEqual((await repo.get(first,pending.id))?.transitions?.map(item => item.status),['queued','failed']);
  assert.equal((await repo.get(first,pending.id))?.reservation,0);
  assert.equal((await repo.get(peer,running.id))?.reservation,0.2);
  assert.equal(await repo.reserve(first,sample(first,'org-exhausted'),0,limited),false);
});

test('PostgreSQL HTTP workers share leases and recover an expired owner after termination',{skip},async t=>{
  const { fork }=await import('node:child_process');
  const pool=await postgres(t);
  await migratePostgres(pool);
  const schema=(await pool.query<{name:string}>('SELECT current_schema() AS name')).rows[0].name;
  const url=new URL(connectionString!);
  url.searchParams.set('options','-c search_path='+schema);
  const start=async(pending:boolean)=>{
    const child=fork(new URL('./fixtures/pg-http-worker.ts',import.meta.url),[],{
      env:{...process.env,NODE_ENV:'test',ACUITY_LOCAL_POSTGRES_URL:url.href,TEST_PENDING_WORKER:String(Number(pending))},
      stdio:['ignore','ignore','inherit','ipc']
    });
    const stop=async()=>{
      if (child.exitCode!==null || child.signalCode!==null) return;
      await new Promise<void>(resolve=>{child.once('exit',()=>resolve());child.kill();});
    };
    t.after(stop);
    const port=await new Promise<number>((resolve,reject)=>{
      child.once('message',value=>resolve(Number(value)));
      child.once('exit',()=>reject(new Error('HTTP fixture worker exited during startup.')));
      child.once('error',reject);
    });
    const base='http://127.0.0.1:'+port;
    return {stop,get:(path:string)=>fetch(base+path),
      post:(path:string,body:unknown)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify(body)})};
  };
  const worker=await start(true);
  const requestId=randomUUID();
  const body={task:'Draft a Northbridge email',selection:'content-development',background:true,requestId};
  const accepted=await worker.post('/api/runs',body);
  assert.equal(accepted.status,202);
  const peer=await start(false);
  const duplicate=await peer.post('/api/runs',body);
  assert.equal(duplicate.status,200);
  assert.equal((await duplicate.json()).id,requestId);
  assert.equal((await pool.query('SELECT count(*)::integer AS n FROM executions')).rows[0].n,1);
  assert.equal((await peer.post('/api/runs/'+requestId+'/cancel',{})).status,202);
  await new Promise(resolve=>setTimeout(resolve,450));
  assert.equal((await (await peer.get('/api/runs/'+requestId)).json()).status,'cancelled');
  const interruptedId=randomUUID();
  assert.equal((await worker.post('/api/runs',{...body,requestId:interruptedId})).status,202);

  await worker.stop();
  const before=await (await peer.get('/api/runs/'+interruptedId)).json();
  assert.ok(['queued','running'].includes(before.status));
  await pool.query("UPDATE executions SET payload=jsonb_set(payload,'{leaseUntil}',to_jsonb($1::text)) WHERE id=$2",
    [new Date(Date.now()-1000).toISOString(),interruptedId]);
  assert.equal((await peer.get('/api/bootstrap')).status,200);
  const recovered=await (await peer.get('/api/runs/'+interruptedId)).json();
  assert.equal(recovered.status,'failed');
  assert.match(recovered.error,/interrupted/);
  assert.equal(recovered.sections.length,0);
});

test('native PostgreSQL database snapshot restore retains historical fixture records',{skip},async t=>{
  const base=new URL(connectionString!);
  const key='acuity_snapshot_'+randomUUID().replaceAll('-','');
  const origin=key+'_src';
  const restored=key+'_restore';
  const admin=new Pool({connectionString,connectionTimeoutMillis:4000});
  t.after(async()=>{
    try {
      await admin.query('DROP DATABASE IF EXISTS '+restored+' WITH (FORCE)');
      await admin.query('DROP DATABASE IF EXISTS '+origin+' WITH (FORCE)');
    } finally {await admin.end();}
  });
  await admin.query('CREATE DATABASE '+origin);
  base.pathname='/'+origin;
  const source=new Pool({connectionString:base.href,connectionTimeoutMillis:4000});
  const identity={tenant:'restore-institution',user:'restore-user',role:'admin'} as const;
  try {
    await migratePostgres(source);
    const run=sample(identity,'preserved-execution',{status:'completed',task:'Historical synthetic task'});
    assert.equal(await new PostgresExecutionRepository(source).reserve(identity,run,0),true);
  } finally {await source.end();}
  await admin.query('CREATE DATABASE '+restored+' TEMPLATE '+origin);
  base.pathname='/'+restored;
  const copy=new Pool({connectionString:base.href,connectionTimeoutMillis:4000});
  try {
    assert.deepEqual(await migratePostgres(copy),[]);
    const run=await new PostgresExecutionRepository(copy).get(identity,'preserved-execution');
    assert.equal(run?.task,'Historical synthetic task');
    assert.equal(run?.status,'completed');
  } finally {await copy.end();}
});
