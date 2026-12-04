import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { AddressInfo } from 'node:net';
import { createApp, demoIdentity } from '../server/app.ts';
import { createProvider, fixture, type Provider } from '../server/provider.ts';
import { loadSkills, discover } from '../server/skills.ts';
import { Store, type Run } from '../server/store.ts';

const skills = loadSkills();
function pathForTest(t: { after(fn: () => void): void }) {
  const dir = mkdtempSync(join(tmpdir(), 'acuity-runtime-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'test.sqlite');
}
async function serve(t: { after(fn: () => void): void }, store: Store, provider: Provider = fixture, identity = demoIdentity) {
  const server = createApp(store, skills, provider, identity).listen(0, '127.0.0.1');
  t.after(() => { server.closeAllConnections(); server.close(); });
  await new Promise<void>(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const postTo = (url:string, body:Record<string,unknown> = {}, origin = base) => fetch(base + url, {
    method:'POST', headers:{ Origin:origin, 'Content-Type':'application/json' }, body:JSON.stringify(body)
  });
  return { get:(url:string) => fetch(base + url), post:(body:Record<string,unknown>, origin = base) => postTo('/api/runs',body,origin), postTo };
}
test('loads three versioned packages and discovers skills in workflow order', () => {
  assert.deepEqual(discover(skills, 'Research Northbridge territory and plan a campaign with email copy').map(skill => skill.name),
    ['territory-intelligence','campaign-strategy','content-development']);
  assert.equal(discover(skills,'Increase attendance')[0].name, 'campaign-strategy');
});
test('executes a combined task, attributes synthetic evidence, and persists scoped history and follow-ups', async t => {
  const path = pathForTest(t);
  const store = new Store(path);
  t.after(() => store.db.close());
  store.seed(demoIdentity.tenant);
  const api = await serve(t, store);
  const response = await api.post({ task:'Research Northbridge territory and plan a campaign with email copy', selection:'auto' });
  assert.equal(response.status, 201);
  const run: Run = await response.json();
  assert.equal(run.status, 'completed');
  assert.equal(run.sections.length, 3);
  assert.deepEqual(run.sections[0].sourceIds, ['demo-territory']);
  assert.deepEqual(run.tools, ['knowledge.lookup']);
  assert.deepEqual(run.usage, []);
  assert.equal(run.reservation, 0);
  const reopened = new Store(path);
  assert.equal(reopened.get(demoIdentity, run.id)?.status, 'completed');
  assert.equal(reopened.get({ ...demoIdentity, user:'different-user' }, run.id), null);
  assert.equal(reopened.get({ ...demoIdentity, tenant:'other-institution' }, run.id), null);
  assert.equal(reopened.knowledge({ ...demoIdentity, tenant:'other-institution' }).length, 0);
  reopened.db.close();
  const child = await api.post({ task:'Draft a second email', selection:'content-development', parentId:run.id });
  assert.equal((await child.json()).parentId, run.id);
  const other = await serve(t, store, fixture, { ...demoIdentity, tenant:'other-institution' });
  assert.equal((await other.get('/api/runs/' + run.id)).status, 404);
  assert.equal((await other.post({ task:'Follow up', selection:'auto', parentId:run.id })).status, 404);
});
test('validates requests, denies cross-origin writes and enforces roles', async t => {
  const store = new Store(':memory:');
  t.after(() => store.db.close());
  const api = await serve(t, store);
  assert.equal((await api.post({ task:' ', selection:'auto' })).status, 400);
  assert.equal((await api.post({ task:'hello', selection:'arbitrary-script' })).status, 400);
  assert.equal((await api.post({ task:'a'.repeat(15_000), selection:'auto' })).status, 413);
  assert.equal((await api.post({ task:'hello', selection:'auto' }, 'https://outside.invalid')).status, 403);
  const viewer = await serve(t, store, fixture, { ...demoIdentity, role:'viewer' });
  assert.equal((await viewer.post({ task:'hello', selection:'auto' })).status, 403);
});
test('OpenAI adapter isolates the server key, records returned usage, and filters invented source IDs', async t => {
  const sentinel = 'test-key-must-never-reach-browser';
  const provider = createProvider({ ACUITY_MODE:'openai', OPENAI_API_KEY:sentinel, ACUITY_DAILY_USD:'1' }, async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer ' + sentinel);
    const body = JSON.parse(String(init?.body));
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    assert.equal(body.tools, undefined);
    return Response.json({ model:'gpt-5.4-mini', status:'completed', usage:{ input_tokens:100, output_tokens:200 },
      output:[{ type:'message', content:[{ type:'output_text', text:JSON.stringify({ body:'Review-ready draft.', sourceIds:['demo-policy','made-up'] }) }] }] });
  });
  const store = new Store(':memory:');
  t.after(() => store.db.close());
  store.seed(demoIdentity.tenant);
  const api = await serve(t, store, provider);
  const response = await api.post({ task:'Draft an email', selection:'auto' });
  const run: Run = await response.json();
  assert.equal(run.status, 'completed');
  assert.deepEqual(run.sections[0].sourceIds, ['demo-policy']);
  assert.equal(run.usage[0].estimate, 0.000975);
  assert.doesNotMatch(await (await api.get('/api/bootstrap')).text(), new RegExp(sentinel));
});
test('records sanitized provider failures and retains a conservative budget reservation', async t => {
  const store = new Store(':memory:');
  t.after(() => store.db.close());
  const provider: Provider = { mode:'openai', model:'test', dailyCap:0.02, reservation:0.02,
    async run() { throw new Error('sensitive provider failure'); } };
  const api = await serve(t, store, provider);
  const response = await api.post({ task:'Draft an email', selection:'auto' });
  const run: Run = await response.json();
  assert.equal(run.status, 'failed');
  assert.equal(run.reservation, 0.02);
  assert.doesNotMatch(JSON.stringify(run), /sensitive provider failure/);
  assert.equal((await api.post({ task:'Draft an email again', selection:'auto' })).status, 429);
});
test('concurrent executions reserve budget before any provider work completes', async t => {
  const store = new Store(':memory:');
  t.after(() => store.db.close());
  const releases = Promise.withResolvers<void>();
  const entered = Promise.withResolvers<void>();
  const provider: Provider = { mode:'openai', model:'test', dailyCap:0.02, reservation:0.02,
    async run(context) { entered.resolve(); await releases.promise; return fixture.run(context); } };
  const api = await serve(t, store, provider);
  const first = api.post({ task:'Draft an email', selection:'auto' });
  await entered.promise;
  try { assert.equal((await api.post({ task:'Draft a second email', selection:'auto' })).status, 429); }
  finally { releases.resolve(); }
  assert.equal((await first).status, 201);
});

test('admin-only draft lifecycle, version rollback, approved references and tool traces', async t => {
  const store = new Store(':memory:');
  t.after(() => store.db.close());
  const api = await serve(t,store);
  const call = (path:string, body:Record<string,unknown> = {}) => api.postTo(path,body);
  const asset = await (await call('/api/references',{ title:'Outreach rules', provenance:'Synthetic test', domain:'Parent',
    body:'Northbridge parent outreach draft reference.' })).json();
  const draft = {
    title:'Parent outreach', version:'1.0.0', domain:'Parent', owner:'Sandbox', description:'Creates a parent brief',
    roles:['admin','marketer'], toolIds:['knowledge.lookup','synthetic.lookup'], sourceIds:[asset.id],
    input:'Local territory', output:'Parent outreach outline', approvals:'Review required', evaluation:'Check references',
    instructions:'Create a brief using approved data.', match:'parent outreach'
  };
  const base = '/api/studio/parent-outreach/';
  assert.equal((await call('/api/studio/validate',draft)).status,400);
  assert.equal((await call('/api/references/'+asset.id+'/1/approve')).status,200);
  assert.equal((await call('/api/studio/validate',draft)).status,200);
  assert.equal((await call(base+'1.0.0/save',draft)).status,200);
  assert.equal((await call(base+'1.0.0/activate')).status,409);
  assert.equal((await api.post({ task:'Parent outreach for Northbridge',selection:'parent-outreach' })).status,400);
  const testResult = await (await call(base+'1.0.0/test',{ task:'Parent outreach for Northbridge' })).json();
  assert.equal(testResult.mode,'fixture');
  assert.deepEqual(testResult.tools,['knowledge.lookup','synthetic.lookup']);
  const marketer = await serve(t,store,fixture,{ ...demoIdentity,user:'marketer-test',role:'marketer' });
  const other = await serve(t,store,fixture,{ ...demoIdentity,tenant:'other-institution' });
  assert.equal((await marketer.postTo(base+'1.0.0/approve')).status,403);
  assert.equal((await marketer.get('/api/studio')).status,403);
  assert.equal((await other.postTo(base+'1.0.0/approve')).status,404);
  assert.equal((await other.postTo('/api/studio/validate',draft)).status,400);
  await call(base+'1.0.0/approve');
  await call(base+'1.0.0/activate');
  assert.equal((await call(base+'1.0.0/save',draft)).status,409);
  const run:Run = await (await marketer.post({ task:'Parent outreach for Northbridge',selection:'parent-outreach@1.0.0' })).json();
  assert.equal(run.status,'completed');
  assert.deepEqual(run.trace?.[0].tools,['knowledge.lookup','synthetic.lookup']);
  assert.deepEqual(run.sections[0].sourceIds,[asset.id,'synthetic-northbridge']);
  assert.equal((await other.get('/api/runs/'+run.id)).status,404);
  const exported = await (await api.get(base+'1.0.0/export')).json();
  assert.match(exported.markdown,/name: parent-outreach/);
  assert.equal((await call(base+'1.0.1/save',{...draft,version:'1.0.1',roles:['admin'],output:'Updated brief'})).status,200);
  await call(base+'1.0.1/approve'); await call(base+'1.0.1/activate');
  assert.equal((await marketer.post({task:'Parent outreach',selection:'parent-outreach@1.0.1'})).status,400);
  await call(base+'1.0.0/activate');
  assert.equal((await marketer.post({task:'Parent outreach',selection:'parent-outreach@1.0.0'})).status,201);
  await call(base+'1.0.0/deactivate');
  assert.equal((await marketer.post({task:'Parent outreach',selection:'parent-outreach@1.0.0'})).status,400);
});

test('persistent conversation context, duplicate requests and access boundaries', async t => {
  const store = new Store(pathForTest(t));
  t.after(() => store.db.close());
  const api = await serve(t,store);
  const convo = await (await api.postTo('/api/conversations',{ title:'First planning session' })).json();
  await api.postTo('/api/conversations/'+convo.id+'/rename',{ title:'Updated plan' });
  const requestId = 'd4b63a9a-4e2a-434b-9292-a76066f53f10';
  const turn = { task:'Research Northbridge territory',selection:'auto',conversationId:convo.id,requestId };
  const first = await api.post(turn);
  assert.equal(first.status,201);
  assert.equal((await api.post(turn)).status,200);
  assert.equal((await api.post({ ...turn,task:'Different task' })).status,409);
  const follow = await (await api.post({ task:'Draft an email',selection:'auto',conversationId:convo.id })).json();
  assert.match(follow.sections[0].body,/Prior conversation context\nResearch Northbridge territory/);
  const reopened = await serve(t,store);
  const state = await (await reopened.get('/api/conversations/'+convo.id)).json();
  assert.equal(state.conversation.title,'Updated plan');
  assert.equal(state.runs.length,2);
  const someone = await serve(t,store,fixture,{ ...demoIdentity,user:'another-operator' });
  assert.equal((await someone.get('/api/conversations/'+convo.id)).status,404);
  assert.equal((await someone.post({ task:'Continue',selection:'auto',conversationId:convo.id })).status,404);
});

test('interrupted executions can be cancelled and repeated request IDs do not execute again', async t => {
  const store = new Store(':memory:');
  t.after(() => store.db.close());
  const entered = Promise.withResolvers<void>();
  const provider:Provider = { ...fixture,async run({ signal }) {
    entered.resolve();
    return await new Promise((_resolve,reject) => signal?.addEventListener('abort',() => reject(signal.reason),{ once:true }));
  }};
  const api = await serve(t,store,provider);
  const requestId = '5e2be201-7452-4c60-a30c-2b1f6516e6c6';
  const body = { task:'Draft email',selection:'auto',requestId };
  const pending = api.post(body);
  await entered.promise;
  try {
    const duplicate = await api.post(body);
    assert.equal((await duplicate.json()).status,'running');
  } finally { await api.postTo('/api/runs/'+requestId+'/cancel'); }
  const run = await (await pending).json();
  assert.equal(run.status,'cancelled');
  assert.equal(run.trace[0].status,'cancelled');
  assert.equal(store.list(demoIdentity).length,1);
});

test('offline adapter is fail-closed and rejects missing credentials without transport use', () => {
  const env = { ACUITY_MODE:'openai',ACUITY_DAILY_USD:'1' };
  assert.throws(() => createProvider({...env,OPENAI_API_KEY:'sentinel'}),/controlled test transport/);
  const transport:typeof fetch = async () => { assert.fail('Transport must not be called'); };
  assert.throws(() => createProvider(env,transport),/server API key/);
  assert.throws(() => createProvider({...env,OPENAI_API_KEY:'sentinel',ACUITY_DAILY_USD:'0'},transport),/positive daily cap/);
});

test('offline adapter sanitizes auth, rate limits, transient failures, timeouts and malformed responses', async () => {
  const env = { ACUITY_MODE:'openai',OPENAI_API_KEY:'test-sentinel',ACUITY_DAILY_USD:'1' };
  const context = { task:'Draft email',skill:skills[2],sources:[],prior:[],history:'' };
  for (const scenario of [
    { status:401,calls:1 }, { status:429,calls:1 }, { status:503,calls:2 }, { status:200,calls:1 },
    { status:0,calls:1 }
  ]) {
    let attempts=0;
    const provider = createProvider(env,async () => {
      attempts++;
      if (!scenario.status) throw new DOMException('test-sentinel','TimeoutError');
      return new Response('test-sentinel',{ status:scenario.status });
    });
    await assert.rejects(provider.run(context),{ message:'Provider request failed.',retries:scenario.calls-1 });
    assert.equal(attempts,scenario.calls);
  }
  let attempts=0;
  const recovered = createProvider(env,async () => {
    if (++attempts === 1) return new Response('',{status:503});
    return Response.json({status:'completed',usage:{input_tokens:25,output_tokens:16,input_tokens_details:{cached_tokens:10}},
      output:[{type:'message',content:[{type:'output_text',text:'{"body":"Fixture","sourceIds":[]}'}]}]});
  });
  const result = await recovered.run(context);
  assert.equal(result.retries,1);
  assert.equal(result.usage?.cached,10);
  assert.equal(result.section?.body,'Fixture');
  const invalid = createProvider(env,async () => Response.json({status:'completed',usage:{input_tokens:-1,output_tokens:16},
    output:[{type:'function_call',name:'unexpected'},{type:'message',content:[{type:'output_text',text:'{"body":"Fixture","sourceIds":[]}'}]}]}));
  assert.deepEqual(await invalid.run(context),{ section:null,usage:null,retries:0 });
});
