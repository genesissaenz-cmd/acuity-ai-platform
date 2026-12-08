import { performance } from 'node:perf_hooks';
import type { Request, Response } from 'express';
import type { Database } from './db/database.ts';

export type RequestLimitSettings = {
  actorPerMinute:number; tenantPerMinute:number; processPerMinute:number;
  actorConcurrent:number; tenantConcurrent:number; processConcurrent:number;
  writeActorPerMinute:number; writeTenantPerMinute:number;
};

const defaults:RequestLimitSettings={
  actorPerMinute:240,tenantPerMinute:900,processPerMinute:3000,
  actorConcurrent:12,tenantConcurrent:40,processConcurrent:120,
  writeActorPerMinute:120,writeTenantPerMinute:400
};
const mapSizeLimit=10_000;
const minute=60_000;
const bucketLifetime=minute*2;

export function requestLimitSettings(env:NodeJS.ProcessEnv):RequestLimitSettings {
  const settings={...defaults};
  for (const key of Object.keys(defaults) as (keyof RequestLimitSettings)[]) {
    const name='ACUITY_LIMIT_'+key.replace(/[A-Z]/g,letter=>'_'+letter).toUpperCase();
    const raw=env[name];
    if (raw===undefined) continue;
    if (!/^[1-9][0-9]{0,5}$/.test(raw) || Number(raw)>100_000) throw new Error('Invalid request limit '+name+'.');
    settings[key]=Number(raw);
  }
  return settings;
}

type Scope = {tenant:string; user:string; refresh?:()=>Promise<unknown>};
type Bucket = {tokens:number; updated:number; active:number};
type Admission = {release:()=>void} | {retryAfter:number};

export class RequestLimits {
  private readonly scopes=new Map<string,Bucket>();
  private readonly global:Bucket;
  private lastCleanup=0;
  readonly settings:RequestLimitSettings;
  private readonly now:()=>number;

  constructor(settings:RequestLimitSettings=defaults,now=()=>performance.now()) {
    this.settings=settings;
    this.now=now;
    this.global={tokens:settings.processPerMinute,updated:this.now(),active:0};
  }

  acquire(scope:Scope,cost=1):Admission {
    const now=this.now();
    if (now-this.lastCleanup>minute) {
      for (const [key,bucket] of this.scopes) {
        if (!bucket.active && now-bucket.updated>bucketLifetime) this.scopes.delete(key);
      }
      this.lastCleanup=now;
    }

    const tenant=this.bucket(JSON.stringify([scope.tenant]),this.settings.tenantPerMinute,now);
    const actor=this.bucket(JSON.stringify([scope.tenant,scope.user]),this.settings.actorPerMinute,now);
    if (!tenant || !actor) return {retryAfter:60};

    const buckets=[
      {state:this.global,rate:this.settings.processPerMinute,concurrent:this.settings.processConcurrent},
      {state:tenant,rate:this.settings.tenantPerMinute,concurrent:this.settings.tenantConcurrent},
      {state:actor,rate:this.settings.actorPerMinute,concurrent:this.settings.actorConcurrent}
    ];
    let retryAfter=0;
    for (const {state,rate,concurrent} of buckets) {
      if (state.active>=concurrent) retryAfter=Math.max(retryAfter,1);
      const tokens=Math.min(rate,state.tokens+(now-state.updated)*rate/minute);
      if (tokens<cost) retryAfter=Math.max(retryAfter,Math.min(60,Math.ceil((cost-tokens)*60/rate)));
    }
    if (retryAfter) return {retryAfter};

    for (const {state,rate} of buckets) {
      state.tokens=Math.min(rate,state.tokens+(now-state.updated)*rate/minute)-cost;
      state.updated=now;
      state.active++;
    }
    let released=false;
    return {release:()=>{
      if (released) return;
      released=true;
      for (const {state} of buckets) state.active--;
    }};
  }

  private bucket(key:string,tokens:number,now:number) {
    const existing=this.scopes.get(key);
    if (existing) return existing;
    if (this.scopes.size>=mapSizeLimit) return;
    const bucket={tokens,updated:now,active:0};
    this.scopes.set(key,bucket);
    return bucket;
  }
}

class WriteLimit extends Error {}

export async function checkWriteLimit(db:Database,scope:Scope,settings:RequestLimitSettings,cost:number) {
  try {
    await db.transaction(async()=>{
      await scope.refresh?.();
      const clock=Number((await db.prepare("SELECT unixepoch('subsec') * 1000 AS clock").get())?.clock);
      if (!Number.isFinite(clock)) throw new Error('Unable to read the database clock.');
      const window=Math.floor(clock/minute);
      const count=db.prepare(`
        INSERT INTO request_quotas (tenant,actor,window_start,used) VALUES (?,?,?,?)
        ON CONFLICT (tenant,actor) DO UPDATE SET
          used=CASE WHEN request_quotas.window_start=excluded.window_start
            THEN request_quotas.used+excluded.used ELSE excluded.used END,
          window_start=excluded.window_start
        WHERE request_quotas.window_start < excluded.window_start
          OR (request_quotas.window_start=excluded.window_start AND request_quotas.used+excluded.used<=?)
      `);
      for (const [actor,limit] of [['',settings.writeTenantPerMinute],[scope.user,settings.writeActorPerMinute]] as const) {
        if (cost>limit || !(await count.run(scope.tenant,actor,window,cost,limit)).changes) throw new WriteLimit();
      }
    },{tenant:scope.tenant});
    return true;
  } catch(error) {
    if (error instanceof WriteLimit) return false;
    throw error;
  }
}

export async function admitRequest(req:Request,res:Response,db:Database,limits:RequestLimits,scope:Scope) {
  const mutation=!['GET','HEAD','OPTIONS'].includes(req.method);
  let cost=1;
  const path=req.path.toLowerCase();
  if (path.startsWith('/usage/report') || path.startsWith('/usage/reconcile') || path.startsWith('/lifecycle/') || (mutation && path.startsWith('/evaluations/run'))) cost=5;
  else if (mutation && (path.startsWith('/studio/import') || path.startsWith('/runs'))) cost=3;
  const reject=(retryAfter:number)=>{
    res.set('Retry-After',String(retryAfter));
    res.status(429).json({error:'Request limit reached. Try again shortly.'});
    return false;
  };
  const admission=limits.acquire(scope,cost);
  if ('retryAfter' in admission) return reject(admission.retryAfter);
  res.once('finish',admission.release);
  res.once('close',admission.release);
  try {
    if (mutation && !await checkWriteLimit(db,scope,limits.settings,cost)) return reject(60);
  } catch(error) {
    admission.release();
    throw error;
  }
  return true;
}
