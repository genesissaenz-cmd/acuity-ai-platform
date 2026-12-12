import { Router } from 'express';
import { attachmentSummary } from './attachments.ts';
import { CatalogError, domains, type Audit, type Catalog, type Conversation, type Reference } from './catalog.ts';
import type { Database, Row, Value } from './db/database.ts';
import type { EvaluationResult, Scenario } from './evaluation.ts';
import type { Governance, Member } from './governance.ts';
import { Pagination, type PageQuery } from './pagination.ts';
import type { Identity, Run } from './store.ts';

type Filters = PageQuery & { search?:unknown; archived?:unknown; view?:unknown; domain?:unknown; scenario?:unknown };
type RunView = (run:Run)=>unknown;
const seq=(row:Row)=>[String(row.cursor)];
const object=<T>(value:Value)=>JSON.parse(String(value)) as T;
const searchPattern=(text:string)=>'%'+text.toLowerCase().replace(/[!%_]/g,character=>'!'+character)+'%';
const searchText=(value:unknown)=>{
  if (value===undefined) return '';
  if (typeof value!=='string' || value.length>120) throw new CatalogError(400,'Use search text up to 120 characters.');
  return value.trim();
};
const filterId=(value:unknown)=>{
  if (value===undefined) return '';
  if (typeof value!=='string' || !/^[A-Za-z0-9_-]{1,100}$/.test(value)) throw new CatalogError(400,'Choose a valid filter.');
  return value;
};
const scope=(identity:Identity,...filters:string[])=>[identity.tenant,identity.user,...filters];

export class CollectionPages {
  private readonly db:Database;
  private readonly catalog:Catalog;
  readonly pagination:Pagination;
  private readonly governance?:Governance;

  constructor(db:Database,catalog:Catalog,pagination:Pagination,governance?:Governance) {
    this.db=db;
    this.catalog=catalog;
    this.pagination=pagination;
    this.governance=governance;
  }

  conversations(identity:Identity,query:Filters={}) {
    const mode=query.archived ?? 'all';
    if (mode!=='active' && mode!=='archived' && mode!=='all') throw new CatalogError(400,'Choose a conversation state.');
    const search=searchText(query.search);
    return this.pagination.read(query,scope(identity,'conversations',mode,search),(anchor,limit)=>{
      const conditions=['tenant=?','actor=?'];
      const parameters:Value[]=[identity.tenant,identity.user];
      if (mode!=='all') conditions.push("COALESCE(CAST(json_extract(value,'$.archived') AS TEXT),'0') "+(mode==='active'?'NOT IN':'IN')+" ('1','true')");
      if (search) {
        conditions.push("LOWER(json_extract(value,'$.title')) LIKE ? ESCAPE '!'");
        parameters.push(searchPattern(search));
      }
      if (anchor) { conditions.push('rowid<?');parameters.push(anchor[0]); }
      return this.db.prepare('SELECT CAST(rowid AS TEXT) AS cursor,value FROM conversations WHERE '
        +conditions.join(' AND ')+' ORDER BY rowid DESC LIMIT ?').all(...parameters,limit);
    },seq,row=>{
      const item=object<Conversation>(row.value);
      return {...item,attachments:item.attachments?.map(attachmentSummary)};
    },{defaultLimit:50});
  }

  async executions(identity:Identity,query:Filters={},canRead:(run:Run)=>boolean|Promise<boolean>,project:RunView,conversationId?:string) {
    if (conversationId!==undefined && !await this.catalog.conversation(identity,conversationId)) {
      throw new CatalogError(404,'Conversation not found.');
    }
    return this.pagination.read(query,scope(identity,'runs',conversationId ?? ''),(anchor,limit)=>{
      const conditions=['tenant=?','actor=?',"COALESCE(CAST(json_extract(payload,'$.erased') AS TEXT),'0') NOT IN ('1','true')"];
      const parameters:Value[]=[identity.tenant,identity.user];
      if (conversationId!==undefined) {
        conditions.push("json_extract(payload,'$.conversationId')=?");
        parameters.push(conversationId);
      }
      if (anchor) {
        conditions.push('(started,rowid)<(?,?)');
        parameters.push(anchor[0],anchor[1]);
      }
      return this.db.prepare('SELECT CAST(started AS TEXT) AS startedCursor,CAST(rowid AS TEXT) AS cursor,payload FROM executions WHERE '
        +conditions.join(' AND ')+' ORDER BY started DESC,rowid DESC LIMIT ?').all(...parameters,limit);
    },row=>[String(row.startedcursor ?? row.startedCursor),String(row.cursor)],async row=>{
      const run=object<Run>(row.payload);
      return await canRead(run) ? project(run) : null;
    },{defaultLimit:30,scanFactor:2});
  }

