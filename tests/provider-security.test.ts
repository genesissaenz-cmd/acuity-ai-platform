import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createProvider,fixture,type Context } from '../server/provider.ts';
import { loadSkills } from '../server/skills.ts';

const key='test-provider-secret';
const env={ACUITY_MODE:'openai',OPENAI_API_KEY:key,ACUITY_DAILY_USD:'1'};
const context:Context={task:'Synthetic task',skill:loadSkills()[0],prior:[],history:'',
  sources:[{id:'authorized',title:'Fixture',body:'Synthetic public text.',kind:'reference'}]};
const unused:typeof fetch=async()=>assert.fail('Unexpected provider dispatch.');
const content=(body:string,sourceIds:unknown[]=[])=>({type:'message',content:[{type:'output_text',text:JSON.stringify({body,sourceIds})}]});

test('fixture startup and adapter configuration cannot authorize a live destination or credential',()=>{
  for (const mode of [undefined,'fixture']) {
    assert.equal(createProvider({...env,ACUITY_MODE:mode,ACUITY_PROVIDER_ENDPOINT:'http://ignored.invalid'},unused),fixture);
  }
  assert.equal(fixture.reservation,0);
  assert.equal(fixture.dailyCap,0);
  assert.throws(()=>createProvider({...env,NODE_ENV:'production'},unused),/controlled test transport/);
  assert.throws(()=>createProvider({...env,OPENAI_API_KEY:'commercial-credential-placeholder'},unused),/synthetic server API key/);
  assert.throws(()=>createProvider({...env,OPENAI_API_KEY:'test-key\nnewline'},unused),/synthetic server API key/);
  for (const destination of [
    'http://mock.invalid/v1/responses',
    'https://example.org/v1/responses',
    'https://127.0.0.1/v1/responses',
    'https://api.openai.com/v1/responses?unexpected=true',
    'https://mock.invalid:8443/v1/responses',
    'https://mock.invalid/v1/responses#fragment',
    'https://user@mock.invalid/v1/responses',
    'https://mock.invalid/unapproved'
  ]) assert.throws(()=>createProvider({...env,ACUITY_PROVIDER_ENDPOINT:destination},unused),/approved HTTPS provider endpoint/);
});

test('mock dispatch uses a reserved host, omits browser credentials and never follows redirects',async()=>{
  let calls=0;
  const adapter=createProvider(env,async(endpoint,options)=>{
    calls++;
    assert.equal(new URL(String(endpoint)).hostname.endsWith('.invalid'),true);
    assert.equal(options?.redirect,'error');
    assert.equal(options?.credentials,'omit');
    assert.equal(options?.cache,'no-store');
    assert.equal(JSON.parse(String(options?.body)).tools,undefined);
    return new Response(null,{status:307,headers:{location:'https://other.invalid/v1/responses'}});
  });
  await assert.rejects(adapter.run(context),{code:'rejected',retries:0});
  assert.equal(calls,1);
});

test('mock dispatch bounds request bytes, declared response length and chunked response bodies',async()=>{
  const oversize=createProvider(env,unused);
  await assert.rejects(oversize.run({...context,task:'é'.repeat(13_000)}),{code:'rejected',retries:0});
  const responseTooLarge=createProvider(env,async()=>new Response('{}',{headers:{
    'content-type':'application/json','content-length':String(256 * 1024)
  }}));
  await assert.rejects(responseTooLarge.run(context),{code:'invalid-response',retries:0});
  let cancelled=false;
  const streamedTooLarge=createProvider(env,async()=>new Response(new ReadableStream<Uint8Array>({
    pull(controller){controller.enqueue(new Uint8Array(64 * 1024));},
    cancel(){cancelled=true;}
  }),{headers:{'content-type':'application/json'}}));
  await assert.rejects(streamedTooLarge.run(context),{code:'invalid-response',retries:0});
  assert.equal(cancelled,true);
});

test('mock transport and body reads finish when the caller aborts',async()=>{
  const started=Promise.withResolvers<void>();
  const controller=new AbortController();
  const adapter=createProvider(env,async()=>{started.resolve();return await new Promise<Response>(()=>{});});
  const reading=adapter.run({...context,signal:controller.signal});
  await started.promise;
  controller.abort();
  await assert.rejects(reading,{code:'transport',retries:0});

  const bodyStarted=Promise.withResolvers<void>();
  const bodyController=new AbortController();
  let cancelled=false;
  const unendingBody=createProvider(env,async()=>new Response(new ReadableStream<Uint8Array>({
    pull(){bodyStarted.resolve();return new Promise<void>(()=>{});},
    cancel(){cancelled=true;}
  }),{headers:{'content-type':'application/json'}}));
  const streaming=unendingBody.run({...context,signal:bodyController.signal});
  await bodyStarted.promise;
  bodyController.abort();
  await assert.rejects(streaming,{code:'transport',retries:0});
  assert.equal(cancelled,true);
});

test('mock output filters unknown citations, strips the credential and rejects unapproved capabilities',async()=>{
  const answer=createProvider(env,async()=>Response.json({status:'completed',
    output:[content('Synthetic '+key,['authorized','not-authorized'])]}));
  const result=await answer.run(context);
  assert.equal(result.section?.body,'Synthetic [redacted]');
  assert.deepEqual(result.section?.sourceIds,['authorized']);

  const withTool=createProvider(env,async()=>Response.json({status:'completed',output:[
    content('Fixture'),{type:'function_call',name:'synthetic-write'}
  ]}));
  assert.equal((await withTool.run(context)).section,null);
  const wrongModel=createProvider(env,async()=>Response.json({status:'completed',model:'unapproved-model',output:[content('fixture')]}));
  assert.deepEqual(await wrongModel.run(context),{section:null,usage:null,retries:0});
  const invalidUsage=createProvider(env,async()=>Response.json({status:'completed',output:[content('fixture')],
    usage:{input_tokens:50_000,output_tokens:5000}}));
  assert.equal((await invalidUsage.run(context)).usage,null);
});

test('one transport deadline covers the retry and stalled response',async t=>{
  const expiry=new AbortController();
  const configured=t.mock.method(AbortSignal,'timeout',()=>{
    return expiry.signal;
  });
  const started=Promise.withResolvers<void>();
  let calls=0;
  const adapter=createProvider(env,async(_endpoint,options)=>{
    calls++;
    assert.equal(options?.signal,expiry.signal);
    if (calls===1) return new Response(null,{status:503});
    started.resolve();
    return new Promise<Response>(()=>{});
  });
  const result=adapter.run(context);
  await started.promise;
  expiry.abort(new DOMException('Test clock expired','TimeoutError'));
  await assert.rejects(result,{code:'timeout',retries:1});
  assert.equal(calls,2);
  assert.equal(configured.mock.callCount(),1);
  assert.deepEqual(configured.mock.calls[0].arguments,[15_000]);
});
