import type { Attachment } from './attachments.ts';
import { CatalogError, type Catalog, type Reference } from './catalog.ts';
import { assembleContext, boundedPrior, boundedSources } from './context.ts';
import { ProviderFailure, type Context, type Provider, type Source } from './provider.ts';
import { skillKey } from './skills.ts';
import type { Identity, Run, Store } from './store.ts';
import { lookup } from './tools.ts';

export const STEP_TIMEOUT_MS = 18_000;
class StepTimeout extends Error {}
class ExecutionCancelled extends Error {}
const isCancelled=(signal:AbortSignal,error:unknown)=>error instanceof ExecutionCancelled
  || (signal.aborted && !(signal.reason instanceof CatalogError));

function invoke(provider:Provider, context:Context, signal:AbortSignal, timeout:number) {
  const controller = new AbortController();
  const combined = AbortSignal.any([signal,controller.signal]);
  return new Promise<Awaited<ReturnType<Provider['run']>>>((resolve,reject) => {
    const interrupt = () => {
      clearTimeout(timer);
      reject(combined.reason);
    };
    const timer = setTimeout(() => controller.abort(new StepTimeout()),timeout);
    combined.addEventListener('abort',interrupt,{ once:true });
    const work = combined.aborted ? Promise.reject(combined.reason) : Promise.resolve().then(() =>
      provider.run({ ...context,signal:combined }));
    work.then(resolve,reject).finally(() => {
      clearTimeout(timer);
      combined.removeEventListener('abort',interrupt);
    });
  });
}

function transition(run:Run,status:Run['status']) {
  run.status = status;
  (run.transitions ??= []).push({ status,at:new Date().toISOString() });
}

export async function execute(run:Run, parent:Run|null, identity:Identity, catalog:Catalog,
  store:Store, provider:Provider, signal:AbortSignal, stepTimeout=STEP_TIMEOUT_MS,
  snapshot?:{ context:Awaited<ReturnType<typeof assembleContext>>; references:Reference[]; attachments?:Attachment[]; authorize?:(skill:NonNullable<Run['plan']>[number],sources:Source[])=>Promise<Reference[]> }) {
  const start = performance.now();
  let attempted = 0;
  const persist=async (skill?:NonNullable<Run['plan']>[number])=>{
    const authorize=skill && snapshot?.authorize ? ()=>snapshot.authorize!(skill,run.sources) : undefined;
    if ((await store.update(identity,run,authorize))) return true;
    if ((await store.cancelRequested(identity,run.id))) throw new ExecutionCancelled();
    return false;
  };
  try {
    signal.throwIfAborted();
    transition(run,'running');
    if (!(await persist())) return;
    const context = snapshot?.context ?? (await assembleContext(store,identity,run,parent));
    run.contextTurns = context.turnIds;
    for (const skill of run.plan ?? []) {
      signal.throwIfAborted();
      const step = skillKey(skill);
      const stepStart = performance.now();
      run.invoked.push(step);
      let retries = 0;
      let invoked:string[] = [];
      try {
        const resultFromTools = (await lookup(catalog,identity,skill,context.query,snapshot?.authorize ? (await snapshot.authorize(skill,run.sources)) : snapshot?.references));
        const references = boundedSources(resultFromTools.references);
        invoked = resultFromTools.invoked;
        run.tools = [...new Set([...run.tools,...invoked])];
        const sources=[...new Map([...run.sources,...references].map(source => [source.id,source])).values()];
        if (run.leaseOwner && !(await store.renew(identity,run.id,run.leaseOwner))) {
          if ((await store.cancelRequested(identity,run.id))) throw new ExecutionCancelled();
          throw new CatalogError(503,'Execution ownership expired.');
        }
        attempted++;
        const result = await invoke(provider,{ task:run.task, skill, sources:references,
          prior:boundedPrior(run.sections),history:context.history,assistant:run.assistant?.instructions,attachments:snapshot?.attachments },signal,stepTimeout);
        retries = result.retries ?? 0;
        if (result.usage) run.usage.push(result.usage);
        if (result.usage && retries) run.retryReservation = (run.retryReservation ?? 0) + provider.reservation / 2;
        signal.throwIfAborted();
        (await snapshot?.authorize?.(skill,sources));
        const section = result.section;
        if (!section || typeof section.body !== 'string' || !section.body.trim() || !Array.isArray(section.sourceIds)
          || !section.sourceIds.every(id => references.some(source => source.id === id))) throw new Error('Invalid output.');
        const priorSources=run.sources;
        const priorSections=run.sections.length;
        const priorTrace=run.trace?.length ?? 0;
        run.sources=sources;
        run.sections.push({ heading:skill.metadata.title,body:section.body.slice(0,10_000),sourceIds:[...new Set(section.sourceIds)] });
        run.trace?.push({ skill:step,tools:invoked,duration:Math.round(performance.now()-stepStart),status:'completed',retries });
        try {
          if (!(await persist(skill))) return;
        } catch(error) {
          run.sources=priorSources;
          run.sections.length=priorSections;
          if (run.trace) run.trace.length=priorTrace;
          throw error;
        }
      } catch (error) {
        const cancelled=isCancelled(signal,error);
        run.trace?.push({ skill:step,tools:invoked,duration:Math.round(performance.now()-stepStart),
          status:cancelled ? 'cancelled' : 'failed',retries:error instanceof ProviderFailure ? error.retries : retries,
          failureCode:cancelled ? 'cancelled' : error instanceof ProviderFailure ? error.code
            : error instanceof StepTimeout ? 'timeout' : error instanceof CatalogError ? 'authorization' : 'invalid-result' });
        throw error;
      }
    }
    transition(run,'completed');
  } catch (error) {
    const cancelled=isCancelled(signal,error);
    transition(run,cancelled ? 'cancelled' : 'failed');
    run.error = cancelled ? 'Execution cancelled.' : error instanceof StepTimeout ? 'A skill exceeded its execution time limit.'
      : error instanceof CatalogError ? error.message : 'A skill could not return a usable result. Review settings and retry.';
  } finally {
    run.duration = Math.round(performance.now() - start);
    run.reservation = provider.reservation * (attempted - run.usage.length)
      + run.usage.reduce((sum,usage) => sum+usage.estimate,0) + (run.retryReservation ?? 0);
    (await store.update(identity,run));
  }
}
