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
  return {
    get: (url: string) => fetch(base + url),
    post: (body: Record<string, unknown>, origin = base) => fetch(base + '/api/runs', {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    })
  };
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
      output:[{ content:[{ type:'output_text', text:JSON.stringify({ body:'Review-ready draft.', sourceIds:['demo-policy','made-up'] }) }] }] });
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
