import { SqliteDatabase } from './db/sqlite.ts';
import { UsageLedger } from './usage-ledger.ts';
import type { Database, TransactionOptions } from './db/database.ts';
import { CatalogError } from './catalog.ts';
import type { Assistant } from './governance.ts';
import type { Skill } from './skills.ts';
import type { Section, Source, Usage } from './provider.ts';

const LEASE_MS=75_000;

export type Identity = { tenant: string; user: string; role: 'admin' | 'marketer' | 'viewer'; fixtureOperator?:boolean; refresh?:()=>Promise<Identity['role']> };
export type Run = {
  id: string; task: string; parentId: string | null; status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  conversationId?:string; requestHash?:string; tenant?:string; actor?:string; provider?:string;
  attachments?:{id:string;name:string}[];
  retryReservation?:number; leaseOwner?:string; leaseUntil?:string;
  plan?:Skill[]; contextTurns?:string[]; runApproval?:string; purpose?:'evaluation'|'marketing-workflow'; assistant?:Assistant;
  transitions?:{ status:Run['status']; at:string }[];
  trace?:{ skill:string; tools:string[]; duration:number; retries?:number; failureCode?:string; status:'completed'|'failed'|'cancelled' }[];
  skills: string[]; invoked: string[]; tools: string[]; sources: Source[]; sections: Section[];
  usage: Usage[]; started: string; duration: number; erased?:boolean; error: string | null;
  mode: 'fixture' | 'openai'; reservation: number;
};

export class Store {
  db: Database;
  private readonly usageLedger:UsageLedger;

  constructor(path: string | Database,usagePseudonymSecret=process.env.ACUITY_USAGE_PSEUDONYM_SECRET ?? 'fixture-only-usage-pseudonym-v1') {
    this.db=typeof path==='string' ? new SqliteDatabase(path) : path;
    this.usageLedger=new UsageLedger(this.db,usagePseudonymSecret);
  }

  async seed(tenant: string) {
    return this.db.withTenantContext(tenant,()=>this.db.transaction(async()=>{
    const tombstone=await this.db.prepare("SELECT 1 FROM institutions WHERE id=? AND CAST(json_extract(value,'$.offboarded') AS TEXT) IN ('true','1')").get(tenant);
    if (tombstone) return;
    (await this.db.prepare("INSERT OR IGNORE INTO institutions(id,value) VALUES (?,?)").run(tenant,JSON.stringify({id:tenant,fixtureSeedPlaceholder:true})));
    const statement = this.db.prepare('INSERT OR IGNORE INTO knowledge VALUES (?, ?, ?, ?, ?)');
    (await statement.run(tenant, 'demo-policy', 'Enrollment messaging guidelines', 'Synthetic · Approved',
      'Example policy for this sandbox: verify all institutional claims, use consent-based outreach, and route drafts to a human reviewer before external use.'));
    (await statement.run(tenant, 'demo-territory', 'Northbridge territory profile', 'Synthetic · Approved',
      'Northbridge is fictional. In this sample scenario, a public library and a community association are potential information-session partners.'));
    },{tenant}));
  }

  async knowledge({ tenant }: Identity) {
    return (await this.db.prepare('SELECT id, title, kind, body FROM knowledge WHERE tenant = ? ORDER BY title').all(tenant)) as Source[];
  }

  async list({ tenant, user }: Identity, limit = 100): Promise<Run[]> {
    return (await this.db.prepare('SELECT payload FROM executions WHERE tenant = ? AND actor = ? ORDER BY started DESC, rowid DESC LIMIT ?')
      .all(tenant, user, limit)).map(row => JSON.parse(String(row.payload)));
  }

  async get({ tenant, user }: Identity, id: string): Promise<Run | null> {
    const record = (await this.db.prepare('SELECT payload FROM executions WHERE tenant = ? AND actor = ? AND id = ?').get(tenant, user, id));
    return record ? JSON.parse(String(record.payload)) : null;
  }

  async conversationRuns({ tenant, user }: Identity, conversationId:string): Promise<Run[]> {
    return (await this.db.prepare("SELECT payload FROM executions WHERE tenant=? AND actor=? AND json_extract(payload,'$.conversationId')=? ORDER BY started,rowid")
      .all(tenant,user,conversationId)).map(row => JSON.parse(String(row.payload)));
  }

