import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Catalog, CatalogError } from '../server/catalog.ts';
import { loadSkills } from '../server/skills.ts';
import { Store, type Identity } from '../server/store.ts';

const owner:Identity = { tenant:'synthetic-a',user:'owner',role:'admin' };
const foreign:Identity = { ...owner,tenant:'synthetic-b' };
const marketer:Identity = { ...owner,user:'affiliate',role:'marketer' };
const status = (value:number) => (error:unknown) => error instanceof CatalogError && error.status === value;

test('portable skill packages import as drafts, preserve approved versions, and retire without deletion', t => {
  const store = new Store(':memory:');
  t.after(() => store.db.close());
  const catalog = new Catalog(store.db,loadSkills());
  const template = catalog.records(owner).find(skill => skill.id === 'parent-onboarding-guide')!;
  assert.equal(template.active,null);
  assert.equal(template.versions[0].status,'approved');
  const text = catalog.export(template.versions[0]).replace('name: parent-onboarding-guide','name: imported-guide');
  assert.throws(() => catalog.importSkill(marketer,text),status(403));
  const imported = catalog.importSkill(owner,text);
  assert.equal(imported.versions[0].status,'draft');
  assert.equal(imported.active,null);
  assert.equal(catalog.records(foreign).some(skill => skill.id === 'imported-guide'),false);
  assert.throws(() => catalog.importSkill(owner,text),status(409));
  assert.throws(() => catalog.changeSkill(owner,imported.id,'1.0.0','activate'),status(409));
  catalog.changeSkill(owner,imported.id,'1.0.0','approve');
  catalog.changeSkill(owner,imported.id,'1.0.0','activate');
  assert.ok(catalog.snapshot(owner).some(skill => skill.name === imported.id));
  catalog.changeSkill(owner,imported.id,'1.0.0','retire');
  assert.throws(() => catalog.changeSkill(owner,imported.id,'1.0.0','activate'),status(409));
  assert.equal(catalog.records(owner).find(skill => skill.id === imported.id)?.versions[0].definition.instructions,
    template.versions[0].definition.instructions);
  assert.equal(catalog.snapshot(owner).some(skill => skill.name === imported.id),false);
});

test('skill import rejects paths, YAML aliases, oversized content, and foreign references', t => {
  const store = new Store(':memory:');
  t.after(() => store.db.close());
  const catalog = new Catalog(store.db,loadSkills());
  const template = catalog.records(owner).find(skill => skill.id === 'audience-keyword-brief')!;
  const text = catalog.export(template.versions[0]).replace('name: audience-keyword-brief','name: imported-audience');
  const foreignRef = catalog.saveReference(foreign,null,{ title:'Fixture reference',domain:'Marketing',provenance:'Test',body:'Scope marker' });
  catalog.approveReference(foreign,foreignRef.id,foreignRef.version);
  for (const bad of [
    text.replace('name: imported-audience','name: ../imported-audience'),
    text.replace('name: imported-audience','name: &alias imported-audience').replace(/description: [^\n]+/, 'description: *alias'),
    text+'x'.repeat(50_000),
    text.replace(/sources: [^\n]+/,'sources: '+foreignRef.id),
  ]) assert.throws(() => catalog.importSkill(owner,bad),status(400));
});

test('reference restrictions and archive markers suppress current retrieval without deleting approved history', t => {
  const store = new Store(':memory:');
  t.after(() => store.db.close());
  const catalog = new Catalog(store.db,loadSkills());
  const make = (body:string,roles:string[]) => ({ title:'Synthetic policy',domain:'Marketing',provenance:'Fixture',body,roles });
  const initial = catalog.saveReference(owner,null,make('Initial record',['admin','marketer']));
  catalog.approveReference(owner,initial.id,1);
  assert.equal(catalog.approved(marketer).find(source => source.id === initial.id)?.body,'Initial record');
  const restricted = catalog.saveReference(owner,initial.id,make('Restricted revision',['admin']));
  catalog.approveReference(owner,initial.id,restricted.version);
  assert.equal(catalog.approved(marketer).some(source => source.id === initial.id),false);
  assert.equal(catalog.approved(foreign).some(source => source.id === initial.id),false);
  assert.throws(() => catalog.archiveReference(marketer,initial.id),status(403));
  assert.throws(() => catalog.archiveReference(foreign,initial.id),status(404));
  const archived = catalog.archiveReference(owner,initial.id);
  assert.equal(archived.version,3);
  assert.equal(catalog.approved(owner).some(source => source.id === initial.id),false);
  assert.equal(catalog.references(owner).find(source => source.id === initial.id && source.version === 2)?.body,'Restricted revision');
  const restored = catalog.saveReference(owner,initial.id,make('Restored revision',['admin','marketer']));
  catalog.approveReference(owner,initial.id,restored.version);
  assert.equal(catalog.approved(marketer).find(source => source.id === initial.id)?.body,'Restored revision');
});
