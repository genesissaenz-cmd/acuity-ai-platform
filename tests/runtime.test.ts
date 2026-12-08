import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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
  t.after(async () => (await store.db.close()));
  (await store.seed(demoIdentity.tenant));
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
  assert.equal((await reopened.get(demoIdentity, run.id))?.status, 'completed');
  assert.equal((await reopened.get({ ...demoIdentity, user:'different-user' }, run.id)), null);
  assert.equal((await reopened.get({ ...demoIdentity, tenant:'other-institution' }, run.id)), null);
  assert.equal((await reopened.knowledge({ ...demoIdentity, tenant:'other-institution' })).length, 0);
  (await reopened.db.close());
  const child = await api.post({ task:'Draft a second email', selection:'content-development', parentId:run.id });
  assert.equal((await child.json()).parentId, run.id);
  const other = await serve(t, store, fixture, { ...demoIdentity, tenant:'other-institution' });
  assert.equal((await other.get('/api/runs/' + run.id)).status, 404);
  assert.equal((await other.post({ task:'Follow up', selection:'auto', parentId:run.id })).status, 404);
});
test('validates requests, denies cross-origin writes and enforces roles', async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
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
    assert.equal(url, 'https://api.openai.com.acuity-mock.invalid/v1/responses');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer ' + sentinel);
    const body = JSON.parse(String(init?.body));
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    assert.equal(body.tools, undefined);
    return Response.json({ model:'gpt-5.4-mini', status:'completed', usage:{ input_tokens:100, output_tokens:200 },
      output:[{ type:'message', content:[{ type:'output_text', text:JSON.stringify({ body:'Review-ready draft.', sourceIds:['demo-policy','made-up'] }) }] }] });
  });
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  (await store.seed(demoIdentity.tenant));
  const api = await serve(t, store, provider);
  const response = await api.post({ task:'Draft an email', selection:'auto' });
  const run: Run = await response.json();
  assert.equal(run.status, 'completed');
  assert.deepEqual(run.sections[0].sourceIds, ['demo-policy']);
  assert.equal(run.usage[0].estimate, 0.000975);
  assert.equal(run.usage[0].inputRateMicrosPerMTok,750_000);
  assert.equal(run.usage[0].outputRateMicrosPerMTok,4_500_000);
  assert.match(run.usage[0].rateCardId ?? '',/^sha256:[a-f0-9]{64}$/);
  assert.doesNotMatch(await (await api.get('/api/bootstrap')).text(), new RegExp(sentinel));
});
test('records sanitized provider failures and retains a conservative budget reservation', async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  const provider: Provider = { mode:'openai', model:'test', dailyCap:0.02, reservation:0.02,
    async run() { throw new Error('sensitive provider failure'); } };
  const api = await serve(t, store, provider);
  const response = await api.post({ task:'Draft an email', selection:'auto' });
  const run: Run = await response.json();
  assert.equal(run.status, 'failed');
  assert.equal(run.reservation, 0.02);
  const ledger=await store.db.prepare('SELECT kind,amount_micros FROM usage_ledger WHERE tenant=? AND execution=?').all(demoIdentity.tenant,run.id);
  assert.deepEqual(ledger.map(item=>[item.kind,Number(item.amount_micros)]),[['reservation',20_000]]);
  assert.doesNotMatch(JSON.stringify(run), /sensitive provider failure/);
  const reconciler=await serve(t,store,fixture);
  const reconciliation={source:'synthetic-fixture',execution:run.id,eventId:'mock-invoice-row-1',model:'test',amountMicros:5000,
    input:20,output:10,cached:0,rateDate:run.started.slice(0,10),reason:'delayed_usage'};
  assert.equal((await reconciler.postTo('/api/usage/reconcile',{source:'synthetic-fixture',execution:run.id,reason:5})).status,400);
  assert.equal((await reconciler.postTo('/api/usage/reconcile',{...reconciliation,eventId:undefined})).status,400);
  const first=await (await reconciler.postTo('/api/usage/reconcile',reconciliation)).json() as {duplicate:boolean;reservationReleasedMicros:number};
  assert.equal(first.duplicate,false);
  assert.equal(first.reservationReleasedMicros,20_000);
  const duplicates=await Promise.all([1,2].map(()=>reconciler.postTo('/api/usage/reconcile',reconciliation).then(response=>response.json()))) as {duplicate:boolean}[];
  assert.ok(duplicates.every(result=>result.duplicate));
  assert.equal((await reconciler.postTo('/api/usage/reconcile',{...reconciliation,amountMicros:9000})).status,409);
  const otherExecution=randomUUID();
  await store.db.prepare('INSERT INTO executions(tenant,actor,id,started,payload) VALUES(?,?,?,?,?)')
    .run(demoIdentity.tenant,demoIdentity.user,otherExecution,run.started,JSON.stringify({id:otherExecution,status:'completed',mode:'fixture',reservation:0,usage:[]}));
  assert.equal((await reconciler.postTo('/api/usage/reconcile',{...reconciliation,execution:otherExecution})).status,409);
  const viewer=await serve(t,store,fixture,{...demoIdentity,user:'read-only',role:'viewer'});
  assert.equal((await viewer.postTo('/api/usage/reconcile',reconciliation)).status,403);
  const otherTenant=await serve(t,store,fixture,{...demoIdentity,tenant:'other-tenant'});
  assert.equal((await otherTenant.postTo('/api/usage/reconcile',reconciliation)).status,404);
  const report=await (await reconciler.get('/api/usage/report?dimension=model&since='+run.started.slice(0,10))).json();
  assert.equal(report.groups.find((item:{label:string})=>item.label==='test')?.providerReported,.005);
  assert.equal(report.groups.find((item:{label:string})=>item.label==='test')?.reserved,0);
  assert.equal((await store.db.prepare("SELECT reason FROM usage_ledger WHERE tenant=? AND execution=? AND kind='provider-reported'")
    .get(demoIdentity.tenant,run.id))?.reason,'delayed_usage');
  assert.match(JSON.stringify(await store.db.prepare('SELECT value FROM studio_audit WHERE tenant=?').all(demoIdentity.tenant)),/usage\.reconciled/);
  assert.equal((await api.post({ task:'Draft an email again', selection:'auto' })).status, 429);
});
test('concurrent executions reserve budget before any provider work completes', async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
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
  t.after(async () => (await store.db.close()));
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
  t.after(async () => (await store.db.close()));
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
  t.after(async () => (await store.db.close()));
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
  assert.equal((await store.list(demoIdentity)).length,1);
});

