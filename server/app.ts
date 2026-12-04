import express, { type Request, type Response, type NextFunction } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { discover, type Skill } from './skills.ts';
import { type Identity, type Run, Store } from './store.ts';
import { fixture, type Provider } from './provider.ts';
import { Catalog, CatalogError, domains, integrations, tools } from './catalog.ts';
import { execute } from './runtime.ts';
import { lookup } from './tools.ts';

export const demoIdentity: Identity = { tenant: 'demo-institution', user: 'local-operator', role: 'admin' };
const publicRun = ({ requestHash:_requestHash,...run }:Run) => run;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function createApp(store: Store, skills: Skill[], provider: Provider, identity = demoIdentity, env = process.env) {
  const app = express();
  const catalog = new Catalog(store.db,skills);
  const controllers = new Map<string,AbortController>();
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
  app.get('/api/bootstrap',(_req,res) => {
    store.recover();
    res.json({ skills:catalog.snapshot(identity).map(({ instructions:_instructions,...skill }) => skill), runs:store.list(identity).map(publicRun),
      knowledge:catalog.approved(identity), domains, tools, integrations,
      conversations:catalog.conversations(identity),
      settings:{ mode:provider.mode, model:provider.model, dailyCap:provider.dailyCap, role:identity.role } });
  });
  app.get('/api/providers',(_req,res) => {
    catalog.requireAdmin(identity);
    res.json({ name:'OpenAI', model:env.ACUITY_MODEL || 'gpt-5.4-mini', credentialsPresent:Boolean(env.OPENAI_API_KEY),
      mode:'Fixture only', readiness:'Disconnected · authorization required', capabilities:['Structured text','Token accounting'],
      spendingLimit:0, connectionTest:'Never authorized', error:env.ACUITY_MODE && env.ACUITY_MODE !== 'fixture'
        ? 'Live mode is disabled for V1.1. The server is using fixtures.' : null });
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
  app.post('/api/studio/validate',(req,res) => res.json(catalog.validate(identity,req.body)));
  app.post('/api/studio/:id/:version/:action',async (req,res) => {
    const { id,version,action } = req.params;
    if (action !== 'test') {
      res.json(catalog.changeSkill(identity,id,version,action,req.body)); return;
    }
    catalog.requireAdmin(identity);
    const draft = catalog.records(identity).find(record => record.id===id)?.versions.find(item => item.version===version);
    if (!draft) throw new CatalogError(404,'Skill version not found.');
    const task = req.body?.task;
    if (typeof task !== 'string' || !task.trim() || task.length > 2400) throw new CatalogError(400,'Provide a fixture test task.');
    const skill = catalog.asSkill(draft);
    const { references,invoked } = lookup(catalog,identity,skill,task);
    const result = await fixture.run({ task,skill,sources:references,prior:[],history:'' });
    catalog.logFixtureTest(identity,id,version);
    res.json({ ...result, tools:invoked, sources:references, mode:'fixture' });
  });
  app.post('/api/references',(req,res) => res.status(201).json(catalog.saveReference(identity,null,req.body)));
  app.post('/api/references/:id/revise',(req,res) => res.status(201).json(catalog.saveReference(identity,req.params.id,req.body)));
  app.post('/api/references/:id/:version/approve',(req,res) => res.json(catalog.approveReference(identity,req.params.id,Number(req.params.version))));
  app.post('/api/conversations',(req,res) => res.status(201).json(catalog.saveConversation(identity,null,req.body?.title)));
  app.post('/api/conversations/:id/rename',(req,res) => res.json(catalog.saveConversation(identity,req.params.id,req.body?.title)));
  app.get('/api/conversations/:id',(req,res) => {
    const conversation = catalog.conversation(identity,req.params.id);
    if (!conversation) throw new CatalogError(404,'Conversation not found.');
    res.json({ conversation,runs:store.conversationRuns(identity,conversation.id).map(publicRun) });
  });
  app.get('/api/runs/:id',(req,res) => {
    const run = store.get(identity,req.params.id);
    if (!run) throw new CatalogError(404,'Execution not found.');
    res.json(publicRun(run));
  });
  app.post('/api/runs/:id/cancel',(req,res) => {
    const run = store.get(identity,req.params.id);
    if (!run) throw new CatalogError(404,'Execution not found.');
    const controller = controllers.get(run.id);
    if (!controller || run.status !== 'running') throw new CatalogError(409,'This execution is no longer running.');
    controller.abort();
    res.status(202).json({ status:'cancellation requested' });
  });
  app.post('/api/runs',async (req,res) => {
    const { task,selection,parentId=null,conversationId=null,requestId=null } = req.body ?? {};
    if (typeof task !== 'string' || !task.trim() || task.trim().length > 2400
      || typeof selection !== 'string' || selection.length > 100
      || [parentId,conversationId,requestId].some(id => id !== null && (typeof id !== 'string' || !uuid.test(id)))) {
      throw new CatalogError(400,'Enter a task of 1 to 2,400 characters and select a supported skill.');
    }
    const requestHash = createHash('sha256').update(JSON.stringify([task.trim(),selection,parentId,conversationId])).digest('hex');
    const existing = requestId && store.get(identity,requestId);
    if (existing) {
      if (existing.requestHash !== requestHash) throw new CatalogError(409,'This request identifier was already used for a different task.');
      res.json(publicRun(existing)); return;
    }
    if (conversationId && !catalog.conversation(identity,conversationId)) throw new CatalogError(404,'Conversation not found.');
    const parent = parentId ? store.get(identity,parentId) : null;
    if (parentId && (parent?.status !== 'completed' || (parent.conversationId ?? null) !== conversationId)) {
      throw new CatalogError(404,'Previous execution is unavailable.');
    }
    const available = catalog.snapshot(identity);
    if (!['admin','marketer'].includes(identity.role) && !available.length) throw new CatalogError(403,'This session cannot execute tasks.');
    const selected = selection === 'auto' ? discover(available,task) : available.filter(skill =>
      selection === skill.name || selection === skill.name+'@'+skill.metadata.version);
    if (!selected.length) throw new CatalogError(400,'Select an active skill version authorized for your role.');
    const run:Run = { id:requestId ?? randomUUID(), requestHash, task:task.trim(),parentId,
      conversationId:conversationId ?? undefined, tenant:identity.tenant, actor:identity.user, provider:provider.mode,
      status:'running', skills:selected.map(skill => skill.name), invoked:[],tools:[],sources:[],sections:[],usage:[],trace:[],
      started:new Date().toISOString(),duration:0,error:null,mode:provider.mode,reservation:provider.reservation*selected.length };
    const reserved = store.reserve(identity,run,provider.dailyCap);
    if (!reserved) throw new CatalogError(429,'Execution limit reached. Try again after current runs finish or the UTC budget resets.');
    if (reserved !== true) {
      if (reserved.requestHash !== requestHash) throw new CatalogError(409,'This request identifier was already used for a different task.');
      res.json(publicRun(reserved)); return;
    }
    const controller = new AbortController();
    controllers.set(run.id,controller);
    try {
      const recent = conversationId ? store.conversationRuns(identity,conversationId)
        .filter(item => item.status === 'completed' && item.id !== parent?.id).slice(parent ? -3 : -4).reverse() : [];
      const prior = parent ? [parent,...recent] : recent;
      await execute(run,selected,prior,identity,catalog,store,provider,controller.signal);
    } finally { controllers.delete(run.id); }
    res.status(201).json(publicRun(run));
  });
  app.use('/api',(_req,res) => res.status(404).json({ error:'Endpoint not found.' }));
  app.use(express.static(resolve('dist')));
  app.get(/.*/,(_req,res) => res.sendFile(resolve('dist/index.html')));
  app.use((error:{ status?:number },_req:Request,res:Response,next:NextFunction) => {
    if (res.headersSent) { next(error); return; }
    if (error instanceof CatalogError) { res.status(error.status).json({ error:error.message }); return; }
    const status = error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
    res.status(status).json({ error:status === 500 ? 'The sandbox could not process the request.' : 'Invalid or oversized request.' });
  });
  return app;
}
