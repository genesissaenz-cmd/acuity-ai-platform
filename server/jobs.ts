import { randomUUID } from 'node:crypto';
import { CatalogError, type Catalog } from './catalog.ts';
import { assembleContext } from './context.ts';
import { execute, STEP_TIMEOUT_MS } from './runtime.ts';
import { fixture, type Provider } from './provider.ts';
import type { Skill } from './skills.ts';
import type { Identity, Run, Store } from './store.ts';

export class Jobs {
  readonly store:Store;
  readonly catalog:Catalog;
  readonly identity:Identity;
  readonly provider:Provider;
  private controllers = new Map<string,AbortController>();

  constructor(store:Store,catalog:Catalog,identity:Identity,provider:Provider) {
    this.store=store;
    this.catalog=catalog;
    this.identity=identity;
    this.provider=provider;
  }

  schedule(options:{ task:string; plan:Skill[]; parent?:Run|null; conversationId?:string; requestId?:string;
    requestHash?:string; approved?:boolean; evaluation?:boolean }) {
    const { identity,store,catalog } = this;
    const { task,plan,parent=null,conversationId,requestId,requestHash,approved,evaluation } = options;
    const existing = requestId && store.get(identity,requestId);
    if (existing) {
      if (existing.requestHash !== requestHash) throw new CatalogError(409,'This request identifier was already used for a different task.');
      return { run:existing,duplicate:true,done:Promise.resolve(existing) };
    }
    if (plan.some(skill => skill.approvalRequired) && (!approved || identity.role !== 'admin')) {
      throw new CatalogError(403,'This workflow requires administrator approval for this run.');
    }
    const provider = evaluation ? fixture : this.provider;
    const started = new Date().toISOString();
    const run:Run = { id:requestId ?? randomUUID(),requestHash,task,parentId:parent?.id ?? null,
      conversationId,tenant:identity.tenant,actor:identity.user,provider:provider.mode,
      status:'queued',skills:plan.map(skill => skill.name),plan:structuredClone(plan),invoked:[],tools:[],sources:[],sections:[],usage:[],trace:[],
      started,duration:0,error:null,mode:provider.mode,reservation:provider.reservation*plan.length,
      transitions:[{ status:'queued',at:started }],runApproval:approved && identity.role === 'admin' ? identity.user : undefined,
      purpose:evaluation ? 'evaluation' : undefined };
    const context = assembleContext(store,identity,run,parent);
    run.contextTurns = context.turnIds;
    const references = plan.some(skill => (skill.toolIds ?? ['knowledge.lookup']).includes('knowledge.lookup'))
      ? catalog.approved(identity) : [];
    const reserved = store.reserve(identity,run,provider.dailyCap);
    if (!reserved) throw new CatalogError(429,'Execution limit reached. Try again after current runs finish or the UTC budget resets.');
    if (reserved !== true) {
      if (reserved.requestHash !== requestHash) throw new CatalogError(409,'This request identifier was already used for a different task.');
      return { run:reserved,duplicate:true,done:Promise.resolve(reserved) };
    }
    const controller = new AbortController();
    this.controllers.set(run.id,controller);
    const done = new Promise<Run>((resolve,reject) => {
      setImmediate(() => {
        void execute(run,parent,identity,catalog,store,provider,controller.signal,STEP_TIMEOUT_MS,{ context,references })
          .then(() => resolve(store.get(identity,run.id) ?? run),reject)
          .finally(() => this.controllers.delete(run.id));
      });
    });
    return { run,duplicate:false,done };
  }

  cancel(id:string) {
    const run = this.store.get(this.identity,id);
    if (!run) throw new CatalogError(404,'Execution not found.');
    const controller = this.controllers.get(id);
    if (!controller || !['queued','running'].includes(run.status)) throw new CatalogError(409,'This execution is no longer running.');
    controller.abort();
  }
}
