import { migrateSqlite } from './db/sqlite-migrations.ts';
import type { Database } from './db/database.ts';
import { DatabaseSync } from 'node:sqlite';
import type { Assistant } from './governance.ts';
import type { Skill } from './skills.ts';
import type { Section, Source, Usage } from './provider.ts';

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

  reserve({ tenant, user }: Identity, run: Run, dailyCap: number, limits?:{tenantRuns:number;userRuns:number;assistantRuns?:number;assistantSpend?:number}) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const duplicate = this.get({ tenant, user, role:'admin' },run.id);
      if (duplicate) {
        this.db.exec('ROLLBACK');
        return duplicate;
      }
      const day = run.started.slice(0, 10);
      const current = this.db.prepare('SELECT payload FROM executions WHERE tenant = ? AND started >= ?').all(tenant, day);
      const prior = current.map(row => JSON.parse(String(row.payload)) as Run);
      const active = Number(this.db.prepare("SELECT count(*) AS n FROM executions WHERE tenant=? AND started>=? AND json_extract(payload,'$.status') IN ('queued','running')")
        .get(tenant,new Date(Date.now()-120_000).toISOString())?.n ?? 0);
      const used = prior.reduce((sum, item) => sum + item.reservation, 0);
      const profileRuns = run.assistant ? prior.filter(item => item.assistant?.id === run.assistant?.id) : [];
      const quotaExceeded = limits && (prior.length >= limits.tenantRuns
        || prior.filter(item => item.actor === user).length >= limits.userRuns
        || (limits.assistantRuns !== undefined && profileRuns.length >= limits.assistantRuns)
        || (run.mode === 'openai' && limits.assistantSpend !== undefined
          && profileRuns.reduce((sum,item)=>sum+item.reservation,0)+run.reservation > limits.assistantSpend));
      if (quotaExceeded || active >= 2 || (run.mode === 'openai' && used + run.reservation > dailyCap)) {
        this.db.exec('ROLLBACK');
        return false;
      }
      this.db.prepare('INSERT INTO executions VALUES (?, ?, ?, ?, ?)').run(tenant, user, run.id, run.started, JSON.stringify(run));
      this.db.exec('COMMIT');
      return true;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  requestCancellation(identity:Identity,id:string) {
    const change=this.db.prepare(`INSERT INTO execution_cancellations (tenant,actor,id)
      SELECT tenant,actor,id FROM executions WHERE tenant=? AND actor=? AND id=?
      AND json_extract(payload,'$.status') IN ('queued','running') ON CONFLICT (tenant,actor,id) DO NOTHING`)
      .run(identity.tenant,identity.user,id);
    return Boolean(change.changes) || this.cancelRequested(identity,id);
  }

  cancelRequested(identity:Identity,id:string) {
    return Boolean(this.db.prepare('SELECT 1 FROM execution_cancellations WHERE tenant=? AND actor=? AND id=?')
      .get(identity.tenant,identity.user,id));
  }

  update({ tenant,user }:Identity, run:Run) {
    return this.db.prepare("UPDATE executions SET payload=? WHERE tenant=? AND actor=? AND id=? AND json_extract(payload,'$.status') IN ('queued','running') AND COALESCE(json_extract(payload,'$.leaseOwner'),'')=?")
      .run(JSON.stringify(run),tenant,user,run.id,run.leaseOwner ?? '').changes === 1;
  }

  recover(startup=false) {
    const rows = this.db.prepare(`SELECT tenant, actor, payload FROM executions WHERE json_extract(payload, '$.status') IN ('queued','running')
      AND COALESCE(json_extract(payload,'$.leaseUntil'), '') < ? AND
      (json_extract(payload,'$.leaseUntil') IS NOT NULL OR started < ?)`)
      .all(new Date().toISOString(),new Date(startup ? Date.now()+1 : Date.now()-120_000).toISOString());
    for (const row of rows) {
      const run: Run = JSON.parse(String(row.payload));
      if (run.status === 'queued') run.reservation = 0;
      run.status = 'failed';
      run.transitions?.push({ status:'failed', at:new Date().toISOString() });
      run.error = 'Execution interrupted. Submit the task again to retry.';
      this.update({ tenant: String(row.tenant), user: String(row.actor), role: 'admin' }, run);
    }
  }
}
