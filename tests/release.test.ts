import { Catalog } from '../server/catalog.ts';
import { Governance } from '../server/governance.ts';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { ZipFile } from 'yazl';
import { randomUUID } from 'node:crypto';
import { localPostgresUrl } from '../server/db/local-url.ts';
import { createApp, demoIdentity } from '../server/app.ts';
import { fixture } from '../server/provider.ts';
import { loadSkills } from '../server/skills.ts';
import { Store, type Run } from '../server/store.ts';
import { readSkillArchive, writeSkillArchive } from '../server/skill-archive.ts';

async function app(t:TestContext,user='local-operator',store=new Store(':memory:')) {
  (await store.seed('demo-institution'));
  const server=createApp(store,loadSkills(),fixture,{tenant:'demo-institution',user,role:'admin'}, {},true).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  return {store,get:(path:string)=>fetch(base+path),post:(path:string,body:unknown)=>fetch(base+path,{
    method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(body)
  })};
}

test('attachment bytes are conversation-scoped and task progress exposes bounded fixture state',async t=>{
  const owner=await app(t);
  t.after(async ()=>(await owner.store.db.close()));
  const peer=await app(t,'fixture-affiliate',owner.store);
  const conversation=await (await owner.post('/api/conversations',{title:'Attachment fixture'})).json();
  const add='/api/conversations/'+conversation.id+'/attachments';
  const attach=await owner.post(add,{name:'Source.md',content:'Synthetic PRIVATE_CONTENT fixture.'});
  assert.equal(attach.status,201);
  const {id}=await attach.json();
  assert.equal((await peer.get(add+'/'+id)).status,404);
  assert.equal((await peer.post(add,{name:'Source.md',content:'Invalid access'})).status,404);
  assert.doesNotMatch(await (await owner.get('/api/bootstrap')).text(),/PRIVATE_CONTENT/);
  const run=await (await owner.post('/api/runs',{task:'Draft an email',selection:'content-development',
    conversationId:conversation.id,attachmentIds:[id]})).json();
  assert.deepEqual(run.attachments,[{id,name:'Source.md'}]);
  assert.doesNotMatch(JSON.stringify(run),/PRIVATE_CONTENT/);
  const stream=await owner.get('/api/runs/'+run.id+'/events');
  assert.match(stream.headers.get('content-type') ?? '',/text\/event-stream/);
  assert.match(await stream.text(),/"status":"completed"/);
  assert.equal((await peer.get('/api/runs/'+run.id+'/events')).status,404);
  assert.equal((await owner.post(add,{name:'binary.exe',content:'Bad format'})).status,400);
});

test('ZIP packages round-trip and refuse arbitrary extra contents',async t=>{
  const owner=await app(t);
  t.after(async ()=>(await owner.store.db.close()));
  const zip=await owner.get('/api/studio/content-development/1.0.0/export.zip');
  assert.equal(zip.status,200);
  assert.match(zip.headers.get('content-disposition') ?? '',/content-development\.zip/);
  const {markdown}=await readSkillArchive(Buffer.from(await zip.arrayBuffer()).toString('base64'));
  assert.match(markdown,/name: content-development/);
  const newArchive=await writeSkillArchive(markdown.replace('name: content-development','name: offline-zip-fixture'));
  assert.equal((await owner.post('/api/studio/import',{archive:newArchive.toString('base64')})).status,201);
  const mismatched=new ZipFile();
  mismatched.addBuffer(Buffer.from(markdown),'different-slug/SKILL.md');
  mismatched.end();
  const mismatchChunks:Buffer[]=[];
  for await (const chunk of mismatched.outputStream) mismatchChunks.push(Buffer.from(chunk));
  assert.equal((await owner.post('/api/studio/import',{archive:Buffer.concat(mismatchChunks).toString('base64')})).status,400);
  const rejected=new ZipFile();
  rejected.addBuffer(Buffer.from(markdown),'SKILL.md');
  rejected.addBuffer(Buffer.from('plain fixture'),'unexpected.txt');
  rejected.end();
  const chunks:Buffer[]=[];
  for await (const chunk of rejected.outputStream) chunks.push(Buffer.from(chunk));
  assert.equal((await owner.post('/api/studio/import',{archive:Buffer.concat(chunks).toString('base64')})).status,400);
});

test('pilot scenarios install once and the framework preserves the named departmental inventory',async t=>{
  const owner=await app(t);
  t.after(async ()=>(await owner.store.db.close()));
  assert.equal((await (await owner.post('/api/evaluations/marketing-pilot',{})).json()).added,10);
  assert.equal((await (await owner.post('/api/evaluations/marketing-pilot',{})).json()).added,0);
  const pilot=await (await owner.get('/api/evaluations')).json();
  const run=await (await owner.post('/api/evaluations/run',{ids:pilot.scenarios.map((item:{id:string})=>item.id)})).json();
  assert.equal(run.results.length,10);
  assert.ok(run.results.every((item:{status:string})=>item.status==='pass'));

  const scoped=await (await owner.get('/api/governance')).json();
  assert.equal(scoped.domains.flatMap((domain:{framework:{functions:unknown[]}})=>domain.framework.functions).length,82);
  assert.ok(scoped.domains.find((domain:{name:string})=>domain.name==='Marketing').framework.functions
    .some((item:{department:string})=>item.department==='Affiliate Marketing'));
});

