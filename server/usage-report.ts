import { CatalogError } from './catalog.ts';
import type { Row } from './db/database.ts';
import type { PageQuery, Pagination } from './pagination.ts';
import type { Identity, Run, Store } from './store.ts';

const dimensions=['user','assistant','domain','skill','provider','model','day','execution'] as const;
const maxExecutions=10_000;
const batchSize=250;
const parse=<T>(value:unknown,fallback:T):T=>value==null?fallback:JSON.parse(String(value)) as T;
type Options={identity:Identity;pagination:Pagination;query:PageQuery};
type Total={label:string;executions:number;fixture:number;input:number;output:number;cached:number;
  estimated:number;reserved:number;tools:number;retries:number;failures:number;duration:number};

function groupRow(row:Row,dimension:string,totals:Map<string,Total>) {
  const invoked=parse<string[]>(row.invoked,[]);
  const usages=parse<Run['usage']>(row.usage,[]);
  const trace=parse<NonNullable<Run['trace']>>(row.trace,[]);
  const groups:Record<string,string[]>={user:[String(row.actor)],assistant:[String(row.assistant ?? 'Shared workspace')],
    domain:parse<NonNullable<Run['plan']>>(row.plan,[]).map(skill=>skill.metadata.domain),
    skill:invoked.length?invoked:parse<string[]>(row.skills,[]),provider:[String(row.provider ?? row.mode)],
    day:[String(row.started).slice(0,10)],execution:[String(row.id)],
    model:usages.length?usages.map(item=>item.model):[row.mode==='fixture'?'Fixture':'Unreported']};
  for (const label of new Set(groups[dimension].length?groups[dimension]:['Unassigned'])) {
    const total=totals.get(label) ?? {label,executions:0,fixture:0,input:0,output:0,cached:0,estimated:0,reserved:0,tools:0,retries:0,failures:0,duration:0};
    total.executions++;
    total.fixture+=Number(row.mode==='fixture');
    total.failures+=Number(row.status==='failed');
    total.duration+=Number(row.duration ?? 0);
    total.reserved+=Number(row.reservation ?? 0);
    total.tools+=trace.length ? trace.reduce((sum,item)=>sum+item.tools.length,0) : parse<string[]>(row.tools,[]).length;
    total.retries+=trace.reduce((sum,item)=>sum+(item.retries ?? 0),0);
    for (const usage of usages.filter(item=>dimension!=='model'||label===item.model)) {
      total.input+=usage.input;
      total.output+=usage.output;
      total.cached+=usage.cached ?? 0;
      total.estimated+=usage.estimate;
    }
    totals.set(label,total);
  }
}

export async function usageReport(store:Store,tenant:string,dimension:unknown,since:unknown,options?:Options) {
  if (typeof dimension!=='string' || !dimensions.some(item=>item===dimension)
    || typeof since!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new CatalogError(400,'Choose a valid usage grouping and start date.');
  const start=new Date(since+'T00:00:00.000Z');
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0,10)!==since) throw new CatalogError(400,'Choose a valid start date.');
  if (options && options.identity.tenant!==tenant) throw new CatalogError(403,'Institution administration is restricted.');
  const scope=[tenant,options?.identity.user ?? '', 'usage',dimension,since];
  const paging=options?.pagination.select(options.query,scope);
  const watermark=paging?.anchor?.[1] ?? String((await store.db.prepare(
    "SELECT CAST(COALESCE(MAX(rowid),0) AS TEXT) AS watermark FROM executions WHERE tenant=? AND started>=?"
  ).get(tenant,start.toISOString()))?.watermark ?? '0');
  const totals=new Map<string,Total>();
  let tail:Row|undefined;
  let scanned=0;
  while (scanned<=maxExecutions) {
    const fields=`actor,id,CAST(started AS TEXT) AS started,CAST(rowid AS TEXT) AS position,
      json_extract(payload,'$.assistant.name') AS assistant,json_extract(payload,'$.invoked') AS invoked,
      json_extract(payload,'$.skills') AS skills,json_extract(payload,'$.usage') AS usage,
      json_extract(payload,'$.trace') AS trace,json_extract(payload,'$.tools') AS tools,
      json_extract(payload,'$.provider') AS provider,json_extract(payload,'$.mode') AS mode,
      json_extract(payload,'$.status') AS status,json_extract(payload,'$.duration') AS duration,
      json_extract(payload,'$.reservation') AS reservation`+(dimension==='domain'?",json_extract(payload,'$.plan') AS plan":'');
    const batch=Math.min(batchSize,maxExecutions+1-scanned);
    const rows=await store.db.prepare('SELECT '+fields+' FROM executions WHERE tenant=? AND started>=? AND rowid<=?'
      +(tail?' AND (started,rowid)<(?,?)':'')+' ORDER BY started DESC,rowid DESC LIMIT ?')
      .all(tenant,start.toISOString(),watermark,...(tail?[tail.started,tail.position]:[]),batch);
    for (const row of rows.slice(0,maxExecutions-scanned)) groupRow(row,dimension,totals);
    scanned+=rows.length;
    if (rows.length<batch) break;
    tail=rows.at(-1);
  }
  const prior=paging?.anchor?.[0];
  const groups=[...totals.values()].filter(group=>prior===undefined || group.label>prior)
    .sort((first,second)=>first.label<second.label?-1:Number(first.label>second.label));
  const limit=paging?.limit ?? 100;
  return {groups:groups.slice(0,limit),capped:scanned>maxExecutions,scope:tenant,
    nextCursor:options && groups.length>limit ? options.pagination.seal([groups[limit-1].label,watermark],scope) : null,
    groupsOverlap:['domain','skill','model'].includes(dimension)};
}
