import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {Pool} from 'pg';
import {PostgresDatabase} from '../server/db/postgres-database.ts';
import {migratePostgres,setPostgresTenantContextSecret} from '../server/db/postgres.ts';
import {createApp} from '../server/app.ts';
import {Store} from '../server/store.ts';
import {fixture} from '../server/provider.ts';
import {loadSkills} from '../server/skills.ts';
import {postgresRuntimeUrl} from './fixtures/postgres-runtime-url.ts';

const base=process.env.ACUITY_LOCAL_POSTGRES_URL;
const contextSecret='fixture-only tenant context signing secret for PostgreSQL tests';
test('pooled HTTP remains responsive through delay, saturation and terminated connections',{skip:!base},async t=>{
  const schema='resilience_'+randomUUID().replaceAll('-','');
  const admin=new Pool({connectionString:base});
  await admin.query('CREATE SCHEMA '+schema+' AUTHORIZATION acuity_db_owner');
  const url=new URL(base!);
  url.searchParams.set('options','-c search_path='+schema);
  const migrationPool=new Pool({connectionString:url.href,max:1});
  await migratePostgres(migrationPool);
  await setPostgresTenantContextSecret(migrationPool,contextSecret);
  await migrationPool.end();
  const db=await PostgresDatabase.open(postgresRuntimeUrl(url),{max:2,queued:1,acquireMs:150,statementMs:700,transactionMs:1000,contextSecret});
  const store=new Store(db);
  await store.seed('demo-institution');
  await admin.query("INSERT INTO "+schema+".institutions(id,value) VALUES ('fixture-alpha','{}'),('fixture-beta','{}') ON CONFLICT DO NOTHING");
  const app=createApp(store,loadSkills(),fixture);
  const server=app.listen(0,'127.0.0.1');
  await new Promise<void>(resolve=>server.once('listening',resolve));
  t.after(async()=>{
    server.closeAllConnections();server.close();
    await db.close();
    await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();
  });
  const address=server.address() as {port:number};
  const endpoint='http://127.0.0.1:'+address.port;
  const delay=db.prepare('SELECT pg_sleep(0.4)').get();
  await new Promise(resolve=>setTimeout(resolve,25));
  const started=performance.now();
  assert.equal((await fetch(endpoint+'/api/health')).status,200);
  assert.ok(performance.now()-started<300);
  await delay;
  const holds=Array.from({length:5},()=>db.prepare('SELECT pg_sleep(0.4)').get());
  const results=await Promise.allSettled(holds);
  assert.ok(results.some(result=>result.status==='rejected'));
  assert.ok(db.metrics().rejected>0);
  assert.ok(await db.prepare('SELECT 1 AS ready').get());
  await assert.rejects(db.transaction(async()=>{
    await db.prepare('SELECT pg_sleep(1.2)').get();
  },{tenant:'timeout'}));
  assert.ok(await db.prepare('SELECT 1 AS ready').get());
  await db.transaction(async()=>{
    const row=await db.prepare('SELECT pg_backend_pid() AS pid').get();
    await admin.query('SELECT pg_terminate_backend($1)',[row!.pid]);
    await assert.rejects(db.prepare('SELECT 1').get());
  }).catch(()=>{});
  assert.ok(await db.prepare('SELECT 1 AS ready').get());
  for(const tenant of ['fixture-alpha','fixture-beta']) await db.withTenantContext(tenant,()=>db.transaction(async()=>{
    for(let index=0;index<300;index++) await db.prepare('INSERT INTO conversations VALUES (?,?,?,?)')
      .run(tenant,'operator','fixture-'+tenant+'-'+index,
        JSON.stringify({id:'fixture-'+index,title:'Synthetic load conversation',created:new Date().toISOString()}));
  },{tenant}));
  const plan=await db.prepare("EXPLAIN (FORMAT JSON) SELECT id FROM conversations WHERE tenant=? AND actor=? ORDER BY sequence DESC LIMIT 50")
    .all('fixture-alpha','operator');
  t.diagnostic(JSON.stringify({queryPlan:plan}));
  const lag=monitorEventLoopDelay({resolution:10});
  lag.enable();
  const memory=process.memoryUsage().rss;
  const samples:number[]=[];
  let errors=0;
  const until=performance.now()+5000;
  await Promise.all(Array.from({length:4},async()=>{
    while(performance.now()<until) {
      const start=performance.now();
      try {
        const response=await fetch(endpoint+'/api/ready');
        await response.json();
        if (response.status!==200) errors++;
      } catch {errors++;}
      samples.push(performance.now()-start);
      await new Promise(resolve=>setTimeout(resolve,10));
    }
  }));
  lag.disable();
  samples.sort((a,b)=>a-b);
  t.diagnostic(JSON.stringify({durationMs:5000,concurrency:4,requests:samples.length,errors,
    throughput:samples.length/5,p50:samples[Math.floor(samples.length*.5)],
    p95:samples[Math.floor(samples.length*.95)],max:samples.at(-1),
    eventLoopP99Ms:lag.percentile(99)/1e6,rssGrowthBytes:process.memoryUsage().rss-memory,pool:db.metrics()}));
});