  async references(identity:Identity,query:Filters={}) {
    const history=query.view==='history';
    if (query.view!==undefined && query.view!=='approved' && !history) throw new CatalogError(400,'Choose a reference view.');
    if (history) await this.catalog.requireAdmin(identity);
    const policy=history?undefined:await this.governance?.policy(identity);
    const role=policy?.role ?? identity.role;
    const domain=typeof query.domain==='string' ? domains.find(value=>value===query.domain):undefined;
    if (query.domain!==undefined && !domain) throw new CatalogError(400,'Choose a reference domain.');
    const search=searchText(query.search);
    return this.pagination.read(query,scope(identity,'knowledge',history?'history':'approved',domain ?? '',search),(anchor,limit)=>{
      const activeLatest=`NOT EXISTS (SELECT 1 FROM studio_references newer WHERE newer.tenant=r.tenant AND newer.id=r.id AND newer.version>r.version
        AND json_extract(newer.value,'$.status')<>'draft')`;
      const baselineLatest=`NOT EXISTS (SELECT 1 FROM studio_references newer WHERE newer.tenant=k.tenant AND newer.id=k.id
        AND json_extract(newer.value,'$.status')<>'draft')`;
      const active=history ? '' : " AND json_extract(r.value,'$.status')='approved' AND "+activeLatest;
      const baseline=history ? '' : ' AND '+baselineLatest;
      const conditions=['1=1'];
      const parameters:Value[]=[identity.tenant,identity.tenant];
      if (domain) { conditions.push("COALESCE(json_extract(value,'$.domain'),'Marketing')=?");parameters.push(domain); }
      if (search) {
        conditions.push(`LOWER(COALESCE(json_extract(value,'$.title'),title) || ' ' ||
          COALESCE(json_extract(value,'$.body'),body) || ' ' ||
          COALESCE(json_extract(value,'$.provenance'),'Sample institutional dataset')) LIKE ? ESCAPE '!'`);
        parameters.push(searchPattern(search));
      }
      if (anchor) { conditions.push('(id>? OR (id=? AND version<?))');parameters.push(anchor[0],anchor[0],Number(anchor[1])); }
      return this.db.prepare(`
        WITH candidates AS (
          SELECT r.id,r.version,r.value,NULL AS title,NULL AS body,NULL AS kind,CAST(${activeLatest} AS TEXT) AS published
          FROM studio_references r WHERE r.tenant=?${active}
          UNION ALL
          SELECT k.id,1,NULL,k.title,k.body,k.kind,CAST(${baselineLatest} AS TEXT) FROM knowledge k WHERE k.tenant=?${baseline}
        )
        SELECT id,version,value,title,body,kind,published FROM candidates WHERE ${conditions.join(' AND ')}
        ORDER BY id ASC, version DESC LIMIT ?`).all(...parameters,limit);
    },row=>[String(row.id),String(row.version)],async row=>{
      const id=String(row.id);
      const sampleCopy:Record<string,string>={
        'demo-policy':'Example policy: verify institutional claims, use consent-based outreach, and route drafts to a human reviewer before sharing.',
        'demo-territory':'Sample institutional profile: A public library and a community association are potential information-session partners in this example.'
      };
      const reference=row.value===null ? {
        id,title:String(row.title),body:sampleCopy[id] ?? String(row.body),kind:id.startsWith('demo-')?'Example · Approved':String(row.kind),version:1,domain:'Marketing',
        provenance:'Sample institutional dataset',status:'approved' as const
      } : object<Reference>(row.value);
      if (history) return {...reference,currentPublished:reference.status!=='draft' && ['1','true'].includes(String(row.published))};
      if ('roles' in reference && reference.roles && !reference.roles.includes(role)) return null;
      return !policy || policy.reference(reference) ? reference : null;
    },{defaultLimit:30,scanFactor:2});
  }

