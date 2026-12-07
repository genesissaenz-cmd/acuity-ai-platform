import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { ZipFile } from 'yazl';
import { createApp } from '../server/app.ts';
import { fixture } from '../server/provider.ts';
import { loadSkills } from '../server/skills.ts';
import { Store } from '../server/store.ts';
import { readSkillArchive, writeSkillArchive } from '../server/skill-archive.ts';

async function app(t:TestContext,user='local-operator',store=new Store(':memory:')) {
  store.seed('demo-institution');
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
  t.after(()=>owner.store.db.close());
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
  t.after(()=>owner.store.db.close());
  const zip=await owner.get('/api/studio/content-development/1.0.0/export.zip');
  assert.equal(zip.status,200);
  assert.match(zip.headers.get('content-disposition') ?? '',/content-development\.zip/);
  const markdown=await readSkillArchive(Buffer.from(await zip.arrayBuffer()).toString('base64'));
  assert.match(markdown,/name: content-development/);
  const newArchive=await writeSkillArchive(markdown.replace('name: content-development','name: offline-zip-fixture'));
  assert.equal((await owner.post('/api/studio/import',{archive:newArchive.toString('base64')})).status,201);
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
  t.after(()=>owner.store.db.close());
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
  const server=createApp(store,loadSkills(),fixture,undefined,{NODE_ENV:'production'},true,{
    authenticate(req) {
      return req.get('authorization')==='Bearer release-fixture' ? {tenant:'demo-institution',user:'local-operator',fixtureOperator:true}:null;
    }
  }).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();store.db.close();});
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  assert.equal((await fetch(base+'/api/bootstrap',{headers:{'x-user':'local-operator','x-role':'admin'}})).status,401);
  const headers={authorization:'Bearer release-fixture'};
  assert.equal((await fetch(base+'/api/governance',{headers})).status,200);
  assert.equal((await fetch(base+'/api/governance?tenant=demo-satellite',{headers})).status,403);
});
