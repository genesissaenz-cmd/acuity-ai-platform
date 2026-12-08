import assert from 'node:assert/strict';
import { test } from 'node:test';
import { request as httpRequest } from 'node:http';
import { hostedConfiguration } from '../server/hosted-config.ts';
import { postgresConnectionUrl } from '../server/db/connection-url.ts';
import { verifiedIdentityAdapter } from '../server/auth.ts';
import type { Request } from 'express';
import { createApp } from '../server/app.ts';
import { fixture } from '../server/provider.ts';
import { loadSkills } from '../server/skills.ts';
import { Store } from '../server/store.ts';
import { AiTransportError,requireAiCapabilities,validateAiTransportConfiguration,type AiProviderTransport } from '../server/provider-transport.ts';

const secret='synthetic hosted configuration secret with 32 bytes minimum';
const env=(overrides:NodeJS.ProcessEnv={}):NodeJS.ProcessEnv=>({NODE_ENV:'production',ACUITY_DATABASE_TARGET:'staging',
  ACUITY_DATABASE_PROVIDER:'external',ACUITY_DATABASE_URL_STAGING:'postgresql://acuity_runtime:synthetic@db.example.test:5432/acuity?sslmode=verify-full',
  ACUITY_REPORTING_DATABASE_URL_STAGING:'postgresql://acuity_reporting:synthetic@db.example.test:5432/acuity?sslmode=verify-full',
  ACUITY_PUBLIC_ORIGIN:'https://acuity.example.test',ACUITY_TRUSTED_PROXY_HOPS:'1',ACUITY_AUTH_PROVIDER_MODULE:'providers/test-auth.ts',ACUITY_DATABASE_HOST_ALLOWLIST:'db.example.test',
  ACUITY_DB_CONTEXT_SECRET:secret,ACUITY_USAGE_PSEUDONYM_SECRET:secret,ACUITY_CURSOR_SECRET:secret,...overrides});

test('hosted configuration requires explicit target, independent database roles, origin and identity adapter',()=>{
  const config=hostedConfiguration(env());
  assert.equal(config.target,'staging');assert.equal(config.host,'0.0.0.0');assert.equal(config.port,4173);
  assert.equal(config.origin.origin,'https://acuity.example.test');assert.equal(config.trustedProxyHops,1);
  for(const bad of [env({ACUITY_DATABASE_TARGET:undefined}),env({ACUITY_PUBLIC_ORIGIN:'http://acuity.example.test'}),
    env({ACUITY_AUTH_PROVIDER_MODULE:undefined}),env({ACUITY_PROVIDER_MODE:'openai'}),env({ACUITY_TRUSTED_PROXY_HOPS:'9'}),
    env({ACUITY_REPORTING_DATABASE_URL_STAGING:undefined}),env({ACUITY_DATABASE_HOST_ALLOWLIST:'other.example.test'})]) assert.throws(()=>hostedConfiguration(bad));
  assert.throws(()=>hostedConfiguration(env({ACUITY_DATABASE_TARGET:'production',REPLIT_DEPLOYMENT:undefined})),/Production target/);
  assert.throws(()=>hostedConfiguration(env({ACUITY_DATABASE_PROVIDER:'replit-managed',REPLIT_DEPLOYMENT:undefined})),/inside a Replit/);
});

test('database URL profiles keep fixture loopback-only and external TLS hostname verification enabled',()=>{
  const fixture='postgresql://fixture:synthetic@127.0.0.1:5432/acuity_fixture';
  assert.deepEqual(postgresConnectionUrl(fixture,'fixture'),{connectionString:fixture,ssl:false});
  assert.deepEqual(postgresConnectionUrl('postgresql://runtime:synthetic@helium.internal:5432/db','replit-managed'),
    {connectionString:'postgresql://runtime:synthetic@helium.internal:5432/db',ssl:false});
  assert.throws(()=>postgresConnectionUrl('postgresql://runtime:synthetic@helium.internal:5432/db?options=-c%20role=postgres','replit-managed'));
  assert.throws(()=>postgresConnectionUrl('postgresql://user:pass@example.test:5432/db','fixture'),/loopback/);
  assert.throws(()=>postgresConnectionUrl('postgresql://user:pass@example.test:5432/db?sslmode=require','external'),/verify-full/);
  assert.throws(()=>postgresConnectionUrl('postgresql://user:pass@example.test:5432/db?sslmode=verify-full&options=-c%20role=postgres','external'),/only sslmode/);
  assert.equal(postgresConnectionUrl('postgresql://user:pass@example.test:5432/db?sslmode=verify-full','external').connectionString,
    'postgresql://user:pass@example.test:5432/db?sslmode=verify-full');
});

