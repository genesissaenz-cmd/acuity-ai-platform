import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { Pool } from 'pg';
import { createApp } from '../server/app.ts';
import { localPostgresUrl } from '../server/db/local-url.ts';
import { PostgresDatabase } from '../server/db/postgres-database.ts';
import { migratePostgres, setPostgresTenantContextSecret } from '../server/db/postgres.ts';
import { fixture, type Provider } from '../server/provider.ts';
import { loadSkills } from '../server/skills.ts';
import { Store } from '../server/store.ts';
import { postgresRuntimeUrl } from './fixtures/postgres-runtime-url.ts';

const baseTenant='demo-institution';
const otherTenant='demo-satellite';
const admin='local-operator';
const affiliate='fixture-affiliate';
const api='/api/lifecycle';
const contextSecret='fixture-only tenant context signing secret for PostgreSQL tests';

async function start(t:TestContext,store:Store,user=admin,tenant=baseTenant,provider:Provider=fixture) {
  const server=createApp(store,loadSkills(),provider,{tenant,user,role:'admin'}, {},true,undefined,()=>{})
    .listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const url='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  const get=(path:string)=>fetch(url+path);
  const post=(path:string,body:unknown)=>fetch(url+path,{
    method:'POST',headers:{origin:url,'content-type':'application/json'},body:JSON.stringify(body)
  });
  const payload=async<T>(response:Promise<Response>,status=200):Promise<T>=>{
    const reply=await response;
    const body=await reply.json();
    assert.equal(reply.status,status,JSON.stringify(body));
    return body;
  };
  const conversation=(title:string)=>payload<{id:string}>(post('/api/conversations',{title}),201);
  return {get,post,payload,conversation};
}

async function makeStore(t:TestContext) {
  const postgres=process.env.ACUITY_LIFECYCLE_POSTGRES_URL;
  if (!postgres) {
    const store=new Store(':memory:');
    t.after(()=>store.db.close());
    return store;
  }
  const root=localPostgresUrl(postgres);
  const schema='lifecycle_'+randomUUID().replaceAll('-','');
  const pool=new Pool({connectionString:root,max:1});
  await pool.query('CREATE SCHEMA '+schema+' AUTHORIZATION acuity_db_owner');
  const scoped=new URL(root);
  scoped.searchParams.set('options','-c search_path='+schema);
  const migrationPool=new Pool({connectionString:scoped.href,max:1});
  await migratePostgres(migrationPool);
  await setPostgresTenantContextSecret(migrationPool,contextSecret);
  await migrationPool.end();
  const database=await PostgresDatabase.open(postgresRuntimeUrl(scoped),{contextSecret});
  t.after(async()=>{
    await database.close();
    await pool.query('DROP SCHEMA '+schema+' CASCADE');
    await pool.end();
  });
  return new Store(database);
}

test('owner removes an individual attachment and derived runs while cross-actor deletes fail',async t=>{
  const store=await makeStore(t);
  const owner=await start(t,store);
  const peer=await start(t,store,affiliate);
  const foreign=await start(t,store,admin,otherTenant);
  const {id}=await owner.conversation('Disposable privacy conversation');
  const attachmentURL='/api/conversations/'+id+'/attachments';
  const {id:file}=await owner.payload<{id:string}>(owner.post(attachmentURL,{name:'PrivacyMarker.md',content:'Synthetic fixture'}),201);
  const {id:spare}=await owner.payload<{id:string}>(owner.post(attachmentURL,{name:'Keep.md',content:'Independent synthetic fixture'}),201);
  const run=(task:string,attachmentIds?:string[],parentId?:string)=>owner.payload<{id:string;contextTurns:string[]}>(
    owner.post('/api/runs',{task,selection:'content-development',attachmentIds,parentId,conversationId:id}),201);
  const unrelated=await run('Draft an independent greeting');
  const related=await run('Draft AttachmentMarker email',[file]);
  const derived=await run('Draft follow-up',undefined,related.id);
  assert.ok(derived.contextTurns.includes(related.id));
  const deletion=api+'/conversations/'+id+'/attachments/'+file+'/delete';
  assert.equal((await owner.post(deletion,{})).status,400);
  assert.equal((await peer.post(deletion,{confirmation:file})).status,404);
  assert.equal((await foreign.post(deletion,{confirmation:file})).status,404);
  const result=await owner.payload<{scrubbed:number}>(owner.post(deletion,{confirmation:file}));
  assert.equal(result.scrubbed,2);
  assert.equal((await owner.get(attachmentURL+'/'+file)).status,404);
  assert.equal((await owner.get(attachmentURL+'/'+spare)).status,200);
  assert.equal((await owner.get('/api/runs/'+related.id)).status,404);
  assert.equal((await owner.get('/api/runs/'+derived.id)).status,404);
  assert.equal((await owner.get('/api/runs/'+unrelated.id)).status,200);
  const stored=await store.db.prepare('SELECT payload FROM executions WHERE tenant=? AND actor=? AND id=?').get(baseTenant,admin,related.id);
  assert.doesNotMatch(String(stored?.payload),/PrivacyMarker|AttachmentMarker/);
  assert.equal((await owner.post(api+'/conversations/'+id+'/delete',{confirmation:id})).status,200);
  assert.equal((await owner.get('/api/conversations/'+id)).status,404);
  assert.equal((await owner.get('/api/runs/'+unrelated.id)).status,404);
});

