import type { Source } from './provider.ts';
import type { Skill } from './skills.ts';
import type { Identity } from './store.ts';
import { type Catalog, type Reference, CatalogError, tools } from './catalog.ts';

export async function lookup(catalog:Catalog, identity:Identity, skill:Skill, query:string, approved?:Reference[]) {
  const references:Source[] = [];
  const invoked:string[] = [];
  const terms = query.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
  const mentionsNorthbridge = /\bnorthbridge\b/i.test(query);
  for (const id of skill.toolIds ?? ['knowledge.lookup']) {
    const tool = tools.find(item => item.id === id && item.permissions.some(role => role === identity.role));
    if (!tool) throw new CatalogError(403,'A tool is unavailable for the execution role.');
    invoked.push(tool.id);
    if (tool.id === 'synthetic.lookup' && mentionsNorthbridge) {
      references.push({ id:'synthetic-northbridge', title:'Northbridge outreach fixture', kind:'Synthetic · Local tool', origin:'synthetic.lookup',
        body:'A fictional library and community association may host an outreach session.' });
      continue;
    }
    if (tool.id !== 'knowledge.lookup') continue;
    const selected = new Set(skill.sourceIds ?? []);
    const matches = (approved ?? (await catalog.approved(identity))).filter(source =>
      selected.size ? selected.has(source.id) : source.domain === skill.metadata.domain)
      .filter(source => source.id !== 'demo-territory' || mentionsNorthbridge)
      .map(source => ({ source, score:terms.filter(term => (source.title+' '+source.body).toLowerCase().includes(term)).length }))
      .filter(({ source, score }) => selected.has(source.id) || source.id === 'demo-policy' || score > 0)
      .sort((a,b) => b.score-a.score).slice(0,4);
    references.push(...matches.map(({ source }) => ({
      ...source, origin:'knowledge.lookup' as const, kind:source.kind+' · v'+source.version, body:source.body.slice(0,1600)
    })));
  }
  return { references, invoked };
}
