import express, { type Request, type Response, type NextFunction } from 'express';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { projectRoot } from './config.ts';
import { type Skill } from './skills.ts';
import { type Identity, type Run, Store } from './store.ts';
import { fixture, type Provider } from './provider.ts';
import { Catalog, CatalogError, domains, integrations, tools } from './catalog.ts';
import { EvaluationLab } from './evaluation.ts';
import { Jobs } from './jobs.ts';
import { planSkills } from './planning.ts';
import { usageReport } from './usage-report.ts';
import { marketingWorkflowRouter } from './workflow.ts';
import { Governance } from './governance.ts';
import { lookup } from './tools.ts';

export const demoIdentity: Identity = { tenant: 'demo-institution', user: 'local-operator', role: 'admin' };
const publicRun = ({ requestHash:_requestHash,...run }:Run,identity:Identity) =>
  identity.role==='admin' ? run : { ...run,plan:undefined,assistant:run.assistant ? {
    id:run.assistant.id,version:run.assistant.version,name:run.assistant.name
  } : undefined };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function createApp(store: Store, skills: Skill[], provider: Provider, initialIdentity = demoIdentity, env = process.env, managedFixture=false) {
  const app = express();
  const catalog = new Catalog(store.db,skills);
  const governance=managedFixture ? new Governance(store.db,catalog) : undefined;
  governance?.seed();
  const identity:Identity = governance ? {
    tenant:initialIdentity.tenant,user:initialIdentity.user,
    get role() { return governance.resolve(initialIdentity.tenant,initialIdentity.user).member.role; }
  } : initialIdentity;
  const jobs = new Jobs(store,catalog,identity,provider,governance);
  const lab = new EvaluationLab(jobs);
  const canReadRun=(run:Run) => !governance || identity.role==='admin' || governance.canUseRun(identity,run);
  app.disable('x-powered-by');
  app.use((req,res,next) => {
    res.set({ 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'X-Frame-Options':'DENY' });
    if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(req.headers.host ?? '')) {
      res.status(403).json({ error:'Use the local sandbox address.' }); return;
    }
    next();
  });
  const runJson = express.json({ limit:'12kb' });
  const studioJson = express.json({ limit:'96kb' });
  app.use('/api',(req,res,next) => {
    res.set('Cache-Control','no-store');
    if (!['GET','HEAD'].includes(req.method) && (req.get('origin') !== 'http://'+req.get('host') || !req.is('application/json'))) {
      res.status(403).json({ error:'Use the sandbox origin and JSON for this request.' }); return;
    }
    (req.path === '/runs' ? runJson : studioJson)(req,res,next);
  });
  app.get('/api/health',(_req,res) => res.json({ status:'ok',mode:'fixture' }));
  if (governance) {
    app.use('/api',(_req,_res,next) => { governance.resolve(identity.tenant,identity.user); next(); });
    app.get('/api/governance',(req,res) => res.json(governance.overview(governance.managementIdentity(identity,req.query.tenant))));
    app.post('/api/governance/institutions/:id',(req,res) => res.json(governance.saveOrganization(identity,req.params.id,req.body)));
    app.post('/api/governance/domains/:id',(req,res) => res.json(governance.saveDomain(identity,req.params.id,req.body)));
    app.post('/api/governance/members/:id',(req,res) => res.json(governance.saveMember(governance.managementIdentity(identity,req.query.tenant),req.params.id,req.body)));
    app.post('/api/governance/assistants/:id',(req,res) => res.status(201).json(governance.saveAssistant(identity,req.params.id,req.body)));
    app.post('/api/governance/assistants/:id/activation',(req,res) => res.json(governance.activate(identity,req.params.id,req.body?.version)));
  }
  app.use('/api/marketing-workflows',marketingWorkflowRouter(jobs));
  app.get('/api/bootstrap',(_req,res) => {
    store.recover();
    res.json({ organization:governance?.resolve(identity.tenant,identity.user).org.name, assistants:governance?.assistants(identity).map(({id,version,name,approval,domain})=>({id,version,name,approval,domain})) ?? [],
      skills:catalog.snapshot(identity).filter(skill=>!governance || governance.visibleSkill(identity,skill)).map(({ instructions:_instructions,...skill }) => skill), runs:store.list(identity).filter(canReadRun).map(run=>publicRun(run,identity)),
      knowledge:catalog.approved(identity).filter(source=>!governance || governance.visibleReference(identity,source)), domains,
      tools:tools.filter(tool=>!governance || governance.visibleTool(identity,tool.id)), integrations,
      conversations:catalog.conversations(identity),
      settings:{ mode:provider.mode, model:provider.model, dailyCap:provider.dailyCap, role:identity.role } });
  });
  app.get('/api/evaluations',(req,res) => res.json(lab.overview(req.query.before,req.query.scenario)));
  app.post('/api/evaluations/scenarios',(req,res) => res.status(201).json(lab.save(null,req.body)));
  app.post('/api/evaluations/scenarios/:id',(req,res) => res.json(lab.save(req.params.id,req.body)));
  app.post('/api/evaluations/results/:id/reviews',(req,res) => res.status(201).json(lab.review(req.params.id,req.body)));
  app.post('/api/evaluations/run',async (req,res) => res.status(201).json(await lab.run(req.body)));
  app.get('/api/usage/report',(req,res) => {
    catalog.requireAdmin(identity);
    res.json(usageReport(store,identity.tenant,req.query.dimension,req.query.since));
  });
  app.get('/api/providers',(_req,res) => {
    catalog.requireAdmin(identity);
    res.json({ name:'OpenAI', model:env.ACUITY_MODEL || 'gpt-5.4-mini', credentialsPresent:Boolean(env.OPENAI_API_KEY),
      mode:'Fixture only', readiness:'Disconnected · authorization required', capabilities:['Structured text','Token accounting'],
      spendingLimit:0, connectionTest:'Never authorized', error:env.ACUITY_MODE && env.ACUITY_MODE !== 'fixture'
        ? 'Live mode is disabled for V1.2. The server is using fixtures.' : null });
  });
  app.get('/api/studio',(_req,res) => {
    catalog.requireAdmin(identity);
    res.json({ records:catalog.records(identity), references:catalog.references(identity), audit:catalog.audit(identity) });
  });
  app.get('/api/studio/:id/:version/export',(req,res) => {
    catalog.requireAdmin(identity);
    const version = catalog.records(identity).find(record => record.id === req.params.id)?.versions
      .find(item => item.version === req.params.version);
    if (!version) throw new CatalogError(404,'Skill version not found.');
    res.json({ markdown:catalog.export(version) });
  });
  app.post('/api/studio/import',(req,res) => res.status(201).json(catalog.importSkill(identity,req.body?.markdown)));
  app.post('/api/references/:id/archive',(req,res) => res.status(201).json(catalog.archiveReference(identity,req.params.id)));
  app.post('/api/studio/validate',(req,res) => res.json(catalog.validate(identity,req.body)));
  app.post('/api/studio/:id/:version/:action',async (req,res) => {
    const { id,version,action } = req.params;
    if (action !== 'test') {
      res.json(catalog.changeSkill(identity,id,version,action,req.body)); return;
    }
    catalog.requireAdmin(identity);
    const draft = catalog.records(identity).find(record => record.id===id)?.versions.find(item => item.version===version);
    if (draft?.status === 'retired') throw new CatalogError(409,'This skill version is retired.');
    if (!draft) throw new CatalogError(404,'Skill version not found.');
    const task = req.body?.task;
    if (typeof task !== 'string' || !task.trim() || task.length > 2400) throw new CatalogError(400,'Provide a fixture test task.');
    const skill = catalog.asSkill(draft);
    governance?.authorizePlan(identity,[skill]);
    const { references,invoked } = lookup(catalog,identity,skill,task,
      governance ? catalog.approved(identity).filter(source=>governance.visibleReference(identity,source)) : undefined);
    const result = await fixture.run({ task,skill,sources:references,prior:[],history:'' });
    catalog.logFixtureTest(identity,id,version);
    res.json({ ...result, tools:invoked, sources:references, mode:'fixture' });
  });
  app.post('/api/references',(req,res) => res.status(201).json(catalog.saveReference(identity,null,req.body)));
  app.post('/api/references/:id/revise',(req,res) => res.status(201).json(catalog.saveReference(identity,req.params.id,req.body)));
  app.post('/api/references/:id/:version/approve',(req,res) => res.json(catalog.approveReference(identity,req.params.id,Number(req.params.version))));
  app.post('/api/conversations',(req,res) => res.status(201).json(catalog.saveConversation(identity,null,req.body?.title)));
  app.post('/api/conversations/:id/rename',(req,res) => res.json(catalog.saveConversation(identity,req.params.id,req.body?.title)));
  app.post('/api/conversations/:id/archive',(req,res) => res.json(catalog.archiveConversation(identity,req.params.id,req.body?.archived)));
  app.get('/api/conversations/:id',(req,res) => {
    const conversation = catalog.conversation(identity,req.params.id);
    if (!conversation) throw new CatalogError(404,'Conversation not found.');
    res.json({ conversation,runs:store.conversationRuns(identity,conversation.id).filter(canReadRun).map(run=>publicRun(run,identity)) });
  });
  app.get('/api/runs/:id',(req,res) => {
    const run = store.get(identity,req.params.id);
    if (!run || !canReadRun(run)) throw new CatalogError(404,'Execution not found.');
    res.json(publicRun(run,identity));
  });
  app.post('/api/runs/:id/cancel',(req,res) => {
    jobs.cancel(req.params.id);
    res.status(202).json({ status:'cancellation requested' });
  });
  app.post('/api/runs',async (req,res) => {
    const { task,selection,parentId=null,conversationId=null,requestId=null,background=false,approved=false,assistantId=null } = req.body ?? {};
    if (typeof task !== 'string' || !task.trim() || task.trim().length > 2400
      || typeof background !== 'boolean' || typeof approved !== 'boolean'
      || (assistantId!==null && (typeof assistantId!=='string' || assistantId.length>64))
      || typeof selection !== 'string' || selection.length > 100
      || [parentId,conversationId,requestId].some(id => id !== null && (typeof id !== 'string' || !uuid.test(id)))) {
      throw new CatalogError(400,'Enter a task of 1 to 2,400 characters and select a supported skill.');
    }
    const requestHash = createHash('sha256').update(JSON.stringify([task.trim(),selection,parentId,conversationId,...(approved ? [true] : []),...(assistantId ? ['assistant',assistantId] : [])])).digest('hex');
    const existing = requestId && store.get(identity,requestId);
    if (existing) {
      if (!canReadRun(existing)) throw new CatalogError(404,'Execution not found.');
      if (existing.requestHash !== requestHash) throw new CatalogError(409,'This request identifier was already used for a different task.');
      res.json(publicRun(existing,identity)); return;
    }
    const conversation = conversationId ? catalog.conversation(identity,conversationId) : null;
    if (conversationId && !conversation) throw new CatalogError(404,'Conversation not found.');
    if (conversation?.archived) throw new CatalogError(409,'Restore the conversation before adding a turn.');
    const parent = parentId ? store.get(identity,parentId) : null;
    if (parentId && (parent?.status !== 'completed' || (parent.conversationId ?? null) !== conversationId || (parent.assistant?.id ?? null) !== assistantId)) {
      throw new CatalogError(404,'Previous execution is unavailable.');
    }
    const assistant=governance?.assistant(identity,assistantId);
    const plan = planSkills(catalog,identity,task,selection,false,
      skill=>!governance || (governance.visibleSkill(identity,skill,assistant)
        && (skill.toolIds ?? ['knowledge.lookup']).every(tool=>governance.visibleTool(identity,tool,assistant))));
    const job = jobs.schedule({ task:task.trim(),plan,parent,conversationId:conversationId ?? undefined,
      requestId:requestId ?? undefined,requestHash,approved,assistantId:assistantId ?? undefined });
    if (background && !job.duplicate) {
      void job.done.catch(error => console.error('Execution persistence failed.',error instanceof Error ? error.name : 'Error'));
      res.status(202).json(publicRun(job.run,identity));
    } else res.status(job.duplicate ? 200 : 201).json(publicRun(await job.done,identity));
  });
  app.use('/api',(_req,res) => res.status(404).json({ error:'Endpoint not found.' }));
  app.use(express.static(resolve(projectRoot,'dist')));
  app.get(/.*/,(_req,res) => res.sendFile(resolve(projectRoot,'dist/index.html')));
  app.use((error:{ status?:number },_req:Request,res:Response,next:NextFunction) => {
    if (res.headersSent) { next(error); return; }
    if (error instanceof CatalogError) { res.status(error.status).json({ error:error.message }); return; }
    const status = error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
    res.status(status).json({ error:status === 500 ? 'The sandbox could not process the request.' : 'Invalid or oversized request.' });
  });
  return app;
}
