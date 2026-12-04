import { DatabaseSync } from 'node:sqlite';
import type { Skill } from './skills.ts';
import type { Section, Source, Usage } from './provider.ts';

export type Identity = { tenant: string; user: string; role: 'admin' | 'marketer' | 'viewer' };
export type Run = {
  id: string; task: string; parentId: string | null; status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  conversationId?:string; requestHash?:string; tenant?:string; actor?:string; provider?:string;
  retryReservation?:number;
  plan?:Skill[]; contextTurns?:string[]; runApproval?:string; purpose?:'evaluation';
  transitions?:{ status:Run['status']; at:string }[];
  trace?:{ skill:string; tools:string[]; duration:number; retries?:number; failureCode?:string; status:'completed'|'failed'|'cancelled' }[];
  skills: string[]; invoked: string[]; tools: string[]; sources: Source[]; sections: Section[];
  usage: Usage[]; started: string; duration: number; error: string | null;
  mode: 'fixture' | 'openai'; reservation: number;
};

export class Store {
  db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS executions (
        tenant TEXT NOT NULL, actor TEXT NOT NULL, id TEXT NOT NULL,
        started TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (tenant, actor, id)
      );
      CREATE INDEX IF NOT EXISTS execution_tenant_day ON executions(tenant, started);
      CREATE TABLE IF NOT EXISTS knowledge (
        tenant TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL, kind TEXT NOT NULL,
        body TEXT NOT NULL, PRIMARY KEY (tenant, id)
      );
    `);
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

  reserve({ tenant, user }: Identity, run: Run, dailyCap: number) {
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
      if (active >= 2 || (run.mode === 'openai' && used + run.reservation > dailyCap)) {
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

  update({ tenant,user }:Identity, run:Run) {
    return this.db.prepare("UPDATE executions SET payload=? WHERE tenant=? AND actor=? AND id=? AND json_extract(payload,'$.status') IN ('queued','running')")
      .run(JSON.stringify(run),tenant,user,run.id).changes === 1;
  }

  recover(startup=false) {
    const rows = this.db.prepare("SELECT tenant, actor, payload FROM executions WHERE json_extract(payload, '$.status') IN ('queued','running') AND started < ?")
      .all(new Date(startup ? Date.now()+1 : Date.now()-120_000).toISOString());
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
