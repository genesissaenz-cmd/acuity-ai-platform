import { portNumber } from './config.ts';
import type { PostgresConnectionMode } from './db/connection-url.ts';

export type HostedConfiguration={target:'development'|'staging'|'production';runtimeMode:'hosted'|'replit-development';provider:PostgresConnectionMode;host:'0.0.0.0';port:number;origin:URL;trustedProxyHops:number;runtimeUrl:string;reportingUrl:string;authModule:string;databaseHostAllowlist:string[]};
export function hostedConfiguration(env:NodeJS.ProcessEnv):HostedConfiguration {
  const runtimeMode=env.ACUITY_RUNTIME_MODE==='replit-development'?'replit-development':'hosted';
  if (env.ACUITY_RUNTIME_MODE!==undefined && env.ACUITY_RUNTIME_MODE!=='replit-development') throw new Error('Unsupported hosted runtime mode.');
  const target=env.ACUITY_DATABASE_TARGET;
  if (target!=='development'&&target!=='staging'&&target!=='production') throw new Error('Set ACUITY_DATABASE_TARGET to development, staging, or production.');
  if (env.NODE_ENV!=='production') throw new Error('Hosted startup requires NODE_ENV=production.');
  if (runtimeMode==='replit-development' && (target!=='development'||env.REPL_ID===undefined||env.REPLIT_DEV_DOMAIN===undefined||env.REPLIT_DEPLOYMENT==='1')) {
    throw new Error('Replit development mode requires a Replit workspace and the development database target.');
  }
  if (runtimeMode==='replit-development' && !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+replit\.dev$/i.test(env.REPLIT_DEV_DOMAIN!)) {
    throw new Error('Replit development mode requires the assigned Replit development hostname.');
  }
  const renderDeployment=env.RENDER==='true' && Boolean(env.RENDER_SERVICE_ID);
  const managedDeployment=env.REPLIT_DEPLOYMENT==='1' || renderDeployment;
  if (target==='production' && !managedDeployment && env.ACUITY_HOSTED_CONFIRMATION!=='I_CONFIRM_HOSTED_STARTUP') {
    throw new Error('Production target requires the host deployment marker or an explicit isolated local confirmation.');
  }
  const provider=env.ACUITY_DATABASE_PROVIDER;
  if (provider!=='replit-managed' && provider!=='external' && provider!=='render-internal') {
    throw new Error('Set ACUITY_DATABASE_PROVIDER to replit-managed, external, or render-internal.');
  }
  if (provider==='replit-managed' && env.REPLIT_DEPLOYMENT!=='1' && runtimeMode!=='replit-development') throw new Error('Replit-managed PostgreSQL is accepted only inside a Replit deployment or isolated development workspace.');
  if (provider==='render-internal' && !renderDeployment) throw new Error('Render internal PostgreSQL is accepted only inside a Render service.');
  if (runtimeMode==='replit-development' && provider!=='replit-managed') throw new Error('Replit development mode requires its isolated Replit-managed development database.');
  const targetKey=target.toUpperCase();
  const runtimeUrl=provider==='replit-managed'?env.DATABASE_URL:env[`ACUITY_DATABASE_URL_${targetKey}`];
  const reportingUrl=env[`ACUITY_REPORTING_DATABASE_URL_${targetKey}`];
  if (!runtimeUrl || !reportingUrl) throw new Error(`Missing runtime or reporting database URL for ${target}.`);
  let databaseHostAllowlist:string[]=[];
  if (provider==='external' || provider==='render-internal') {
    databaseHostAllowlist=(env.ACUITY_DATABASE_HOST_ALLOWLIST ?? '').split(',').map(host=>host.trim().toLowerCase()).filter(Boolean);
    if (!databaseHostAllowlist.length||databaseHostAllowlist.some(host=>!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host))) {
      throw new Error('External PostgreSQL requires an exact ACUITY_DATABASE_HOST_ALLOWLIST.');
    }
    for (const value of [runtimeUrl,reportingUrl]) {
      let host:string;try{host=new URL(value).hostname.toLowerCase();}catch{throw new Error('Invalid hosted PostgreSQL URL.');}
      if (!databaseHostAllowlist.includes(host)) throw new Error('Database destination is outside ACUITY_DATABASE_HOST_ALLOWLIST.');
    }
  }
  const replitDevDomain=env.REPLIT_DEV_DOMAIN;
  const originRaw=env.ACUITY_PUBLIC_ORIGIN ?? (runtimeMode==='replit-development'&&replitDevDomain ? `https://${replitDevDomain}` : undefined);
  let origin:URL;
  try { origin=new URL(originRaw ?? ''); } catch { throw new Error('Set ACUITY_PUBLIC_ORIGIN to the approved HTTPS origin.'); }
  if (origin.protocol!=='https:' || origin.username || origin.password || origin.pathname!=='/' || origin.search || origin.hash) {
    throw new Error('ACUITY_PUBLIC_ORIGIN must be a bare HTTPS origin.');
  }
  if (runtimeMode==='replit-development' && origin.hostname.toLowerCase()!==replitDevDomain!.toLowerCase()) {
    throw new Error('Replit development origin must match the assigned Replit development hostname.');
  }
  const rawHops=env.ACUITY_TRUSTED_PROXY_HOPS;
  const trustedProxyHops=rawHops===undefined?0:Number(rawHops);
  if (!/^\d+$/.test(String(rawHops ?? '0')) || !Number.isSafeInteger(trustedProxyHops) || trustedProxyHops<0 || trustedProxyHops>4) {
    throw new Error('ACUITY_TRUSTED_PROXY_HOPS must be an integer from 0 to 4.');
  }
  const authModule=env.ACUITY_AUTH_PROVIDER_MODULE;
  if (!authModule || authModule.startsWith('/') || authModule.includes('..')) throw new Error('Set ACUITY_AUTH_PROVIDER_MODULE to a repository-contained provider module.');
  const context=env.ACUITY_DB_CONTEXT_SECRET;
  if (!context || Buffer.byteLength(context)<32) throw new Error('A stable PostgreSQL tenant-context secret of at least 32 bytes is required.');
  for (const key of ['ACUITY_USAGE_PSEUDONYM_SECRET','ACUITY_CURSOR_SECRET']) if (!env[key] || Buffer.byteLength(env[key]!)<32) throw new Error(`${key} must contain at least 32 bytes.`);
  if (env.ACUITY_PROVIDER_MODE && env.ACUITY_PROVIDER_MODE!=='fixture') throw new Error('Live provider mode is disabled until separately authorized.');
  return {target:target as HostedConfiguration['target'],runtimeMode,provider:provider as PostgresConnectionMode,host:'0.0.0.0',port:portNumber(env.PORT,4173),origin,trustedProxyHops,runtimeUrl,reportingUrl,authModule,databaseHostAllowlist};
}
