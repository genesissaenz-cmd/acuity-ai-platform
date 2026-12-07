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
  if (!process.env.DATABASE_URL) throw new Error('PostgreSQL requires DATABASE_URL.');
  const url=new URL(process.env.DATABASE_URL);
  if (!['postgres:','postgresql:'].includes(url.protocol)
      || !['127.0.0.1','localhost','[::1]'].includes(url.hostname)) {
    throw new Error('The fixture server accepts only a local PostgreSQL database.');
  }
  store=new Store(new PostgresDatabase(url.href));
} else {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  store=new Store(path);
  chmodSync(path, 0o600);
}
store.seed(demoIdentity.tenant);
const identity = {...demoIdentity,tenant:process.env.ACUITY_FIXTURE_TENANT ?? demoIdentity.tenant,
  user:process.env.ACUITY_FIXTURE_USER ?? demoIdentity.user };
createApp(store, loadSkills(), provider,identity,process.env,true).listen(port, host, () => {
  store.recover(true);
  console.log('Acuity AI Sandbox V1.2 · http://' + host + ':' + port + ' · ' + provider.mode+' · '+backend);
});

const recovery=setInterval(()=>{
  try { store.recover(); }
  catch { console.error(JSON.stringify({level:'error',event:'execution_recovery_unavailable'})); }
},15_000);
recovery.unref();
