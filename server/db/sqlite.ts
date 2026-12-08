import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { DatabaseUnavailable, type Database, type UsageAppend, type Value } from './database.ts';
import { migrateSqlite } from './sqlite-migrations.ts';

/** Keep cross-request statements out of a transaction on SQLite's single handle. */
export class SqliteDatabase implements Database {
  private readonly handle:DatabaseSync;
  private readonly scope=new AsyncLocalStorage<{active:boolean}>();
  private tail:Promise<unknown>=Promise.resolve();
  private pending=0;
  private rejected=0;
  private closing=false;
  constructor(path:string) {
    this.handle=new DatabaseSync(path);
    this.handle.exec('PRAGMA busy_timeout=500; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON;');
    migrateSqlite(this.handle);
  }
  private async withHandle<T>(operation:()=>T|Promise<T>):Promise<T> {
    const current=this.scope.getStore();
    if (current) {
      if (!current.active) throw new DatabaseUnavailable();
      return await operation();
    }
    if (this.closing || this.pending>=64) {
      this.rejected++;
      throw new DatabaseUnavailable();
    }
    this.pending++;
    const result=this.tail.then(operation);
    this.tail=result.catch(()=>{});
    try { return await result; } finally { this.pending--; }
  }
  prepare(sql:string) {
    return {
      all:(...parameters:Value[])=>this.withHandle(()=>this.handle.prepare(sql).all(...parameters)),
      get:(...parameters:Value[])=>this.withHandle(()=>this.handle.prepare(sql).get(...parameters)),
      run:(...parameters:Value[])=>this.withHandle(()=>({changes:Number(this.handle.prepare(sql).run(...parameters).changes)}))
    };
  }
  exec(sql:string) { return this.withHandle(()=>this.handle.exec(sql)); }
  async withTenantContext<T>(_tenant:string | readonly string[],work:()=>Promise<T>) { return work(); }
  async activeTenants() {
    return (await this.prepare(`SELECT tenant FROM executions
      UNION SELECT id AS tenant FROM institutions WHERE COALESCE(CAST(json_extract(value,'$.offboarded') AS TEXT),'false') NOT IN ('true','1')
      ORDER BY tenant`).all()).map(row=>String(row.tenant));
  }
  async appendUsageEvent(event:UsageAppend) {
    const append=async()=>{
      if (event.kind==='usage' && event.rateCardId.startsWith('sha256:')
          && event.inputRateMicrosPerMTok!==undefined && event.outputRateMicrosPerMTok!==undefined) {
        await this.prepare(`INSERT INTO usage_rate_cards(id,provider,model,effective_date,input_rate_micros_per_mtok,output_rate_micros_per_mtok,created_at)
          VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`).run(event.rateCardId,'openai',event.model,event.rateDate,
            event.inputRateMicrosPerMTok,event.outputRateMicrosPerMTok,event.occurredAt);
        const card=await this.prepare('SELECT provider,model,effective_date,input_rate_micros_per_mtok,output_rate_micros_per_mtok FROM usage_rate_cards WHERE id=?').get(event.rateCardId);
        if (!card || card.provider!=='openai' || card.model!==event.model || String(card.effective_date)!==event.rateDate
            || Number(card.input_rate_micros_per_mtok)!==event.inputRateMicrosPerMTok
            || Number(card.output_rate_micros_per_mtok)!==event.outputRateMicrosPerMTok) throw new Error('Immutable usage rate card identity conflict.');
      }
      const result=await this.prepare(`INSERT INTO usage_ledger
        (tenant,subject_hash,execution,event_key,kind,amount_micros,currency,model,rate_card_id,input_tokens,output_tokens,cached_tokens,rate_date,occurred_at,reason)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`)
        .run(event.tenant,event.subjectHash,event.execution,event.eventKey,event.kind,event.amountMicros,event.currency,event.model,
          event.rateCardId,event.inputTokens,event.outputTokens,event.cachedTokens,event.rateDate,event.occurredAt,event.reason ?? null);
      return result.changes===1;
    };
    return this.scope.getStore() ? append() : this.transaction(append);
  }
  transaction<T>(work:()=>Promise<T>,_options?:import('./database.ts').TransactionOptions):Promise<T> {
    if (this.scope.getStore()) return Promise.reject(new Error('Nested database transaction.'));
    return this.withHandle(async()=>{
      this.handle.exec('BEGIN IMMEDIATE');
      const state={active:true};
      try {
        const result=await this.scope.run(state,work);
        this.handle.exec('COMMIT');
        return result;
      } catch(error) {
        this.handle.exec('ROLLBACK');
        throw error;
      } finally { state.active=false; }
    });
  }
  metrics() { return {active:Number(this.pending>0),idle:Number(this.pending===0),waiting:Math.max(0,this.pending-1),rejected:this.rejected}; }
  async close() {
    if (this.closing) return;
    this.closing=true;
    await this.tail;
    this.handle.close();
  }
}
