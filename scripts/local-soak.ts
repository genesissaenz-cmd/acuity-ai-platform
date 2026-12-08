import { monitorEventLoopDelay } from 'node:perf_hooks';
import { cpus, loadavg, platform, arch, totalmem, release } from 'node:os';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Pool } from 'pg';
import { createApp, demoIdentity } from '../server/app.ts';
import { PostgresDatabase } from '../server/db/postgres-database.ts';
import { Store } from '../server/store.ts';
import { fixture, type Provider } from '../server/provider.ts';
import { loadSkills } from '../server/skills.ts';

const integer=(name:string,fallback:number,min:number,max:number)=>{
  const raw=process.env[name];
  if (raw===undefined) return fallback;
  const value=Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value<min || value>max) throw new Error(`Invalid ${name}.`);
  return value;
};
const durationSeconds=integer('ACUITY_SOAK_SECONDS',1800,30,1800);
const concurrency=integer('ACUITY_SOAK_CONCURRENCY',12,1,40);
const recordsPerTenant=integer('ACUITY_SOAK_RECORDS_PER_TENANT',1000,100,10_000);
const thinkMs=integer('ACUITY_SOAK_THINK_MS',1500,0,10_000);
const postgres=process.env.ACUITY_SOAK_STORAGE==='postgres';
const tenantIds=['demo-institution','demo-satellite','soak-west'];
if (postgres && (!process.env.DATABASE_URL || !process.env.ACUITY_DB_CONTEXT_SECRET || !process.env.ACUITY_USAGE_PSEUDONYM_SECRET)) {
  throw new Error('PostgreSQL soak requires the restricted DATABASE_URL, tenant-context secret, and usage pseudonym secret.');
}
const database=postgres ? await PostgresDatabase.open(process.env.DATABASE_URL,{...PostgresDatabase.settings(process.env)}) : undefined;
const store=new Store(database ?? ':memory:');
const skills=loadSkills();
const soakProvider:Provider={...fixture,async run(context){await new Promise(resolve=>setTimeout(resolve,25));return fixture.run(context);}};
const apps=tenantIds.map(tenant=>createApp(store,skills,soakProvider,{...demoIdentity,tenant,user:'local-operator'},
  { ...process.env,NODE_ENV:'test',ACUITY_LIMIT_ACTOR_PER_MINUTE:'3000' },true));
const servers=apps.map(app=>app.listen(0,'127.0.0.1'));
const bases:string[]=[];
for (const server of servers) await new Promise<void>(resolve=>server.listening ? resolve() : server.once('listening',()=>resolve()));
await Promise.all(apps.map(app=>(app.locals.initialize as ()=>Promise<void>)()));
for (const server of servers) bases.push(`http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`);