  async recentConversationRuns({ tenant,user }:Identity, conversationId:string, limit:number):Promise<Run[]> {
    return (await this.db.prepare("SELECT payload FROM executions WHERE tenant=? AND actor=? AND json_extract(payload,'$.conversationId')=? AND json_extract(payload,'$.status')='completed' ORDER BY started DESC,rowid DESC LIMIT ?")
      .all(tenant,user,conversationId,limit)).map(row => JSON.parse(String(row.payload)));
  }

  async reserve(identity: Identity, run: Run, dailyCap: number, limits?:{tenantRuns:number;userRuns:number;assistantRuns?:number;assistantSpend?:number},afterInsert?:()=>void|Promise<void>,beforeInsert?:()=>Promise<number|void>) {
    const {tenant,user}=identity;
    return this.db.transaction(async()=>{
      await identity.refresh?.();
      const refreshedCap=await beforeInsert?.();
      if (refreshedCap!==undefined) dailyCap=refreshedCap;
      const duplicate = (await this.get({ tenant, user, role:'admin' },run.id));
      if (duplicate) {
        return duplicate;
      }
      if (run.conversationId) {
        const row=await this.db.prepare('SELECT value FROM conversations WHERE tenant=? AND actor=? AND id=?').get(tenant,user,run.conversationId);
        if (!row) throw new CatalogError(404,'Conversation not found.');
        const conversation=JSON.parse(String(row.value)) as {archived?:boolean;attachments?:{id:string}[]};
        if (conversation.archived) throw new CatalogError(409,'Restore the conversation before adding a turn.');
        if (run.attachments?.some(file=>!conversation.attachments?.some(current=>current.id===file.id))) {
          throw new CatalogError(404,'Attachment not found in this conversation.');
        }
      }
      const day = new Date(run.started.slice(0,10)+'T00:00:00.000Z');
      const nextDay = new Date(day.getTime()+86_400_000);
      const current = (await this.db.prepare('SELECT actor,payload FROM executions WHERE tenant=? AND started>=? AND started<?')
        .all(tenant,day.toISOString(),nextDay.toISOString()));
      const prior = current.map(row => JSON.parse(String(row.payload)) as Run);
      const active = Number((await this.db.prepare("SELECT count(*) AS n FROM executions WHERE tenant=? AND started>=? AND json_extract(payload,'$.status') IN ('queued','running')")
        .get(tenant,new Date(Date.now()-120_000).toISOString()))?.n ?? 0);
      const used = prior.reduce((sum, item) => sum + item.reservation, 0);
      const profileRuns = run.assistant ? prior.filter(item => item.assistant?.id === run.assistant?.id) : [];
      const quotaExceeded = limits && (prior.length >= limits.tenantRuns
        || current.filter(item => item.actor === user).length >= limits.userRuns
        || (limits.assistantRuns !== undefined && profileRuns.length >= limits.assistantRuns)
        || (run.mode === 'openai' && limits.assistantSpend !== undefined
          && profileRuns.reduce((sum,item)=>sum+item.reservation,0)+run.reservation > limits.assistantSpend));
      if (quotaExceeded || active >= 2 || (run.mode === 'openai' && used + run.reservation > dailyCap)) {
        return false;
      }
      if (run.leaseOwner && !run.leaseUntil) run.leaseUntil=new Date((await this.databaseNow())+LEASE_MS).toISOString();
      (await this.db.prepare('INSERT INTO executions VALUES (?, ?, ?, ?, ?)').run(tenant, user, run.id, run.started, JSON.stringify(run)));
      if (run.mode==='openai' && run.reservation>0) await this.usageLedger.append({tenant,actor:user,execution:run.id,eventKey:'reservation',kind:'reservation',
        amountMicros:Math.ceil(run.reservation*1_000_000),currency:'USD',model:run.provider ?? 'unreported',rateCardId:'unavailable',input:0,output:0,cached:0,rateDate:run.started.slice(0,10),occurredAt:run.started});
      await afterInsert?.();
      return true;
    },{tenant});
  }

