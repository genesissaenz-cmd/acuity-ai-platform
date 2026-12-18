import { filterAsync } from './async-filter.ts';
import { DatabaseUnavailable, type Database } from './db/database.ts';
import { telemetry, type DiagnosticSink } from './observability.ts';
import { CollectionPages, collectionRouter } from './collection-routes.ts';
import { Pagination } from './pagination.ts';
import { RequestLimits, requestLimitSettings, admitRequest } from './request-limits.ts';
import { lifecycleRouter } from './lifecycle.ts';
import { readSkillArchive, writeSkillArchive } from './skill-archive.ts';
import { attachmentSummary, saveAttachment } from './attachments.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { fixtureAuthentication, type AuthenticationProvider, type Principal } from './auth.ts';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { projectRoot } from './config.ts';
import { type Skill } from './skills.ts';
import { type Identity, type Run, Store } from './store.ts';
import { fixture, type Provider } from './provider.ts';
import { Catalog, CatalogError, type Conversation, domains, integrations, tools } from './catalog.ts';
import { EvaluationLab } from './evaluation.ts';
import { Jobs } from './jobs.ts';
import { planSkills } from './planning.ts';
import { usageReport } from './usage-report.ts';
import { marketingWorkflowRouter } from './workflow.ts';
import { Governance } from './governance.ts';
import { lookup } from './tools.ts';

export const demoIdentity: Identity = { tenant: 'demo-institution', user: 'local-operator', role: 'admin' };
const publicRun = ({ requestHash:_requestHash,leaseOwner:_leaseOwner,leaseUntil:_leaseUntil,...run }:Run,identity:Identity) =>
  identity.role==='admin' ? run : { ...run,plan:undefined,assistant:run.assistant ? {
    id:run.assistant.id,version:run.assistant.version,name:run.assistant.name
  } : undefined };
