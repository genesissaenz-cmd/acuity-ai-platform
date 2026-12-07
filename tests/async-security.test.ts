import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { Catalog } from '../server/catalog.ts';
import { Governance } from '../server/governance.ts';
import { Jobs } from '../server/jobs.ts';
import { fixture } from '../server/provider.ts';
import { loadSkills } from '../server/skills.ts';
import { Store, type Identity } from '../server/store.ts';

async function workspace(t:TestContext) {
  const store=new Store(':memory:');
  t.after(()=>store.db.close());
  const identity:Identity={tenant:'demo-institution',user:'fixture-affiliate',role:'marketer'};
  const admin:Identity={tenant:identity.tenant,user:'local-operator',role:'admin'};
  const catalog=new Catalog(store.db,loadSkills());
  const governance=new Governance(store.db,catalog);
  await store.seed(identity.tenant);
  await governance.seed();
  const plan=(await catalog.snapshot(identity)).filter(skill=>skill.name==='content-development');
  assert.equal(plan.length,1);
  return {store,admin,identity,catalog,governance,jobs:new Jobs(store,catalog,identity,fixture,governance),plan};
}

test('policy revocation at locked publication cannot persist a rejected output', {timeout:3000}, async t=>{
  const {store,admin,identity,catalog,jobs,plan}=await workspace(t);
  const admitted=Promise.withResolvers<void>();
  const publish=Promise.withResolvers<void>();
  const update=store.update.bind(store);
  let paused=false;
  store.update=async (owner,run,authorize)=>{
    if (authorize && run.sections.length && !paused) {
      paused=true;
      admitted.resolve();
      await publish.promise;
    }
    return update(owner,run,authorize);
  };
  const execution=await jobs.schedule({task:'Draft a Northbridge email',plan});
  await admitted.promise;
  try { await catalog.changeSkill(admin,'content-development','1.0.0','deactivate'); }
  finally { publish.resolve(); }
  const completed=await execution.done;
  assert.equal(completed.status,'failed');
  assert.match(completed.error ?? '',/skill version is no longer approved/);
  assert.deepEqual(completed.trace?.map(entry=>entry.status),['failed']);
  assert.deepEqual(completed.sections,[]);
  assert.deepEqual(completed.sources,[]);
  const stored=await store.get(identity,completed.id);
  assert.deepEqual(stored?.sections,[]);
  assert.deepEqual(stored?.sources,[]);
});

test('admission uses quotas updated while an execution is waiting to reserve', {timeout:3000}, async t=>{
  const {store,admin,identity,governance,jobs,plan}=await workspace(t);
  const waiting=Promise.withResolvers<void>();
  const proceed=Promise.withResolvers<void>();
  const reserve=store.reserve.bind(store);
  store.reserve=async (...args)=>{
    waiting.resolve();
    await proceed.promise;
    return reserve(...args);
  };
  const scheduled=jobs.schedule({task:'Draft a Northbridge email',plan});
  const denial=assert.rejects(scheduled,{status:429});
  await waiting.promise;
  try {
    const {member}=await governance.resolve(identity.tenant,identity.user);
    await governance.saveMember(admin,identity.user,{...member,dailyRuns:0});
  } finally { proceed.resolve(); }
  await denial;
  assert.deepEqual(await store.list(identity),[]);
});
