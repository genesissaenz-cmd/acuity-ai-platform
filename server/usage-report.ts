import { CatalogError } from './catalog.ts';
import type { Database, Row } from './db/database.ts';
import type { PageQuery, Pagination } from './pagination.ts';
import type { Identity, Run, Store } from './store.ts';

const dimensions=['user','assistant','domain','skill','provider','model','day','execution'] as const;
const batchSize=250;
const parse=<T>(value:unknown,fallback:T):T=>value==null?fallback:JSON.parse(String(value)) as T;
type Options={identity:Identity;pagination:Pagination;query:PageQuery};
type Total={label:string;executions:number;fixture:number;input:number;output:number;cached:number;
  estimated:number;providerReported:number;reserved:number;tools:number;retries:number;failures:number;duration:number};

function groupRow(row:Row,dimension:string,totals:Map<string,Total>,ledger?:Map<string,number>,reported?:Map<string,number>) {
  const invoked=parse<string[]>(row.invoked,[]);
  const usages=parse<Run['usage']>(row.usage,[]);
  const trace=parse<NonNullable<Run['trace']>>(row.trace,[]);
  const reportedModels=[...(reported?.keys() ?? [])].filter(key=>key.startsWith(String(row.id)+':'))
    .map(key=>key.slice(String(row.id).length+1));
  const modelLabels=[...new Set([...usages.map(item=>item.model),...reportedModels])];
  const groups:Record<string,string[]>={user:[String(row.actor)],assistant:[String(row.assistant ?? 'Shared workspace')],
    domain:parse<NonNullable<Run['plan']>>(row.plan,[]).map(skill=>skill.metadata.domain),
    skill:invoked.length?invoked:parse<string[]>(row.skills,[]),provider:[String(row.provider ?? row.mode)],
    day:[String(row.started).slice(0,10)],execution:[String(row.id)],
    model:modelLabels.length?modelLabels:[row.mode==='fixture'?'Fixture':'Unreported']};
  for (const label of new Set(groups[dimension].length?groups[dimension]:['Unassigned'])) {
    const total=totals.get(label) ?? {label,executions:0,fixture:0,input:0,output:0,cached:0,estimated:0,providerReported:0,reserved:0,tools:0,retries:0,failures:0,duration:0};
    total.executions++;
    total.fixture+=Number(row.mode==='fixture');
    total.failures+=Number(row.status==='failed');
    total.duration+=Number(row.duration ?? 0);
    total.reserved+=Number(row.ledger_events ?? 0)>0 ? Number(row.ledger_balance ?? 0)/1_000_000 : Number(row.reservation ?? 0);
    total.providerReported+=dimension==='model'?(reported?.get(`${String(row.id)}:${label}`)??0):[...reported?.entries() ?? []]
      .filter(([key])=>key.startsWith(String(row.id)+':')).reduce((sum,[,amount])=>sum+amount,0);
    total.tools+=trace.length ? trace.reduce((sum,item)=>sum+item.tools.length,0) : parse<string[]>(row.tools,[]).length;
    total.retries+=trace.reduce((sum,item)=>sum+(item.retries ?? 0),0);
    for (const [index,usage] of usages.entries()) if (dimension!=='model'||label===usage.model) {
      total.input+=usage.input;
      total.output+=usage.output;
      total.cached+=usage.cached ?? 0;
      total.estimated+=ledger?.get(`${String(row.id)}:${index}:${usage.model}:${usage.input}:${usage.output}:${usage.cached ?? 0}:${usage.rateDate}:${usage.rateCardId ?? 'unavailable'}`)
        ?? usage.estimate;
    }
    totals.set(label,total);
  }
}

