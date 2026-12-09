import { Pool } from 'pg';
import { inspectPostgres,validatePreflightTarget } from '../server/db/postgres-preflight.ts';
import type { PostgresConnectionMode } from '../server/db/connection-url.ts';

const mode=process.env.ACUITY_PG_PREFLIGHT_MODE as PostgresConnectionMode|undefined;
if (!['fixture','replit-managed','external','render-internal'].includes(mode ?? '')) throw new Error('Set ACUITY_PG_PREFLIGHT_MODE to fixture, replit-managed, external, or render-internal.');
if(mode==='render-internal'&&(process.env.RENDER!=='true'||!process.env.RENDER_SERVICE_ID)) throw new Error('Render internal preflight can only run inside a Render service.');
const url=process.env.ACUITY_PG_PREFLIGHT_URL ?? (mode==='replit-managed'?process.env.DATABASE_URL:undefined);
const allowRemote=process.env.ACUITY_PG_PREFLIGHT_ALLOW_REMOTE==='READ_ONLY_ONLY';
const connection=validatePreflightTarget(url,mode!,allowRemote);
const pooling=process.env.ACUITY_PG_POOLING==='direct'||process.env.ACUITY_PG_POOLING==='transaction'?process.env.ACUITY_PG_POOLING:'unknown';
const pool=new Pool({connectionString:connection.connectionString,...('ssl' in connection?{ssl:connection.ssl}:{}),max:1,connectionTimeoutMillis:3000,application_name:'acuity-read-only-preflight'});
try {
  const report=await inspectPostgres(pool,mode!,pooling);
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
  if (Object.values(report.checks).some(check=>check.status==='fail')) process.exitCode=1;
} finally { await pool.end(); }
