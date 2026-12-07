import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, types, type PoolClient } from 'pg';
import { DatabaseUnavailable, type Database, type Row, type TransactionOptions, type Value } from './database.ts';
import { localPostgresUrl } from './local-url.ts';
import { migratePostgres } from './postgres.ts';
import { postgresSql } from './postgres-sql.ts';

type Lease={client:PoolClient;active:boolean};
type PoolOptions={
  max?:number; queued?:number; acquireMs?:number; statementMs?:number; transactionMs?:number;
  diagnostic?:(event:string)=>void;
};
const JSON_TYPES={getTypeParser(oid:number,format?:'text'|'binary') {
  return oid===114 || oid===3802 ? (value:string)=>value : types.getTypeParser(oid,format);
}};

export class PostgresDatabase implements Database {
  private readonly pool:Pool;
  private readonly scope=new AsyncLocalStorage<Lease>();
  private readonly max:number;
  private readonly queued:number;
  private readonly transactionMs:number;
  private outstanding=0;
  private rejected=0;
  private closing=false;
  private constructor(connectionString:string,options:PoolOptions) {
    this.max=options.max ?? 6;
    this.queued=options.queued ?? 24;
    this.transactionMs=options.transactionMs ?? 8_000;
    this.pool=new Pool({connectionString,max:this.max,connectionTimeoutMillis:options.acquireMs ?? 1_200,
      statement_timeout:options.statementMs ?? 2_000,lock_timeout:options.statementMs ?? 2_000,
      idle_in_transaction_session_timeout:this.transactionMs,application_name:'acuity-fixture',
      idleTimeoutMillis:15_000,maxLifetimeSeconds:300,types:JSON_TYPES});
    this.pool.on('error',()=>options.diagnostic?.('database_idle_connection_lost'));
  }
  static settings(env:NodeJS.ProcessEnv):PoolOptions {
    const numbers=(key:string,fallback:number,min:number,max:number)=>{
      const value=env[key];
      if (value===undefined) return fallback;
      const parsed=Number(value);
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed<min || parsed>max) {
        throw new Error('Invalid database limit '+key+'.');
      }
      return parsed;
    };
    return {max:numbers('ACUITY_DB_POOL_MAX',6,2,24),queued:numbers('ACUITY_DB_POOL_QUEUE',24,0,96),
      acquireMs:numbers('ACUITY_DB_ACQUIRE_MS',1200,100,5000),
      statementMs:numbers('ACUITY_DB_STATEMENT_MS',2000,100,10000),
      transactionMs:numbers('ACUITY_DB_TRANSACTION_MS',8000,1000,30000)};
  }
  static async open(value:string|undefined,options:PoolOptions={}) {
    const database=new PostgresDatabase(localPostgresUrl(value),options);
    try { await migratePostgres(database.pool); return database; }
    catch(error) { await database.close();throw error; }
  }
  private async withClient<T>(work:(client:PoolClient)=>Promise<T>) {
    if (this.closing || this.outstanding>=this.max+this.queued) {
      this.rejected++;
      throw new DatabaseUnavailable();
    }
    this.outstanding++;
    let client:PoolClient|undefined;
    let destroy=false;
    const disconnected=()=>{destroy=true;};
    try {
      try { client=await this.pool.connect(); }
      catch { this.rejected++;throw new DatabaseUnavailable(); }
      client.on('error',disconnected);
      return await work(client);
    } catch(error) {
      const code=(error as {code?:string})?.code;
      if (code?.startsWith('08') || code==='57P01' || code==='25P03' || code==='25P04' || code?.startsWith('ECONN')) {
        destroy=true;
        throw new DatabaseUnavailable();
      }
      if (code==='57014' || code==='55P03') throw new DatabaseUnavailable();
      throw error;
    } finally {
      client?.removeListener('error',disconnected);
      client?.release(destroy);
      this.outstanding--;
    }
  }
  private query(sql:string,parameters:Value[]) {
    const lease=this.scope.getStore();
    if (lease) {
      if (!lease.active) return Promise.reject(new DatabaseUnavailable());
      return lease.client.query<Row>(sql,parameters);
    }
    return this.withClient(client=>client.query<Row>(sql,parameters));
  }
  prepare(sql:string) {
    const query=postgresSql(sql);
    return {
      all:async(...parameters:Value[])=>(await this.query(query,parameters)).rows,
      get:async(...parameters:Value[])=>(await this.query(query,parameters)).rows[0],
      run:async(...parameters:Value[])=>({changes:(await this.query(query,parameters)).rowCount ?? 0})
    };
  }
  async exec(sql:string) { await this.query(sql,[]); }
  transaction<T>(work:()=>Promise<T>,options:TransactionOptions={}) {
    if (this.scope.getStore()) return Promise.reject(new Error('Nested database transaction.'));
    const keys=typeof options.tenant==='string' ? [options.tenant] : [...new Set(options.tenant ?? [])].sort();
    return this.withClient(async client=>{
      const lease={client,active:true};
      let deadlineTimer:ReturnType<typeof setTimeout>|undefined;
      await client.query('BEGIN');
      try {
        // PostgreSQL 16 requires an application-side deadline for the whole transaction.
        // SQL statement and idle-in-transaction deadlines also run on the server.
        const deadline=performance.now()+this.transactionMs;
        for (const key of keys) {
          await client.query("SELECT pg_advisory_xact_lock(hashtextextended('acuity:tenant:' || $1,0))",[key]);
        }
        const timedOut=new Promise<never>((_resolve,reject)=>{
          deadlineTimer=setTimeout(()=>{
            lease.active=false;
            reject(new DatabaseUnavailable());
          },Math.max(0,deadline-performance.now()));
        });
        const result=await Promise.race([this.scope.run(lease,work),timedOut]);
        if (performance.now()>=deadline) throw new DatabaseUnavailable();
        await client.query('COMMIT');
        return result;
      } catch(error) {
        try { await client.query('ROLLBACK'); }
        catch { throw Object.assign(new DatabaseUnavailable(),{code:'08006'}); }
        throw error;
      } finally { clearTimeout(deadlineTimer);lease.active=false; }
    });
  }
  metrics() { return {active:this.pool.totalCount-this.pool.idleCount,idle:this.pool.idleCount,waiting:this.pool.waitingCount,rejected:this.rejected}; }
  async close() {
    if (this.closing) return;
    this.closing=true;
    await this.pool.end();
  }
}
