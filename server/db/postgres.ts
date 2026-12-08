import { readdir, readFile } from 'node:fs/promises';
import type { Pool, PoolClient } from 'pg';
import type { Identity, Run, Store as StoreApi } from '../store.ts';

export async function pgTransaction<T>(pool:Pool, work:(client:PoolClient)=>Promise<T>):Promise<T> {
  const client = await pool.connect();
  let releaseError:Error|boolean|undefined;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); }
    catch (rollbackError) {
      releaseError = rollbackError instanceof Error ? rollbackError : true;
    }
    throw error;
  } finally { client.release(releaseError); }
}

export async function migratePostgres(pool:Pool) {
  const directory = new URL('../../migrations/postgresql/',import.meta.url);
  const files = (await readdir(directory)).filter(file => /^\d+_[a-z0-9_]+\.sql$/.test(file)).sort();
  const migrations = await Promise.all(files.map(async file => ({
    version:Number(file.split('_')[0]),
    sql:await readFile(new URL(file,directory),'utf8')
  })));
  if (!migrations.length || new Set(migrations.map(item => item.version)).size !== migrations.length) {
    throw new Error('PostgreSQL migration versions must be present and unique.');
  }
  return pgTransaction(pool,async client => {
    const version=await client.query<{version:number}>('SELECT current_setting(\'server_version_num\')::integer AS version');
    if (Number(version.rows[0]?.version)<160000) throw new Error('Acuity PostgreSQL migrations require PostgreSQL 16 or later.');
    await client.query('SET ROLE acuity_db_owner');
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('acuity:schema-migrations',0))");
    await client.query(`CREATE TABLE IF NOT EXISTS acuity_schema_migrations (
      version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    const ledger = await client.query<{version:number}>('SELECT version FROM acuity_schema_migrations');
    const applied = new Set(ledger.rows.map(row => row.version));
    const versions = migrations.map(item => item.version);
    if (ledger.rows.some(row => !versions.includes(row.version))) {
      throw new Error('This PostgreSQL database has unknown migration versions.');
    }
    const added:number[] = [];
    for (const migration of migrations) {
      if (applied.has(migration.version)) continue;
      await client.query(migration.sql);
      await client.query('INSERT INTO acuity_schema_migrations (version) VALUES ($1)',[migration.version]);
      added.push(migration.version);
    }
    await client.query('RESET ROLE');
    return added;
  });
}

export async function setPostgresTenantContextSecret(pool:Pool,secret:string) {
  if (Buffer.byteLength(secret)<32) throw new Error('The PostgreSQL tenant-context secret must contain at least 32 bytes.');
  return pgTransaction(pool,async client=>{
    await client.query('SET ROLE acuity_db_owner');
    await client.query(`INSERT INTO acuity_private.tenant_context_secret(singleton,secret) VALUES(true,$1)
      ON CONFLICT(singleton) DO UPDATE SET secret=excluded.secret`,[Buffer.from(secret,'utf8')]);
    await client.query('RESET ROLE');
  });
}

type Awaitable<T> = T | Promise<T>;
type AdmissionLimits = NonNullable<Parameters<StoreApi['reserve']>[3]>;
export interface ExecutionRepository {
  get(identity:Identity,id:string):Awaitable<Run|null>;
  list(identity:Identity,limit?:number):Awaitable<Run[]>;
  conversationRuns(identity:Identity,conversationId:string):Awaitable<Run[]>;
  recentConversationRuns(identity:Identity,conversationId:string,limit:number):Awaitable<Run[]>;
  reserve(identity:Identity,run:Run,dailyCap:number,limits?:AdmissionLimits):Awaitable<boolean|Run>;
  update(identity:Identity,run:Run):Awaitable<boolean>;
  recover(startup?:boolean):Awaitable<void>;
}

type StoredRun = { payload:Run };
const toRuns = (rows:StoredRun[]) => rows.map(row => row.payload);

export class PostgresExecutionRepository implements ExecutionRepository {
  private readonly pool:Pool;
  constructor(pool:Pool) { this.pool = pool; }

  async get({tenant,user}:Identity,id:string) {
    const result = await this.pool.query<StoredRun>(
      'SELECT payload FROM executions WHERE tenant=$1 AND actor=$2 AND id=$3',[tenant,user,id]
    );
    return result.rows[0]?.payload ?? null;
  }

  async list({tenant,user}:Identity,limit=100) {
    return toRuns((await this.pool.query<StoredRun>(
      'SELECT payload FROM executions WHERE tenant=$1 AND actor=$2 ORDER BY started DESC, sequence DESC LIMIT $3',
      [tenant,user,limit]
    )).rows);
  }

  async conversationRuns({tenant,user}:Identity,conversationId:string) {
    return toRuns((await this.pool.query<StoredRun>(`SELECT payload FROM executions
      WHERE tenant=$1 AND actor=$2 AND payload ->> 'conversationId'=$3 ORDER BY started,sequence`,
      [tenant,user,conversationId]
    )).rows);
  }

  async recentConversationRuns({tenant,user}:Identity,conversationId:string,limit:number) {
    return toRuns((await this.pool.query<StoredRun>(`SELECT payload FROM executions
      WHERE tenant=$1 AND actor=$2 AND payload ->> 'conversationId'=$3 AND payload ->> 'status'='completed'
      ORDER BY started DESC,sequence DESC LIMIT $4`,[tenant,user,conversationId,limit]
    )).rows);
  }

  // Standalone compatibility repository used by migration verification only.
  async reserve({tenant,user}:Identity,run:Run,dailyCap:number,limits?:AdmissionLimits):Promise<boolean|Run> {
    return pgTransaction(this.pool,async client => {
      // Coordinate with the HTTP store when validating a transferred database.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('acuity:tenant:' || $1,0))",[tenant]);
      const duplicate = (await client.query<StoredRun>(
        'SELECT payload FROM executions WHERE tenant=$1 AND actor=$2 AND id=$3',[tenant,user,run.id]
      )).rows[0];
      if (duplicate) return duplicate.payload;
      const active = await client.query<{ total:number }>(`SELECT count(*)::integer AS total FROM executions
        WHERE tenant=$1 AND started >= $2::timestamptz
        AND payload ->> 'status' IN ('queued','running')`,[tenant,new Date(Date.now()-120_000).toISOString()]);
      if (active.rows[0].total >= 2) return false;

      if (run.mode === 'openai' || limits) {
        const day = run.started.slice(0,10)+'T00:00:00.000Z';
        const result = await client.query<{ tenant_runs:number; user_runs:number; assistant_runs:number;
          tenant_exceeded:boolean; assistant_exceeded:boolean }>(`
          SELECT count(*)::integer AS tenant_runs,
            (count(*) FILTER (WHERE actor=$3))::integer AS user_runs,
            (count(*) FILTER (WHERE payload -> 'assistant' ->> 'id'=$4::text))::integer AS assistant_runs,
            COALESCE(sum((payload ->> 'reservation')::numeric),0) + $5::numeric > $6::numeric AS tenant_exceeded,
            COALESCE(sum((payload ->> 'reservation')::numeric) FILTER (
              WHERE payload -> 'assistant' ->> 'id'=$4::text),0) + $5::numeric > $7::numeric AS assistant_exceeded
          FROM executions WHERE tenant=$1 AND started >= $2::timestamptz
          AND started < $2::timestamptz + INTERVAL '24 hours'`,
          [tenant,day,user,run.assistant?.id ?? null,run.reservation,
            run.mode === 'openai' ? dailyCap : null,run.mode === 'openai' ? limits?.assistantSpend ?? null : null]);
        const quota = result.rows[0];
        if (quota.tenant_exceeded || quota.assistant_exceeded ||
          (limits && (quota.tenant_runs >= limits.tenantRuns || quota.user_runs >= limits.userRuns ||
            (limits.assistantRuns !== undefined && quota.assistant_runs >= limits.assistantRuns)))) return false;
      }

      await client.query('INSERT INTO executions (tenant,actor,id,started,payload) VALUES ($1,$2,$3,$4,$5::jsonb)',
        [tenant,user,run.id,run.started,JSON.stringify(run)]);
      return true;
    });
  }

  async update({tenant,user}:Identity,run:Run) {
    const result = await this.pool.query(`UPDATE executions SET payload=$1::jsonb
      WHERE tenant=$2 AND actor=$3 AND id=$4 AND payload ->> 'status' IN ('queued','running')
      AND payload ->> 'leaseOwner' IS NULL`,
      [JSON.stringify(run),tenant,user,run.id]);
    return result.rowCount === 1;
  }

  async recover(startup=false) {
    // HTTP-owned leases are recovered only by the application Store.
    const now = new Date();
    const cutoff = new Date(now.getTime()+(startup ? 1 : -120_000));
    await this.pool.query(`UPDATE executions
      SET payload=payload || jsonb_build_object(
        'status','failed',
        'error','Execution interrupted. Submit the task again to retry.',
        'reservation',CASE WHEN payload ->> 'status'='queued' THEN to_jsonb(0)
          ELSE COALESCE(payload -> 'reservation',to_jsonb(0)) END
      ) || CASE WHEN jsonb_typeof(payload -> 'transitions')='array'
        THEN jsonb_build_object('transitions',(payload -> 'transitions') ||
          jsonb_build_array(jsonb_build_object('status','failed','at',$2::text))) ELSE '{}'::jsonb END
      WHERE started < $1::timestamptz AND payload ->> 'status' IN ('queued','running')
        AND payload ->> 'leaseOwner' IS NULL`,
      [cutoff.toISOString(),now.toISOString()]);
  }

}
