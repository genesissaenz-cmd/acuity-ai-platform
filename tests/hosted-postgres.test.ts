import assert from 'node:assert/strict';
import { spawn,spawnSync,type ChildProcess } from 'node:child_process';
import { createServer,request as httpRequest } from 'node:http';
import { test,type TestContext } from 'node:test';
import { Pool } from 'pg';
import { Catalog } from '../server/catalog.ts';
import { localPostgresUrl } from '../server/db/local-url.ts';
import { PostgresDatabase } from '../server/db/postgres-database.ts';
import { Governance } from '../server/governance.ts';
import { loadSkills } from '../server/skills.ts';
import { Store } from '../server/store.ts';

const adminUrl=process.env.ACUITY_HOSTED_TEST_ADMIN_URL;
const runtimeUrl=process.env.ACUITY_HOSTED_TEST_RUNTIME_URL;
const reportingUrl=process.env.ACUITY_HOSTED_TEST_REPORTING_URL;
const caCert=process.env.ACUITY_HOSTED_TEST_CA_CERT;
const contextSecret='local hosted runtime database tenant context secret 2026';
const usageSecret='local hosted runtime database pseudonym secret 2026';
const cursorSecret='local hosted runtime database cursor signing secret 2026';
const root=new URL('../',import.meta.url).pathname;
const children=new Set<ChildProcess>();

async function unusedPort(){
  const listener=createServer();listener.listen(0,'127.0.0.1');
  await new Promise<void>(resolve=>listener.once('listening',resolve));
  const address=listener.address();if(!address||typeof address==='string')throw new Error('Could not select a hosted test port.');
  const port=address.port;await new Promise<void>(resolve=>listener.close(()=>resolve()));return port;
}
function sanitizedEnv(port:number){
  if(!runtimeUrl||!reportingUrl||!caCert)throw new Error('Hosted PostgreSQL test configuration is incomplete.');
  return {PATH:process.env.PATH??'',NODE_EXTRA_CA_CERTS:caCert,NODE_ENV:'production',PORT:String(port),
    ACUITY_DATABASE_TARGET:'staging',ACUITY_DATABASE_PROVIDER:'external',ACUITY_DATABASE_URL_STAGING:runtimeUrl,
    ACUITY_REPORTING_DATABASE_URL_STAGING:reportingUrl,ACUITY_DATABASE_HOST_ALLOWLIST:'localhost',
    ACUITY_PUBLIC_ORIGIN:'https://acuity.local.test',ACUITY_TRUSTED_PROXY_HOPS:'1',
    ACUITY_AUTH_PROVIDER_MODULE:'tests/fixtures/hosted-synthetic-auth.ts',ACUITY_PROVIDER_MODE:'fixture',
    ACUITY_DB_CONTEXT_SECRET:contextSecret,ACUITY_USAGE_PSEUDONYM_SECRET:usageSecret,ACUITY_CURSOR_SECRET:cursorSecret,
    ACUITY_HOSTED_TEST_TOKEN:'synthetic-only'};
}
function launch(env:NodeJS.ProcessEnv){
  const child=spawn(process.execPath,['server/hosted.ts'],{cwd:root,env,stdio:['ignore','pipe','pipe']});
  children.add(child);let output='';
  child.stdout.setEncoding('utf8').on('data',chunk=>{output=(output+chunk).slice(-12000);});
  child.stderr.setEncoding('utf8').on('data',chunk=>{output=(output+chunk).slice(-12000);});
  return {child,getOutput:()=>output};
}
async function exited(child:ChildProcess,ms=8000){
  if(child.exitCode!==null)return child.exitCode;
  return new Promise<number>((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Hosted test process did not exit promptly.')),ms);
    child.once('exit',code=>{clearTimeout(timer);resolve(code??1);});
  });
}
async function waitForHealth(port:number,child:ChildProcess,output:()=>string){
  const deadline=Date.now()+12000;
  while(Date.now()<deadline){
    if(child.exitCode!==null)throw new Error('Hosted entry exited before readiness: '+output());
    try{const response=await request(port,'/api/health');if(response.status===200)return response;}catch{}
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw new Error('Hosted entry did not become ready: '+output());
}
function request(port:number,path:string,authorization?:string){
  return new Promise<{status:number;headers:Record<string,string|string[]|undefined>;body:string}>(resolve=>{
    const headers:Record<string,string>={host:'acuity.local.test','x-forwarded-proto':'https','x-acuity-tenant':'demo-institution'};
    if(authorization)headers.authorization=authorization;
    const req=httpRequest({host:'127.0.0.1',port,path,headers},res=>{
      let body='';res.setEncoding('utf8').on('data',chunk=>{body+=chunk;});
      res.on('end',()=>resolve({status:res.statusCode??0,headers:res.headers,body}));
    });req.on('error',error=>resolve({status:0,headers:{},body:String(error)}));req.end();
  });
}

test('hosted startup uses restricted PostgreSQL roles, synthetic identity, and fails closed',
  {skip:!adminUrl||!runtimeUrl||!reportingUrl||!caCert?'Set isolated hosted PostgreSQL URLs and a local test CA to verify hosted startup.':false},
  async t=>{
    const port=await unusedPort();
    t.after(async()=>{for(const child of children){if(child.exitCode===null)child.kill('SIGTERM');await exited(child).catch(()=>{});}});
    const admin=new Pool({connectionString:localPostgresUrl(adminUrl),max:2,application_name:'acuity-hosted-test-admin'});
    const db=await PostgresDatabase.open(runtimeUrl,{contextSecret,connectionMode:'external'});
    const store=new Store(db,usageSecret);
    try{
      const catalog=new Catalog(db,loadSkills());
      const governance=new Governance(db,catalog);
      await governance.seed();
      await store.seed('demo-institution');
      await store.seed('demo-satellite');

      const missing=spawnSync(process.execPath,['server/hosted.ts'],{cwd:root,env:{PATH:process.env.PATH??''},encoding:'utf8',timeout:5000});
      assert.notEqual(missing.status,0,'hosted start without required configuration must fail');
      assert.match(missing.stderr,/ACUITY_DATABASE_TARGET/);

      await admin.query('ALTER TABLE institutions NO FORCE ROW LEVEL SECURITY');
      try{
        const unsafe=launch(sanitizedEnv(port));
        assert.notEqual(await exited(unsafe.child),0,'hosted start must reject missing forced RLS');
        assert.doesNotMatch(unsafe.getOutput(),/server_listening/);
        assert.match(unsafe.getOutput(),/tenant tables are missing forced RLS/);
      } finally {await admin.query('ALTER TABLE institutions FORCE ROW LEVEL SECURITY');}

      const hosted=launch(sanitizedEnv(port));
      const health=await waitForHealth(port,hosted.child,hosted.getOutput);
      assert.equal(health.headers['strict-transport-security'],'max-age=31536000; includeSubDomains');
      assert.equal((await request(port,'/api/ready')).status,200);
      assert.equal((await request(port,'/api/bootstrap')).status,401);
      assert.equal((await request(port,'/api/bootstrap','Bearer synthetic-hosted-test-token')).status,200);
      assert.equal((await request(port,'/api/bootstrap','Bearer invalid-token')).status,401);
      hosted.child.kill('SIGTERM');
      assert.equal(await exited(hosted.child),0,hosted.getOutput());
      assert.match(hosted.getOutput(),/server_stopped/);
    } finally {await store.db.close();await admin.end();}
  });
