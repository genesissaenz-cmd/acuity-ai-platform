import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { Pool } from 'pg';
import { localPostgresUrl } from '../server/db/local-url.ts';
import { migratePostgres, setPostgresTenantContextSecret } from '../server/db/postgres.ts';
import { PostgresDatabase } from '../server/db/postgres-database.ts';
import { createApp, demoIdentity } from '../server/app.ts';
import { fixture } from '../server/provider.ts';
import { RequestLimits, requestLimitSettings } from '../server/request-limits.ts';
import { loadSkills } from '../server/skills.ts';
import { Store, type Identity, type Run } from '../server/store.ts';
import { postgresRuntimeUrl } from './fixtures/postgres-runtime-url.ts';

const secret='fixture collection cursor key for authorized test instances';
const contextSecret='fixture-only tenant context signing secret for PostgreSQL tests';

const postgresUrl=process.env.ACUITY_COLLECTION_POSTGRES_URL;
async function storage(t:TestContext) {
  if (!postgresUrl) {
    const store=new Store(':memory:');
    t.after(()=>store.db.close());
    return {store};
  }
  const url=new URL(localPostgresUrl(postgresUrl));
  const admin=new Pool({connectionString:url.href,max:1});
  const schema='acuity_collection_'+randomUUID().replaceAll('-','');
  await admin.query('CREATE SCHEMA '+schema+' AUTHORIZATION acuity_db_owner');
  url.searchParams.set('options','-c search_path='+schema);
  const migrationPool=new Pool({connectionString:url.href,max:1});
  await migratePostgres(migrationPool);
  await setPostgresTenantContextSecret(migrationPool,contextSecret);
  await migrationPool.end();
  const store=new Store(await PostgresDatabase.open(postgresRuntimeUrl(url),{contextSecret}));
  const client=new Pool({connectionString:url.href,max:1});
  t.after(async()=>{
    await client.end();
    await store.db.close();
    try {await admin.query('DROP SCHEMA '+schema+' CASCADE');}
    finally {await admin.end();}
  });
  return {store,client};
}

async function server(t:TestContext,store:Store,identity:Identity,env:NodeJS.ProcessEnv={}) {
  const app=createApp(store,loadSkills(),fixture,identity,{ACUITY_CURSOR_SECRET:secret,...env},true,undefined,()=>{});
  const started=app.listen(0,'127.0.0.1');
  await new Promise<void>(resolve=>started.once('listening',resolve));
  t.after(()=>{started.closeAllConnections();started.close();});
  const base='http://127.0.0.1:'+(started.address() as AddressInfo).port;
  return {
    get:(path:string)=>fetch(base+path),
    post:(path:string,body:unknown)=>fetch(base+path,{
      method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(body)
    })
  };
}

test('conversation cursors are bounded, revision-independent, and bound to ownership and filters',async t=>{
  const {store}=await storage(t);
  const own=await server(t,store,demoIdentity);
  const ownPeer=await server(t,store,demoIdentity);
  const colleague=await server(t,store,{...demoIdentity,user:'fixture-affiliate'});
  const other=await server(t,store,{...demoIdentity,tenant:'demo-satellite'});
  for (const title of ['First 100% fixture','Second 100x fixture','Third 100% fixture']) {
    assert.equal((await own.post('/api/conversations',{title})).status,201);
  }
  const path='/api/conversations?limit=1&search='+encodeURIComponent('100%');
  const first=await own.get(path);
  assert.equal(first.status,200);
  const page=await first.json();
  assert.deepEqual(page.items.map((item:{title:string})=>item.title),['Third 100% fixture']);
  const cursor='&cursor='+encodeURIComponent(page.nextCursor);
  assert.equal((await own.post('/api/conversations',{title:'Latest 100% fixture'})).status,201);
  const second=await ownPeer.get(path+cursor);
  assert.equal(second.status,200);
  assert.deepEqual((await second.json()).items.map((item:{title:string})=>item.title),['First 100% fixture']);
  assert.equal((await colleague.get(path+cursor)).status,400);
  assert.equal((await other.get(path+cursor)).status,400);
  assert.equal((await own.get('/api/conversations?limit=1&archived=archived'+cursor)).status,400);
  assert.equal((await own.get(path+cursor.slice(0,-2))).status,400);
  assert.equal((await own.get(path+'&limit=10')).status,400);
  assert.equal((await own.get('/api/conversations?limit=101')).status,400);
  assert.equal((await colleague.get('/api/conversations/'+page.items[0].id+'/runs')).status,404);
});