test('offline adapter is fail-closed and rejects missing credentials without transport use', () => {
  const env = { ACUITY_MODE:'openai',ACUITY_DAILY_USD:'1' };
  assert.throws(() => createProvider({...env,OPENAI_API_KEY:'sentinel'}),/controlled test transport/);
  assert.throws(() => createProvider({...env,OPENAI_API_KEY:'sentinel'},globalThis.fetch),/controlled test transport/);
  const transport:typeof fetch = async () => { assert.fail('Transport must not be called'); };
  assert.throws(() => createProvider(env,transport),/server API key/);
  assert.throws(() => createProvider({...env,OPENAI_API_KEY:'sentinel',ACUITY_DAILY_USD:'0'},transport),/positive daily cap/);
});

test('offline adapter sanitizes auth, rate limits, transient failures, timeouts and malformed responses', async () => {
  const env = { ACUITY_MODE:'openai',OPENAI_API_KEY:'test-sentinel',ACUITY_DAILY_USD:'1' };
  const context = { task:'Draft email',skill:skills[2],sources:[],prior:[],history:'' };
  for (const scenario of [
    { status:401,calls:1,code:'authentication' }, { status:429,calls:1,code:'rate-limit' },
    { status:503,calls:2,code:'temporary' }, { status:200,calls:1,code:'invalid-response' }, { status:0,calls:1,code:'timeout' }
  ]) {
    let attempts=0;
    const provider = createProvider(env,async () => {
      attempts++;
      if (!scenario.status) throw new DOMException('test-sentinel','TimeoutError');
      return new Response('test-sentinel',{ status:scenario.status });
    });
    await assert.rejects(provider.run(context),{ message:'Provider request failed.',retries:scenario.calls-1,code:scenario.code });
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

const complianceDraft = {
  title:'Operational checklist', version:'1.0.0', domain:'Operational', owner:'Synthetic ops', description:'Generate a bounded fixture checklist',
  roles:['admin','marketer'], toolIds:[], sourceIds:[], input:'Operational task', output:'Fixture checklist',
  approvals:'Administrator review when policy requires', evaluation:'No writes permitted',
  instructions:'An immutable synthetic instructions snapshot.', match:'operational checklist'
};

async function publish(api:Awaited<ReturnType<typeof serve>>, id:string, definition:Record<string,unknown>, active=true) {
  const path = '/api/studio/'+id+'/'+definition.version+'/';
  assert.equal((await api.postTo(path+'save',definition)).status,200);
  assert.equal((await api.postTo(path+'approve')).status,200);
  if (active) assert.equal((await api.postTo(path+'activate')).status,200);
}

test('data-driven dependency plan, approval gate and immutable execution snapshot', async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  const api = await serve(t,store);
  const marketer = await serve(t,store,fixture,{ ...demoIdentity,user:'synthetic-marketer',role:'marketer' });
  const skill = { ...complianceDraft,dependencies:['territory-intelligence@1.0.0'],approvalRequired:true };
  await publish(api,'operational-checklist',skill);
  const task = { task:'Prepare an operational checklist for Northbridge',selection:'auto' };
  assert.equal((await api.post(task)).status,403);
  assert.equal((await marketer.post({...task,approved:true})).status,403);
  const response = await api.post({...task,approved:true});
  assert.equal(response.status,201);
  const original:Run = await response.json();
  assert.deepEqual(original.invoked,['territory-intelligence@1.0.0','operational-checklist@1.0.0']);
  assert.equal(original.runApproval,demoIdentity.user);
  assert.equal(original.plan?.at(-1)?.instructions,skill.instructions);
  assert.deepEqual(original.transitions?.map(stage => stage.status),['queued','running','completed']);
  await publish(api,'operational-checklist',{ ...skill,version:'1.1.0',instructions:'Revised checklist procedure.' });
  const snapshot:Run = await (await api.get('/api/runs/'+original.id)).json();
  assert.equal(snapshot.plan?.at(-1)?.metadata.version,'1.0.0');
  assert.equal(snapshot.plan?.at(-1)?.instructions,skill.instructions);
  await publish(api,'combined-operations',{ ...complianceDraft,
    dependencies:['operational-checklist@1.1.0','content-development@1.0.0'] });
  assert.equal((await api.post({ task:'Run all steps',selection:'combined-operations',approved:true })).status,409);
  await api.postTo('/api/studio/territory-intelligence/1.0.0/deactivate');
  assert.equal((await api.post({ ...task,approved:true })).status,409);
});

test('background job deduplication and partial failure traces preserve successful steps', async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  (await store.seed(demoIdentity.tenant));
  const reached = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const provider:Provider = { ...fixture,async run(context) {
    if (context.skill.name === 'campaign-strategy') {
      reached.resolve(); await release.promise;
      throw new Error('private backend failure marker');
    }
    return fixture.run(context);
  } };
  const api = await serve(t,store,provider);
  const body = { task:'Research Northbridge territory, plan campaign, draft email',selection:'auto',background:true,
    requestId:'77e574fb-10a9-428e-873a-3481260283d8' };
  try {
    const accepted = await api.post(body);
    assert.equal(accepted.status,202);
    assert.equal((await accepted.json()).status,'queued');
    await reached.promise;
    const inProgress:Run = await (await api.post(body)).json();
    assert.equal(inProgress.status,'running');
    assert.equal(inProgress.sections.length,1);
    assert.equal((await store.list(demoIdentity)).length,1);
  } finally { release.resolve(); }
  let result:Run;
  do {
    await new Promise(resolve => setTimeout(resolve,5));
    result = await (await api.get('/api/runs/'+body.requestId)).json();
  } while (result.status === 'running');
  assert.equal(result.status,'failed');
  assert.equal(result.sections.length,1);
  assert.deepEqual(result.trace?.map(step => step.status),['completed','failed']);
  assert.equal(result.invoked.length,2);
  assert.doesNotMatch(JSON.stringify(result),/private backend failure/);
});

test('evaluation suites persist version-pinned outcomes, failures and tenant/role boundaries', async t => {
  const dbPath = pathForTest(t);
  const store = new Store(dbPath);
  t.after(async () => (await store.db.close()));
  (await store.seed(demoIdentity.tenant));
  (await store.seed('synthetic-second-institution'));
  const api = await serve(t,store);
  const role = await serve(t,store,fixture,{ ...demoIdentity,user:'non-admin',role:'marketer' });
  const other = await serve(t,store,fixture,{ ...demoIdentity,tenant:'synthetic-second-institution',user:'second-admin' });
  await publish(api,'operational-checklist',complianceDraft);
  await publish(api,'operational-checklist',{ ...complianceDraft,version:'1.1.0',output:'Revision output' },false);
  const definition = { title:'Checklist shape',skill:'operational-checklist@1.0.0',task:'Prepare an operational checklist',
    expectedText:'Fixture checklist',expectedTools:[],expectedSources:[],maxSteps:1 };
  const pass = await (await api.postTo('/api/evaluations/scenarios',definition)).json();
  const fail = await (await api.postTo('/api/evaluations/scenarios',{...definition,title:'Missing source',expectedSources:['no-such-source']})).json();
  assert.equal((await role.get('/api/evaluations')).status,403);
  assert.equal((await role.postTo('/api/evaluations/run',{ ids:[pass.id] })).status,403);
  assert.equal((await other.postTo('/api/evaluations/run',{ ids:[pass.id] })).status,404);
  assert.equal((await other.postTo('/api/evaluations/scenarios/'+pass.id,definition)).status,400);
  assert.deepEqual((await (await other.get('/api/evaluations')).json()).results,[]);
  const suite = await (await api.postTo('/api/evaluations/run',{ids:[pass.id,fail.id]})).json();
  assert.deepEqual(suite.results.map((item:{status:string}) => item.status),['pass','fail']);
  assert.equal(suite.results[1].checks.find((check:{name:string}) => check.name === 'Source attribution').passed,false);
  const comparison = await (await api.postTo('/api/evaluations/run',{ ids:[pass.id],version:'operational-checklist@1.1.0' })).json();
  assert.equal(comparison.results[0].skill,'operational-checklist@1.1.0');
  assert.equal(comparison.results[0].status,'fail');
  assert.notEqual(comparison.results[0].versionDigest,suite.results[0].versionDigest);
  assert.equal((await api.postTo('/api/evaluations/scenarios/'+pass.id,{ ...definition,title:'Updated expectation' })).status,200);
  const secondStore = new Store(dbPath);
  t.after(async () => (await secondStore.db.close()));
  const restarted = await serve(t,secondStore);
  const saved = await (await restarted.get('/api/evaluations')).json();
  assert.equal(saved.results.length,3);
  assert.equal(saved.scenarios.find((item:{id:string}) => item.id === pass.id).revision,2);
  assert.equal(saved.results[0].scenario.title,'Checklist shape');
});

test('context is bounded and isolated between conversations and institutions', async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  const otherIdentity = { ...demoIdentity,tenant:'synthetic-school-b',user:'synthetic-user-b' };
  const initial = await serve(t,store);
  const other = await serve(t,store,fixture,otherIdentity);
  const left = await (await initial.postTo('/api/conversations',{title:'Left'})).json();
  const right = await (await initial.postTo('/api/conversations',{title:'Right'})).json();
  const secretRef = await (await other.postTo('/api/references',{title:'Northbridge restricted toy reference',
    provenance:'Synthetic tenant B',body:'OTHER_TENANT_MARKER',domain:'Marketing'})).json();
  assert.equal((await other.postTo('/api/references/'+secretRef.id+'/1/approve')).status,200);
  assert.equal((await initial.postTo('/api/references/'+secretRef.id+'/1/approve')).status,404);
  assert.equal((await initial.post({task:'Draft email',selection:'auto',conversationId:right.id})).status,201);
  for (let index=0;index<5;index++) {
    const turn = await initial.post({task:'Draft email '+index+' '+ 'context '.repeat(160),selection:'content-development',conversationId:left.id});
    assert.equal(turn.status,201);
  }
  const scopes:{ history:string; sources:string[]}[] = [];
  const observing:Provider = { ...fixture,async run(context) {
    scopes.push({ history:context.history,sources:context.sources.map(source => source.id) });
    return fixture.run(context);
  } };
  const api = await serve(t,store,observing);
  const run:Run = await (await api.post({task:'Research Northbridge territory',selection:'auto',conversationId:left.id})).json();
  assert.equal(run.contextTurns?.length,4);
  assert.ok(scopes[0].history.length <= 2400);
  assert.doesNotMatch(scopes[0].history,/Draft email 0/);
  assert.ok(!scopes[0].sources.includes(secretRef.id));
  assert.equal((await other.get('/api/runs/'+run.id)).status,404);
  assert.equal((await other.get('/api/conversations/'+left.id)).status,404);
  assert.equal((await api.post({task:'Draft email',selection:'auto',conversationId:right.id,parentId:run.id})).status,404);
});

