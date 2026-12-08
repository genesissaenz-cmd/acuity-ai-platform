import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { Pool } from 'pg';
import { localPostgresUrl } from '../server/db/local-url.ts';
import { migratePostgres, PostgresExecutionRepository, setPostgresTenantContextSecret } from '../server/db/postgres.ts';
import { transferSqliteFixtures } from '../server/db/postgres-transfer.ts';
import { PostgresDatabase } from '../server/db/postgres-database.ts';
import { Pagination } from '../server/pagination.ts';
import { usageReport } from '../server/usage-report.ts';
import { Store, type Identity, type Run } from '../server/store.ts';
import {postgresRuntimeUrl,postgresTestRolePassword} from './fixtures/postgres-runtime-url.ts';

const connectionString = process.env.ACUITY_LOCAL_POSTGRES_URL ? localPostgresUrl(process.env.ACUITY_LOCAL_POSTGRES_URL) : undefined;
const skip = connectionString ? false : 'Set ACUITY_LOCAL_POSTGRES_URL for PostgreSQL server tests.';
const testContextSecret='fixture-only tenant context signing secret for PostgreSQL tests';
let roleSetup:Promise<void>|undefined;
async function ensureRoles() {
  if (!connectionString) return;
  roleSetup ??= (async()=>{
    const pool=new Pool({connectionString,max:1});
    try { await pool.query(await readFile(new URL('../migrations/postgresql/bootstrap_roles.sql',import.meta.url),'utf8')); }
    finally { await pool.end(); }
  })();
  await roleSetup;
}
const first = { tenant:'fixture-alpha',user:'operator',role:'admin' } satisfies Identity;
const second = { ...first,tenant:'fixture-beta' };

function sample(identity:Identity, name:string, fields:Partial<Run> = {}):Run {
  return { id:name, task:'Synthetic planning', status:'queued', parentId:null,
    tenant:identity.tenant,actor:identity.user,conversationId:'conversation',
    mode:'fixture', reservation:0, started:new Date().toISOString(), skills:[], invoked:[], tools:[], sources:[],
    sections:[], usage:[], duration:0, error:null, ...fields };
}

