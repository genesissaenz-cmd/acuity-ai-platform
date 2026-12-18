import {operations} from './operations.ts';
import { researchRouter } from './research/routes.ts';
import { chmodSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createApp, demoIdentity } from './app.ts';
import { fixtureConfig, postgresTenantContextSecret, postgresUsagePseudonymSecret } from './config.ts';
import { PostgresDatabase } from './db/postgres-database.ts';
import { stdoutDiagnostics, telemetry } from './observability.ts';
import { fixture } from './provider.ts';
import { loadSkills } from './skills.ts';
import { Store } from './store.ts';

const { host,port,databasePath:path }=fixtureConfig(process.env);
const log=telemetry(stdoutDiagnostics);
process.umask(0o077);
const backend=process.env.ACUITY_STORAGE ?? 'sqlite';
if (backend!=='sqlite' && backend!=='postgres') throw new Error('Choose sqlite or postgres storage.');
if (backend==='postgres') {
  postgresUsagePseudonymSecret(process.env.ACUITY_USAGE_PSEUDONYM_SECRET);
  postgresTenantContextSecret(process.env.ACUITY_DB_CONTEXT_SECRET);
}
let store:Store;
let reportingDatabase:PostgresDatabase|undefined;
if (backend==='postgres') {
  if (!process.env.ACUITY_REPORTING_DATABASE_URL) throw new Error('PostgreSQL storage requires a separate read-only ACUITY_REPORTING_DATABASE_URL.');
  const runtimeDatabase=await PostgresDatabase.open(process.env.DATABASE_URL,{
    ...PostgresDatabase.settings(process.env),diagnostic:event=>log.emit('warn',event)
  });
  try {
    reportingDatabase=await PostgresDatabase.open(process.env.ACUITY_REPORTING_DATABASE_URL,{
      ...PostgresDatabase.settings(process.env),expectedRole:'acuity_reporting',diagnostic:event=>log.emit('warn',event)
    });
    store=new Store(runtimeDatabase);
  } catch(error) {
    await runtimeDatabase.close();
    throw error;
  }
} else {
  mkdirSync(dirname(path),{recursive:true,mode:0o700});
  store=new Store(path);
  chmodSync(path,0o600);
}
const identity={...demoIdentity,tenant:process.env.ACUITY_FIXTURE_TENANT ?? demoIdentity.tenant,
  user:process.env.ACUITY_FIXTURE_USER ?? demoIdentity.user};
const app=createApp(store,loadSkills(),fixture,identity,process.env,true,undefined,stdoutDiagnostics,reportingDatabase);
app.locals.researchRouter=researchRouter(undefined, host === '0.0.0.0' ? undefined : {path:path+'.research.sqlite',identity});
if(host!=='0.0.0.0' && backend==='sqlite')app.locals.operations=operations(path+'.research.sqlite');
await app.locals.initialize();
await store.recover(true);
const server=app.listen(port,host,()=>log.emit('info','server_listening',{backend}));
server.requestTimeout=15_000;
server.headersTimeout=10_000;
let stopping=false;
let timer:ReturnType<typeof setTimeout>|undefined;
let recovery:Promise<unknown>|undefined;
function scheduleRecovery() {
  if (stopping) return;
  timer=setTimeout(()=>{
    recovery=store.recover().then(count=>{
      if (count) log.emit('warn','executions_recovered',{recovered:count});
    }).catch(()=>log.emit('error','execution_recovery_unavailable')).finally(scheduleRecovery);
  },15_000).unref();
}
scheduleRecovery();
async function shutdown() {
  if (stopping) return;
  stopping=true;
  clearTimeout(timer);
  const closed=new Promise<void>(resolve=>server.close(()=>resolve()));
  const deadline=setTimeout(()=>server.closeAllConnections(),5_000).unref();
  await closed;
  clearTimeout(deadline);
  app.locals.operations?.close();
  app.locals.researchRouter.stop();
  await app.locals.stopJobs();
  await recovery;
  await reportingDatabase?.close();
  await store.db.close();
  log.emit('info','server_stopped',{backend});
}
for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,()=>{
  void shutdown().catch(()=>{log.emit('error','shutdown_failed');process.exitCode=1;});
});
