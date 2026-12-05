import { fixtureConfig } from './config.ts';
import { chmodSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createApp, demoIdentity } from './app.ts';
import { fixture } from './provider.ts';
import { loadSkills } from './skills.ts';
import { Store } from './store.ts';

const { host,port,databasePath:path } = fixtureConfig(process.env);
const provider = fixture;
process.umask(0o077);
mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
const store = new Store(path);
chmodSync(path, 0o600);
store.seed(demoIdentity.tenant);
const identity = {...demoIdentity,tenant:process.env.ACUITY_FIXTURE_TENANT ?? demoIdentity.tenant,
  user:process.env.ACUITY_FIXTURE_USER ?? demoIdentity.user };
createApp(store, loadSkills(), provider,identity,process.env,true).listen(port, host, () => {
  store.recover(true);
  console.log('Acuity AI Sandbox V1.2 · http://' + host + ':' + port + ' · ' + provider.mode);
});
