import { chmodSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createApp, demoIdentity } from './app.ts';
import { fixture } from './provider.ts';
import { loadSkills } from './skills.ts';
import { Store } from './store.ts';

if (process.env.NODE_ENV === 'production') throw new Error('Public deployment requires an institutional authentication integration.');
const port = Number(process.env.PORT ?? 4173);
const path = process.env.ACUITY_DB ?? 'data/sandbox.sqlite';
const provider = fixture;
process.umask(0o077);
mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
const store = new Store(path);
chmodSync(path, 0o600);
store.seed(demoIdentity.tenant);
createApp(store, loadSkills(), provider).listen(port, '127.0.0.1', () => {
  store.recover(true);
  console.log('Acuity AI Sandbox V1.2 · http://127.0.0.1:' + port + ' · ' + provider.mode);
});
