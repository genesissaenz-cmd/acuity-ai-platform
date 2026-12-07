import { filterAsync } from './async-filter.ts';
import type { Section, Source } from './provider.ts';
import type { Identity, Run, Store } from './store.ts';

export const CONTEXT_LIMITS = {
  turns:4, turnTask:400, turnResult:160, history:2400, retrieval:1600,
  sourceCount:5, sourceText:1000, priorText:600
} as const;

export async function assembleContext(store:Store, identity:Identity, run:Run, parent:Run|null, eligible:(turn:Run)=>boolean|Promise<boolean>=()=>true) {
  const recent = run.conversationId ? (await store.recentConversationRuns(identity,run.conversationId,CONTEXT_LIMITS.turns+1))
    .filter(turn => turn.id !== parent?.id).slice(0,parent ? CONTEXT_LIMITS.turns-1 : CONTEXT_LIMITS.turns) : [];
  const turns = parent ? [parent,...recent] : recent;
  const scoped = await filterAsync(turns,async turn => turn.status === 'completed' && (await eligible(turn)) && (turn.conversationId ?? null) === (run.conversationId ?? null)
    && (turn.assistant?.id ?? null)===(run.assistant?.id ?? null) && (turn.assistant?.version ?? null)===(run.assistant?.version ?? null)
    && (!turn.tenant || turn.tenant === identity.tenant) && (!turn.actor || turn.actor === identity.user));
  return {
    history:scoped.map(turn => [turn.task.slice(0,CONTEXT_LIMITS.turnTask),
      ...turn.sections.map(section => section.body.slice(0,CONTEXT_LIMITS.turnResult))].join('\n')).join('\n').slice(0,CONTEXT_LIMITS.history),
    query:[run.task,...scoped.map(turn => turn.task.slice(0,CONTEXT_LIMITS.turnTask))].join(' ').slice(0,CONTEXT_LIMITS.retrieval),
    turnIds:scoped.map(turn => turn.id)
  };
}

export const boundedSources = (sources:Source[]) => sources.slice(0,CONTEXT_LIMITS.sourceCount)
  .map(source => ({ ...source, body:source.body.slice(0,CONTEXT_LIMITS.sourceText) }));

export const boundedPrior = (sections:Section[]) => sections.map(section =>
  ({ ...section,body:section.body.slice(0,CONTEXT_LIMITS.priorText) }));
