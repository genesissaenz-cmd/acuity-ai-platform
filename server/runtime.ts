import type { Catalog } from './catalog.ts';
import { ProviderFailure, type Provider } from './provider.ts';
import type { Skill } from './skills.ts';
import type { Identity, Run, Store } from './store.ts';
import { lookup } from './tools.ts';

export async function execute(run:Run, selected:Skill[], context:Run[], identity:Identity, catalog:Catalog,
  store:Store, provider:Provider, signal:AbortSignal) {
  const start = performance.now();
  const history = context.map(turn => [turn.task, ...turn.sections.map(section => section.body.slice(0,200))].join('\n'))
    .join('\n').slice(0,2400);
  const query = [run.task, ...context.map(turn => turn.task)].join(' ');
  let attempted = 0;
  try {
    for (const skill of selected) {
      signal.throwIfAborted();
      const step = skill.name+'@'+skill.metadata.version;
      const stepStart = performance.now();
      run.invoked.push(step);
      const { references, invoked } = lookup(catalog,identity,skill,query);
      run.tools = [...new Set([...run.tools,...invoked])];
      run.sources = [...new Map([...run.sources,...references].map(source => [source.id,source])).values()];
      attempted++;
      let retries = 0;
      try {
        const result = await provider.run({ task:run.task, skill, sources:references, prior:run.sections, history, signal });
        retries = result.retries ?? 0;
        if (result.usage) run.usage.push(result.usage);
        if (result.usage && retries) run.retryReservation = (run.retryReservation ?? 0) + provider.reservation / 2;
        signal.throwIfAborted();
        if (!result.section || typeof result.section.body !== 'string' || !result.section.body.trim()) throw new Error('Invalid output.');
        run.sections.push({ heading:skill.metadata.title, body:result.section.body.slice(0,10_000),
          sourceIds:references.filter(source => result.section?.sourceIds.includes(source.id)).map(source => source.id) });
        run.trace?.push({ skill:step, tools:invoked, duration:Math.round(performance.now()-stepStart), status:'completed', retries });
        store.update(identity,run);
      } catch (error) {
        run.trace?.push({ skill:step, tools:invoked, duration:Math.round(performance.now()-stepStart),
          status:signal.aborted ? 'cancelled' : 'failed', retries:error instanceof ProviderFailure ? error.retries : retries });
        throw error;
      }
    }
    run.status = 'completed';
  } catch {
    run.status = signal.aborted ? 'cancelled' : 'failed';
    run.error = signal.aborted ? 'Execution cancelled.' : 'A skill could not return a usable result. Review settings and retry.';
  } finally {
    run.duration = Math.round(performance.now() - start);
    run.reservation = provider.reservation * (attempted - run.usage.length)
      + run.usage.reduce((sum,usage) => sum+usage.estimate,0) + (run.retryReservation ?? 0);
    store.update(identity,run);
  }
}