test('bounded reference, run, evaluation, audit, members, and usage pages retain authorization',async t=>{
  const {store}=await storage(t);
  await store.seed(demoIdentity.tenant);
  const own=await server(t,store,demoIdentity);
  const colleague=await server(t,store,{...demoIdentity,user:'fixture-affiliate'});
  const foreign=await server(t,store,{...demoIdentity,tenant:'demo-satellite'});
  const spec={title:'Fixture source',body:'Bounded fixture source for a test',provenance:'Fixture',domain:'Marketing',roles:['admin']};
  const reference=await (await own.post('/api/references',spec)).json();
  assert.equal((await own.post('/api/references/'+reference.id+'/1/approve',{})).status,200);
  const knowledge=await (await own.get('/api/references?limit=1&search=fixture%20source')).json();
  assert.equal(knowledge.items[0].id,reference.id);
  const colleagueKnowledge=await (await colleague.get('/api/references?search=fixture%20source')).json();
  assert.deepEqual(colleagueKnowledge.items,[]);
  assert.equal((await colleague.get('/api/references?view=history')).status,403);
  const hist=await (await own.get('/api/references?view=history&search=fixture%20source')).json();
  assert.equal(hist.items[0].currentPublished,true);
  assert.equal((await own.post('/api/references/'+reference.id+'/archive',{})).status,201);
  assert.deepEqual((await (await own.get('/api/references?search=fixture%20source')).json()).items,[]);
  assert.equal((await own.post('/api/evaluations/marketing-pilot',{})).status,201);
  const scenarios=await (await own.get('/api/evaluations/scenarios?limit=1')).json();
  assert.equal(scenarios.items.length,1);
  assert.equal((await own.post('/api/evaluations/run',{ids:[scenarios.items[0].id]})).status,201);
  assert.equal((await own.get('/api/evaluations/results?scenario='+scenarios.items[0].id)).status,200);
  for (const path of ['/api/evaluations/results','/api/governance/audit','/api/governance/members','/api/usage/report?dimension=user&since=2026-01-01']) {
    assert.equal((await colleague.get(path)).status,403);
  }
  const audit=await (await own.get('/api/governance/audit?limit=1')).json();
  assert.equal(audit.items.length,1);
  const next='&cursor='+encodeURIComponent(audit.nextCursor);
  assert.equal((await foreign.get('/api/governance/audit?limit=1'+next)).status,400);
  assert.equal((await own.get('/api/governance/audit?limit=1'+next)).status,200);
  assert.equal((await (await own.get('/api/governance/members?search=operator&limit=1')).json()).items.length,1);

  const ids=[randomUUID(),randomUUID(),randomUUID()];
  const since='2026-01-01';
  const stamp='2026-11-05T00:00:00.000Z';
  await store.db.withTenantContext(demoIdentity.tenant,()=>store.db.transaction(async()=>{
    for (const id of ids) {
      const run:Run={id,task:'Synthetic request',parentId:null,mode:'fixture',status:'completed',skills:[],tools:[],invoked:[],sources:[],
        sections:[],usage:[],started:stamp,duration:1,reservation:0,error:null};
      await store.db.prepare('INSERT INTO executions (tenant,actor,id,started,payload) VALUES (?,?,?,?,?)')
        .run(demoIdentity.tenant,demoIdentity.user,id,stamp,JSON.stringify(run));
    }
  },{tenant:demoIdentity.tenant}));
  const runs=await (await own.get('/api/runs?limit=1')).json();
  assert.equal(runs.items.length,1);
  const runsNext=await (await own.get('/api/runs?limit=1&cursor='+encodeURIComponent(runs.nextCursor))).json();
  assert.equal(runsNext.items.length,1);
  assert.notEqual(runs.items[0].id,runsNext.items[0].id);
  assert.deepEqual((await (await colleague.get('/api/runs')).json()).items,[]);
  const reportPath='/api/usage/report?dimension=execution&since='+since+'&limit=1';
  const report=await (await own.get(reportPath)).json();
  assert.equal(report.groups.length,1);
  const reportNext=await (await own.get(reportPath+'&cursor='+encodeURIComponent(report.nextCursor))).json();
  assert.equal(reportNext.groups.length,1);
  assert.notEqual(report.groups[0].label,reportNext.groups[0].label);
  assert.equal((await foreign.get(reportPath+'&cursor='+encodeURIComponent(report.nextCursor))).status,400);
});

