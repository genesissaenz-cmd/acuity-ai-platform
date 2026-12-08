import { createApp } from '../../server/app.ts';
import { PostgresDatabase } from '../../server/db/postgres-database.ts';
import { fixture } from '../../server/provider.ts';
import { loadSkills } from '../../server/skills.ts';
import { Store } from '../../server/store.ts';

const url=process.env.ACUITY_LOCAL_POSTGRES_URL;
if (process.env.NODE_ENV!=='test' || !url || new URL(url).hostname!=='127.0.0.1') {
  throw new Error('This worker requires a loopback fixture database.');
}
const store=new Store(await PostgresDatabase.open(url,{contextSecret:process.env.ACUITY_DB_CONTEXT_SECRET}));
(await store.seed('demo-institution'));
const provider=process.env.TEST_PENDING_WORKER==='1' ? {
  ...fixture,
  async run() { return new Promise<never>(()=>{}); }
} : fixture;
const identity={tenant:process.env.TEST_FIXTURE_TENANT ?? 'demo-institution',user:process.env.TEST_FIXTURE_USER ?? 'local-operator',role:'admin'} as const;
const server=createApp(store,loadSkills(),provider,identity,process.env,true).listen(0,'127.0.0.1',async ()=>{
  (await store.recover(true));
  const address=server.address();
  if (address && typeof address!=='string') process.send?.(address.port);
});