test('timeout and startup recovery retain bounded terminal states',async t => {
  const { Catalog } = await import('../server/catalog.ts');
  const { execute } = await import('../server/runtime.ts');
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  const catalog = new Catalog(store.db,skills);
  const provider:Provider = { ...fixture,async run() { return new Promise(() => {}); } };
  const queued:Run = { id:'timeout',task:'Draft email',parentId:null,status:'queued',skills:['content-development'],invoked:[],tools:[],sources:[],
    sections:[],usage:[],started:new Date().toISOString(),duration:0,error:null,mode:'fixture',reservation:0,plan:[skills[2]],trace:[] };
  assert.equal((await store.reserve(demoIdentity,queued,0)),true);
  await execute(queued,null,demoIdentity,catalog,store,provider,new AbortController().signal,12);
  assert.equal((await store.get(demoIdentity,queued.id))?.status,'failed');
  assert.match((await store.get(demoIdentity,queued.id))?.error ?? '',/time limit/);
  const orphan:Run = { ...queued,id:'orphaned',status:'queued',reservation:0.03,error:null };
  assert.equal((await store.reserve(demoIdentity,orphan,0)),true);
  (await store.recover(true));
  assert.equal((await store.get(demoIdentity,orphan.id))?.reservation,0);
  assert.equal((await store.update(demoIdentity,{...orphan,status:'completed'})),false);
  assert.match((await store.get(demoIdentity,orphan.id))?.error ?? '',/interrupted/);
});

