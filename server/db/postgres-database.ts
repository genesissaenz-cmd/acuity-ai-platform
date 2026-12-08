import { AsyncLocalStorage } from 'node:async_hooks';
import { createHmac, randomUUID } from 'node:crypto';
import { Pool, types, type PoolClient } from 'pg';
import { DatabaseUnavailable, type Database, type Row, type TransactionOptions, type UsageAppend, type Value } from './database.ts';
import { localPostgresUrl } from './local-url.ts';
import { postgresConnectionUrl, type PostgresConnectionMode } from './connection-url.ts';
import { postgresSql } from './postgres-sql.ts';
import { verifyPostgresSecurity } from './postgres-verification.ts';

type Lease={client:PoolClient;active:boolean};
type PoolOptions={
  max?:number; queued?:number; acquireMs?:number; statementMs?:number; transactionMs?:number;
  contextSecret?:string;expectedRole?:'acuity_runtime'|'acuity_reporting';diagnostic?:(event:string)=>void;
  connectionMode?:PostgresConnectionMode;
};
const JSON_TYPES={getTypeParser(oid:number,format?:'text'|'binary') {
  return oid===114 || oid===3802 ? (value:string)=>value : types.getTypeParser(oid,format);
}};

export class PostgresDatabase implements Database {
  private readonly pool:Pool;
  private readonly scope=new AsyncLocalStorage<Lease>();
  private readonly tenantScope=new AsyncLocalStorage<readonly string[]>();
  private readonly contextSecret:string|undefined;
  private readonly expectedRole:'acuity_runtime'|'acuity_reporting';
  private readonly max:number;
  private readonly queued:number;
  private readonly transactionMs:number;
  private outstanding=0;
  private rejected=0;
  private closing=false;
  private constructor(connectionString:string,options:PoolOptions,ssl?:false) {
    this.max=options.max ?? 6;
    this.queued=options.queued ?? 24;
    this.transactionMs=options.transactionMs ?? 8_000;
    this.contextSecret=options.contextSecret;
    this.expectedRole=options.expectedRole ?? 'acuity_runtime';
    this.pool=new Pool({connectionString,...(ssl===false?{ssl:false}:{}),max:this.max,connectionTimeoutMillis:options.acquireMs ?? 1_200,
      statement_timeout:options.statementMs ?? 2_000,lock_timeout:options.statementMs ?? 2_000,
      idle_in_transaction_session_timeout:this.transactionMs,application_name:'acuity-app',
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
    return {contextSecret:env.ACUITY_DB_CONTEXT_SECRET,max:numbers('ACUITY_DB_POOL_MAX',6,2,24),queued:numbers('ACUITY_DB_POOL_QUEUE',24,0,96),
      acquireMs:numbers('ACUITY_DB_ACQUIRE_MS',1200,100,5000),
      statementMs:numbers('ACUITY_DB_STATEMENT_MS',2000,100,10000),
      transactionMs:numbers('ACUITY_DB_TRANSACTION_MS',8000,1000,30000)};
  }
  static async open(value:string|undefined,options:PoolOptions={}) {
    if (!options.contextSecret) throw new Error('PostgreSQL tenant context signing secret is required.');
    const mode=options.connectionMode ?? 'fixture';
    const connection=mode==='fixture'?{connectionString:localPostgresUrl(value),ssl:false as const}:postgresConnectionUrl(value,mode);
    const database=new PostgresDatabase(connection.connectionString,options,'ssl' in connection?false:undefined);
    try {
      const result=await database.withClient(client=>client.query(`SELECT current_user AS role, r.rolcanlogin, r.rolinherit, r.rolsuper,
        r.rolcreatedb, r.rolcreaterole, r.rolreplication, r.rolbypassrls,
        NOT EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid) AS no_memberships,
        has_database_privilege(current_user,current_database(),'CREATE') AS database_create,
        has_schema_privilege(current_user,current_schema(),'CREATE') AS schema_create
        FROM pg_roles r WHERE r.rolname=current_user`));
      const role=result.rows[0];
      if (!role || role.role!==database.expectedRole || role.rolcanlogin!==true || role.rolinherit!==false || role.rolsuper!==false
          || role.rolcreatedb!==false || role.rolcreaterole!==false || role.rolreplication!==false || role.rolbypassrls!==false
          || role.no_memberships!==true || role.database_create!==false || role.schema_create!==false) {
        throw new Error(`PostgreSQL connection must use the restricted ${database.expectedRole} role.`);
      }
      return database;
    } catch(error) {
      await database.close();
      throw error;
    }
  }
  private async setTenantContext(client:PoolClient,tenants:readonly string[]) {
    if (!this.contextSecret) return;
    const payload=JSON.stringify([...new Set(tenants)].sort());
    const nonce=Date.now()+':'+randomUUID();
    const signature=createHmac('sha256',this.contextSecret).update(Buffer.byteLength(payload)+':'+payload+nonce).digest('hex');
    await client.query('SELECT acuity_private.set_tenant_context($1,$2,$3)',[payload,nonce,signature]);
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
    const tenants=this.tenantScope.getStore();
    return this.withClient(async client=>{
      if (!tenants?.length || !this.contextSecret) return client.query<Row>(sql,parameters);
      await client.query('BEGIN');
      try {
        await this.setTenantContext(client,tenants);
        const result=await client.query<Row>(sql,parameters);
        await client.query('COMMIT');
        return result;
      } catch(error) {
        await client.query('ROLLBACK').catch(()=>{});
        throw error;
      }
    });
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
  async withTenantContext<T>(tenant:string | readonly string[],work:()=>Promise<T>):Promise<T> {
    const tenants=[...new Set(typeof tenant==='string' ? [tenant] : tenant)].sort();
    if (!tenants.length || tenants.some(item=>!item || item.length>256)) throw new Error('A valid tenant context is required.');
    return this.tenantScope.run(tenants,work);
  }
  async activeTenants() {
    return (await this.prepare('SELECT acuity_active_tenants() AS tenant').all()).map(row=>String(row.tenant));
  }
  async appendUsageEvent(event:UsageAppend) {
    const append=async()=>Boolean((await this.query(`SELECT acuity_append_usage_event(
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::date,$14::timestamptz,$15,$16,$17) AS inserted`,[
      event.tenant,event.subjectHash,event.execution,event.eventKey,event.kind,event.amountMicros,event.currency,event.model,event.rateCardId,
      event.inputTokens,event.outputTokens,event.cachedTokens,event.rateDate,event.occurredAt,event.reason ?? null,
      event.inputRateMicrosPerMTok ?? null,event.outputRateMicrosPerMTok ?? null])).rows[0]?.inserted);
    if (this.scope.getStore()) return append();
    return this.transaction(append,{tenant:event.tenant});
  }
  transaction<T>(work:()=>Promise<T>,options:TransactionOptions={}) {
    if (this.scope.getStore()) return Promise.reject(new Error('Nested database transaction.'));
    const keys=typeof options.tenant==='string' ? [options.tenant] : [...new Set(options.tenant ?? [])].sort();
    return this.withClient(async client=>{
      const lease={client,active:true};
      let deadlineTimer:ReturnType<typeof setTimeout>|undefined;
      await client.query('BEGIN');
      try {
        const tenants=keys.length ? keys : this.tenantScope.getStore() ?? [];
        if (tenants.length && this.contextSecret) await this.setTenantContext(client,tenants);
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
  verifySecurity() { return verifyPostgresSecurity(this.pool,this.expectedRole); }
  async close() {
    if (this.closing) return;
    this.closing=true;
    await this.pool.end();
  }
}
