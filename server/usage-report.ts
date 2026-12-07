import { CatalogError } from './catalog.ts';
import type { Run, Store } from './store.ts';

const dimensions=['user','assistant','domain','skill','provider','model','day','execution'] as const;
export function usageReport(store:Store,tenant:string,dimension:unknown,since:unknown) {
  if (typeof dimension!=='string' || !dimensions.some(item=>item===dimension)
    || typeof since!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(since) || Number.isNaN(Date.parse(since))) {
    throw new CatalogError(400,'Choose a valid usage grouping and start date.');
  }
  const start=new Date(since+'T00:00:00.000Z');
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0,10)!==since) throw new CatalogError(400,'Choose a valid start date.');
  const rows=store.db.prepare('SELECT actor,payload FROM executions WHERE tenant=? AND started>=? ORDER BY started DESC LIMIT 10001')
    .all(tenant,start.toISOString());
  type Total={ label:string; executions:number; fixture:number; input:number;output:number;cached:number;
    estimated:number;reserved:number;tools:number;retries:number;failures:number;duration:number };
  const totals=new Map<string,Total>();
  for (const row of rows.slice(0,10000)) {
    const run:Run=JSON.parse(String(row.payload));
    const groups:Record<string,string[]>={user:[String(row.actor)],assistant:[run.assistant?.name ?? 'Shared workspace'],
      domain:(run.plan ?? []).map(skill=>skill.metadata.domain),skill:run.invoked.length?run.invoked:run.skills,
      provider:[run.provider ?? run.mode],day:[run.started.slice(0,10)],execution:[run.id],model:run.usage.length?run.usage.map(item=>item.model):[run.mode==='fixture'?'Fixture':'Unreported']};
    for (const label of new Set(groups[dimension].length?groups[dimension]:['Unassigned'])) {
      const total=totals.get(label) ?? {label,executions:0,fixture:0,input:0,output:0,cached:0,estimated:0,reserved:0,tools:0,retries:0,failures:0,duration:0};
      total.executions++; total.fixture+=Number(run.mode==='fixture'); total.failures+=Number(run.status==='failed');
      total.duration+=run.duration; total.reserved+=run.reservation;
      total.tools+=run.trace ? run.trace.reduce((sum,item)=>sum+item.tools.length,0) : run.tools.length;
      total.retries+=(run.trace ?? []).reduce((sum,item)=>sum+(item.retries ?? 0),0);
      for (const usage of run.usage.filter(item=>dimension!=='model'||label===item.model)) {
        total.input+=usage.input;total.output+=usage.output;total.cached+=usage.cached ?? 0;total.estimated+=usage.estimate;
      }
      totals.set(label,total);
    }
  }
  return { groups:[...totals.values()],capped:rows.length>10000,scope:tenant,groupsOverlap:['domain','skill','model'].includes(dimension) };
}