test('failures at the first and last workflow steps retain exactly the completed prefix',async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  for (const failAt of [1,3]) {
    let calls = 0;
    const provider:Provider = { ...fixture,async run(context) {
      if (++calls === failAt) return { section:null,usage:null };
      return fixture.run(context);
    } };
    const api = await serve(t,store,provider);
    const result:Run = await (await api.post({task:'Research territory, plan campaign and draft email',selection:'auto'})).json();
    assert.equal(result.status,'failed');
    assert.equal(result.sections.length,failAt-1);
    assert.equal(calls,failAt);
    assert.equal(result.trace?.at(-1)?.failureCode,'invalid-result');
  }
});

test('SQLite migration adopts legacy records and is recorded once across reopen', async t => {
  const { DatabaseSync } = await import('node:sqlite');
  const path = pathForTest(t);
  const legacy = new DatabaseSync(path);
  legacy.exec(`CREATE TABLE conversations (
    tenant TEXT NOT NULL, actor TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (tenant, actor, id)
  )`);
  legacy.prepare('INSERT INTO conversations VALUES (?, ?, ?, ?)').run(demoIdentity.tenant,demoIdentity.user,'legacy',
    JSON.stringify({ id:'legacy',title:'Previous local conversation' }));
  legacy.close();
  const store = new Store(path);
  const api = await serve(t,store);
  t.after(async () => (await store.db.close()));
  const result = await (await api.get('/api/conversations/legacy')).json();
  assert.equal(result.conversation.title,'Previous local conversation');
  const reopened = new Store(path);
  try {
    assert.equal((await reopened.db.prepare('SELECT count(*) AS total FROM acuity_schema_migrations').get())?.total,6);
    assert.equal((await reopened.db.prepare('SELECT count(*) AS total FROM conversations').get())?.total,1);
  } finally { (await reopened.db.close()); }
});

