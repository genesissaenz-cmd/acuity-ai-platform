import { createHmac, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { CatalogError, type Conversation, type Reference } from './catalog.ts';
import type { Database, Row, Value } from './db/database.ts';
import type { Identity, Run } from './store.ts';

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const PAGE_SIZE=25;
const MAX_EXPORT_BYTES=1_048_576;
const DAY_MS=86_400_000;

type Policy={archivedConversationDays:number|null;archivedReferenceDays:number|null};
type LifecycleIdentity=Identity & {refresh?:()=>Promise<unknown>};
type StoredRun=Run & {erased?:boolean};
type StoredConversation=Conversation & {archivedAt?:string};
const emptyPolicy:Policy={archivedConversationDays:null,archivedReferenceDays:null};
const isUuid=(value:string)=>uuid.test(value);

const exportsByCollection={
  members:{table:'institution_members',key:'id',column:'value'},
  assistants:{table:'assistant_profiles',key:'id',column:'value'},
  skills:{table:'studio_skills',key:'id',column:'value'},
  references:{table:'studio_references',key:'id',column:'value'},
  evaluationScenarios:{table:'evaluation_scenarios',key:'id',column:'value'},
  evaluationResults:{table:'evaluation_results',key:'id',column:'value'},
  campaigns:{table:'marketing_workflows',key:'id',column:'value'},
  audit:{table:'studio_audit',key:'rowid',column:'value'},
  executionLedger:{table:'executions',key:'rowid',column:'payload'}
} as const;
type ExportCollection=keyof typeof exportsByCollection;

function confirmed(value:unknown,target:string) {
  if (value!==target) throw new CatalogError(400,'Enter the exact record identifier to confirm this action.');
}
function checkedId(value:string) {
  if (!isUuid(value)) throw new CatalogError(404,'Record not found.');
  return value;
}
function parse<T>(row:Row,column='value'):T {
  return JSON.parse(String(row[column])) as T;
}
function days(value:unknown) {
  if (value===null) return null;
  if (typeof value!=='number' || !Number.isInteger(value) || value<1 || value>36_500) {
    throw new CatalogError(400,'Use a whole number of days or leave the policy disabled.');
  }
  return value;
}
function withoutContent(run:StoredRun) {
  return {
    ...run,erased:true,task:'[Removed]',requestHash:undefined,plan:[],sections:[],attachments:[],error:null,
    assistant:run.assistant ? {id:run.assistant.id,version:run.assistant.version,name:'[Removed]'} : undefined,
    sources:(run.sources ?? []).map(({ id,version,origin })=>({id,version,origin,title:'[Removed]',kind:'Removed',body:''}))
  };
}

export class Lifecycle {
  private readonly db:Database;
  private readonly identity:LifecycleIdentity;

  constructor(db:Database,identity:LifecycleIdentity) {
    this.db=db;
    this.identity=identity;
  }

  private get tenant() { return this.identity.tenant; }
  private get actor() { return this.identity.user; }

  private async authorized(admin=false) {
    await this.identity.refresh?.();
    if (admin && this.identity.role!=='admin') throw new CatalogError(403,'Administrator permission required.');
  }
  private async change<T>(work:()=>Promise<T>,admin=false) {
    return this.db.transaction(async()=>{
      await this.authorized(admin);
      return work();
    },{tenant:this.tenant});
  }
  private async audit(action:string,target:string,actor=this.actor) {
    await this.db.prepare('INSERT INTO studio_audit (tenant,value) VALUES (?,?)')
      .run(this.tenant,JSON.stringify({actor,action,target,time:new Date().toISOString()}));
  }
  private async conversation(actor:string,id:string) {
    const row=await this.db.prepare('SELECT value FROM conversations WHERE tenant=? AND actor=? AND id=?')
      .get(this.tenant,actor,id);
    if (!row) throw new CatalogError(404,'Conversation not found.');
    return parse<StoredConversation>(row);
  }
  private async assertNoLiveRuns(actor?:string,conversation?:string) {
    const predicate=actor===undefined ? '' : " AND actor=? AND json_extract(payload,'$.conversationId')=?";
    const parameters:Value[]=actor===undefined ? [this.tenant] : [this.tenant,actor,conversation ?? ''];
    const active=await this.db.prepare(`SELECT 1 FROM executions WHERE tenant=?${predicate}
      AND json_extract(payload,'$.status') IN ('queued','running') LIMIT 1`).get(...parameters);
    if (active) throw new CatalogError(409,'Wait for affected executions to finish or cancel them before proceeding.');
  }

  private async redactRuns(matches:(run:StoredRun)=>boolean,scope?:{actor:string;conversation:string}) {
    // History can only point to a previously admitted execution. Scan in admission order
    // to remove later turns derived from an erased execution without retaining run bodies.
    const scoped=scope ? " AND actor=? AND json_extract(payload,'$.conversationId')=?" : '';
    const where:Value[]=scope ? [this.tenant,scope.actor,scope.conversation] : [this.tenant];
    const read=this.db.prepare(`SELECT rowid AS cursor,actor,id,payload FROM executions
      WHERE tenant=?${scoped} AND rowid>? ORDER BY rowid LIMIT ?`);
    const update=this.db.prepare('UPDATE executions SET payload=? WHERE tenant=? AND actor=? AND id=?');
    const related=new Set<string>();
    let cursor='0';
    let removed=0;
    for (;;) {
      const rows=await read.all(...where,cursor,100);
      for (const row of rows) {
        const run=parse<StoredRun>(row,'payload');
        const actor=String(row.actor);
        if (matches(run) || (run.contextTurns ?? []).some(id=>related.has(JSON.stringify([actor,id])))) {
          related.add(JSON.stringify([actor,row.id]));
          if (!run.erased) {
            await update.run(JSON.stringify(withoutContent(run)),this.tenant,actor,row.id);
            removed++;
          }
        }
      }
      if (rows.length<100) return removed;
      cursor=String(rows.at(-1)?.cursor);
    }
  }

  private async removeConversation(actor:string,id:string,action:string) {
    await this.assertNoLiveRuns(actor,id);
    const scrubbed=await this.redactRuns(()=>true,{actor,conversation:id});
    await this.db.prepare('DELETE FROM conversations WHERE tenant=? AND actor=? AND id=?').run(this.tenant,actor,id);
    await this.audit(action,id);
    return {removed:true,scrubbed};
  }
  deleteConversation(id:string,confirmation:unknown) {
    checkedId(id);
    confirmed(confirmation,id);
    return this.change(async()=>{
      await this.conversation(this.actor,id);
      return this.removeConversation(this.actor,id,'privacy.conversation.delete');
    });
  }
  deleteAttachment(conversationId:string,id:string,confirmation:unknown) {
    checkedId(conversationId);
    checkedId(id);
    confirmed(confirmation,id);
    return this.change(async()=>{
      const conversation=await this.conversation(this.actor,conversationId);
      if (!conversation.attachments?.some(item=>item.id===id)) throw new CatalogError(404,'Attachment not found.');
      await this.assertNoLiveRuns(this.actor,conversationId);
      const scrubbed=await this.redactRuns(run=>Boolean(run.attachments?.some(item=>item.id===id)),
        {actor:this.actor,conversation:conversationId});
      conversation.attachments=conversation.attachments.filter(item=>item.id!==id);
      await this.db.prepare('UPDATE conversations SET value=? WHERE tenant=? AND actor=? AND id=?')
        .run(JSON.stringify(conversation),this.tenant,this.actor,conversationId);
      await this.audit('privacy.attachment.delete',id);
      return {removed:true,scrubbed};
    });
  }

  private async removeReference(id:string,action:string) {
    const record=await this.db.prepare(`SELECT value FROM studio_references
      WHERE tenant=? AND id=? AND json_extract(value,'$.status')<>'draft' ORDER BY version DESC LIMIT 1`).get(this.tenant,id);
    const exists=record ?? await this.db.prepare('SELECT value FROM studio_references WHERE tenant=? AND id=? LIMIT 1').get(this.tenant,id);
    if (!exists) throw new CatalogError(404,'Reference not found.');
    if (record && parse<Reference>(record).status!=='archived') throw new CatalogError(409,'Archive the published reference before deleting it.');
    await this.assertNoLiveRuns();
    const scrubbed=await this.redactRuns(run=>(run.sources ?? []).some(item=>item.id===id));
    await this.db.prepare('DELETE FROM studio_references WHERE tenant=? AND id=?').run(this.tenant,id);
    await this.audit(action,id);
    return {removed:true,scrubbed};
  }
  deleteReference(id:string,confirmation:unknown) {
    checkedId(id);
    confirmed(confirmation,id);
    return this.change(()=>this.removeReference(id,'privacy.reference.delete'),true);
  }

  private async readPolicy() {
    const row=await this.db.prepare('SELECT value FROM lifecycle_policies WHERE tenant=?').get(this.tenant);
    return row ? parse<Policy>(row) : emptyPolicy;
  }
  async policy() {
    await this.authorized(true);
    return this.readPolicy();
  }
  setPolicy(raw:Record<string,unknown>) {
    confirmed(raw?.confirmation,this.tenant);
    const policy:Policy={archivedConversationDays:days(raw?.archivedConversationDays),archivedReferenceDays:days(raw?.archivedReferenceDays)};
    return this.change(async()=>{
      await this.db.prepare('INSERT INTO lifecycle_policies (tenant,value) VALUES (?,?) ON CONFLICT(tenant) DO UPDATE SET value=excluded.value')
        .run(this.tenant,JSON.stringify(policy));
      await this.audit('privacy.retention.configure',this.tenant);
      return policy;
    },true);
  }
  applyRetention(confirmation:unknown,now=new Date()) {
    confirmed(confirmation,this.tenant);
    return this.change(async()=>{
      const policy=await this.readPolicy();
      const cutoff=(count:number)=>new Date(now.getTime()-count*DAY_MS).toISOString();
      let conversations=0;
      let references=0;
      const conversationsDue=policy.archivedConversationDays===null ? [] : await this.db.prepare(`
        SELECT actor,id FROM conversations c WHERE tenant=? AND json_extract(value,'$.archivedAt')<=?
        AND CAST(json_extract(value,'$.archived') AS TEXT) IN ('true','1')
        AND NOT EXISTS (SELECT 1 FROM executions e WHERE e.tenant=c.tenant AND e.actor=c.actor
          AND json_extract(e.payload,'$.conversationId')=c.id AND json_extract(e.payload,'$.status') IN ('queued','running'))
        ORDER BY rowid LIMIT ?`).all(this.tenant,cutoff(policy.archivedConversationDays),PAGE_SIZE);
      const referencesDue=policy.archivedReferenceDays===null ? [] : await this.db.prepare(`
        SELECT id FROM studio_references r WHERE tenant=? AND json_extract(value,'$.status')='archived'
        AND json_extract(value,'$.archivedAt')<=? AND NOT EXISTS (SELECT 1 FROM studio_references newer
          WHERE newer.tenant=r.tenant AND newer.id=r.id AND newer.version>r.version AND json_extract(newer.value,'$.status')<>'draft')
        AND NOT EXISTS (SELECT 1 FROM executions WHERE tenant=r.tenant AND json_extract(payload,'$.status') IN ('queued','running'))
        ORDER BY id LIMIT ?`).all(this.tenant,cutoff(policy.archivedReferenceDays),PAGE_SIZE);
      for (const row of conversationsDue) {
        await this.removeConversation(String(row.actor),String(row.id),'privacy.retention.conversation');
        conversations++;
      }
      for (const row of referencesDue) {
        if (!isUuid(String(row.id))) continue;
        await this.removeReference(String(row.id),'privacy.retention.reference');
        references++;
      }
      await this.audit('privacy.retention.apply',this.tenant);
      return {conversations,references,mayHaveMore:conversationsDue.length===PAGE_SIZE || referencesDue.length===PAGE_SIZE};
    },true);
  }

  export(collection:unknown,confirmation:unknown,cursor:unknown) {
    confirmed(confirmation,this.tenant);
    if (typeof collection!=='string' || !Object.hasOwn(exportsByCollection,collection)) {
      throw new CatalogError(400,'Choose a supported collection to export.');
    }
    return this.change(async()=>{
      const {table,key,column}=exportsByCollection[collection as ExportCollection];
      const numeric=key==='rowid';
      const reference=collection==='references';
      const isValidMarker=(value:string)=>(
        numeric ? /^\d{1,18}$/ : reference ? /^[a-zA-Z0-9_-]{1,120}:\d{1,10}$/ : /^[a-zA-Z0-9_-]{1,120}$/
      ).test(value);
      let after=numeric ? '0' : '';
      let upper:string|undefined;
      if (cursor!==undefined && cursor!==null) {
        try {
          if (typeof cursor!=='string' || cursor.length>400 || !/^[a-zA-Z0-9_-]+$/.test(cursor)) throw new Error();
          const decoded:unknown=JSON.parse(Buffer.from(cursor,'base64url').toString('utf8'));
          if (!Array.isArray(decoded) || decoded.length!==4 || decoded[0]!==this.tenant || decoded[1]!==collection
              || typeof decoded[2]!=='string' || !isValidMarker(decoded[2])
              || (numeric && (typeof decoded[3]!=='string' || !isValidMarker(decoded[3])))
              || (!numeric && decoded[3]!==null)) throw new Error();
          after=decoded[2];
          upper=decoded[3] ?? undefined;
        } catch {
          throw new CatalogError(400,'Invalid export cursor.');
        }
      }
      if (numeric && upper===undefined) {
        const row=await this.db.prepare(`SELECT MAX(${key}) AS maximum FROM ${table} WHERE tenant=?`).get(this.tenant);
        upper=String(row?.maximum ?? '0');
      }
      let rows:Row[];
      if (reference) {
        const [id,version='0']=after.split(':');
        rows=await this.db.prepare(`SELECT id || ':' || CAST(version AS TEXT) AS cursor,value FROM studio_references
          WHERE tenant=? AND (id>? OR (id=? AND version>?)) ORDER BY id,version LIMIT ?`)
          .all(this.tenant,id,id,Number(version),PAGE_SIZE+1);
      } else {
        const watermark=numeric ? ` AND ${key}<=?` : '';
        const values:Value[]=numeric ? [this.tenant,after,upper ?? '0'] : [this.tenant,after];
        rows=await this.db.prepare(`SELECT ${key} AS cursor,${column} FROM ${table}
          WHERE tenant=? AND ${key}>?${watermark} ORDER BY ${key} LIMIT ?`).all(...values,PAGE_SIZE+1);
      }
      let bytes=0;
      let read=0;
      const records:unknown[]=[];
      for (const row of rows.slice(0,PAGE_SIZE)) {
        const value=collection==='executionLedger' ? this.executionLedger(parse<StoredRun>(row,column)) : parse<unknown>(row,column);
        bytes+=Buffer.byteLength(JSON.stringify(value));
        if (bytes>MAX_EXPORT_BYTES) break;
        records.push(value);
        read++;
      }
      if (!read && rows.length) throw new CatalogError(413,'The first record exceeds the export size limit.');
      await this.audit('privacy.export',collection);
      const next=rows.length>read ? Buffer.from(JSON.stringify([this.tenant,collection,String(rows[read-1].cursor),upper ?? null])).toString('base64url') : null;
      return {collection,records,next};
    },true);
  }
  private executionLedger(run:StoredRun) {
    const {id,actor,started,duration,status,mode,provider,usage,reservation,contextTurns}=run;
    return {id,actor,started,duration,status,mode,provider,usage,reservation,contextTurns,erased:Boolean(run.erased)};
  }

  offboard(confirmation:unknown) {
    confirmed(confirmation,this.tenant);
    return this.change(async()=>{
      await this.assertNoLiveRuns();
      const unresolved=await this.db.prepare(`SELECT execution FROM usage_ledger WHERE tenant=? AND kind IN ('reservation','release')
        GROUP BY execution HAVING SUM(amount_micros)>0 LIMIT 1`).get(this.tenant);
      if (unresolved) throw new CatalogError(409,'Reconcile unresolved usage reservations before offboarding this institution.');
      const purge=['execution_cancellations','evaluation_results','evaluation_scenarios','conversations','executions',
        'knowledge','studio_references','studio_skills','assistant_profiles','marketing_workflows','institution_members','lifecycle_policies','request_quotas'] as const;
      for (const table of purge) await this.db.prepare(`DELETE FROM ${table} WHERE tenant=?`).run(this.tenant);
      const secret=randomBytes(32);
      const pseudonym=(value:string)=>createHmac('sha256',secret).update(value).digest('hex').slice(0,32);
      const auditRows=this.db.prepare('SELECT rowid AS cursor,value FROM studio_audit WHERE tenant=? AND rowid>? ORDER BY rowid LIMIT 100');
      const redact=this.db.prepare('UPDATE studio_audit SET value=? WHERE tenant=? AND rowid=?');
      let cursor='0';
      for (;;) {
        const rows=await auditRows.all(this.tenant,cursor);
        for (const row of rows) {
          const { actor,action,target,time }=parse<{actor:string;action:string;target:string;time:string}>(row);
          await redact.run(JSON.stringify({actor:pseudonym(String(actor ?? '')),action,target:pseudonym(String(target ?? '')),time}),this.tenant,row.cursor);
        }
        if (rows.length<100) break;
        cursor=String(rows.at(-1)?.cursor);
      }
      await this.audit('privacy.tenant.offboard',pseudonym(this.tenant),pseudonym(this.actor));
      const record={id:this.tenant,name:'Offboarded institution',description:'',governance:'',active:false,offboarded:true,domains:[],
        skills:[],tools:[],references:[],dailyRuns:0,dailySpend:0};
      await this.db.prepare('UPDATE institutions SET value=? WHERE id=?').run(JSON.stringify(record),this.tenant);
      return {offboarded:true};
    },true);
  }
}

export function lifecycleRouter(db:Database,identity:LifecycleIdentity) {
  const router=Router();
  const lifecycle=new Lifecycle(db,identity);
  router.get('/retention',async (_req,res)=>res.json(await lifecycle.policy()));
  router.post('/retention',async (req,res)=>res.json(await lifecycle.setPolicy(req.body)));
  router.post('/retention/apply',async (req,res)=>res.json(await lifecycle.applyRetention(req.body?.confirmation)));
  router.post('/conversations/:id/delete',async (req,res)=>res.json(await lifecycle.deleteConversation(req.params.id,req.body?.confirmation)));
  router.post('/conversations/:id/attachments/:attachment/delete',async (req,res)=>
    res.json(await lifecycle.deleteAttachment(req.params.id,req.params.attachment,req.body?.confirmation)));
  router.post('/references/:id/delete',async (req,res)=>res.json(await lifecycle.deleteReference(req.params.id,req.body?.confirmation)));
  router.post('/export',async (req,res)=>res.json(await lifecycle.export(req.body?.collection,req.body?.confirmation,req.body?.cursor)));
  router.post('/offboard',async (req,res)=>res.json(await lifecycle.offboard(req.body?.confirmation)));
  return router;
}