const started=new Date().toISOString();
try {
  const sampleOrg=await store.db.withTenantContext('demo-institution',()=>store.db.prepare('SELECT value FROM institutions WHERE id=?').get('demo-institution'));
  const sampleMember=await store.db.withTenantContext('demo-institution',()=>store.db.prepare('SELECT value FROM institution_members WHERE tenant=? AND id=?').get('demo-institution','local-operator'));
  if (!sampleOrg || !sampleMember) throw new Error('Fixture governance seed is unavailable for the PostgreSQL soak.');
  await store.db.withTenantContext('soak-west',()=>store.db.transaction(async()=>{
    const org=JSON.parse(String(sampleOrg.value)) as {id:string};org.id='soak-west';
    (await store.db.prepare('UPDATE institutions SET value=? WHERE id=?').run(JSON.stringify(org),'soak-west'));
    (await store.db.prepare('INSERT INTO institution_members(tenant,id,value) VALUES (?,?,?) ON CONFLICT (tenant,id) DO UPDATE SET value=excluded.value')
      .run('soak-west','local-operator',String(sampleMember.value)));
  },{tenant:'soak-west'}));
  for (let tenantIndex=0;tenantIndex<tenantIds.length;tenantIndex++) {
    const tenant=tenantIds[tenantIndex];
    await store.seed(tenant);
    await store.db.withTenantContext(tenant,()=>store.db.transaction(async()=>{
      const organization=await store.db.prepare('SELECT value FROM institutions WHERE id=?').get(tenant);
      if (organization) {
        const value=JSON.parse(String(organization.value)) as {dailyRuns?:number};value.dailyRuns=10_000;
        (await store.db.prepare('UPDATE institutions SET value=? WHERE id=?').run(JSON.stringify(value),tenant));
      }
      const member=await store.db.prepare('SELECT value FROM institution_members WHERE tenant=? AND id=?').get(tenant,'local-operator');
      if (member) {
        const value=JSON.parse(String(member.value)) as {dailyRuns?:number};value.dailyRuns=10_000;
        (await store.db.prepare('UPDATE institution_members SET value=? WHERE tenant=? AND id=?').run(JSON.stringify(value),tenant,'local-operator'));
      }
      for (let index=0;index<recordsPerTenant;index++) {
        const id=`soak-${tenant}-${index}`;
        const stamp=new Date(Date.now()-index*1000).toISOString();
        const run={id,task:'Synthetic soak fixture',parentId:null,conversationId:undefined,tenant,actor:'local-operator',
          status:'completed',skills:['campaign-strategy'],invoked:['campaign-strategy'],tools:['knowledge.lookup'],sources:[],
          sections:[{heading:'Fixture',body:'Synthetic record',sourceIds:[]}],usage:[],started:stamp,duration:index%35,reservation:0,
          error:null,mode:'fixture',provider:'sandbox-fixture',trace:[],plan:[]};
        await store.db.prepare('INSERT INTO executions(tenant,actor,id,started,payload) VALUES(?,?,?,?,?)')
          .run(tenant,run.actor,id,stamp,JSON.stringify(run));
        if (index<250) await store.db.prepare('INSERT INTO conversations(tenant,actor,id,value) VALUES(?,?,?,?)')
          .run(tenant,run.actor,`conversation-${tenant}-${index}`,JSON.stringify({id:`conversation-${tenant}-${index}`,title:`Synthetic room ${index}`}));
      }
    },{tenant}));
  }
  const delay=monitorEventLoopDelay({resolution:20});delay.enable();
  const paths=['/api/health','/api/bootstrap','/api/runs?limit=50','/api/references?limit=50','/api/studio','/api/conversations?limit=50'];
  const counts=new Map<string,number>();
  const errors=new Map<string,number>();
  const latencies:number[]=[];
  let latencySamples=0;
  let maximumLatency=0;
  const cpuStart=process.cpuUsage();
  const warmupUntil=Date.now()+Math.min(60_000,durationSeconds*1000/10);
  const stopAt=Date.now()+durationSeconds*1000;
  const initialRss=process.memoryUsage().rss;
  const initialHeap=process.memoryUsage().heapUsed;
  const rssSamples:number[]=[];
  const heapSamples:number[]=[];
  const loadSamples:number[]=[];
  let maxPoolActive=0;
  let maxPoolWaiting=0;
  let requests=0;
  let nextOperation=0;
  let runCount=0;
  let reconciliationCount=0;
  let cancellationCount=0;
  let cancellationRaceCount=0;
  let referenceMutationCount=0;
  let recoveryCount=0;
  const postgresActivitySamples:{active:number;idle:number}[]=[];
  const postgresCpuSamples:number[]=[];
  const tenantRuns=new Map<string,string>();
  const tenantConversations=new Map<string,string>();
  const tenantReferences=new Map<string,string>();
  const observer=postgres && process.env.ACUITY_SOAK_OBSERVER_URL ? new Pool({connectionString:process.env.ACUITY_SOAK_OBSERVER_URL,max:1}) : undefined;
  let live=true;
  const postgresConfiguration=observer ? (await observer.query(`SELECT version() AS version,
    current_setting('max_connections') AS max_connections,current_setting('shared_buffers') AS shared_buffers,
    current_setting('work_mem') AS work_mem,current_setting('synchronous_commit') AS synchronous_commit`)).rows[0] : null;
  const sample=setInterval(()=>{
    const memory=process.memoryUsage();
    if (Date.now()>=warmupUntil) {rssSamples.push(memory.rss);heapSamples.push(memory.heapUsed);}
    const pool=store.db.metrics();
    maxPoolActive=Math.max(maxPoolActive,pool.active);
    maxPoolWaiting=Math.max(maxPoolWaiting,pool.waiting);
    loadSamples.push(loadavg()[0]);
    const heap=memory.heapUsed;
    console.log(JSON.stringify({type:'soak_progress',elapsedSeconds:Math.round((Date.now()-(stopAt-durationSeconds*1000))/1000),requests,
      errors:Object.fromEntries(errors),cancellationRaces:cancellationRaceCount,rss:process.memoryUsage().rss,heap,db:store.db.metrics()}));
    if(observer)void observer.query(`SELECT count(*) FILTER (WHERE state='active')::integer AS active,
      count(*) FILTER (WHERE state='idle')::integer AS idle,array_agg(pid) FILTER (WHERE backend_type='client backend') AS pids
      FROM pg_stat_activity WHERE datname=current_database()`).then(result=>{
        const row=result.rows[0] as {active:number;idle:number;pids:number[]|null};
        postgresActivitySamples.push({active:row.active,idle:row.idle});
        const pids=row.pids?.filter(pid=>Number.isSafeInteger(pid)&&pid>0) ?? [];
        if(pids.length) {
          const values=execFileSync('ps',['-o','%cpu=','-p',pids.join(',')],{encoding:'utf8'}).trim().split(/\s+/).map(Number).filter(Number.isFinite);
          if(values.length)postgresCpuSamples.push(values.reduce((sum,value)=>sum+value,0));
        }
      }).catch(()=>{});
  },10_000).unref();
  const recovery=setInterval(()=>{void store.recover().then(count=>{recoveryCount+=count;}).catch(()=>{});},30_000).unref();
  const worker=async(workerId:number)=>{
    while(live && Date.now()<stopAt) {
      const tenantIndex=workerId%bases.length;
      const tenant=tenantIds[tenantIndex];
      const operation=nextOperation++;
      let path=paths[(operation+workerId*7)%paths.length];
      let method='GET';
      let body:Record<string,unknown>|undefined;
      let postAction:'run'|'cancel'|'reference'|'conversation'|undefined;
      const runId=randomUUID();
      if(operation%47===0){path='/api/runs';method='POST';body={task:'Draft a synthetic fixture outreach message for Northbridge.',selection:'content-development',requestId:runId};postAction='run';}
      else if(operation%131===0){path='/api/runs';method='POST';body={task:'Draft a synthetic fixture outreach message for Northbridge.',selection:'content-development',requestId:runId,background:true};postAction='cancel';}
      else if(operation%89===0){path='/api/references';method='POST';body={title:`Synthetic reference ${operation}`,body:'Synthetic evidence record for soak verification.',provenance:'Local fixture',domain:'Marketing',roles:['admin']};postAction='reference';}
      else if(operation%103===0){path='/api/conversations';method='POST';body={title:`Synthetic conversation ${operation}`};postAction='conversation';}
      else if(operation%19===0 && tenantRuns.has(tenant)){path='/api/runs/'+tenantRuns.get(tenant);}
      else if(operation%23===0 && tenantConversations.has(tenant)){path='/api/conversations/'+tenantConversations.get(tenant);}
      else if(operation%31===0 && tenantReferences.has(tenant)){path='/api/references?limit=30';}
      const begin=performance.now();
      try {
        const response=await fetch(bases[tenantIndex]+path,{method,headers:method==='POST'?{Origin:bases[tenantIndex],'Content-Type':'application/json'}:undefined,
          body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10_000)});
        const payload=await response.json().catch(()=>null) as Record<string,unknown>|null;
        if(response.ok && postAction==='run' && typeof payload?.id==='string'){
          tenantRuns.set(tenant,payload.id);runCount++;
          const settledBy=Date.now()+5_000;
          let settled=false;
          while(Date.now()<settledBy){
            const latest=await fetch(bases[tenantIndex]+'/api/runs/'+payload.id,{signal:AbortSignal.timeout(5_000)});
            const current=await latest.json().catch(()=>null) as Record<string,unknown>|null;
            if(latest.ok && ['completed','failed','cancelled'].includes(String(current?.status))){settled=true;break;}
            await new Promise(resolve=>setTimeout(resolve,25));
          }
          if(settled){
            const reconciliation=await fetch(bases[tenantIndex]+'/api/usage/reconcile',{method:'POST',headers:{Origin:bases[tenantIndex],'Content-Type':'application/json'},
              body:JSON.stringify({source:'synthetic-fixture',execution:payload.id,eventId:'soak-'+payload.id,model:'sandbox-fixture',amountMicros:25,input:3,output:4,cached:0,
                rateDate:new Date().toISOString().slice(0,10),reason:'delayed_usage'})});
            if(reconciliation.ok)reconciliationCount++;else errors.set(`reconcile-${reconciliation.status}`,(errors.get(`reconcile-${reconciliation.status}`)??0)+1);
          } else errors.set('execution-unsettled',(errors.get('execution-unsettled')??0)+1);
        }
        if(response.ok && postAction==='cancel' && typeof payload?.id==='string'){
          tenantRuns.set(tenant,payload.id);runCount++;
          const cancelled=await fetch(bases[tenantIndex]+'/api/runs/'+payload.id+'/cancel',{method:'POST',headers:{Origin:bases[tenantIndex],'Content-Type':'application/json'},body:'{}'});
          if(cancelled.ok)cancellationCount++;else if(cancelled.status===409)cancellationRaceCount++;
          else errors.set(`cancel-${cancelled.status}`,(errors.get(`cancel-${cancelled.status}`)??0)+1);
        }
        if(response.ok && postAction==='reference' && typeof payload?.id==='string'){tenantReferences.set(tenant,payload.id);referenceMutationCount++;}
        if(response.ok && postAction==='conversation' && typeof payload?.id==='string')tenantConversations.set(tenant,payload.id);
        if (!response.ok) {
          const label=`${response.status}:${method} ${path.replace(/\/[0-9a-f-]{36}(?=\/|$)/gi,'/:id')}`;
          errors.set(label,(errors.get(label)??0)+1);
        }
      } catch(error) { errors.set(error instanceof Error?error.name:'unknown',(errors.get(error instanceof Error?error.name:'unknown')??0)+1); }
      const latency=performance.now()-begin;
      maximumLatency=Math.max(maximumLatency,latency);
      if (Date.now()>=warmupUntil) {
        latencySamples++;
        if (latencies.length<100_000) latencies.push(latency);
        else {
          // nosemgrep: security.semgrep.gitlab-nodejs.rules_lgpl_javascript_crypto_rule-node-insecure-random-generator -- reservoir sampling only, never used for secrets or authorization.
          const replacement=Math.floor(Math.random()*latencySamples);
          if (replacement<latencies.length) latencies[replacement]=latency;
        }
      }
      requests++;
      counts.set(method+' '+path,(counts.get(method+' '+path)??0)+1);
      if (thinkMs) await new Promise(resolve=>setTimeout(resolve,thinkMs));
    }
  };
  await Promise.all(Array.from({length:concurrency},(_,workerId)=>worker(workerId)));
  live=false;clearInterval(sample);clearInterval(recovery);delay.disable();
  const cpu=process.cpuUsage(cpuStart);
  const sorted=latencies.sort((a,b)=>a-b);
  const percentile=(value:number)=>sorted.length?sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*value)-1)]:0;
  console.log(JSON.stringify({type:'soak_final',started,ended:new Date().toISOString(),durationSeconds,concurrency,thinkMs,recordsPerTenant,tenants:tenantIds,
    node:process.version,host:{platform,arch,kernel:release(),logicalCpu:cpus().length,totalMemoryBytes:totalmem()},loadAverage:loadavg(),cpuMs:(cpu.user+cpu.system)/1000,
    postgresConfiguration,
    storage:postgres?'restricted-postgresql':'sqlite-fixture',requests,throughput:requests/durationSeconds,errors:Object.fromEntries(errors),paths:Object.fromEntries(counts),
    executions:runCount,syntheticReconciliations:reconciliationCount,cancellations:cancellationCount,cancellationRaces:cancellationRaceCount,
    referenceMutations:referenceMutationCount,recovered:recoveryCount,
    latencyMs:{p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),max:maximumLatency,sampleCount:latencySamples,sampleCapacity:100_000},
    memory:{rssInitial:initialRss,rssFinal:process.memoryUsage().rss,rssGrowth:process.memoryUsage().rss-initialRss,
      heapFinal:process.memoryUsage().heapUsed,rssSampleMin:Math.min(...rssSamples,process.memoryUsage().rss),rssSampleMax:Math.max(...rssSamples,process.memoryUsage().rss)},
    eventLoopDelayMs:{p50:delay.percentile(50)/1e6,p95:delay.percentile(95)/1e6,p99:delay.percentile(99)/1e6,max:delay.max/1e6},database:store.db.metrics(),
    resourceSamples:{intervalSeconds:10,sampleCount:rssSamples.length,applicationCpuMs:(cpu.user+cpu.system)/1000,
      loadAverage1m:{min:Math.min(...loadSamples),max:Math.max(...loadSamples)},maxPoolActive,maxPoolWaiting,
      rss:{initial:initialRss,final:process.memoryUsage().rss,growth:process.memoryUsage().rss-initialRss,min:Math.min(...rssSamples),max:Math.max(...rssSamples)},
      heap:{initial:initialHeap,final:process.memoryUsage().heapUsed,growth:process.memoryUsage().heapUsed-initialHeap,
        min:Math.min(...heapSamples),max:Math.max(...heapSamples)},
      postgresBackendCpuPercent:{samples:postgresCpuSamples.length,average:postgresCpuSamples.length?postgresCpuSamples.reduce((sum,value)=>sum+value,0)/postgresCpuSamples.length:null,
        max:Math.max(...postgresCpuSamples,0)},postgresConnections:postgresActivitySamples.length?{
          activeMax:Math.max(...postgresActivitySamples.map(item=>item.active)),idleMax:Math.max(...postgresActivitySamples.map(item=>item.idle))}:null},
    warmupSeconds:Math.ceil((Math.min(60_000,durationSeconds*1000/10))/1000)}));
  await observer?.end();
} finally {
  await Promise.all(servers.map(server=>new Promise<void>(resolve=>{
    server.closeAllConnections();
    if (!server.listening) { resolve();return; }
    server.close(()=>resolve());
  })));
  await store.db.close();
}