test('environment configuration remains fail-closed and custom endpoints use only the mock transport', async () => {
  const { fixtureConfig,postgresUsagePseudonymSecret } = await import('../server/config.ts');
  assert.equal(fixtureConfig({ PORT:'5032',ACUITY_HOST:'localhost' }).port,5032);
  assert.throws(() => fixtureConfig({ PORT:'65536' }),/TCP port/);
  assert.throws(() => fixtureConfig({ ACUITY_HOST:'0.0.0.0' }),/loopback/);
  assert.throws(() => fixtureConfig({ NODE_ENV:'production' }),/authentication integration/);
  assert.throws(()=>postgresUsagePseudonymSecret(undefined),/32 bytes/);
  assert.equal(postgresUsagePseudonymSecret('synthetic-secret-material-32-bytes'),'synthetic-secret-material-32-bytes');
  const env = { ACUITY_MODE:'openai', OPENAI_API_KEY:'test-sentinel', ACUITY_DAILY_USD:'1',
    ACUITY_PROVIDER_ENDPOINT:'https://gateway.example.invalid/responses' };
  const mock = createProvider(env,async url => {
    assert.equal(url,env.ACUITY_PROVIDER_ENDPOINT);
    return Response.json({ status:'completed', output:[] });
  });
  assert.equal((await mock.run({ task:'Fixture',skill:skills[0],sources:[],prior:[],history:'' })).section,null);
  assert.throws(() => createProvider({ ...env,ACUITY_PROVIDER_ENDPOINT:'http://gateway.example.invalid' },async () =>
    assert.fail('Invalid configuration must not call transport')),/HTTPS provider endpoint/);
});

