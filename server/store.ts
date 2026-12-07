import { migrateSqlite } from './db/sqlite-migrations.ts';
import type { Database } from './db/database.ts';
import { DatabaseSync } from 'node:sqlite';
import type { Assistant } from './governance.ts';
import type { Skill } from './skills.ts';
import type { Section, Source, Usage } from './provider.ts';

const LEASE_MS=75_000;

export type Identity = { tenant: string; user: string; role: 'admin' | 'marketer' | 'viewer'; fixtureOperator?:boolean };
export type Run = {
  id: string; task: string; parentId: string | null; status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  conversationId?:string; requestHash?:string; tenant?:string; actor?:string; provider?:string;
  attachments?:{id:string;name:string}[];
  retryReservation?:number; leaseOwner?:string; leaseUntil?:string;
  plan?:Skill[]; contextTurns?:string[]; runApproval?:string; purpose?:'evaluation'|'marketing-workflow'; assistant?:Assistant;
  transitions?:{ status:Run['status']; at:string }[];
  trace?:{ skill:string; tools:string[]; duration:number; retries?:number; failureCode?:string; status:'completed'|'failed'|'cancelled' }[];
  skills: string[]; invoked: string[]; tools: string[]; sources: Source[]; sections: Section[];
  usage: Usage[]; started: string; duration: number; error: string | null;
  mode: 'fixture' | 'openai'; reservation: number;
};

export class Store {
  db: Database;

  constructor(path: string | Database) {
    if (typeof path !== 'string') { this.db=path; return; }
    const db=new DatabaseSync(path);
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
    migrateSqlite(db);
    this.db=db;
  }

  seed(tenant: string) {
    const statement = this.db.prepare('INSERT OR IGNORE INTO knowledge VALUES (?, ?, ?, ?, ?)');
    statement.run(tenant, 'demo-policy', 'Enrollment messaging guidelines', 'Synthetic · Approved',
      'Example policy for this sandbox: verify all institutional claims, use consent-based outreach, and route drafts to a human reviewer before external use.');
    statement.run(tenant, 'demo-territory', 'Northbridge territory profile', 'Synthetic · Approved',
      'Northbridge is fictional. In this sample scenario, a public library and a community association are potential information-session partners.');
  }

  knowledge({ tenant }: Identity) {
    return this.db.prepare('SELECT id, title, kind, body FROM knowledge WHERE tenant = ? ORDER BY title').all(tenant) as Source[];
  }

  list({ tenant, user }: Identity, limit = 100): Run[] {
    return this.db.prepare('SELECT payload FROM executions WHERE tenant = ? AND actor = ? ORDER BY started DESC, rowid DESC LIMIT ?')
      .all(tenant, user, limit).map(row => JSON.parse(String(row.payload)));
  }

  get({ tenant, user }: Identity, id: string): Run | null {
    const record = this.db.prepare('SELECT payload FROM executions WHERE tenant = ? AND actor = ? AND id = ?').get(tenant, user, id);
    return record ? JSON.parse(String(record.payload)) : null;
  }

  conversationRuns({ tenant, user }: Identity, conversationId:string): Run[] {
    return this.db.prepare("SELECT payload FROM executions WHERE tenant=? AND actor=? AND json_extract(payload,'$.conversationId')=? ORDER BY started,rowid")
      .all(tenant,user,conversationId).map(row => JSON.parse(String(row.payload)));
  }

  recentConversationRuns({ tenant,user }:Identity, conversationId:string, limit:number):Run[] {
    return this.db.prepare("SELECT payload FROM executions WHERE tenant=? AND actor=? AND json_extract(payload,'$.conversationId')=? AND json_extract(payload,'$.status')='completed' ORDER BY started DESC,rowid DESC LIMIT ?")
      .all(tenant,user,conversationId,limit).map(row => JSON.parse(String(row.payload)));
  }

