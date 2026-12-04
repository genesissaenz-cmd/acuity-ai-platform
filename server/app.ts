import express, { type Request, type Response, type NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { discover, type Skill } from './skills.ts';
import { type Identity, type Run, Store } from './store.ts';
import type { Provider } from './provider.ts';

export const demoIdentity: Identity = { tenant: 'demo-institution', user: 'local-operator', role: 'admin' };

export function createApp(store: Store, skills: Skill[], provider: Provider, identity = demoIdentity) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'X-Frame-Options': 'DENY' });
    if (!/^127\.0\.0\.1(?::\d+)?$|^localhost(?::\d+)?$/.test(req.headers.host ?? '')) {
      res.status(403).json({ error: 'Use the local sandbox address.' });
      return;
    }
    if (req.path.startsWith('/api')) res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', express.json({ limit: '12kb' }));
  const publicSkills = skills.map(({ name, description, metadata }) => ({ name, description, metadata }));
  app.get('/api/bootstrap', (_req, res) => {
    store.recover();
    res.json({ skills: publicSkills, runs: store.list(identity), knowledge: store.knowledge(identity),
      settings: { mode: provider.mode, model: provider.model, dailyCap: provider.dailyCap, role: identity.role } });
  });
  app.get('/api/runs/:id', (req, res) => {
    const run = store.get(identity, req.params.id);
    if (!run) { res.status(404).json({ error: 'Execution not found.' }); return; }
    res.json(run);
  });
  app.post('/api/runs', async (req, res) => {
    if (req.get('origin') !== 'http://' + req.get('host') || !req.is('application/json')
      || !['admin','marketer'].includes(identity.role)) {
      res.status(403).json({ error: 'This session cannot execute tasks.' });
      return;
    }
    const { task, selection, parentId = null } = req.body ?? {};
    if (typeof task !== 'string' || !task.trim() || task.trim().length > 2400
      || typeof selection !== 'string' || (parentId !== null && typeof parentId !== 'string')) {
      res.status(400).json({ error: 'Enter a task of 1 to 2,400 characters and select a supported skill.' });
      return;
    }
    const parent = parentId ? store.get(identity, parentId) : null;
    if (parentId && parent?.status !== 'completed') {
      res.status(404).json({ error: 'Previous execution is unavailable.' });
      return;
    }
    const available = skills.filter(skill => skill.metadata.status === 'Active' && skill.metadata.roles.split(', ').includes(identity.role));
    const selected = selection === 'auto' ? discover(available, task) : available.filter(skill => skill.name === selection);
    if (!selected.length) { res.status(400).json({ error: 'Select an available skill.' }); return; }
    const run: Run = {
      id: randomUUID(), task: task.trim(), parentId, status: 'running',
      skills: selected.map(skill => skill.name), invoked: [], tools: [], sections: [], sources: [],
      usage: [], started: new Date().toISOString(), duration: 0, error: null,
      mode: provider.mode, reservation: provider.reservation * selected.length
    };
    if (!store.reserve(identity, run, provider.dailyCap)) {
      res.status(429).json({ error: 'Execution limit reached. Try again after current runs finish or the UTC budget resets.' });
      return;
    }
    const start = performance.now();
    let attempted = 0;
    try {
      for (const skill of selected) {
        run.invoked.push(skill.name + '@' + skill.metadata.version);
        if (!run.tools.length) {
          run.tools.push('knowledge.lookup');
          const context = run.task + ' ' + (parent?.task ?? '');
          run.sources = store.knowledge(identity).filter(source => source.id !== 'demo-territory' || /\bnorthbridge\b/i.test(context));
        }
        attempted++;
        const result = await provider.run({ task: run.task, skill, sources: run.sources,
          prior: run.sections, history: parent ? [parent.task, ...parent.sections.map(section => section.body.slice(0, 450))].join('\n').slice(0, 2400) : '' });
        if (result.usage) run.usage.push(result.usage);
        if (!result.section) throw new Error('No valid structured result.');
        run.sections.push(result.section);
        store.update(identity, run);
      }
      run.status = 'completed';
    } catch {
      run.status = 'failed';
      run.error = 'A skill could not return a usable result. Review settings and retry.';
    } finally {
      run.duration = Math.round(performance.now() - start);
      run.reservation = provider.reservation * (attempted - run.usage.length)
        + run.usage.reduce((total, usage) => total + usage.estimate, 0);
      store.update(identity, run);
    }
    res.status(201).json(run);
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
  app.use(express.static(resolve('dist')));
  app.get(/.*/, (_req, res) => res.sendFile(resolve('dist/index.html')));
  app.use((error: { status?: number }, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) { next(error); return; }
    const status = error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
    res.status(status).json({ error: status === 500 ? 'The sandbox could not process the request.' : 'Invalid or oversized request.' });
  });
  return app;
}