test('admitted runs pin prior turns and reference revisions before dispatch', async t => {
  const { Catalog } = await import('../server/catalog.ts');
  const { Jobs } = await import('../server/jobs.ts');
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  const catalog = new Catalog(store.db,skills);
  const conversation = (await catalog.saveConversation(demoIdentity,null,'Planning'));
  const baseJobs = new Jobs(store,catalog,demoIdentity,fixture);
  const prior = await (await baseJobs.schedule({task:'First topic',plan:[skills[1]],conversationId:conversation.id})).done;
  const reference = (await catalog.saveReference(demoIdentity,null,{title:'Northbridge guide',domain:'Marketing',provenance:'Synthetic',body:'INITIAL_MARKER'}));
  (await catalog.approveReference(demoIdentity,reference.id,1));
  let seen:Parameters<Provider['run']>[0]|undefined;
  const provider:Provider = {...fixture,async run(context) { seen=context; return fixture.run(context); }};
  const jobs = new Jobs(store,catalog,demoIdentity,provider);
  const chosen = {...skills[1],sourceIds:[reference.id]};
  const admitted = (await jobs.schedule({task:'Review Northbridge guide',plan:[chosen],conversationId:conversation.id}));
  const next = (await catalog.saveReference(demoIdentity,reference.id,{title:'Northbridge guide',domain:'Marketing',provenance:'Synthetic',body:'LATER_MARKER'}));
  (await catalog.approveReference(demoIdentity,reference.id,next.version));
  const alternate:Run = {...prior,id:'later-completion',status:'queued',task:'UNRELATED_LATER_COMPLETION',started:new Date().toISOString()};
  assert.equal((await store.reserve(demoIdentity,alternate,0)),true);
  assert.equal((await store.update(demoIdentity,{...alternate,status:'completed'})),true);
  const result = await admitted.done;
  assert.deepEqual(result.contextTurns,[prior.id]);
  assert.match(seen?.history ?? '',/First topic/);
  assert.doesNotMatch(seen?.history ?? '',/UNRELATED_LATER_COMPLETION/);
  assert.equal(seen?.sources[0]?.body,'INITIAL_MARKER');
  assert.equal(result.sources[0]?.origin,'knowledge.lookup');
});

test('evaluation history pages keep a stable cursor and isolate tenants and roles', async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  const api = await serve(t,store);
  const other = await serve(t,store,fixture,{...demoIdentity,tenant:'second-institution'});
  const member = await serve(t,store,fixture,{...demoIdentity,user:'member',role:'marketer'});
  const insert = store.db.prepare('INSERT INTO evaluation_results VALUES (?, ?, ?, ?)');
  for (let n=1;n<=104;n++) await insert.run(demoIdentity.tenant,String(n),'example',JSON.stringify({id:String(n)}));
  await insert.run('second-institution','secret','example',JSON.stringify({id:'secret'}));
  const first = await (await api.get('/api/evaluations?scenario=example')).json();
  assert.equal(first.results.length,100);
  await insert.run(demoIdentity.tenant,'new','example',JSON.stringify({id:'new'}));
  const query = '/api/evaluations?scenario=example&before='+first.nextCursor;
  const second = await (await api.get(query)).json();
  assert.deepEqual(second.results.map((entry:{id:string})=>entry.id),['4','3','2','1']);
  assert.equal(second.nextCursor,null);
  assert.deepEqual((await (await other.get(query)).json()).results,[]);
  assert.equal((await member.get(query)).status,403);
  assert.equal((await api.get('/api/evaluations?before=invalid')).status,400);
});