  transaction<T>(work:()=>Promise<T>,options?:TransactionOptions) {
    return this.db.transaction(work,options);
  }

  async requestCancellation(identity:Identity,id:string) {
    return this.db.transaction(async ()=>{
      await identity.refresh?.();
      const run=(await this.get(identity,id));
      if (!run || !['queued','running'].includes(run.status)) return false;
      (await this.db.prepare(`INSERT INTO execution_cancellations VALUES (?,?,?)
        ON CONFLICT (tenant,actor,id) DO NOTHING`).run(identity.tenant,identity.user,id));
      return true;
    },{tenant:identity.tenant});
  }

  async cancelRequested(identity:Identity,id:string) {
    return Boolean((await this.db.prepare('SELECT 1 FROM execution_cancellations WHERE tenant=? AND actor=? AND id=?')
      .get(identity.tenant,identity.user,id)));
  }

  private async databaseNow() {
    const now=Number((await this.db.prepare("SELECT unixepoch('subsec') * 1000 AS clock").get())?.clock);
    if (!Number.isFinite(now)) throw new Error('The database clock is unavailable.');
    return now;
  }

  async renew(identity:Identity,id:string,owner:string) {
    return this.db.transaction(async ()=>{
      const current=(await this.get(identity,id));
      const now=(await this.databaseNow());
      if (!current || !['queued','running'].includes(current.status) || current.leaseOwner!==owner
          || !current.leaseUntil || Date.parse(current.leaseUntil)<=now || (await this.cancelRequested(identity,id))) return false;
      current.leaseUntil=new Date(now+LEASE_MS).toISOString();
      (await this.persist(identity,current));
      return true;
    },{tenant:identity.tenant});
  }

  private async persist({tenant,user}:Identity,run:Run) {
    const prior=await this.get({tenant,user,role:'admin'},run.id);
    (await this.db.prepare('UPDATE executions SET payload=? WHERE tenant=? AND actor=? AND id=?')
      .run(JSON.stringify(run),tenant,user,run.id));
    if (!prior) return;
    const retryReservation=(run.retryReservation ?? 0)-(prior.retryReservation ?? 0);
    if (retryReservation>0) await this.usageLedger.append({tenant,actor:user,execution:run.id,
      eventKey:'retry-reservation:'+Math.round((run.retryReservation ?? 0)*1_000_000),kind:'reservation',
      amountMicros:Math.ceil(retryReservation*1_000_000),currency:'USD',model:run.provider ?? 'unreported',rateCardId:'unavailable',
      input:0,output:0,cached:0,rateDate:run.started.slice(0,10),occurredAt:new Date().toISOString()});
    const previousKeys=new Set(prior.usage.map((usage,index)=>`${index}:${usage.model}:${usage.input}:${usage.output}:${usage.cached ?? 0}:${usage.rateDate}`));
    for (const [index,usage] of run.usage.entries()) {
      const eventKey=`usage:${index}:${usage.model}:${usage.input}:${usage.output}:${usage.cached ?? 0}:${usage.rateDate}:${usage.rateCardId ?? 'unavailable'}`;
      if (previousKeys.has(`${index}:${usage.model}:${usage.input}:${usage.output}:${usage.cached ?? 0}:${usage.rateDate}`)) continue;
      const amountMicros=Math.round(usage.estimate*1_000_000);
      if (!Number.isSafeInteger(amountMicros) || amountMicros<0) throw new Error('Invalid usage amount.');
      await this.usageLedger.append({tenant,actor:user,execution:run.id,eventKey,kind:'usage',amountMicros,currency:'USD',model:usage.model,
        input:usage.input,output:usage.output,cached:usage.cached ?? 0,rateDate:usage.rateDate,rateCardId:usage.rateCardId ?? 'unavailable',occurredAt:new Date().toISOString(),
        inputRateMicrosPerMTok:usage.inputRateMicrosPerMTok,outputRateMicrosPerMTok:usage.outputRateMicrosPerMTok});
    }
    if (run.status==='completed' && ['queued','running'].includes(prior.status)) {
      const reserved=Math.max(0,Math.ceil((prior.reservation+(prior.retryReservation ?? 0))*1_000_000));
      if (reserved>0) await this.usageLedger.append({tenant,actor:user,execution:run.id,eventKey:'release:final',kind:'release',amountMicros:-reserved,
        currency:'USD',model:run.provider ?? 'unreported',rateCardId:'unavailable',input:0,output:0,cached:0,rateDate:run.started.slice(0,10),occurredAt:new Date().toISOString()});
    }
  }

