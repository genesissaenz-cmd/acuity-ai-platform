import { fixtureConfig } from './config.ts';
import { chmodSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createApp, demoIdentity } from './app.ts';
import { fixture } from './provider.ts';
import { loadSkills } from './skills.ts';
import { PostgresDatabase } from './db/postgres-bridge.ts';
import { Store } from './store.ts';

const { host,port,databasePath:path } = fixtureConfig(process.env);
const provider = fixture;
process.umask(0o077);
const backend=process.env.ACUITY_STORAGE ?? 'sqlite';
if (backend!=='sqlite' && backend!=='postgres') throw new Error('Choose sqlite or postgres storage.');
let store:Store;
if (backend==='postgres') {
  store=new Store(new PostgresDatabase(process.env.DATABASE_URL));
} else {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  store=new Store(path);
  chmodSync(path, 0o600);
}
store.seed(demoIdentity.tenant);
const identity = {...demoIdentity,tenant:process.env.ACUITY_FIXTURE_TENANT ?? demoIdentity.tenant,
  user:process.env.ACUITY_FIXTURE_USER ?? demoIdentity.user };
const server=createApp(store, loadSkills(), provider,identity,process.env,true).listen(port, host, () => {
  store.recover(true);
  console.log('Acuity AI Sandbox V1.2 · http://' + host + ':' + port + ' · ' + provider.mode+' · '+backend);
});

const recovery=setInterval(()=>{
  try { store.recover(); }
  catch { console.error(JSON.stringify({level:'error',event:'execution_recovery_unavailable'})); }
},15_000);
recovery.unref();

function shutdown() {
  clearInterval(recovery);
  server.close(()=>{
    store.db.close();
    process.exit(0);
  });
  setTimeout(()=>{
    server.closeAllConnections();
  },5_000).unref();
}
process.once('SIGINT',shutdown);
process.once('SIGTERM',shutdown);