export async function usageReport(store:Store,tenant:string,dimension:unknown,since:unknown,options?:Options,reportDatabase:Database=store.db) {
  if (typeof dimension!=='string' || !dimensions.some(item=>item===dimension)
    || typeof since!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new CatalogError(400,'Choose a valid usage grouping and start date.');
  const start=new Date(since+'T00:00:00.000Z');
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0,10)!==since) throw new CatalogError(400,'Choose a valid start date.');
  if (options && options.identity.tenant!==tenant) throw new CatalogError(403,'Institution administration is restricted.');
  const scope=[tenant,options?.identity.user ?? '', 'usage',dimension,since];
  const paging=options?.pagination.select(options.query,scope);
  const watermark=paging?.anchor?.[1] ?? String((await reportDatabase.prepare(
    "SELECT CAST(COALESCE(MAX(rowid),0) AS TEXT) AS watermark FROM executions WHERE tenant=? AND started>=?"
  ).get(tenant,start.toISOString()))?.watermark ?? '0');
  const totals=new Map<string,Total>();
  let tail:Row|undefined;
  let scanned=0;
  while (true) {
    const fields=`actor,id,CAST(started AS TEXT) AS started,CAST(rowid AS TEXT) AS position,
      json_extract(payload,'$.assistant.name') AS assistant,json_extract(payload,'$.invoked') AS invoked,
      json_extract(payload,'$.skills') AS skills,json_extract(payload,'$.usage') AS usage,
      json_extract(payload,'$.trace') AS trace,json_extract(payload,'$.tools') AS tools,
      json_extract(payload,'$.provider') AS provider,json_extract(payload,'$.mode') AS mode,
      json_extract(payload,'$.status') AS status,json_extract(payload,'$.duration') AS duration,
      json_extract(payload,'$.reservation') AS reservation,
      (SELECT COUNT(*) FROM usage_ledger ledger WHERE ledger.tenant=executions.tenant AND ledger.execution=executions.id) AS ledger_events,
      (SELECT COALESCE(SUM(amount_micros),0) FROM usage_ledger ledger WHERE ledger.tenant=executions.tenant
        AND ledger.execution=executions.id AND kind IN ('reservation','release')) AS ledger_balance`+(dimension==='domain'?",json_extract(payload,'$.plan') AS plan":'');
    const batch=batchSize;
    const rows=await reportDatabase.prepare('SELECT '+fields+' FROM executions WHERE tenant=? AND started>=? AND rowid<=?'
      +(tail?' AND (started,rowid)<(?,?)':'')+' ORDER BY started DESC,rowid DESC LIMIT ?')
      .all(tenant,start.toISOString(),watermark,...(tail?[tail.started,tail.position]:[]),batch);
    const executionIds=rows.map(row=>String(row.id));
    const entries=executionIds.length ? await reportDatabase.prepare(`SELECT execution,event_key,kind,model,rate_card_id,input_tokens,output_tokens,cached_tokens,
      CAST(rate_date AS TEXT) AS rate_date,CAST(amount_micros AS TEXT) AS amount_micros
      FROM usage_ledger WHERE tenant=? AND kind IN ('usage','provider-reported') AND execution IN (${executionIds.map(()=>'?').join(',')})`).all(tenant,...executionIds) : [];
    const ledger=new Map<string,number>();
    const reported=new Map<string,number>();
    for (const entry of entries) {
      if (entry.kind==='provider-reported') {
        const key=`${String(entry.execution)}:${String(entry.model)}`;
        reported.set(key,(reported.get(key)??0)+Number(entry.amount_micros)/1_000_000);
        continue;
      }
      const match=String(entry.event_key).match(/^usage:(\d+):/);
      if (!match) continue;
      const key=`${String(entry.execution)}:${match[1]}:${String(entry.model)}:${Number(entry.input_tokens)}:${Number(entry.output_tokens)}:${Number(entry.cached_tokens)}:${String(entry.rate_date)}:${String(entry.rate_card_id)}`;
      ledger.set(key,Number(entry.amount_micros)/1_000_000);
    }
    for (const row of rows) groupRow(row,dimension,totals,ledger,reported);
    scanned+=rows.length;
    if (rows.length<batch) break;
    tail=rows.at(-1);
  }
  const prior=paging?.anchor?.[0];
  const groups=[...totals.values()].filter(group=>prior===undefined || group.label>prior)
    .sort((first,second)=>first.label<second.label?-1:Number(first.label>second.label));
  const limit=paging?.limit ?? 100;
  return {groups:groups.slice(0,limit),capped:false,scanned,scope:tenant,accounting:'Token estimates and synthetic or provider-reported usage are separate; neither is an invoice or charge.',
    nextCursor:options && groups.length>limit ? options.pagination.seal([groups[limit-1].label,watermark],scope) : null,
    groupsOverlap:['domain','skill','model'].includes(dimension)};
}