  scenarios(identity:Identity,query:Filters={}) {
    return this.numberedAdminPage<Scenario>(identity,query,'evaluation_scenarios');
  }

  results(identity:Identity,query:Filters={}) {
    return this.numberedAdminPage<EvaluationResult>(identity,query,'evaluation_results',filterId(query.scenario));
  }

  audit(identity:Identity,query:Filters={}) {
    return this.numberedAdminPage<Audit>(identity,query,'studio_audit');
  }

  async members(identity:Identity,query:Filters={}) {
    await this.catalog.requireAdmin(identity);
    const search=searchText(query.search);
    return this.pagination.read(query,scope(identity,'members',search),(anchor,limit)=>{
      const conditions=['tenant=?'];
      const values:Value[]=[identity.tenant];
      if (search) {
        conditions.push("LOWER(json_extract(value,'$.name')) LIKE ? ESCAPE '!'");
        values.push(searchPattern(search));
      }
      if (anchor) { conditions.push('id>?');values.push(anchor[0]); }
      return this.db.prepare('SELECT id,value FROM institution_members WHERE '+conditions.join(' AND ')
        +' ORDER BY id ASC LIMIT ?').all(...values,limit);
    },row=>[String(row.id)],row=>object<Member>(row.value));
  }

  private async numberedAdminPage<T>(identity:Identity,query:Filters,table:'evaluation_scenarios'|'evaluation_results'|'studio_audit',scenario='') {
    await this.catalog.requireAdmin(identity);
    return this.pagination.read(query,scope(identity,table,scenario),(anchor,limit)=>{
      const conditions=['tenant=?'];
      const values:Value[]=[identity.tenant];
      if (scenario) { conditions.push('scenario=?');values.push(scenario); }
      if (anchor) { conditions.push('rowid<?');values.push(anchor[0]); }
      return this.db.prepare('SELECT CAST(rowid AS TEXT) AS cursor,value FROM '+table+' WHERE '
        +conditions.join(' AND ')+' ORDER BY rowid DESC LIMIT ?').all(...values,limit);
    },seq,row=>object<T>(row.value));
  }
}

export function collectionRouter(pages:CollectionPages,identity:Identity,
  canReadRun:(run:Run)=>boolean|Promise<boolean>,publicRun:RunView,governance?:Governance) {
  const router=Router();
  const target=async(value:unknown)=>{
    if (value===undefined) return identity;
    if (!governance) throw new CatalogError(403,'Institution administration is restricted.');
    return governance.managementIdentity(identity,value);
  };
  router.get('/conversations',async(req,res)=>res.json(await pages.conversations(identity,req.query)));
  router.get('/conversations/:id/runs',async(req,res)=>res.json(await pages.executions(identity,req.query,canReadRun,publicRun,req.params.id)));
  router.get('/runs',async(req,res)=>res.json(await pages.executions(identity,req.query,canReadRun,publicRun)));
  router.get('/references',async(req,res)=>res.json(await pages.references(identity,req.query)));
  router.get('/evaluations/scenarios',async(req,res)=>res.json(await pages.scenarios(identity,req.query)));
  router.get('/evaluations/results',async(req,res)=>res.json(await pages.results(identity,req.query)));
  router.get('/governance/audit',async(req,res)=>res.json(await pages.audit(await target(req.query.tenant),req.query)));
  router.get('/governance/members',async(req,res)=>res.json(await pages.members(await target(req.query.tenant),req.query)));
  return router;
}