test('reference deletion requires an archived published record, erases derived text, and excludes other tenants',async t=>{
  const store=await makeStore(t);
  const owner=await start(t,store);
  const peer=await start(t,store,affiliate);
  const foreign=await start(t,store,admin,otherTenant);
  const {id}=await owner.payload<{id:string}>(owner.post('/api/references',{
    title:'Northbridge SyntheticMarker',domain:'Marketing',provenance:'Synthetic test',body:'Northbridge SyntheticMarker reference content',roles:['admin','marketer']
  }),201);
  await owner.payload(owner.post('/api/references/'+id+'/1/approve',{}));
  const run=await peer.payload<{id:string;sources:{id:string}[]}>(peer.post('/api/runs',{
    task:'Draft Northbridge SyntheticMarker email',selection:'content-development'
  }),201);
  assert.ok(run.sources.some(source=>source.id===id));
  const remove=api+'/references/'+id+'/delete';
  assert.equal((await peer.post(remove,{confirmation:id})).status,403);
  assert.equal((await foreign.post(remove,{confirmation:id})).status,404);
  assert.equal((await owner.post(remove,{confirmation:id})).status,409);
  await owner.payload(owner.post('/api/references/'+id+'/archive',{}),201);
  const results=await owner.payload<{scrubbed:number}>(owner.post(remove,{confirmation:id}));
  assert.equal(results.scrubbed,1);
  assert.equal((await peer.get('/api/runs/'+run.id)).status,404);
  const remaining=await store.db.withTenantContext(baseTenant,()=>store.db.prepare('SELECT value FROM studio_references WHERE tenant=? AND id=?').all(baseTenant,id));
  assert.equal(remaining.length,0);
  const saved=await store.db.withTenantContext(baseTenant,()=>store.db.prepare('SELECT payload FROM executions WHERE tenant=? AND actor=? AND id=?').get(baseTenant,affiliate,run.id));
  assert.doesNotMatch(String(saved?.payload),/SyntheticMarker/);
  assert.match(String(saved?.payload),new RegExp(id));
});