test('usage aggregation includes executions beyond the former 10000-row ceiling',async t=>{
  const {store}=await storage(t);
  await store.seed(demoIdentity.tenant);
  const owner=await server(t,store,demoIdentity);
  const started=new Date().toISOString();
  const statement=store.db.prepare('INSERT INTO executions(tenant,actor,id,started,payload) VALUES(?,?,?,?,?)');
  await store.db.transaction(async()=>{
    for(let index=0;index<10_005;index++) {
      const id='usage-cap-'+index;
      await statement.run(demoIdentity.tenant,demoIdentity.user,id,started,JSON.stringify({id,status:'completed',mode:'fixture',
        reservation:0,usage:[],skills:[],invoked:[],tools:[],sources:[],sections:[],started,duration:0}));
    }
  },{tenant:demoIdentity.tenant});
  const response=await owner.get('/api/usage/report?dimension=user&since='+started.slice(0,10)+'&limit=1');
  assert.equal(response.status,200);
  const report=await response.json();
  assert.equal(report.scanned,10_005);
  assert.equal(report.groups[0].executions,10_005);
  assert.equal(report.capped,false);
});

test('write capacity is shared across sessions, endpoints, and actors in the same tenant',async t=>{
  const {store}=await storage(t);
  const env={ACUITY_LIMIT_WRITE_ACTOR_PER_MINUTE:'2',ACUITY_LIMIT_WRITE_TENANT_PER_MINUTE:'3'};
  const own=await server(t,store,demoIdentity,env);
  const ownPeer=await server(t,store,demoIdentity,env);
  const colleague=await server(t,store,{...demoIdentity,user:'fixture-affiliate'},env);
  const other=await server(t,store,{...demoIdentity,tenant:'demo-satellite'},env);
  const paths=await Promise.all([own.post('/api/conversations',{title:'Synthetic room'}),
    ownPeer.post('/api/references',{title:'Fixture',body:'Synthetic',provenance:'Synthetic',domain:'Marketing'})]);
  assert.deepEqual(paths.map(reply=>reply.status),[201,201]);
  const denied=await ownPeer.post('/api/governance/framework/Marketing:function:1',{});
  assert.equal(denied.status,429);
  assert.ok(Number(denied.headers.get('retry-after'))>0);
  assert.equal((await colleague.post('/api/conversations',{title:'Synthetic corridor'})).status,201);
  assert.equal((await colleague.post('/api/conversations',{title:'Synthetic second room'})).status,429);
  assert.equal((await other.post('/api/conversations',{title:'Synthetic outside tenant'})).status,201);
  assert.equal((await own.get('/api/health')).status,200);
});

test('request limits track active work and refill without evicting live buckets',()=>{
  let time=0;
  const limits=new RequestLimits({...requestLimitSettings({}),actorConcurrent:1,actorPerMinute:2},()=>time);
  const scope={tenant:'fixture',user:'member'};
  const first=limits.acquire(scope);
  assert.ok('release' in first);
  assert.ok('retryAfter' in limits.acquire(scope));
  first.release();
  first.release();
  const second=limits.acquire(scope);
  assert.ok('release' in second);
  second.release();
  assert.ok('retryAfter' in limits.acquire(scope));
  time+=30_000;
  assert.ok('release' in limits.acquire(scope));
});


test('PostgreSQL collection keysets use scoped indexes on a populated fixture dataset',{skip:!postgresUrl},async t=>{
  const {client}=await storage(t);
  if (!client) throw new Error('Loopback PostgreSQL test configuration missing.');
  await client.query(`INSERT INTO institutions(id,value)
    SELECT 'tenant-'||n,'{}'::jsonb FROM generate_series(0,7) AS n
    ON CONFLICT (id) DO NOTHING`);
  await client.query(`INSERT INTO conversations(tenant,actor,id,value)
    SELECT 'tenant-'||(n%8),'actor-'||(n%13),'conversation-'||n,
      jsonb_build_object('title','Synthetic fixture '||n)
    FROM generate_series(1,16000) AS n`);
  await client.query('ANALYZE conversations');
  const result=await client.query(
    'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT value FROM conversations WHERE tenant=$1 AND actor=$2 AND sequence<$3 ORDER BY sequence DESC LIMIT 30',
    ['tenant-1','actor-1',14000]);
  const plan=result.rows[0]['QUERY PLAN'][0];
  assert.match(JSON.stringify(plan.Plan),/conversations_actor_sequence/);
  assert.ok(plan.Plan['Actual Rows']<=30);
  t.diagnostic(JSON.stringify({rows:16000,planningMs:plan['Planning Time'],executionMs:plan['Execution Time'],index:'conversations_actor_sequence'}));
});
