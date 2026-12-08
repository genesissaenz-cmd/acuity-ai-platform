import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { DatabaseUnavailable, type Database, type Value } from './database.ts';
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
  transaction<T>(work:()=>Promise<T>):Promise<T> {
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
