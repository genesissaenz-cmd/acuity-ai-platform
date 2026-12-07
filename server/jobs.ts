import { filterAsync } from './async-filter.ts';
import { attachmentSummary, type Attachment } from './attachments.ts';
import { randomUUID } from 'node:crypto';
import { CatalogError, type Catalog } from './catalog.ts';
import type { Governance } from './governance.ts';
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
  readonly governance?:Governance;
  private readonly workerId=randomUUID();
  private controllers = new Map<string,AbortController>();
  private tasks=new Set<Promise<Run>>();
  private closing=false;

  async stop() {
    this.closing=true;
    for (const controller of this.controllers.values()) controller.abort(new CatalogError(503,'Execution interrupted during shutdown.'));
    await Promise.allSettled(this.tasks);
  }

  constructor(store:Store,catalog:Catalog,identity:Identity,provider:Provider, privateGovernance?:Governance) {
    this.store=store;
    this.catalog=catalog;
    this.identity=identity;
    this.provider=provider;
    this.governance=privateGovernance;
  }

  async schedule(options:{ task:string; plan:Skill[]; parent?:Run|null; conversationId?:string; requestId?:string;
    requestHash?:string; approved?:boolean; evaluation?:boolean; assistantId?:string; attachments?:Attachment[]; purpose?:Run['purpose']; onReserve?:()=>void|Promise<void> }) {
    if (this.closing) throw new CatalogError(503,'Execution is shutting down.');
    const { identity,store,catalog } = this;
    const { task,plan,parent=null,conversationId,requestId,requestHash,approved,evaluation } = options;
    const existing = requestId && (await store.get(identity,requestId));
    if (existing) {
      if (existing.requestHash !== requestHash) throw new CatalogError(409,'This request identifier was already used for a different task.');
      return { run:existing,duplicate:true,done:Promise.resolve(existing) };
    }
    const assistant=(await this.governance?.assistant(identity,options.assistantId ?? null));
    if (options.assistantId && !assistant) throw new CatalogError(403,'Assistant access is not available.');
    (await this.governance?.authorizePlan(identity,plan,assistant));
    if ((assistant?.approval || plan.some(skill => skill.approvalRequired)) && (!approved || identity.role !== 'admin')) {
      throw new CatalogError(403,'This workflow requires administrator approval for this run.');
    }
    const provider = evaluation ? fixture : this.provider;
    const started = new Date().toISOString();
    const run:Run = { id:requestId ?? randomUUID(),requestHash,task,parentId:parent?.id ?? null,
      conversationId,tenant:identity.tenant,actor:identity.user,provider:provider.mode,
      status:'queued',skills:plan.map(skill => skill.name),plan:structuredClone(plan),invoked:[],tools:[],sources:[],sections:[],usage:[],trace:[],
      started,duration:0,error:null,mode:provider.mode,reservation:provider.reservation*plan.length,
      transitions:[{ status:'queued',at:started }],runApproval:approved && identity.role === 'admin' ? identity.user : undefined,
      assistant,attachments:options.attachments?.map(attachmentSummary),purpose:evaluation ? 'evaluation' : options.purpose };
    const eligible=async (turn:Run)=>!turn.erased && (!this.governance || (await this.governance.canUseRun(identity,turn,assistant)));
    const emptyContext={ query:task,history:'',turnIds:[] };
    const candidate = assistant?.useHistory===false ? emptyContext : (await assembleContext(store,identity,run,parent,eligible));
    const historyAllowed=async (ids:string[])=>{
      if (!this.governance || !ids.length) return true;
      const turns=[];
      for (const id of ids) turns.push(await store.get(identity,id));
      return turns.every(turn=>turn!==null) && (await this.governance.canUseHistory(identity,turns,assistant,39));
    };
    const context=(await historyAllowed(candidate.turnIds)) ? candidate : emptyContext;
    run.contextTurns = context.turnIds;
    const references = plan.some(skill => (skill.toolIds ?? ['knowledge.lookup']).includes('knowledge.lookup'))
      ? await filterAsync(await catalog.approved(identity),async source => !this.governance || (await this.governance.visibleReference(identity,source,assistant))) : [];
    const scope=(await this.governance?.resolve(identity.tenant,identity.user));
    const ownershipKey=JSON.stringify([identity.tenant,identity.user,run.id]);
    run.leaseOwner=this.workerId;
    const limits=scope ? {tenantRuns:scope.org.dailyRuns,userRuns:scope.member.dailyRuns,assistantRuns:assistant?.dailyRuns,assistantSpend:assistant?.dailySpend} : undefined;
    const reserved = (await store.reserve(identity,run,scope ? Math.min(provider.dailyCap,scope.org.dailySpend) : provider.dailyCap,
      limits,options.onReserve,async()=>{
        await this.governance?.authorizePlan(identity,plan,assistant);
        if ((assistant?.approval || plan.some(skill=>skill.approvalRequired)) && (!approved || identity.role!=='admin')) {
          throw new CatalogError(403,'Run approval is no longer valid.');
        }
        const current=await this.governance?.resolve(identity.tenant,identity.user);
        if (limits && current) {
          limits.tenantRuns=current.org.dailyRuns;limits.userRuns=current.member.dailyRuns;
          return Math.min(provider.dailyCap,current.org.dailySpend);
        }
      }));
    if (!reserved) throw new CatalogError(429,'Execution limit reached. Try again after current runs finish or the UTC budget resets.');
    if (reserved !== true) {
      if (reserved.requestHash !== requestHash) throw new CatalogError(409,'This request identifier was already used for a different task.');
      return { run:reserved,duplicate:true,done:Promise.resolve(reserved) };
    }
    const controller = new AbortController();
    this.controllers.set(ownershipKey,controller);
    if (this.closing) controller.abort(new CatalogError(503,'Execution interrupted during shutdown.'));
    const done = new Promise<Run>((resolve,reject) => {
      setImmediate(async () => {
        const checkCancellation=async ()=>{
          try {
            if ((await store.cancelRequested(identity,run.id))) controller.abort();
          } catch { controller.abort(new CatalogError(503,'Execution storage is unavailable.')); }
        };
        let running=true;
        let poll:ReturnType<typeof setTimeout>|undefined;
        const pollOnce=async()=>{
          await checkCancellation();
          if (running && !controller.signal.aborted) poll=setTimeout(pollOnce,300).unref();
        };
        await pollOnce();
        let heartbeat:ReturnType<typeof setTimeout>|undefined;
        const renew=async()=>{
          try {
            if (!(await store.renew(identity,run.id,this.workerId))) {
              if ((await store.cancelRequested(identity,run.id))) controller.abort();
              else controller.abort(new CatalogError(503,'Execution ownership expired.'));
            }
          } catch { controller.abort(new CatalogError(503,'Execution storage is unavailable.')); }
          if (running && !controller.signal.aborted) heartbeat=setTimeout(renew,15_000).unref();
        };
        heartbeat=setTimeout(renew,15_000).unref();
        void execute(run,parent,identity,catalog,store,provider,controller.signal,STEP_TIMEOUT_MS,{ context,references,attachments:options.attachments,
          authorize: this.governance ? async (skill,sources) => {
            await identity.refresh?.();
            (await this.governance!.authorizePlan(identity,[skill],assistant));
            if ((assistant?.approval || skill.approvalRequired) && (run.runApproval!==identity.user || identity.role!=='admin')) {
              throw new CatalogError(403,'Run approval is no longer valid.');
            }
            if (!(await historyAllowed(context.turnIds))) throw new CatalogError(403,'A previous turn is no longer available for this execution.');
            const available = (await catalog.records(identity)).find(item=>item.id===skill.name);
            if ((!evaluation && available?.active!==skill.metadata.version) ||
              !available?.versions.some(version => version.version===skill.metadata.version && version.status==='approved')) {
              throw new CatalogError(403,'The pinned skill version is no longer approved.');
            }
            const current=(await catalog.approved(identity));
            if (!(await this.governance!.canUseSources(identity,sources,current,assistant))) {
              throw new CatalogError(403,'A reference is no longer available for this execution.');
            }
            return filterAsync(references,async source=>(await this.governance!.canUseSources(identity,[source],current,assistant)));
          } : undefined })
          .then(async () => await store.get(identity,run.id) ?? run)
          .then(resolve,reject)
          .finally(() => { running=false;clearTimeout(poll);clearTimeout(heartbeat);this.controllers.delete(ownershipKey); });
      });
    });
    this.tasks.add(done);
    void done.then(()=>this.tasks.delete(done),()=>this.tasks.delete(done));
    return { run,duplicate:false,done };
  }

  async cancel(id:string) {
    const run = (await this.store.get(this.identity,id));
    if (!run) throw new CatalogError(404,'Execution not found.');
    const controller = this.controllers.get(JSON.stringify([this.identity.tenant,this.identity.user,id]));
    if (!['queued','running'].includes(run.status) || !(await this.store.requestCancellation(this.identity,id))) {
      throw new CatalogError(409,'This execution is no longer running.');
    }
    controller?.abort();
  }
}