const attachmentSafe=(item:Conversation)=>({...item,attachments:item.attachments?.map(attachmentSummary)});
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function createApp(store: Store, skills: Skill[], provider: Provider, initialIdentity = demoIdentity, env = process.env, managedFixture=false, authentication?:AuthenticationProvider,sink?:DiagnosticSink,reportingDatabase?:Database) {
  if (env.NODE_ENV==='production' && !authentication) throw new Error('Production requires institutional authentication.');
  const app = express();
  // Clerk must inspect each request before logging, origin checks, and body parsing.
  if (authentication?.middleware) app.use(authentication.middleware);
  const catalog = new Catalog(store.db,skills);
  const governance=managedFixture ? new Governance(store.db,catalog) : undefined;
  if (authentication && !governance) throw new Error('An authentication provider requires membership resolution.');
  const authenticator=authentication ?? (governance ? fixtureAuthentication(initialIdentity,env) : undefined);
  const seedTenants=[...new Set([initialIdentity.tenant,'demo-institution','demo-satellite'])];
  const initialized=!authentication && governance ? store.db.withTenantContext(seedTenants,async()=>{
    await governance.seed();
    await store.seed(initialIdentity.tenant);
  }) : Promise.resolve();
  void initialized.catch(()=>{});
  const session=new AsyncLocalStorage<Principal & {role:Identity['role']}>();
  const principal=()=>{
    const authenticated=session.getStore();
    if (!authenticated) throw new CatalogError(401,'Authentication is required.');
    return authenticated;
  };
  const identity:Identity = governance ? {
    get tenant() { return principal().tenant; },
    get user() { return principal().user; },
    get fixtureOperator() { return !authentication && principal().fixtureOperator===true; },
    get role() { return principal().role; },
    async refresh() {
      const current=principal();
      current.role=(await governance.resolve(current.tenant,current.user)).member.role;
      return current.role;
    }
  } : initialIdentity;
  const log=telemetry(sink);
  const jobs = new Jobs(store,catalog,identity,provider,governance);
  app.locals.stopJobs=()=>jobs.stop();
  const lab = new EvaluationLab(jobs);
  const pages=new CollectionPages(store.db,catalog,new Pagination(env.ACUITY_CURSOR_SECRET),governance);
  const limits=new RequestLimits(requestLimitSettings(env));
  app.locals.initialize=()=>initialized;
  const projectRun=(run:Run)=>publicRun(run,identity);
  const canReadRun=async (run:Run) => !run.erased && (!governance || identity.role==='admin' || await governance.canUseRun(identity,run));
  const eventStreams=new Map<string,number>();
  let activeStreams=0;
  app.disable('x-powered-by');
  app.set('trust proxy',Number(env.ACUITY_TRUSTED_PROXY_HOPS ?? 0));
  app.use(log.request);
  app.use((req,res,next) => {
    res.set({ 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()' });
    if (env.NODE_ENV==='production') res.set('Strict-Transport-Security','max-age=31536000; includeSubDomains');
    const configuredOrigin=env.ACUITY_PUBLIC_ORIGIN;
    if (configuredOrigin) {
      let publicOrigin:URL;
      try { publicOrigin=new URL(configuredOrigin); } catch { res.status(503).json({error:'Hosted origin configuration is invalid.'}); return; }
      if (req.get('host')!==publicOrigin.host) { res.status(403).json({error:'Use the approved application host.'}); return; }
      if (env.NODE_ENV==='production' && !req.secure) { res.status(400).json({error:'HTTPS is required.'}); return; }
    } else {
    // nosemgrep: security.semgrep.gitlab-nodejs.rules_lgpl_javascript_dos_rule-regex-dos -- fixed anchored hostname allowlist pattern; input is bounded by HTTP header limits.
      if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(req.headers.host ?? '')) {
      res.status(403).json({ error:'Use the local sandbox address.' }); return;
      }
    }
    next();
  });
  const runJson = express.json({ limit:'12kb' });
  const studioJson = express.json({ limit:'96kb' });
  app.use('/api',(req,res,next) => {
    res.set('Cache-Control','no-store');
    const expectedOrigin=env.ACUITY_PUBLIC_ORIGIN ?? 'http://'+req.get('host');
    if (!['GET','HEAD'].includes(req.method) && (req.get('origin') !== expectedOrigin || !req.is('application/json'))) {
      res.status(403).json({ error:'Use the sandbox origin and JSON for this request.' }); return;
    }
    (req.path === '/runs' ? runJson : studioJson)(req,res,error=>{
      if (error) { next(error); return; }
      if (!['GET','HEAD'].includes(req.method) && (req.body!==undefined && (!req.body || typeof req.body!=='object' || Array.isArray(req.body)))) {
        res.status(400).json({error:'Send a JSON object for this request.'}); return;
      }
      req.body ??= {};
      next();
    });
  });
  app.get('/api/ready',async (_req,res) => {
    try {
      await initialized;
      await store.db.prepare('SELECT 1').get();
      res.json({status:'ready',mode:provider.mode});
    } catch { res.status(503).json({status:'unavailable'}); }
  });
  app.get('/api/health',(_req,res) => res.json({ status:'ok',mode:'fixture' }));
  if (governance) {
    app.use('/api',async(req,res,next) => {
      await initialized;
      const authenticated=await authenticator!.authenticate(req);
      if (!authenticated) throw new CatalogError(401,'Authentication is required.');
      await store.db.withTenantContext(authenticated.tenant,async()=>{
        const {member}=await governance.resolve(authenticated.tenant,authenticated.user);
        await session.run({...authenticated,role:member.role},async()=>{
          if (await admitRequest(req,res,store.db,limits,identity)) next();
        });
      });
    });
    app.all('/api/operations',async(req,res)=>{
      if(!app.locals.operations||!['GET','POST'].includes(req.method))return res.status(404).json({error:'Requires local SQLite preview.'});
      const members=identity.role==='admin'?(await governance.overview(identity)).members.filter(m=>m.status==='active').map(m=>m.user):[identity.user];
      try{res.json(app.locals.operations.run(identity,members,req.method==='POST'?req.body:undefined))}
      catch(e){const error=e instanceof Error?e.message:'Invalid record';res.status(error==='Access denied'?403:400).json({error})}
    });
    app.get('/api/diagnostics',async (_req,res)=>{
      await catalog.requireAdmin(identity);
      res.json({database:store.db.metrics()});
    });
    app.use('/api/lifecycle',lifecycleRouter(store.db,identity));
    const withManagementIdentity=async<T>(req:Request,work:(managed:Identity)=>Promise<T>)=>{
      const managed=await governance.managementIdentity(identity,req.query.tenant);
      return store.db.withTenantContext(managed.tenant,()=>work(managed));
    };
    app.get('/api/governance',async (req,res) => res.json(await withManagementIdentity(req,managed=>governance.overview(managed))));
    app.post('/api/governance/institutions/:id',async (req,res) => res.json((await governance.saveOrganization(identity,req.params.id,req.body))));
    app.post('/api/governance/framework/:key',async (req,res) => res.json((await governance.assignFramework(identity,req.params.key,req.body))));
    app.post('/api/governance/domains/:id',async (req,res) => res.json((await governance.saveDomain(identity,req.params.id,req.body))));
    app.post('/api/governance/members/:id',async (req,res) => res.json(await withManagementIdentity(req,managed=>governance.saveMember(managed,req.params.id,req.body))));
    app.post('/api/governance/assistants/:id',async (req,res) => res.status(201).json((await governance.saveAssistant(identity,req.params.id,req.body))));
    app.post('/api/governance/assistants/:id/activation',async (req,res) => res.json((await governance.activate(identity,req.params.id,req.body?.version))));
  }
  if (!governance) app.use('/api',async(req,res,next)=>{
    if (await admitRequest(req,res,store.db,limits,identity)) next();
  });
  app.use('/api/research',(req,res,next)=>app.locals.researchRouter ? app.locals.researchRouter(req,res,next) : next());
  app.use('/api',collectionRouter(pages,identity,canReadRun,projectRun,governance));
  app.use('/api/marketing-workflows',marketingWorkflowRouter(jobs));
  app.get('/api/bootstrap',async (_req,res) => {
    // Keep one recovery trigger at startup and on the background schedule. The route also
    // supports embedded fixture applications that do not run the executable's scheduler.
    await store.recover();
    const policy=await governance?.policy(identity);
    const [org,assistants,available,runs,knowledge,conversations]=await Promise.all([
      governance?.resolve(identity.tenant,identity.user),governance?.assistants(identity),
      catalog.snapshot(identity),pages.executions(identity,{limit:'100'},canReadRun,projectRun),
      pages.references(identity),pages.conversations(identity)
    ]);
    const authorizedDomains=governance&&org
      ? domains.filter(domain=>org.org.domains.includes(domain)&&org.member.domains.includes(domain))
      : domains;
    const assistantDirectory=(assistants ?? []).map(assistant=>({
      id:assistant.id,version:assistant.version,name:assistant.name,approval:assistant.approval,domain:assistant.domain,
      description:assistant.description,
      skills:available.filter(skill=>!policy||policy.skill(skill,assistant)).map(({name,metadata})=>({name,title:metadata.title,version:metadata.version})),
      tools:tools.filter(tool=>!policy||policy.tool(tool.id,assistant)).map(({id,name})=>({id,name})),
      references:knowledge.items.filter(reference=>!policy||policy.reference(reference,assistant)).map(({id,title,kind})=>({id,title,kind}))
    }));
    res.json({ organization:org?.org.name,assistants:assistantDirectory,
      skills:available.filter(skill=>!policy || policy.skill(skill)).map(({instructions:_instructions,...skill})=>skill),
      runs:runs.items,knowledge:knowledge.items,domains:authorizedDomains,
      tools:tools.filter(tool=>!policy || policy.tool(tool.id)),integrations,conversations:conversations.items,
      cursors:{runs:runs.nextCursor,knowledge:knowledge.nextCursor,conversations:conversations.nextCursor},
      settings:{mode:provider.mode,model:provider.model,dailyCap:provider.dailyCap,role:identity.role} });
  });
  app.get('/api/evaluations',async (req,res) => res.json((await lab.overview(req.query.before,req.query.scenario))));
  app.post('/api/evaluations/marketing-pilot',async (_req,res) => res.status(201).json((await lab.installMarketingPilot())));
  app.post('/api/evaluations/scenarios',async (req,res) => res.status(201).json((await lab.save(null,req.body))));
  app.post('/api/evaluations/scenarios/:id',async (req,res) => res.json((await lab.save(req.params.id,req.body))));
  app.post('/api/evaluations/results/:id/reviews',async (req,res) => res.status(201).json((await lab.review(req.params.id,req.body))));
  app.post('/api/evaluations/run',async (req,res) => res.status(201).json(await lab.run(req.body)));
  app.get('/api/usage/report',async (req,res) => {
    (await catalog.requireAdmin(identity));
    const reportDb=reportingDatabase ?? store.db;
    res.json(await reportDb.withTenantContext(identity.tenant,()=>usageReport(store,identity.tenant,req.query.dimension,req.query.since,
      {identity,pagination:pages.pagination,query:req.query},reportDb)));
  });
  app.post('/api/usage/reconcile',async(req,res)=>{
    (await catalog.requireAdmin(identity));
    if (provider.mode!=='fixture' || req.body?.source!=='synthetic-fixture') throw new CatalogError(403,'Only synthetic fixture usage can be reconciled locally.');
    const {source:_source,...record}=req.body;
    res.status(201).json(await store.reconcileSyntheticUsage(identity,record));
  });
  app.get('/api/providers',async (_req,res) => {
    (await catalog.requireAdmin(identity));
    res.json({ name:'OpenAI', model:env.ACUITY_MODEL || 'gpt-5.4-mini', credentialsPresent:Boolean(env.OPENAI_API_KEY),
      mode:'Fixture only', readiness:'Disconnected · authorization required', capabilities:['Structured text','Token accounting'],
      spendingLimit:0, connectionTest:'Never authorized', error:env.ACUITY_MODE && env.ACUITY_MODE !== 'fixture'
        ? 'Live mode is disabled for V1.2. The server is using fixtures.' : null });
  });
  app.get('/api/studio',async (_req,res) => {
    (await catalog.requireAdmin(identity));
    res.json({ records:(await catalog.records(identity)), references:(await pages.references(identity,{view:'history',limit:'100'})).items, audit:(await catalog.audit(identity)) });
  });
  app.get('/api/studio/:id/:version/export',async (req,res) => {
    (await catalog.requireAdmin(identity));
    const version = (await catalog.records(identity)).find(record => record.id === req.params.id)?.versions
      .find(item => item.version === req.params.version);
    if (!version) throw new CatalogError(404,'Skill version not found.');
    res.json({ markdown:catalog.export(version) });
  });
  app.get('/api/studio/:id/:version/export.zip',async(req,res) => {
    (await catalog.requireAdmin(identity));
    const version=(await catalog.records(identity)).find(record=>record.id===req.params.id)?.versions.find(item=>item.version===req.params.version);
    if (!version) throw new CatalogError(404,'Skill version not found.');
    res.attachment(req.params.id+'.zip').send(await writeSkillArchive(catalog.export(version)));
  });
  app.post('/api/studio/import',async(req,res) => {
    (await catalog.requireAdmin(identity));
    const archive=req.body.archive===undefined ? undefined : await readSkillArchive(req.body.archive);
    res.status(201).json((await catalog.importSkill(identity,archive?.markdown ?? req.body.markdown,archive?.folder)));
  });
  app.post('/api/references/:id/archive',async (req,res) => res.status(201).json((await catalog.archiveReference(identity,req.params.id))));
  app.post('/api/studio/validate',async (req,res) => res.json((await catalog.validate(identity,req.body))));
  app.post('/api/studio/:id/:version/:action',async (req,res) => {
    const { id,version,action } = req.params;
    if (action !== 'test') {
      res.json((await catalog.changeSkill(identity,id,version,action,req.body))); return;
    }
    (await catalog.requireAdmin(identity));
    const draft = (await catalog.records(identity)).find(record => record.id===id)?.versions.find(item => item.version===version);
    if (draft?.status === 'retired') throw new CatalogError(409,'This skill version is retired.');
    if (!draft) throw new CatalogError(404,'Skill version not found.');
    const task = req.body?.task;
    if (typeof task !== 'string' || !task.trim() || task.length > 2400) throw new CatalogError(400,'Provide a fixture test task.');
    const skill = catalog.asSkill(draft);
    (await governance?.authorizePlan(identity,[skill]));
    const { references,invoked } = (await lookup(catalog,identity,skill,task,
      governance ? await filterAsync(await catalog.approved(identity),source=>governance.visibleReference(identity,source)) : undefined));
    const result = await fixture.run({ task,skill,sources:references,prior:[],history:'' });
    (await catalog.logFixtureTest(identity,id,version));
    res.json({ ...result, tools:invoked, sources:references, mode:'fixture' });
  });
  app.post('/api/references',async (req,res) => res.status(201).json((await catalog.saveReference(identity,null,req.body))));
  app.post('/api/references/:id/revise',async (req,res) => res.status(201).json((await catalog.saveReference(identity,req.params.id,req.body))));
  app.post('/api/references/:id/:version/approve',async (req,res) => res.json((await catalog.approveReference(identity,req.params.id,Number(req.params.version)))));
  app.post('/api/conversations',async (req,res) => res.status(201).json((await catalog.saveConversation(identity,null,req.body?.title))));
  app.post('/api/conversations/:id/rename',async (req,res) => res.json(attachmentSafe((await catalog.saveConversation(identity,req.params.id,req.body?.title)))));
  app.post('/api/conversations/:id/archive',async (req,res) => res.json(attachmentSafe((await catalog.archiveConversation(identity,req.params.id,req.body?.archived)))));
  app.post('/api/conversations/:id/attachments',async (req,res)=>
    res.status(201).json((await saveAttachment(store.db,catalog,identity,req.params.id,req.body))));
  app.get('/api/conversations/:id/attachments/:attachment',async (req,res)=>{
    const attachment=(await catalog.conversation(identity,req.params.id))?.attachments?.find(item=>item.id===req.params.attachment);
    if (!attachment) throw new CatalogError(404,'Attachment not found.');
    res.json(attachment);
  });
  app.get('/api/conversations/:id',async (req,res) => {
    const conversation = (await catalog.conversation(identity,req.params.id));
    if (!conversation) throw new CatalogError(404,'Conversation not found.');
    const page=await pages.executions(identity,{limit:'100'},canReadRun,projectRun,conversation.id);
    res.json({conversation:attachmentSafe(conversation),runs:page.items.reverse(),nextCursor:page.nextCursor});
  });
  app.get('/api/runs/:id/events',async (req,res)=>{
    const read=async ()=>{
      const run=(await store.get(identity,req.params.id));
      await identity.refresh?.();
      if (!run || !(await canReadRun(run))) throw new CatalogError(404,'Execution not found.');
      return run;
    };
    const initial=(await read());
    const active=['queued','running'].includes(initial.status);
    if (active) {
      const key=JSON.stringify([identity.tenant,identity.user]);
      const count=eventStreams.get(key) ?? 0;
      if (count>=4 || activeStreams>=32) throw new CatalogError(429,'Too many open progress streams.');
      eventStreams.set(key,count+1);
      activeStreams++;
      res.once('close',()=>{
        const remaining=(eventStreams.get(key) ?? 1)-1;
        if (remaining) eventStreams.set(key,remaining);
        else eventStreams.delete(key);
        activeStreams--;
      });
    }
    res.set({'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'});
    res.flushHeaders();
    let last='';
    const send=(run:Run)=>{
      const state=JSON.stringify({id:run.id,status:run.status,completed:run.sections.length,
        steps:run.invoked,mode:run.mode,contract:1});
      if (state!==last) { res.write('event: state\ndata: '+state+'\n\n');last=state; }
      if (!['queued','running'].includes(run.status)) res.end();
    };
    send(initial);
    if (res.writableEnded) return;
    const started=Date.now();
    let timer:ReturnType<typeof setTimeout>|undefined;
    let closed=false;
    const poll=async()=>{
      try {
        if (Date.now()-started>65_000) res.end();
        else {
          const current=await read();
          if (!closed) send(current);
        }
      } catch { res.end(); }
      if (!closed && !res.writableEnded) timer=setTimeout(poll,500);
    };
    timer=setTimeout(poll,500);
    res.once('close',()=>{closed=true;clearTimeout(timer);});
  });
  app.get('/api/runs/:id',async (req,res) => {
    const run = (await store.get(identity,req.params.id));
    if (!run || !(await canReadRun(run))) throw new CatalogError(404,'Execution not found.');
    res.json(publicRun(run,identity));
  });
  app.post('/api/runs/:id/cancel',async (req,res) => {
    (await jobs.cancel(req.params.id));
    res.status(202).json({ status:'cancellation requested' });
  });
  app.post('/api/runs',async (req,res) => {
    const { task,selection,parentId=null,conversationId=null,requestId=null,background=false,approved=false,assistantId=null,attachmentIds=[] } = req.body ?? {};
    if (typeof task !== 'string' || !task.trim() || task.trim().length > 2400
      || typeof background !== 'boolean' || typeof approved !== 'boolean'
      || !Array.isArray(attachmentIds) || attachmentIds.length>2 || new Set(attachmentIds).size!==attachmentIds.length
      || attachmentIds.some(value=>typeof value!=='string' || !uuid.test(value))
      || (assistantId!==null && (typeof assistantId!=='string' || assistantId.length>64))
      || typeof selection !== 'string' || selection.length > 100
      || [parentId,conversationId,requestId].some(id => id !== null && (typeof id !== 'string' || !uuid.test(id)))) {
      throw new CatalogError(400,'Enter a task of 1 to 2,400 characters and select a supported skill.');
    }
    const orderedAttachments=[...attachmentIds].sort();
    const requestHash = createHash('sha256').update(JSON.stringify([task.trim(),selection,parentId,conversationId,...(approved ? [true] : []),...(assistantId ? ['assistant',assistantId] : []),...(orderedAttachments.length ? [orderedAttachments] : [])])).digest('hex');
    const existing = requestId && (await store.get(identity,requestId));
    if (existing) {
      if (!(await canReadRun(existing))) throw new CatalogError(404,'Execution not found.');
      if (existing.requestHash !== requestHash) throw new CatalogError(409,'This request identifier was already used for a different task.');
      res.json(publicRun(existing,identity)); return;
    }
    const conversation = conversationId ? (await catalog.conversation(identity,conversationId)) : null;
    if (conversationId && !conversation) throw new CatalogError(404,'Conversation not found.');
    if (conversation?.archived) throw new CatalogError(409,'Restore the conversation before adding a turn.');
    const parent = parentId ? (await store.get(identity,parentId)) : null;
    if (parentId && (parent?.erased || parent?.status !== 'completed' || (parent.conversationId ?? null) !== conversationId || (parent.assistant?.id ?? null) !== assistantId)) {
      throw new CatalogError(404,'Previous execution is unavailable.');
    }
    const attachments=(conversation?.attachments ?? []).filter(item=>attachmentIds.includes(item.id));
    if (attachments.length!==attachmentIds.length) throw new CatalogError(404,'Attachment not found in this conversation.');
    const assistant=(await governance?.assistant(identity,assistantId));
    const policy=await governance?.policy(identity);
    const plan=await planSkills(catalog,identity,task,selection,false,skill=>!policy || (policy.skill(skill,assistant)
      && (skill.toolIds ?? ['knowledge.lookup']).every(tool=>policy.tool(tool,assistant))));
    const job = (await jobs.schedule({ task:task.trim(),plan,parent,conversationId:conversationId ?? undefined,
      requestId:requestId ?? undefined,requestHash,approved,assistantId:assistantId ?? undefined,attachments }));
    if (background && !job.duplicate) {
      void job.done.catch(()=>log.emit('error','execution_persistence_failed',{requestId:res.locals.requestId}));
      res.status(202).json(publicRun(job.run,identity));
    } else {
      const completed=await job.done;
      if (!(await canReadRun(completed))) throw new CatalogError(404,'Execution not found.');
      res.status(job.duplicate ? 200 : 201).json(publicRun(completed,identity));
    }
  });
  app.use('/api',(_req,res) => res.status(404).json({ error:'Endpoint not found.' }));
  app.use(express.static(resolve(projectRoot,'dist')));
  app.get(/.*/,(_req,res) => res.sendFile(resolve(projectRoot,'dist/index.html')));
  app.use((error:{ status?:number },_req:Request,res:Response,next:NextFunction) => {
    if (res.headersSent) { next(error); return; }
    if (error instanceof CatalogError) { res.status(error.status).json({ error:error.message }); return; }
    if (error instanceof DatabaseUnavailable) {
      res.set('Retry-After','1');
      res.status(503).json({error:'Storage is busy or unavailable. Retry shortly.'}); return;
    }
    const status = error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
    res.status(status).json({ error:status === 500 ? 'The sandbox could not process the request.' : 'Invalid or oversized request.' });
  });
  return app;
}