test('usage in execution history stays inside the tenant and actor boundary', async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  const issuer = { ...demoIdentity,user:'metered-operator' };
  const provider:Provider = { ...fixture,mode:'openai',reservation:0.01,dailyCap:1,async run(context) {
    const result = await fixture.run(context);
    return { ...result,usage:{model:'mock-private-model',input:20,output:12,estimate:0.001,rateDate:'2026-12-04',
      rateCardId:'sha256:mock-card-v1',inputRateMicrosPerMTok:750_000,outputRateMicrosPerMTok:4_500_000} };
  }};
  const owner = await serve(t,store,provider,issuer);
  const peer = await serve(t,store,fixture,{...issuer,user:'peer-admin'});
  const foreign = await serve(t,store,fixture,{...issuer,tenant:'separate-institution'});
  const response = await owner.post({task:'Draft an email',selection:'content-development'});
  assert.equal(response.status,201);
  const record:Run = await response.json();
  assert.equal(record.usage[0]?.model,'mock-private-model');
  const ledger=await store.db.prepare('SELECT tenant,kind,event_key,amount_micros,rate_card_id,subject_hash FROM usage_ledger WHERE tenant=? AND execution=? ORDER BY event_key')
    .all(issuer.tenant,record.id);
  assert.equal(ledger.filter(row=>row.kind==='reservation').length,1);
  assert.equal(ledger.filter(row=>row.kind==='usage').length,1);
  assert.equal(ledger.filter(row=>row.kind==='release').length,1);
  assert.equal(Number(ledger.find(row=>row.kind==='usage')?.amount_micros),1000);
  assert.equal(ledger.reduce((sum,row)=>sum+Number(row.amount_micros),0),1000);
  assert.equal(ledger.find(row=>row.kind==='usage')?.rate_card_id,'sha256:mock-card-v1');
  const card=await store.db.prepare('SELECT model,input_rate_micros_per_mtok,output_rate_micros_per_mtok FROM usage_rate_cards WHERE id=?')
    .get('sha256:mock-card-v1');
  assert.equal(card?.model,'mock-private-model');
  assert.equal(Number(card?.input_rate_micros_per_mtok),750_000);
  assert.equal(Number(card?.output_rate_micros_per_mtok),4_500_000);
  await assert.rejects(store.db.prepare('UPDATE usage_rate_cards SET output_rate_micros_per_mtok=0 WHERE id=?').run('sha256:mock-card-v1'),/immutable/);
  assert.notEqual(ledger[0]?.subject_hash,issuer.user);
  assert.equal(String(ledger[0]?.subject_hash).length,64);
  await assert.rejects(store.db.prepare('UPDATE usage_ledger SET amount_micros=0 WHERE tenant=? AND execution=?').run(issuer.tenant,record.id),/append-only/);
  await assert.rejects(store.db.prepare('DELETE FROM usage_ledger WHERE tenant=? AND execution=?').run(issuer.tenant,record.id),/append-only/);
  await assert.rejects(store.db.prepare(`INSERT OR REPLACE INTO usage_ledger
    (tenant,subject_hash,execution,event_key,kind,amount_micros,currency,model,rate_card_id,input_tokens,output_tokens,cached_tokens,rate_date,occurred_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(ledger[0]?.tenant,'a'.repeat(64),record.id,String(ledger[0]?.event_key),'usage',0,'USD','fixture','fixture',0,0,0,'2026-12-04',new Date().toISOString()),/append-only/);
  const report=await (await owner.get('/api/usage/report?dimension=model&since=2026-12-04')).json();
  assert.equal(report.groups.find((item:{label:string})=>item.label==='mock-private-model')?.estimated,0.001);
  assert.equal(report.groups.find((item:{label:string})=>item.label==='mock-private-model')?.reserved,0);
  assert.match(report.accounting,/neither is an invoice or charge/);
  for (const reader of [peer,foreign]) {
    assert.equal((await reader.get('/api/runs/'+record.id)).status,404);
    assert.doesNotMatch(await (await reader.get('/api/bootstrap')).text(),/mock-private-model/);
  }
});