test('managed PostgreSQL config distinguishes all three environments and blocks accidental fixture production use',()=>{
  for(const target of ['development','staging','production'] as const) {
    const values=env({ACUITY_DATABASE_TARGET:target,REPLIT_DEPLOYMENT:'1',
      ACUITY_DATABASE_PROVIDER:'replit-managed',DATABASE_URL:'postgresql://runtime:synthetic@internal.example.test:5432/db',
      [`ACUITY_REPORTING_DATABASE_URL_${target.toUpperCase()}`]:'postgresql://reporting:synthetic@internal.example.test:5432/db'});
    assert.equal(hostedConfiguration(values).target,target);
  }
  assert.throws(()=>hostedConfiguration(env({ACUITY_DATABASE_PROVIDER:'replit-managed',DATABASE_URL:undefined})),/inside a Replit/);
});

test('Replit workspace startup is explicitly isolated to its development database and assigned HTTPS origin',()=>{
  const values=env({ACUITY_RUNTIME_MODE:'replit-development',ACUITY_DATABASE_TARGET:'development',ACUITY_DATABASE_PROVIDER:'replit-managed',
    DATABASE_URL:'postgresql://acuity_runtime:synthetic@helium.internal.test:5432/acuity',
    ACUITY_REPORTING_DATABASE_URL_DEVELOPMENT:'postgresql://acuity_reporting:synthetic@helium.internal.test:5432/acuity',
    REPL_ID:'synthetic-repl-id',REPLIT_DEV_DOMAIN:'acuity-dev.replit.dev',ACUITY_PUBLIC_ORIGIN:undefined});
  const config=hostedConfiguration(values);
  assert.equal(config.runtimeMode,'replit-development');assert.equal(config.target,'development');
  assert.equal(config.provider,'replit-managed');assert.equal(config.origin.origin,'https://acuity-dev.replit.dev');
  for(const bad of [
    {...values,REPL_ID:undefined},
    {...values,REPLIT_DEV_DOMAIN:'attacker.example.test'},
    {...values,ACUITY_DATABASE_TARGET:'production'},
    {...values,ACUITY_DATABASE_PROVIDER:'external'},
    {...values,ACUITY_PUBLIC_ORIGIN:'https://attacker.example.test'},
    {...values,REPLIT_DEPLOYMENT:'1'},
  ]) assert.throws(()=>hostedConfiguration(bad));
});

test('verified identity mapping rejects untrusted issuers, revoked sessions and inactive Acuity membership',async()=>{
  let state:{issuer:string;subject:string;active:boolean}|null={issuer:'https://id.example.test',subject:'opaque-subject',active:true};
  const seen:Array<{issuer:string;actor:string;tenant:string|null}>=[];
  const provider=verifiedIdentityAdapter({trustedIssuers:['https://id.example.test'],secret,
    verifySession:async()=>state,
    resolveMembership:async(issuer,actor,tenant)=>{seen.push({issuer,actor,tenant});return tenant==='tenant-b'?null:{tenant:tenant??'tenant-a',user:actor};},
    middleware:(_req,_res,next)=>next()});
  const request=(tenant?:string)=>({get:(name:string)=>name==='x-acuity-tenant'?tenant:undefined} as unknown as Request);
  const principal=await provider.authenticate(request());
  assert.equal(principal?.tenant,'tenant-a');assert.match(principal!.user,/^[a-f0-9]{64}$/);
  assert.equal(await provider.authenticate(request('tenant-b')),null);
  assert.equal(seen[1].tenant,'tenant-b');
  state={issuer:'https://untrusted.example.test',subject:'opaque-subject',active:true};
  assert.equal(await provider.authenticate(request()),null);
  state={issuer:'https://id.example.test',subject:'opaque-subject',active:false};
  assert.equal(await provider.authenticate(request()),null);
  state=null;
  assert.equal(await provider.authenticate(request()),null);
  assert.throws(()=>verifiedIdentityAdapter({trustedIssuers:['http://id.example.test'],secret,verifySession:async()=>null,
    resolveMembership:async()=>null,middleware:(_req,_res,next)=>next()}));
});

