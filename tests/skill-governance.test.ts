import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Catalog, CatalogError } from '../server/catalog.ts';
import { loadSkills } from '../server/skills.ts';
import { Store, type Identity } from '../server/store.ts';

const owner:Identity = { tenant:'synthetic-a',user:'owner',role:'admin' };
const foreign:Identity = { ...owner,tenant:'synthetic-b' };
const marketer:Identity = { ...owner,user:'affiliate',role:'marketer' };
const status = (value:number) => (error:unknown) => error instanceof CatalogError && error.status === value;

test('portable skill packages import as drafts, preserve approved versions, and retire without deletion', async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  const catalog = new Catalog(store.db,loadSkills());
  const template = (await catalog.records(owner)).find(skill => skill.id === 'parent-onboarding-guide')!;
  assert.equal(template.active,null);
  assert.equal(template.versions[0].status,'approved');
  const text = catalog.export(template.versions[0]).replace('name: parent-onboarding-guide','name: imported-guide');
  await assert.rejects(async () => (await catalog.importSkill(marketer,text)),status(403));
  const imported = (await catalog.importSkill(owner,text));
  assert.equal(imported.versions[0].status,'draft');
  assert.equal(imported.active,null);
  assert.equal((await catalog.records(foreign)).some(skill => skill.id === 'imported-guide'),false);
  await assert.rejects(async () => (await catalog.importSkill(owner,text)),status(409));
  await assert.rejects(async () => (await catalog.changeSkill(owner,imported.id,'1.0.0','activate')),status(409));
  (await catalog.changeSkill(owner,imported.id,'1.0.0','approve'));
  (await catalog.changeSkill(owner,imported.id,'1.0.0','activate'));
  assert.ok((await catalog.snapshot(owner)).some(skill => skill.name === imported.id));
  (await catalog.changeSkill(owner,imported.id,'1.0.0','retire'));
  await assert.rejects(async () => (await catalog.changeSkill(owner,imported.id,'1.0.0','activate')),status(409));
  assert.equal((await catalog.records(owner)).find(skill => skill.id === imported.id)?.versions[0].definition.instructions,
    template.versions[0].definition.instructions);
  assert.equal((await catalog.snapshot(owner)).some(skill => skill.name === imported.id),false);
});

test('skill import rejects paths, YAML aliases, oversized content, and foreign references', async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  const catalog = new Catalog(store.db,loadSkills());
  const template = (await catalog.records(owner)).find(skill => skill.id === 'audience-keyword-brief')!;
  const text = catalog.export(template.versions[0]).replace('name: audience-keyword-brief','name: imported-audience');
  const foreignRef = (await catalog.saveReference(foreign,null,{ title:'Fixture reference',domain:'Marketing',provenance:'Test',body:'Scope marker' }));
  (await catalog.approveReference(foreign,foreignRef.id,foreignRef.version));
  for (const bad of [
    text.replace('name: imported-audience','name: ../imported-audience'),
    text.replace('name: imported-audience','name: &alias imported-audience').replace(/description: [^\n]+/, 'description: *alias'),
    text+'x'.repeat(50_000),
    text.replace(/sources: [^\n]+/,'sources: '+foreignRef.id),
  ]) await assert.rejects(async () => (await catalog.importSkill(owner,bad)),status(400));
});

test('reference restrictions and archive markers suppress current retrieval without deleting approved history', async t => {
  const store = new Store(':memory:');
  t.after(async () => (await store.db.close()));
  const catalog = new Catalog(store.db,loadSkills());
  const make = (body:string,roles:string[]) => ({ title:'Synthetic policy',domain:'Marketing',provenance:'Fixture',body,roles });
  const initial = (await catalog.saveReference(owner,null,make('Initial record',['admin','marketer'])));
  (await catalog.approveReference(owner,initial.id,1));
  assert.equal((await catalog.approved(marketer)).find(source => source.id === initial.id)?.body,'Initial record');
  const restricted = (await catalog.saveReference(owner,initial.id,make('Restricted revision',['admin'])));
  (await catalog.approveReference(owner,initial.id,restricted.version));
  assert.equal((await catalog.approved(marketer)).some(source => source.id === initial.id),false);
  assert.equal((await catalog.approved(foreign)).some(source => source.id === initial.id),false);
  await assert.rejects(async () => (await catalog.archiveReference(marketer,initial.id)),status(403));
  await assert.rejects(async () => (await catalog.archiveReference(foreign,initial.id)),status(404));
  const archived = (await catalog.archiveReference(owner,initial.id));
  assert.equal(archived.version,3);
  assert.equal((await catalog.approved(owner)).some(source => source.id === initial.id),false);
  assert.equal((await catalog.references(owner)).find(source => source.id === initial.id && source.version === 2)?.body,'Restricted revision');
  const restored = (await catalog.saveReference(owner,initial.id,make('Restored revision',['admin','marketer'])));
  (await catalog.approveReference(owner,initial.id,restored.version));
  assert.equal((await catalog.approved(marketer)).find(source => source.id === initial.id)?.body,'Restored revision');
});
