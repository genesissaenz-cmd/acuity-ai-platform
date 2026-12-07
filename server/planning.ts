import { filterAsync } from './async-filter.ts';
import { CatalogError, type Catalog } from './catalog.ts';
import { discover, MAX_STEPS, skillKey, type Skill } from './skills.ts';
import type { Identity } from './store.ts';

export async function planSkills(catalog:Catalog, identity:Identity, task:string, selection:string, evaluation=false, eligible:(skill:Skill)=>boolean|Promise<boolean> = () => true) {
  const candidates = evaluation ? (await catalog.records(identity)).flatMap(record => record.versions
    .filter(version => version.status === 'approved').map(version => catalog.asSkill(version)))
    .filter(skill => skill.metadata.roles.split(', ').includes(identity.role)) : await catalog.snapshot(identity);
  const available=await filterAsync(candidates,eligible);
  const roots = selection === 'auto' ? discover(available,task) : available.filter(skill =>
    selection === skillKey(skill) || (!evaluation && selection === skill.name));
  if (!roots.length) {
    if (!evaluation && identity.role === 'viewer' && !available.length) throw new CatalogError(403,'This session cannot execute tasks.');
    throw new CatalogError(400,evaluation ? 'Select an approved version authorized for your role.' : 'Select an active skill version authorized for your role.');
  }
  const result = new Map<string,Skill>();
  const seen = new Set<string>();
  const visit = (skill:Skill) => {
    const key = skillKey(skill);
    if (seen.has(key)) throw new CatalogError(409,'The skill dependency graph contains a cycle.');
    if (result.has(key)) return;
    if (seen.size + result.size >= MAX_STEPS) throw new CatalogError(409,'The workflow exceeds the execution step limit.');
    seen.add(key);
    for (const dependency of skill.dependencies ?? []) {
      const target = available.find(candidate => skillKey(candidate) === dependency);
      if (!target) throw new CatalogError(409,'A required skill version is unavailable for this execution.');
      visit(target);
    }
    seen.delete(key);
    result.set(key,skill);
  };
  roots.forEach(visit);
  return [...result.values()];
}