test('a replaceable authenticator requires a verified principal and cannot inherit fixture operator status',async t=>{
  const store=new Store(':memory:');
  assert.throws(()=>createApp(store,loadSkills(),fixture,undefined,{NODE_ENV:'production'}),/requires institutional authentication/);
  const server=createApp(store,loadSkills(),fixture,undefined,{NODE_ENV:'production'},true,{
    authenticate(req) {
      return req.get('authorization')==='Bearer release-fixture' ? {tenant:'demo-institution',user:'local-operator',fixtureOperator:true}:null;
    }
  }).listen(0,'127.0.0.1');
  t.after(async ()=>{server.closeAllConnections();server.close();(await store.db.close());});
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  assert.equal((await fetch(base+'/api/bootstrap',{headers:{'x-user':'local-operator','x-role':'admin'}})).status,401);
  const headers={authorization:'Bearer release-fixture'};
  assert.equal((await fetch(base+'/api/governance',{headers})).status,403);
  (await new Governance(store.db,new Catalog(store.db,loadSkills())).seed());
  assert.equal((await fetch(base+'/api/governance',{headers})).status,200);
  assert.equal((await fetch(base+'/api/governance?tenant=demo-satellite',{headers})).status,403);
  assert.equal((await fetch(base+'/api/governance/institutions/demo-satellite',{method:'POST',headers:{...headers,origin:base,'content-type':'application/json'},body:'{}'})).status,403);
});

test('fixture database configuration cannot override its loopback TCP destination',()=>{
  const root='postgresql://fixture:local@127.0.0.1:5432/fixture';
  assert.equal(localPostgresUrl(root),root);
  assert.equal(new URL(localPostgresUrl(root.replace('127.0.0.1','localhost'))).hostname,'127.0.0.1');
  const scoped=new URL(root);
  scoped.searchParams.set('options','-c search_path=acuity_fixture');
  assert.equal(localPostgresUrl(scoped.href),scoped.href);
  for (const query of ['host=192.0.2.1','port=5433','hostaddr=192.0.2.1','sslmode=require','options=-c%20search_path%3Dfirst%2Csecond']) {
    assert.throws(()=>localPostgresUrl(root+'?'+query),/loopback/);
  }
  assert.throws(()=>localPostgresUrl(root.replace(':5432','')),/loopback/);
});

test('an accepted cancellation wins over a late completion, and expired owners cannot publish',async t=>{
  const store=new Store(':memory:');
  t.after(async ()=>(await store.db.close()));
  const now=new Date();
  const run:Run={id:randomUUID(),task:'Fixture',parentId:null,status:'running',started:now.toISOString(),
    mode:'fixture',skills:[],invoked:[],tools:[],sources:[],sections:[],usage:[],reservation:0,duration:0,error:null,
    leaseOwner:'one',leaseUntil:new Date(+now+75_000).toISOString()};
  await assert.rejects(async ()=>(await store.reserve(demoIdentity,run,0,undefined,()=>{
    throw new Error('Synthetic business-record conflict.');
  })),/business-record conflict/);
  assert.equal((await store.get(demoIdentity,run.id)),null);
  assert.equal((await store.reserve(demoIdentity,run,0)),true);
  assert.equal((await store.renew(demoIdentity,run.id,'second-worker')),false);
  assert.equal((await store.renew(demoIdentity,run.id,'one')),true);
  assert.equal((await store.requestCancellation(demoIdentity,run.id)),true);
  const lateOutput={heading:'Fixture',body:'Late output',sourceIds:[]};
  assert.equal((await store.update(demoIdentity,{...run,status:'completed',sections:[lateOutput]})),false);
  assert.equal((await store.get(demoIdentity,run.id))?.status,'cancelled');
  assert.deepEqual((await store.get(demoIdentity,run.id))?.sections,[]);
  assert.equal((await store.requestCancellation(demoIdentity,run.id)),false);

  const expired={...run,id:randomUUID(),leaseUntil:new Date(+now-1000).toISOString()};
  assert.equal((await store.reserve(demoIdentity,expired,0)),true);
  assert.equal((await store.renew(demoIdentity,expired.id,'one')),false);
  assert.equal((await store.update(demoIdentity,{...expired,status:'completed'})),false);
  (await store.recover());
  assert.equal((await store.get(demoIdentity,expired.id))?.status,'failed');
});

test('attachment selection order is idempotent and JSON arrays are rejected',async t=>{
  const owner=await app(t);
  t.after(async ()=>(await owner.store.db.close()));
  const conversation=await (await owner.post('/api/conversations',{title:'Fixture'})).json();
  const endpoint='/api/conversations/'+conversation.id+'/attachments';
  const files=await Promise.all(['One.txt','Two.md'].map(name=>owner.post(endpoint,{name,content:'Synthetic fixture'}).then(reply=>reply.json())));
  const data={task:'Draft email',selection:'content-development',conversationId:conversation.id,requestId:randomUUID()};
  const first=await owner.post('/api/runs',{...data,attachmentIds:files.map(file=>file.id)});
  assert.equal(first.status,201);
  assert.equal((await owner.post('/api/runs',{...data,attachmentIds:files.reverse().map(file=>file.id)})).status,200);
  assert.equal((await owner.post('/api/governance/framework/constructor:function:1',{})).status,400);
  assert.equal((await owner.post('/api/conversations',[])).status,400);
});

test('evaluation editor rejects competing edits based on one revision',async t=>{
  const owner=await app(t);
  t.after(async ()=>(await owner.store.db.close()));
  const spec={title:'Fixture',task:'Draft email',skill:'content-development@1.0.0',maxSteps:1};
  const created=await (await owner.post('/api/evaluations/scenarios',spec)).json();
  const path='/api/evaluations/scenarios/'+created.id;
  const replies=await Promise.all(['A fixture','B fixture'].map(title=>owner.post(path,{...spec,title,baseRevision:created.revision})));
  assert.deepEqual(replies.map(reply=>reply.status).sort(),[200,409]);
});