  reserve({ tenant, user }: Identity, run: Run, dailyCap: number, limits?:{tenantRuns:number;userRuns:number;assistantRuns?:number;assistantSpend?:number},afterInsert?:()=>void) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const duplicate = this.get({ tenant, user, role:'admin' },run.id);
      if (duplicate) {
        this.db.exec('ROLLBACK');
        return duplicate;
      }
      const day = new Date(run.started.slice(0,10)+'T00:00:00.000Z');
      const nextDay = new Date(day.getTime()+86_400_000);
      const current = this.db.prepare('SELECT actor,payload FROM executions WHERE tenant=? AND started>=? AND started<?')
        .all(tenant,day.toISOString(),nextDay.toISOString());
      const prior = current.map(row => JSON.parse(String(row.payload)) as Run);
      const active = Number(this.db.prepare("SELECT count(*) AS n FROM executions WHERE tenant=? AND started>=? AND json_extract(payload,'$.status') IN ('queued','running')")
        .get(tenant,new Date(Date.now()-120_000).toISOString())?.n ?? 0);
      const used = prior.reduce((sum, item) => sum + item.reservation, 0);
      const profileRuns = run.assistant ? prior.filter(item => item.assistant?.id === run.assistant?.id) : [];
      const quotaExceeded = limits && (prior.length >= limits.tenantRuns
        || current.filter(item => item.actor === user).length >= limits.userRuns
        || (limits.assistantRuns !== undefined && profileRuns.length >= limits.assistantRuns)
        || (run.mode === 'openai' && limits.assistantSpend !== undefined
          && profileRuns.reduce((sum,item)=>sum+item.reservation,0)+run.reservation > limits.assistantSpend));
      if (quotaExceeded || active >= 2 || (run.mode === 'openai' && used + run.reservation > dailyCap)) {
        this.db.exec('ROLLBACK');
        return false;
      }
      if (run.leaseOwner && !run.leaseUntil) run.leaseUntil=new Date(this.databaseNow()+LEASE_MS).toISOString();
      this.db.prepare('INSERT INTO executions VALUES (?, ?, ?, ?, ?)').run(tenant, user, run.id, run.started, JSON.stringify(run));
      afterInsert?.();
      this.db.exec('COMMIT');
      return true;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  transaction<T>(operation:()=>T):T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result=operation();
      this.db.exec('COMMIT');
      return result;
    } catch(error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  requestCancellation(identity:Identity,id:string) {
    return this.transaction(()=>{
      const run=this.get(identity,id);
      if (!run || !['queued','running'].includes(run.status)) return false;
      this.db.prepare(`INSERT INTO execution_cancellations VALUES (?,?,?)
        ON CONFLICT (tenant,actor,id) DO NOTHING`).run(identity.tenant,identity.user,id);
      return true;
    });
  }

  cancelRequested(identity:Identity,id:string) {
    return Boolean(this.db.prepare('SELECT 1 FROM execution_cancellations WHERE tenant=? AND actor=? AND id=?')
      .get(identity.tenant,identity.user,id));
  }

  private databaseNow() {
    const now=Number(this.db.prepare("SELECT unixepoch('subsec') * 1000 AS clock").get()?.clock);
    if (!Number.isFinite(now)) throw new Error('The database clock is unavailable.');
    return now;
  }

  renew(identity:Identity,id:string,owner:string) {
    return this.transaction(()=>{
      const current=this.get(identity,id);
      const now=this.databaseNow();
      if (!current || !['queued','running'].includes(current.status) || current.leaseOwner!==owner
          || !current.leaseUntil || Date.parse(current.leaseUntil)<=now || this.cancelRequested(identity,id)) return false;
      current.leaseUntil=new Date(now+LEASE_MS).toISOString();
      this.persist(identity,current);
      return true;
    });
  }

  private persist({tenant,user}:Identity,run:Run) {
    this.db.prepare('UPDATE executions SET payload=? WHERE tenant=? AND actor=? AND id=?')
      .run(JSON.stringify(run),tenant,user,run.id);
  }

  update(identity:Identity,run:Run) {
    return this.transaction(()=>{
      const current=this.get(identity,run.id);
      if (!current || !['queued','running'].includes(current.status) || current.leaseOwner!==run.leaseOwner
          || (current.leaseOwner && (!current.leaseUntil || Date.parse(current.leaseUntil)<=this.databaseNow()))) return false;
      const cancelled=this.cancelRequested(identity,run.id);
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
      this.persist(identity,run);
      if (!['queued','running'].includes(run.status)) this.db.prepare('DELETE FROM execution_cancellations WHERE tenant=? AND actor=? AND id=?')
        .run(identity.tenant,identity.user,run.id);
      return !cancelled;
    });
  }

  recover(startup=false) {
    const now=this.databaseNow();
    const threshold=new Date(startup ? now+1 : now-120_000).toISOString();
    const rows = this.db.prepare(`SELECT tenant, actor, id FROM executions WHERE json_extract(payload, '$.status') IN ('queued','running')
      AND COALESCE(json_extract(payload,'$.leaseUntil'), '') <= ? AND
      (json_extract(payload,'$.leaseUntil') IS NOT NULL OR started < ?)`)
      .all(new Date(now).toISOString(),threshold);
    for (const row of rows) this.transaction(()=>{
      const identity:Identity={tenant:String(row.tenant),user:String(row.actor),role:'admin'};
      const run=this.get(identity,String(row.id));
      if (!run || !['queued','running'].includes(run.status) ||
        (run.leaseUntil ? Date.parse(run.leaseUntil)>this.databaseNow() : run.started>=threshold)) return;
      if (run.status==='queued') run.reservation=0;
      const cancelled=this.cancelRequested(identity,run.id);
      run.status=cancelled ? 'cancelled' : 'failed';
      run.transitions?.push({status:run.status,at:new Date().toISOString()});
      run.error=cancelled ? 'Execution cancelled.' : 'Execution interrupted. Submit the task again to retry.';
      this.persist(identity,run);
      if (cancelled) this.db.prepare('DELETE FROM execution_cancellations WHERE tenant=? AND actor=? AND id=?')
        .run(identity.tenant,identity.user,run.id);
    });
  }
}
