import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../server/store.ts';
import {createApp} from '../server/app.ts';
import {fixture} from '../server/provider.ts';
import {loadSkills} from '../server/skills.ts';

test('correlation and security diagnostics omit headers, query values, documents and credentials',async t=>{
  const store=new Store(':memory:');
  const events:unknown[]=[];
  const app=createApp(store,loadSkills(),fixture,undefined,{},false,undefined,event=>events.push(event));
  const server=app.listen(0,'127.0.0.1');
  t.after(async()=>{server.closeAllConnections();server.close();await store.db.close();});
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const url='http://127.0.0.1:'+(server.address() as {port:number}).port;
  const response=await fetch(url+'/api/runs?private=PRIVATE_MARKER',{
    method:'POST',headers:{origin:'https://foreign.invalid',authorization:'Bearer PRIVATE_MARKER','content-type':'application/json'},
    body:JSON.stringify({task:'PRIVATE_MARKER'})});
  assert.equal(response.status,403);
  assert.match(response.headers.get('x-request-id')!,/^[a-f0-9-]{36}$/);
  assert.ok(events.some(event=>(event as {event:string}).event==='security_request_denied'));
  assert.doesNotMatch(JSON.stringify(events),/PRIVATE_MARKER|authorization|Bearer|foreign/);
});
