import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createApp, demoIdentity } from './app.ts';
import { hostedConfiguration } from './hosted-config.ts';
import type { AuthenticationProvider } from './auth.ts';
import { PostgresDatabase } from './db/postgres-database.ts';
import { stdoutDiagnostics, telemetry } from './observability.ts';
import { fixture } from './provider.ts';
import { loadSkills } from './skills.ts';
import { Store } from './store.ts';

const config=hostedConfiguration(process.env);
const root=fileURLToPath(new URL('../',import.meta.url));
const authPath=resolve(root,config.authModule);
if (!authPath.startsWith(root)) throw new Error('Authentication adapter must remain inside the project.');
const authModule=await import(pathToFileURL(authPath).href) as {createAuthenticationProvider?:(env:NodeJS.ProcessEnv)=>AuthenticationProvider|Promise<AuthenticationProvider>};
if (!authModule.createAuthenticationProvider) throw new Error('Authentication adapter must export createAuthenticationProvider(env).');
const authentication=await authModule.createAuthenticationProvider(process.env);
if (!authentication || typeof authentication.authenticate!=='function' || typeof authentication.middleware!=='function') {
  throw new Error('Hosted authentication requires server verification and request middleware.');
}
const log=telemetry(stdoutDiagnostics);
const databaseMode=config.provider;
const databaseSettings={...PostgresDatabase.settings(process.env),connectionMode:databaseMode as 'replit-managed'|'external'};
const runtimeDatabase=await PostgresDatabase.open(config.runtimeUrl,{...databaseSettings,expectedRole:'acuity_runtime',diagnostic:event=>log.emit('warn',event)});
let reportingDatabase:PostgresDatabase|undefined;
try {
  reportingDatabase=await PostgresDatabase.open(config.reportingUrl,{...databaseSettings,expectedRole:'acuity_reporting',diagnostic:event=>log.emit('warn',event)});
  await runtimeDatabase.verifySecurity();
  await reportingDatabase.verifySecurity();
} catch(error) {
  await runtimeDatabase.close();
  throw error;
}
const store=new Store(runtimeDatabase);
const app=createApp(store,loadSkills(),fixture,demoIdentity,process.env,true,authentication,stdoutDiagnostics,reportingDatabase);
await app.locals.initialize();
await store.recover(true);
const server=app.listen(config.port,config.host,()=>log.emit('info','server_listening',{backend:'postgres'}));
server.requestTimeout=30_000;
server.headersTimeout=10_000;
server.keepAliveTimeout=5_000;
let stopping=false;
let timer:ReturnType<typeof setTimeout>|undefined;
let recovery:Promise<unknown>|undefined;
function scheduleRecovery() {
  if (stopping) return;
  timer=setTimeout(()=>{
    recovery=store.recover().then(count=>{if(count) log.emit('warn','executions_recovered',{recovered:count});})
      .catch(()=>log.emit('error','execution_recovery_unavailable')).finally(scheduleRecovery);
  },15_000).unref();
}
scheduleRecovery();
async function shutdown() {
  if (stopping) return;
  stopping=true;clearTimeout(timer);
  const closed=new Promise<void>(resolveClose=>server.close(()=>resolveClose()));
  const deadline=setTimeout(()=>server.closeAllConnections(),10_000).unref();
  await closed;clearTimeout(deadline);
  await app.locals.stopJobs();await recovery;
  await reportingDatabase?.close();await store.db.close();
  log.emit('info','server_stopped',{backend:'postgres'});
}
for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,()=>{
  void shutdown().catch(()=>{log.emit('error','shutdown_failed');process.exitCode=1;});
});