  reconcileSyntheticUsage(identity:Identity,record:unknown) { return this.usageLedger.reconcileSynthetic(identity,record); }

  async update(identity:Identity,run:Run,authorize?:()=>Promise<unknown>) {
    return this.db.transaction(async ()=>{
      const current=(await this.get(identity,run.id));
      if (!current || !['queued','running'].includes(current.status) || current.leaseOwner!==run.leaseOwner
          || (current.leaseOwner && (!current.leaseUntil || Date.parse(current.leaseUntil)<=(await this.databaseNow())))) return false;
      const cancelled=(await this.cancelRequested(identity,run.id));
      if (!cancelled && authorize) await authorize();
      if (current.leaseOwner && (!current.leaseUntil || Date.parse(current.leaseUntil)<=await this.databaseNow())) return false;
      // Keep the last persisted output if cancellation wins the race with a step.
      if (cancelled && ['queued','running'].includes(run.status)) return false;
      if (cancelled) {
        run.status='cancelled';
        run.error='Execution cancelled.';
        run.sections=current.sections;
        run.sources=current.sources;
        run.transitions=[...(current.transitions ?? []),{status:'cancelled',at:new Date().toISOString()}];
        const last=run.trace?.at(-1);
        run.trace=last?.status==='cancelled' ? [...(current.trace ?? []),last] : current.trace;
      }
      run.leaseUntil=current.leaseUntil;
      (await this.persist(identity,run));
      if (!['queued','running'].includes(run.status)) (await this.db.prepare('DELETE FROM execution_cancellations WHERE tenant=? AND actor=? AND id=?')
        .run(identity.tenant,identity.user,run.id));
      return !cancelled;
    },{tenant:identity.tenant});
  }

  async recover(startup=false) {
    const tenants=await this.db.activeTenants();
    let total=0;
    for (const tenant of tenants) total+=await this.db.withTenantContext(tenant,()=>this.recoverTenant(startup,tenant));
    return total;
  }

  private async recoverTenant(startup=false,tenant:string) {
    const now=(await this.databaseNow());
    const threshold=new Date(startup ? now+1 : now-120_000).toISOString();
    const rows = (await this.db.prepare(`SELECT tenant, actor, id FROM executions WHERE json_extract(payload, '$.status') IN ('queued','running')
      AND tenant=? AND COALESCE(json_extract(payload,'$.leaseUntil'), '') <= ? AND
      (json_extract(payload,'$.leaseUntil') IS NOT NULL OR started < ?) ORDER BY tenant,actor,id LIMIT 100`)
      .all(tenant,new Date(now).toISOString(),threshold));
    let recovered=0;
    for (const row of rows) await this.transaction(async()=>{
      const identity:Identity={tenant:String(row.tenant),user:String(row.actor),role:'admin'};
      const run=(await this.get(identity,String(row.id)));
      if (!run || !['queued','running'].includes(run.status) ||
        (run.leaseUntil ? Date.parse(run.leaseUntil)>(await this.databaseNow()) : run.started>=threshold)) return;
      if (run.status==='queued') run.reservation=0;
      const cancelled=(await this.cancelRequested(identity,run.id));
      run.status=cancelled ? 'cancelled' : 'failed';
      run.transitions?.push({status:run.status,at:new Date().toISOString()});
      run.error=cancelled ? 'Execution cancelled.' : 'Execution interrupted. Submit the task again to retry.';
      (await this.persist(identity,run));
      recovered++;
      if (cancelled) (await this.db.prepare('DELETE FROM execution_cancellations WHERE tenant=? AND actor=? AND id=?')
        .run(identity.tenant,identity.user,run.id));
    },{tenant:String(row.tenant)});
    return recovered;
  }
}