test('provider transport contract validates managed credentials, explicit model capabilities, tool calls and usage using mocks',async()=>{
  const settings=validateAiTransportConfiguration({provider:'openai',endpoint:'https://ai.example.test/v1/responses',model:'mock-model-v3',
    credentialEnvironmentVariable:'ACUITY_AI_CREDENTIAL',capabilities:{structuredOutput:true,toolInvocation:true,streaming:true,tokenUsage:true,cancellation:true},
    timeoutMs:5000,maxOutputTokens:500,maxRetries:1,pricing:{currency:'USD',inputMicrosPerMillion:125000,outputMicrosPerMillion:500000,effectiveDate:'2026-12-01'}},
  {ACUITY_AI_ENDPOINT_ALLOWLIST:'ai.example.test',ACUITY_AI_CREDENTIAL:'synthetic-secret'});
  assert.equal(settings.model,'mock-model-v3');
  assert.throws(()=>validateAiTransportConfiguration({...settings,endpoint:'https://other.example.test/v1/responses'},
    {ACUITY_AI_ENDPOINT_ALLOWLIST:'ai.example.test',ACUITY_AI_CREDENTIAL:'synthetic-secret'}),/allowlist/);
  assert.throws(()=>requireAiCapabilities({...settings.capabilities,toolInvocation:false},{toolInvocation:true}),
    (error:unknown)=>error instanceof AiTransportError&&error.code==='unsupported-capability');
  const controller=new AbortController();
  const events:string[]=[];
  const transport:AiProviderTransport={async execute(_configuration,request,onEvent){
    request.signal.throwIfAborted();
    onEvent?.({type:'text-delta',text:'partial'});onEvent?.({type:'tool-call',toolId:'knowledge.lookup',arguments:{query:'synthetic'}});
    onEvent?.({type:'usage',inputTokens:100,outputTokens:20,cachedTokens:10});
    return {structuredOutput:{body:'synthetic'},usage:{inputTokens:100,outputTokens:20,cachedTokens:10},providerRequestId:'mock-request'};
  }};
  const output=await transport.execute(settings,{instructions:'synthetic',input:{task:'test'},responseSchema:{type:'object'},
    tools:[{id:'knowledge.lookup',name:'lookup',inputSchema:{type:'object'}}],signal:controller.signal},event=>events.push(event.type));
  assert.deepEqual(events,['text-delta','tool-call','usage']);
  assert.equal(output.usage?.inputTokens,100);assert.equal(output.providerRequestId,'mock-request');
  controller.abort(new Error('synthetic cancellation'));
  await assert.rejects(async()=>{controller.signal.throwIfAborted();await transport.execute(settings,
    {instructions:'',input:{},responseSchema:{},tools:[],signal:controller.signal});},/synthetic cancellation/);
});

test('production HTTP guards require the approved host, HTTPS, security headers and verified authentication',async t=>{
  const store=new Store(':memory:');
  const app=createApp(store,loadSkills(),fixture,undefined,{NODE_ENV:'production',ACUITY_PUBLIC_ORIGIN:'https://acuity.example.test',
    ACUITY_TRUSTED_PROXY_HOPS:'1',ACUITY_CURSOR_SECRET:secret},true,{middleware:(_req,_res,next)=>next(),authenticate:()=>null});
  await app.locals.initialize();
  const server=app.listen(0,'127.0.0.1');
  t.after(async()=>{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await store.db.close();});
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const address=server.address();if(!address||typeof address==='string') throw new Error('Synthetic HTTP server did not bind.');
  const send=(path:string,host:string,proto:string)=>new Promise<{status:number;headers:Record<string,string|string[]|undefined>}>(resolve=>{
    const request=httpRequest({host:'127.0.0.1',port:address.port,path,headers:{host,'x-forwarded-proto':proto}},response=>{
      response.resume();response.on('end',()=>resolve({status:response.statusCode??0,headers:response.headers}));
    });request.end();
  });
  const health=await send('/api/health','acuity.example.test','https');
  assert.equal(health.status,200);assert.equal(health.headers['strict-transport-security'],'max-age=31536000; includeSubDomains');
  assert.equal((await send('/api/bootstrap','acuity.example.test','https')).status,401);
  assert.equal((await send('/api/health','attacker.example.test','https')).status,403);
  assert.equal((await send('/api/health','acuity.example.test','http')).status,400);
});