async function postgres(t:TestContext,options:{migrate?:boolean;empty?:boolean}={}) {
  await ensureRoles();
  const schema = 'acuity_test_'+randomUUID().replaceAll('-','');
  const admin = new Pool({ connectionString,connectionTimeoutMillis:5000,max:1 });
  t.after(async () => { try { await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE'); } finally { await admin.end(); } });
  await admin.query('CREATE SCHEMA '+schema+' AUTHORIZATION acuity_db_owner');
  const pool = new Pool({ connectionString,options:'-c search_path='+schema,connectionTimeoutMillis:5000,max:6 });
  t.after(() => pool.end());
  if (options.migrate!==false) {
    await migratePostgres(pool);
    await setPostgresTenantContextSecret(pool,testContextSecret);
    if (!options.empty) await pool.query(`INSERT INTO institutions(id,value) VALUES
      ('fixture-alpha',$1),('fixture-beta',$1),('fixture-capacity',$1),('demo-institution',$1),('demo-satellite',$1),('metering-fixture',$1),('synthetic-second-institution',$1)
      ON CONFLICT DO NOTHING`,[JSON.stringify({fixtureSeedPlaceholder:true})]);
  }
  return pool;
}

test('PostgreSQL versions, concurrent migration, tenant foreign keys and rollback',{skip},async t => {
  const pool = await postgres(t,{migrate:false,empty:true});
  const updates = await Promise.all([migratePostgres(pool),migratePostgres(pool)]);
  assert.deepEqual(updates.flat().sort((a,b) => a-b),[1,2,3,4,5,6,7,8,9]);
  assert.deepEqual(await migratePostgres(pool),[]);
  await pool.query("INSERT INTO institutions VALUES ('a','{}'), ('b','{}')");
  await pool.query("INSERT INTO institution_members VALUES ('a','member','{}'), ('b','member','{}')");
  await assert.rejects(pool.query("INSERT INTO institution_members VALUES ('a','member','{}')"),{code:'23505'});
  await assert.rejects(pool.query("INSERT INTO assistant_profiles VALUES ('missing','assistant','{}')"),{code:'23503'});
  await pool.query("INSERT INTO evaluation_scenarios VALUES ('a','scenario','{}')");
  await assert.rejects(pool.query("INSERT INTO evaluation_results (tenant,id,scenario,value) VALUES ('b','result','scenario','{}')"),{code:'23503'});
  const stamp=new Date().toISOString();
  await pool.query("INSERT INTO executions(tenant,actor,id,started,payload) VALUES ('a','member','metered',$1,'{}')",[stamp]);
  await pool.query(`INSERT INTO usage_ledger(tenant,subject_hash,execution,event_key,kind,amount_micros,currency,model,rate_card_id,
    input_tokens,output_tokens,cached_tokens,rate_date,occurred_at) VALUES ('a',$1,'metered','usage:0','usage',4,'USD','fixture','rate-v1',1,2,0,'2026-12-07',$2)`,['a'.repeat(64),stamp]);
  await assert.rejects(pool.query("UPDATE usage_ledger SET amount_micros=0 WHERE execution='metered'"));
  await assert.rejects(pool.query("DELETE FROM usage_ledger WHERE execution='metered'"));
  await assert.rejects(pool.query('TRUNCATE usage_ledger'));
  assert.equal((await pool.query("SELECT SUM(amount_micros) AS amount FROM usage_ledger WHERE tenant='a'")).rows[0].amount,'4');
});

test('PostgreSQL store appends metering idempotently and reports ledger balances',{skip},async t=>{
  const schema='acuity_ledger_'+randomUUID().replaceAll('-','');
  const admin=new Pool({connectionString,max:1});
  await ensureRoles();
  await admin.query('CREATE SCHEMA '+schema+' AUTHORIZATION acuity_db_owner');
  const scoped=new URL(connectionString!);
  scoped.searchParams.set('options','-c search_path='+schema);
  const adminScoped=new Pool({connectionString:scoped.href,max:1});
  await migratePostgres(adminScoped);
  await setPostgresTenantContextSecret(adminScoped,testContextSecret);
  await adminScoped.query("INSERT INTO institutions(id,value) VALUES('metering-fixture',$1)",[JSON.stringify({id:'metering-fixture',fixtureSeedPlaceholder:true})]);
  await adminScoped.end();
  const database=await PostgresDatabase.open(postgresRuntimeUrl(scoped),{contextSecret:testContextSecret});
  t.after(async()=>{await database.close();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();});
  const store=new Store(database);
  const identity={...first,tenant:'metering-fixture',user:'metering-person'};
  const started=new Date().toISOString();
  const run=sample(identity,'metered-run',{mode:'openai',provider:'mock-fixture',reservation:.02,started,conversationId:undefined,
    leaseOwner:'test-worker',leaseUntil:new Date(Date.now()+60_000).toISOString()});
  assert.equal(await store.reserve(identity,run,1),true);
  run.status='running';
  const rateCardId='sha256:'+createHash('sha256').update(JSON.stringify({provider:'openai',model:'mock-model',inputRateMicrosPerMTok:100_000,
    outputRateMicrosPerMTok:200_000,rateDate:started.slice(0,10)})).digest('hex');
  run.usage=[{model:'mock-model',input:10,output:5,estimate:.002,rateDate:started.slice(0,10),rateCardId,
    inputRateMicrosPerMTok:100_000,outputRateMicrosPerMTok:200_000}];
  assert.equal(await store.update(identity,run),true);
  run.status='completed';
  run.reservation=.002;
  assert.equal(await store.update(identity,run),true);
  const report=await database.withTenantContext(identity.tenant,()=>usageReport(store,identity.tenant,'model',started.slice(0,10),
    {identity,pagination:new Pagination('p'.repeat(32)),query:{}}));
  assert.equal(report.groups[0]?.estimated,.002);
  assert.equal(report.groups[0]?.reserved,0);
  await database.withTenantContext(identity.tenant,async()=>{
    assert.equal(Number((await database.prepare('SELECT COUNT(*) AS total FROM usage_ledger WHERE tenant=? AND execution=?')
      .get(identity.tenant,run.id))?.total),3);
    assert.equal(Number((await database.prepare('SELECT input_rate_micros_per_mtok FROM usage_rate_cards WHERE id=?')
      .get(rateCardId))?.input_rate_micros_per_mtok),100_000);
    await assert.rejects(database.prepare('UPDATE usage_rate_cards SET input_rate_micros_per_mtok=0 WHERE id=?').run(rateCardId),/permission denied/);
  });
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
  const pool = await postgres(t,{empty:true});
  await migratePostgres(pool);
  const directory = await mkdtemp(join(tmpdir(),'acuity-pg-transfer-'));
  t.after(() => rm(directory,{recursive:true,force:true}));
  const path = join(directory,'fixtures.sqlite');
  const source = new Store(path);
  const historical = sample(first,'historical',{status:'completed',sections:[{heading:'Synthetic result',body:'Test only',sourceIds:['demo-policy']}]});
  (await source.seed(first.tenant));
  await source.db.prepare('INSERT INTO usage_rate_cards VALUES(?,?,?,?,?,?,?)')
    .run('sha256:fixture-rate','fixture','synthetic-model','2026-12-07',100,200,historical.started);
  (await source.db.prepare('INSERT INTO conversations VALUES (?,?,?,?)')
    .run(first.tenant,first.user,'conversation',JSON.stringify({id:'conversation',title:'Synthetic plan'})));
  assert.equal((await source.reserve(first,historical,0)),true);
  await source.db.prepare(`INSERT INTO usage_ledger(tenant,subject_hash,execution,event_key,kind,amount_micros,currency,model,rate_card_id,
    input_tokens,output_tokens,cached_tokens,rate_date,occurred_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(first.tenant,'a'.repeat(64),historical.id,'fixture-reservation','reservation',100,'USD','fixture','unavailable',0,0,0,'2026-12-07',historical.started);
  (await source.db.prepare('INSERT INTO studio_audit VALUES (?,?)').run(first.tenant,'{"action":"fixture.created"}'));
  (await source.db.prepare('INSERT INTO evaluation_results VALUES (?,?,?,?)').run(first.tenant,'result','scenario','{"status":"pass"}'));
  await assert.rejects(transferSqliteFixtures(path,pool),{code:'23503'});
  assert.equal((await pool.query('SELECT count(*)::integer AS n FROM executions')).rows[0].n,0);
  (await source.db.prepare('INSERT INTO evaluation_scenarios VALUES (?,?,?)').run(first.tenant,'scenario','{"revision":1}'));
  (await source.db.close());
  const counts = await transferSqliteFixtures(path,pool);
  assert.equal(counts.executions,1);
  assert.equal(counts.usage_ledger,1);
  assert.equal(counts.usage_rate_cards,1);
  assert.equal(counts.knowledge,2);
  assert.equal(counts.evaluation_results,1);
  assert.deepEqual(await new PostgresExecutionRepository(pool).get(first,'historical'),historical);
  assert.equal((await pool.query("SELECT subject_hash FROM usage_ledger WHERE tenant='fixture-alpha' AND execution='historical'")).rows[0].subject_hash,'a'.repeat(64));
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
  const runtimeUrl=new URL(url.href);
  runtimeUrl.username='acuity_runtime';
  runtimeUrl.password=postgresTestRolePassword('runtime');
  const start=async(pending:boolean,tenant='demo-institution',user='local-operator')=>{
    const child=fork(new URL('./fixtures/pg-http-worker.ts',import.meta.url),[],{
      env:{...process.env,NODE_ENV:'test',ACUITY_LOCAL_POSTGRES_URL:runtimeUrl.href,ACUITY_DB_CONTEXT_SECRET:testContextSecret,
        ACUITY_USAGE_PSEUDONYM_SECRET:'fixture-only usage pseudonym secret for PostgreSQL test',TEST_PENDING_WORKER:String(Number(pending)),TEST_FIXTURE_TENANT:tenant,TEST_FIXTURE_USER:user},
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
  const satellite=await start(false,'demo-satellite','fixture-affiliate');
  const sameActor=await start(false);
  const campaign=await (await peer.post('/api/marketing-workflows',{title:'Concurrent fixture',territory:'Northbridge'})).json();
  const drafts=await Promise.all([peer,sameActor].map(client=>client.post('/api/marketing-workflows/'+campaign.id+'/draft',{})));
  assert.ok(drafts.every(reply=>[200,409].includes(reply.status)));
  assert.ok(drafts.some(reply=>reply.status===200));
  assert.equal((await pool.query(`SELECT count(*)::integer AS n FROM executions
    WHERE payload ->> 'purpose'='marketing-workflow'`)).rows[0].n,1);
  const racing=await start(true);
  const clocks:number[]=[];
  const timed=async<T>(request:()=>Promise<T>)=>{
    const start=performance.now();
    try { return await request(); } finally { clocks.push(performance.now()-start); }
  };
  const tests=[peer,satellite];
  const conversations=await Promise.all(tests.map((client,i)=>client.post('/api/conversations',{title:'Synthetic fixture '+i}).then(res=>res.json())));
  const conversationPath=(index:number)=>'/api/conversations/'+conversations[index].id;
  const uploads=await Promise.all(tests.map((client,i)=>timed(()=>client.post(conversationPath(i)+'/attachments',{
    name:'fixture.md',content:'文'.repeat(2400)
  }))));
  assert.deepEqual(uploads.map(response=>response.status),[201,201]);
  for (let batch=0;batch<5;batch++) {
    const requests=await Promise.all(Array.from({length:8},(_,index)=>timed(async()=>{
      const response=await tests[index%2].get(index%3 ? '/api/bootstrap' : '/api/ready');
      await response.json();
      return response.status;
    })));
    assert.ok(requests.every(status=>status===200));
  }
  const anchor=randomUUID();
  const acceptedAgain=await racing.post('/api/runs',{...body,requestId:anchor});
  assert.equal(acceptedAgain.status,202);
  const sameTenant=await racing.post('/api/runs',{...body,requestId:randomUUID()});
  assert.equal(sameTenant.status,202);
  const competitor=await Promise.all([
    timed(()=>peer.post('/api/runs',{...body,requestId:randomUUID()})),
    timed(()=>satellite.post('/api/runs',{...body,requestId:randomUUID(),background:false}))
  ]);
  assert.deepEqual(competitor.map(response=>response.status),[429,201]);
  assert.equal((await satellite.get('/api/runs/'+anchor)).status,404);
  assert.equal((await satellite.get(conversationPath(0))).status,404);
  clocks.sort((a,b)=>a-b);
  t.diagnostic(JSON.stringify({timedRequests:clocks.length,maxConcurrentReads:8,uploadCharacters:2400,
    p50Ms:+clocks[Math.ceil(clocks.length*.5)-1].toFixed(1),p95Ms:+clocks[Math.ceil(clocks.length*.95)-1].toFixed(1),
    maxMs:+clocks.at(-1)!.toFixed(1)}));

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
    await source.query(await readFile(new URL('../migrations/postgresql/bootstrap_roles.sql',import.meta.url),'utf8'));
    await migratePostgres(source);
    await source.query("INSERT INTO institutions VALUES ('restore-institution','{}')");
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
