import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Catalog } from '../server/catalog.ts';
import { Governance } from '../server/governance.ts';
import { Jobs } from '../server/jobs.ts';
import { fixture, type Provider } from '../server/provider.ts';
import { loadSkills } from '../server/skills.ts';
import { Store, type Identity } from '../server/store.ts';
import { MarketingWorkflows } from '../server/workflow.ts';

test('synthetic affiliate campaign runs the shared skills, requires human review and attributes matched events',async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  const account:Identity = { tenant:'synthetic',user:'affiliate-a',role:'marketer' };
  const catalog = new Catalog(store.db,loadSkills());
  const make = (overrides:Partial<Identity> = {}, provider:Provider = fixture) =>
    new MarketingWorkflows(new Jobs(store,catalog,{ ...account,...overrides },provider));
  const affiliate=make(), peer=make({user:'affiliate-b'}), reviewer=make({user:'reviewer',role:'admin'});
  const outsider=make({tenant:'unrelated',role:'admin'});
  const { id } = (await affiliate.create({ title:'Northbridge fall campaign',territory:'Northbridge' }));
  assert.equal((await peer.list()).length,0);
  assert.equal((await outsider.list()).length,0);
  await assert.rejects(async () => (await outsider.act(id,'referral',{})),{status:404});
  await assert.rejects(async () => (await peer.act(id,'referral',{})),{status:404});
  await assert.rejects(async () => (await make({role:'viewer'}).list()),{status:403});
  await assert.rejects(async () => (await make({}, { ...fixture,mode:'openai' }).list()),{status:403});
  await assert.rejects(async () => (await affiliate.act(id,'referral',{})),{status:409});
  await assert.rejects(reviewer.draft(id,{}),{status:403});
  const draft = await affiliate.draft(id,{});
  assert.equal(draft.stage,'needs review');
  assert.equal(draft.execution?.status,'completed');
  assert.deepEqual(draft.execution?.skills,[
    'territory-intelligence@1.0.0','campaign-strategy@1.0.0','content-development@1.0.0']);
  assert.equal(draft.execution?.usage.length,0);
  assert.equal((await store.list(account)).length,1);
  assert.equal((await affiliate.draft(id,{})).execution?.id,draft.execution?.id);
  await assert.rejects(async () => (await affiliate.act(id,'review',{decision:'approve'})),{status:403});
  assert.equal((await reviewer.act(id,'review',{decision:'revise'})).stage,'revise');
  const revised = await affiliate.draft(id,{});
  assert.notEqual(revised.execution?.id,draft.execution?.id);
  assert.equal((await reviewer.act(id,'review',{decision:'approve'})).review?.by,'reviewer');
  const referral = (await affiliate.act(id,'referral',{})).referralId;
  assert.match(referral ?? '',/^DEMO-/);
  await assert.rejects(async () => (await affiliate.act(id,'enrollment',{})),{status:409});
  (await affiliate.act(id,'inquiry',{}));
  const result = (await affiliate.act(id,'enrollment',{}));
  assert.equal(result.stage,'attributed');
  assert.equal(result.attribution?.affiliate,'affiliate-a');
  assert.equal(result.attribution?.referralId,referral);
  assert.deepEqual(result.events.map(event => event.kind),['inquiry','enrollment']);
  assert.deepEqual((await affiliate.act(id,'enrollment',{})).events,result.events);
  assert.equal((await make().list())[0]?.attribution?.status,'synthetic match');
});

test('the workflow executes the configured assistant under the synthetic affiliate membership',async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  const catalog = new Catalog(store.db,loadSkills());
  const governance = new Governance(store.db,catalog);
  (await governance.seed());
  const tenant = 'demo-institution';
  const affiliate:Identity = {tenant,user:'fixture-affiliate',role:'marketer'};
  const admin:Identity = {tenant,user:'local-operator',role:'admin'};
  const jobs = new Jobs(store,catalog,affiliate,fixture,governance);
  const workflow = new MarketingWorkflows(jobs);
  const review = new MarketingWorkflows(new Jobs(store,catalog,admin,fixture,governance));
  await assert.rejects(async () => (await workflow.create({ title:'Undefined profile',territory:'Northbridge',assistantId:'unknown-assistant' })),{ status:403 });
  const campaign = (await workflow.create({ title:'Synthetic Northbridge campaign',territory:'Northbridge',assistantId:'marketing-assistant' }));
  const drafted = await workflow.draft(campaign.id,{});
  const execution = (await store.get(affiliate,drafted.execution!.id));
  assert.equal(execution?.assistant?.id,'marketing-assistant');
  assert.equal(execution?.assistant?.version,1);
  assert.equal(execution?.purpose,'marketing-workflow');
  assert.equal((await review.act(campaign.id,'review',{decision:'approve'})).stage,'approved');
});

test('HTTP workflow routes deny forged tenants, foreign records, and cross-origin mutation',async t => {
  const { createApp } = await import('../server/app.ts');
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  const make = async (identity:Identity) => {
    const server = createApp(store,loadSkills(),fixture,identity,{},true).listen(0,'127.0.0.1');
    t.after(() => { server.closeAllConnections(); server.close(); });
    await new Promise<void>(resolve => server.once('listening',resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Server has no TCP address.');
    const origin = 'http://127.0.0.1:'+address.port;
    return {
      get:(path:string)=>fetch(origin+'/api/marketing-workflows'+path),
      post:(path:string,body:unknown,header=origin)=>fetch(origin+'/api/marketing-workflows'+path,{
        method:'POST',headers:{Origin:header,'Content-Type':'application/json'},body:JSON.stringify(body)
      })
    };
  };
  const primary = await make({tenant:'demo-institution',user:'fixture-affiliate',role:'marketer'});
  const foreign = await make({tenant:'demo-satellite',user:'local-operator',role:'admin'});
  assert.equal((await primary.post('',{title:'Blocked',territory:'Synthetic'},'http://example.invalid')).status,403);
  assert.equal((await primary.post('',{title:'Forged campaign',territory:'Northbridge',
    tenant:'demo-satellite',affiliate:'local-operator'})).status,400);
  const result = await primary.post('',{title:'Synthetic primary campaign',territory:'Northbridge',assistantId:'marketing-assistant'});
  assert.equal(result.status,201);
  const record = await result.json();
  assert.equal(record.affiliate,'fixture-affiliate');
  assert.equal((await foreign.get('')).status,200);
  assert.deepEqual((await (await foreign.get('')).json()).campaigns,[]);
  assert.equal((await foreign.post('/'+record.id+'/review',{decision:'approve'})).status,404);
});