test('tenant policy defaults off, export authorizes the current tenant, and applied retention removes due archived records only',async t=>{
  const store=await makeStore(t);
  const owner=await start(t,store);
  const peer=await start(t,store,affiliate);
  const foreign=await start(t,store,admin,otherTenant);
  const {id}=await owner.conversation('Due synthetic privacy retention');
  const reference=await owner.payload<{id:string}>(owner.post('/api/references',{
    title:'Expired local reference',body:'Synthetic fixture',domain:'Marketing',provenance:'Fixture'
  }),201);
  await owner.payload(owner.post('/api/references/'+reference.id+'/1/approve',{}));
  await owner.payload(owner.post('/api/references/'+reference.id+'/archive',{}),201);
  const {id:fresh}=await owner.conversation('Fresh fixture to keep');
  const {id:outside}=await foreign.conversation('Other tenant privacy retention');
  const elapsed=new Date(Date.now()-3*86_400_000).toISOString();
  await store.db.withTenantContext(baseTenant,()=>store.db.transaction(async()=>{
    await store.db.prepare('UPDATE conversations SET value=? WHERE id=?').run(
      JSON.stringify({id,title:'Privacy retention fixture',created:elapsed,archived:true,archivedAt:elapsed}),id);
    const archived=await store.db.prepare('SELECT value FROM studio_references WHERE tenant=? AND id=? AND version=2')
      .get(baseTenant,reference.id);
    await store.db.prepare('UPDATE studio_references SET value=? WHERE tenant=? AND id=? AND version=2')
      .run(JSON.stringify({...JSON.parse(String(archived?.value)),archivedAt:elapsed}),baseTenant,reference.id);
  },{tenant:baseTenant}));
  const retention=api+'/retention';
  assert.deepEqual(await owner.payload(owner.get(retention)),{archivedConversationDays:null,archivedReferenceDays:null});
  await owner.payload(owner.post(retention+'/apply',{confirmation:baseTenant}));
  assert.equal((await owner.get('/api/conversations/'+id)).status,200);
  assert.equal((await peer.post(retention,{confirmation:baseTenant,archivedConversationDays:1,archivedReferenceDays:null})).status,403);
  await owner.payload(owner.post(retention,{confirmation:baseTenant,archivedConversationDays:1,archivedReferenceDays:1}));
  const applied=await owner.payload<{conversations:number;references:number}>(owner.post(retention+'/apply',{confirmation:baseTenant}));
  assert.deepEqual([applied.conversations,applied.references],[1,1]);
  assert.equal((await owner.get('/api/conversations/'+id)).status,404);
  assert.equal((await owner.get('/api/conversations/'+fresh)).status,200);
  assert.equal((await foreign.get('/api/conversations/'+outside)).status,200);

  await store.db.withTenantContext(baseTenant,()=>store.db.transaction(async()=>{
    for (let i=0;i<26;i++) await store.db.prepare('INSERT INTO studio_audit (tenant,value) VALUES (?,?)').run(baseTenant,
      JSON.stringify({actor:admin,action:'fixture',target:'marker'+i,time:elapsed}));
  },{tenant:baseTenant}));
  await store.db.withTenantContext(otherTenant,()=>store.db.prepare('INSERT INTO studio_audit (tenant,value) VALUES (?,?)').run(otherTenant,
    JSON.stringify({actor:admin,action:'fixture',target:'OtherTenantMarker',time:elapsed})));
  const exportBody={collection:'audit',confirmation:baseTenant};
  assert.equal((await peer.post(api+'/export',exportBody)).status,403);
  assert.equal((await foreign.post(api+'/export',exportBody)).status,400);
  const first=await owner.payload<{records:unknown[];next:string}>(owner.post(api+'/export',exportBody));
  assert.equal(first.records.length,25);
  assert.ok(first.next);
  assert.equal((await foreign.post(api+'/export',{...exportBody,confirmation:otherTenant,cursor:first.next})).status,400);
  const rest=await owner.payload<{records:unknown[];next:string|null}>(owner.post(api+'/export',{...exportBody,cursor:first.next}));
  assert.equal(rest.next,null);
  assert.doesNotMatch(JSON.stringify([...first.records,...rest.records]),/OtherTenantMarker|privacy\.export/);
  assert.equal((await owner.post(api+'/export',{collection:'conversations',confirmation:baseTenant})).status,400);
});

