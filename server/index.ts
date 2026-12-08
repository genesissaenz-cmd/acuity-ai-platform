import { chmodSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createApp, demoIdentity } from './app.ts';
import { fixtureConfig, postgresUsagePseudonymSecret } from './config.ts';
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
if (backend==='postgres') postgresUsagePseudonymSecret(process.env.ACUITY_USAGE_PSEUDONYM_SECRET);
let store:Store;
if (backend==='postgres') {
  store=new Store(await PostgresDatabase.open(process.env.DATABASE_URL,{
    ...PostgresDatabase.settings(process.env),diagnostic:event=>log.emit('warn',event)
  }));
} else {
  mkdirSync(dirname(path),{recursive:true,mode:0o700});
  store=new Store(path);
  chmodSync(path,0o600);
}
await store.seed(demoIdentity.tenant);
await store.recover(true);
const identity={...demoIdentity,tenant:process.env.ACUITY_FIXTURE_TENANT ?? demoIdentity.tenant,
  user:process.env.ACUITY_FIXTURE_USER ?? demoIdentity.user};
const app=createApp(store,loadSkills(),fixture,identity,process.env,true,undefined,stdoutDiagnostics);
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
  await app.locals.stopJobs();
  await recovery;
  await store.db.close();
  log.emit('info','server_stopped',{backend});
}
for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,()=>{
  void shutdown().catch(()=>{log.emit('error','shutdown_failed');process.exitCode=1;});
});
