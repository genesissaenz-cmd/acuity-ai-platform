import { monitorEventLoopDelay } from 'node:perf_hooks';
import { cpus, loadavg, platform, arch } from 'node:os';
import { createApp, demoIdentity } from '../server/app.ts';
import { Store } from '../server/store.ts';
import { fixture } from '../server/provider.ts';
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
const tenantIds=['soak-north','soak-south','soak-west'];
const store=new Store(':memory:');
const skills=loadSkills();
const servers=tenantIds.map((tenant,index)=>createApp(store,skills,fixture,{...demoIdentity,tenant,user:`soak-operator-${index}`},
  { ...process.env,NODE_ENV:'test' }).listen(0,'127.0.0.1'));
const bases:string[]=[];
for (const server of servers) await new Promise<void>(resolve=>server.listening ? resolve() : server.once('listening',()=>resolve()));
for (const server of servers) bases.push(`http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`);

const started=new Date().toISOString();
try {
  for (let tenantIndex=0;tenantIndex<tenantIds.length;tenantIndex++) {
    const tenant=tenantIds[tenantIndex];
    await store.seed(tenant);
    for (let index=0;index<recordsPerTenant;index++) {
      const id=`soak-${tenant}-${index}`;
      const stamp=new Date(Date.now()-index*1000).toISOString();
      const run={id,task:'Synthetic soak fixture',parentId:null,conversationId:undefined,tenant,actor:`soak-operator-${tenantIndex}`,
        status:'completed',skills:['campaign-strategy'],invoked:['campaign-strategy'],tools:['knowledge.lookup'],sources:[],
        sections:[{heading:'Fixture',body:'Synthetic record',sourceIds:[]}],usage:[],started:stamp,duration:index%35,reservation:0,
        error:null,mode:'fixture',provider:'sandbox-fixture',trace:[],plan:[]};
      await store.db.prepare('INSERT INTO executions(tenant,actor,id,started,payload) VALUES(?,?,?,?,?)')
        .run(tenant,run.actor,id,stamp,JSON.stringify(run));
      if (index<250) await store.db.prepare('INSERT INTO conversations(tenant,actor,id,value) VALUES(?,?,?,?)')
        .run(tenant,run.actor,`conversation-${tenant}-${index}`,JSON.stringify({id:`conversation-${tenant}-${index}`,title:`Synthetic room ${index}`}));
    }
  }
  const delay=monitorEventLoopDelay({resolution:20});delay.enable();
  const paths=['/api/health','/api/bootstrap','/api/runs?limit=50','/api/references?limit=50','/api/conversations?limit=50'];
  const counts=new Map<string,number>();
  const errors=new Map<string,number>();
  const latencies:number[]=[];
  let latencySamples=0;
  let maximumLatency=0;
  const cpuStart=process.cpuUsage();
  const warmupUntil=Date.now()+Math.min(60_000,durationSeconds*1000/10);
  const stopAt=Date.now()+durationSeconds*1000;
  const initialRss=process.memoryUsage().rss;
  const rssSamples:number[]=[];
  let requests=0;
  let live=true;
  const sample=setInterval(()=>{
    if (Date.now()>=warmupUntil) rssSamples.push(process.memoryUsage().rss);
    const heap=process.memoryUsage().heapUsed;
    console.log(JSON.stringify({type:'soak_progress',elapsedSeconds:Math.round((Date.now()-(stopAt-durationSeconds*1000))/1000),requests,errors:[...errors.values()].reduce((a,b)=>a+b,0),rss:process.memoryUsage().rss,heap,db:store.db.metrics()}));
  },60_000).unref();
  const worker=async(workerId:number)=>{
    while(live && Date.now()<stopAt) {
      const tenantIndex=(workerId+requests)%bases.length;
      const path=paths[(requests+workerId*7)%paths.length];
      const begin=performance.now();
      try {
        const response=await fetch(bases[tenantIndex]+path,{signal:AbortSignal.timeout(10_000)});
        await response.arrayBuffer();
        if (!response.ok) errors.set(`${response.status}`, (errors.get(`${response.status}`)??0)+1);
      } catch(error) { errors.set(error instanceof Error?error.name:'unknown',(errors.get(error instanceof Error?error.name:'unknown')??0)+1); }
      const latency=performance.now()-begin;
      maximumLatency=Math.max(maximumLatency,latency);
      if (Date.now()>=warmupUntil) {
        latencySamples++;
        if (latencies.length<100_000) latencies.push(latency);
        else {
          const replacement=Math.floor(Math.random()*latencySamples);
          if (replacement<latencies.length) latencies[replacement]=latency;
        }
      }
      requests++;
      counts.set(path,(counts.get(path)??0)+1);
      if (thinkMs) await new Promise(resolve=>setTimeout(resolve,thinkMs));
    }
  };
  await Promise.all(Array.from({length:concurrency},(_,workerId)=>worker(workerId)));
  live=false;clearInterval(sample);delay.disable();
  const cpu=process.cpuUsage(cpuStart);
  const sorted=latencies.sort((a,b)=>a-b);
  const percentile=(value:number)=>sorted.length?sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*value)-1)]:0;
  console.log(JSON.stringify({type:'soak_final',started,ended:new Date().toISOString(),durationSeconds,concurrency,thinkMs,recordsPerTenant,tenants:tenantIds,
    node:process.version,platform,arch,cpuCount:cpus().length,loadAverage:loadavg(),cpuMs:(cpu.user+cpu.system)/1000,
    requests,throughput:requests/durationSeconds,errors:Object.fromEntries(errors),paths:Object.fromEntries(counts),
    latencyMs:{p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),max:maximumLatency,sampleCount:latencySamples,sampleCapacity:100_000},
    memory:{rssInitial:initialRss,rssFinal:process.memoryUsage().rss,rssGrowth:process.memoryUsage().rss-initialRss,
      heapFinal:process.memoryUsage().heapUsed,rssSampleMin:Math.min(...rssSamples,process.memoryUsage().rss),rssSampleMax:Math.max(...rssSamples,process.memoryUsage().rss)},
    eventLoopDelayMs:{p50:delay.percentile(50)/1e6,p95:delay.percentile(95)/1e6,p99:delay.percentile(99)/1e6,max:delay.max/1e6},database:store.db.metrics(),
    warmupSeconds:Math.ceil((Math.min(60_000,durationSeconds*1000/10))/1000)}));
} finally {
  await Promise.all(servers.map(server=>new Promise<void>(resolve=>{
    server.closeAllConnections();
    if (!server.listening) { resolve();return; }
    server.close(()=>resolve());
  })));
  await store.db.close();
}