test('offboarding requires current tenant administrator, removes live data, preserves scrubbed audit, and survives fixture initialization',async t=>{
  const store=await makeStore(t);
  const owner=await start(t,store);
  const peer=await start(t,store,affiliate);
  const foreign=await start(t,store,admin,otherTenant);
  const {id}=await owner.conversation('Obsolete tenant fixture');
  const untouched=await foreign.conversation('Other tenant workspace');
  const execution='metering-'+id;
  const now=new Date().toISOString();
  await store.db.withTenantContext(baseTenant,()=>store.db.transaction(async()=>{
    await store.db.prepare('INSERT INTO executions(tenant,actor,id,started,payload) VALUES(?,?,?,?,?)')
      .run(baseTenant,admin,execution,now,JSON.stringify({id:execution,status:'completed',mode:'openai',reservation:0,usage:[]}));
    await store.db.appendUsageEvent({tenant:baseTenant,subjectHash:'a'.repeat(64),execution,eventKey:'usage:0',kind:'usage',amountMicros:1,
      currency:'USD',model:'synthetic-model',rateCardId:'synthetic-rate-card',inputTokens:1,outputTokens:1,cachedTokens:0,rateDate:'2026-12-07',occurredAt:now});
    await store.db.appendUsageEvent({tenant:baseTenant,subjectHash:'a'.repeat(64),execution,eventKey:'reservation',kind:'reservation',amountMicros:5,
      currency:'USD',model:'synthetic-model',rateCardId:'synthetic-rate-card',inputTokens:0,outputTokens:0,cachedTokens:0,rateDate:'2026-12-07',occurredAt:now});
  },{tenant:baseTenant}));
  await owner.payload(owner.post(api+'/export',{confirmation:baseTenant,collection:'members'}));
  assert.equal((await peer.post(api+'/offboard',{confirmation:baseTenant})).status,403);
  assert.equal((await owner.post(api+'/offboard',{confirmation:otherTenant})).status,400);
  const blocked=await owner.post(api+'/offboard',{confirmation:baseTenant});
  assert.equal(blocked.status,409,'offboarding must preserve unresolved accounting until reconciliation');
  await owner.payload(owner.post('/api/usage/reconcile',{execution,eventId:'offboard-settlement',model:'synthetic-model',amountMicros:1,
    input:1,output:1,cached:0,rateDate:'2026-12-07',reason:'delayed_usage',source:'synthetic-fixture'}),201);
  await owner.payload(owner.post(api+'/offboard',{confirmation:baseTenant}));
  assert.equal((await owner.get('/api/bootstrap')).status,403);
  assert.equal((await foreign.get('/api/conversations/'+untouched.id)).status,200);
  assert.equal(await store.db.withTenantContext(baseTenant,()=>store.db.prepare('SELECT 1 FROM conversations WHERE tenant=? AND id=?').get(baseTenant,id)),undefined);
  const retained=await store.db.withTenantContext(baseTenant,()=>store.db.prepare('SELECT subject_hash FROM usage_ledger WHERE tenant=? AND execution=? AND event_key=?')
    .get(baseTenant,execution,'usage:0'));
  assert.equal(retained?.subject_hash,'a'.repeat(64));
  assert.equal(await store.db.withTenantContext(baseTenant,()=>store.db.prepare('SELECT 1 FROM executions WHERE tenant=? AND id=?').get(baseTenant,execution)),undefined);
  const logs=await store.db.withTenantContext(baseTenant,()=>store.db.prepare('SELECT value FROM studio_audit WHERE tenant=?').all(baseTenant));
  assert.match(JSON.stringify(logs),/privacy\.tenant\.offboard/);
  assert.doesNotMatch(JSON.stringify(logs),/local-operator|Obsolete tenant fixture/);
  await store.seed(baseTenant);
  const restarted=await start(t,store);
  assert.equal((await restarted.get('/api/bootstrap')).status,403);
  assert.equal((await store.db.prepare('SELECT 1 FROM knowledge WHERE tenant=?').get(baseTenant)),undefined);
});

test('active executions fence destructive requests by retaining their conversation until completion',async t=>{
  const store=await makeStore(t);
  const entered=Promise.withResolvers<void>();
  const release=Promise.withResolvers<void>();
  const owner=await start(t,store,admin,baseTenant,{...fixture,async run(context){
    entered.resolve();
    await release.promise;
    return fixture.run(context);
  }});
  t.after(()=>release.resolve());
  const {id}=await owner.conversation('Active fixture');
  const submitted=await owner.payload<{id:string}>(owner.post('/api/runs',{
    task:'Draft a greeting',selection:'content-development',conversationId:id,background:true
  }),202);
  await entered.promise;
  const destroy=api+'/conversations/'+id+'/delete';
  try { assert.equal((await owner.post(destroy,{confirmation:id})).status,409); }
  finally { release.resolve(); }
  await (await owner.get('/api/runs/'+submitted.id+'/events')).text();
  assert.equal((await owner.post(destroy,{confirmation:id})).status,200);
  assert.equal((await owner.post('/api/runs',{task:'Draft a greeting',selection:'content-development',conversationId:id})).status,404);
});
