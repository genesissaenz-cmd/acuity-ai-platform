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

  constructor(store:Store,catalog:Catalog,identity:Identity,provider:Provider, privateGovernance?:Governance) {
    this.store=store;
    this.catalog=catalog;
    this.identity=identity;
    this.provider=provider;
    this.governance=privateGovernance;
  }

  schedule(options:{ task:string; plan:Skill[]; parent?:Run|null; conversationId?:string; requestId?:string;
    requestHash?:string; approved?:boolean; evaluation?:boolean; assistantId?:string; attachments?:Attachment[]; purpose?:Run['purpose'] }) {
    const { identity,store,catalog } = this;
    const { task,plan,parent=null,conversationId,requestId,requestHash,approved,evaluation } = options;
    const existing = requestId && store.get(identity,requestId);
    if (existing) {
      if (existing.requestHash !== requestHash) throw new CatalogError(409,'This request identifier was already used for a different task.');
      return { run:existing,duplicate:true,done:Promise.resolve(existing) };
    }
    const assistant=this.governance?.assistant(identity,options.assistantId ?? null);
    if (options.assistantId && !assistant) throw new CatalogError(403,'Assistant access is not available.');
    this.governance?.authorizePlan(identity,plan,assistant);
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
    const context = assistant?.useHistory===false ? { query:task,history:'',turnIds:[] } : assembleContext(store,identity,run,parent,turn=>!this.governance || this.governance.canUseRun(identity,turn,assistant));
    run.contextTurns = context.turnIds;
    const references = plan.some(skill => (skill.toolIds ?? ['knowledge.lookup']).includes('knowledge.lookup'))
      ? catalog.approved(identity).filter(source => !this.governance || this.governance.visibleReference(identity,source,assistant)) : [];
    const scope=this.governance?.resolve(identity.tenant,identity.user);
    const ownershipKey=JSON.stringify([identity.tenant,identity.user,run.id]);
    run.leaseOwner=this.workerId;
    run.leaseUntil=new Date(Date.now()+75_000).toISOString();
    const reserved = store.reserve(identity,run,scope ? Math.min(provider.dailyCap,scope.org.dailySpend) : provider.dailyCap,
      scope ? {tenantRuns:scope.org.dailyRuns,userRuns:scope.member.dailyRuns,assistantRuns:assistant?.dailyRuns,assistantSpend:assistant?.dailySpend} : undefined);
    if (!reserved) throw new CatalogError(429,'Execution limit reached. Try again after current runs finish or the UTC budget resets.');
    if (reserved !== true) {
      if (reserved.requestHash !== requestHash) throw new CatalogError(409,'This request identifier was already used for a different task.');
      return { run:reserved,duplicate:true,done:Promise.resolve(reserved) };
    }
    const controller = new AbortController();
    this.controllers.set(ownershipKey,controller);
    const done = new Promise<Run>((resolve,reject) => {
      setImmediate(() => {
        const checkCancellation=()=>{
          try {
            if (store.cancelRequested(identity,run.id)) controller.abort();
          } catch { controller.abort(); }
        };
        checkCancellation();
        const poll=setInterval(checkCancellation,300);
        poll.unref();
        void execute(run,parent,identity,catalog,store,provider,controller.signal,STEP_TIMEOUT_MS,{ context,references,attachments:options.attachments,
          authorize: this.governance ? (skill) => {
            this.governance!.authorizePlan(identity,[skill],assistant);
            const available = catalog.records(identity).find(item=>item.id===skill.name);
            if (!available?.versions.some(version => version.version===skill.metadata.version && version.status==='approved')) {
              throw new CatalogError(403,'The pinned skill version is no longer approved.');
            }
            const current = new Set(catalog.approved(identity).filter(item=>this.governance!.visibleReference(identity,item,assistant)).map(item=>item.id));
            return references.filter(source=>current.has(source.id) && this.governance!.visibleReference(identity,source,assistant));
          } : undefined })
          .then(() => resolve(store.get(identity,run.id) ?? run),reject)
          .finally(() => { clearInterval(poll);this.controllers.delete(ownershipKey); });
      });
    });
    return { run,duplicate:false,done };
  }

  cancel(id:string) {
    const run = this.store.get(this.identity,id);
    if (!run) throw new CatalogError(404,'Execution not found.');
    const controller = this.controllers.get(JSON.stringify([this.identity.tenant,this.identity.user,id]));
    if (!['queued','running'].includes(run.status) || !this.store.requestCancellation(this.identity,id)) {
      throw new CatalogError(409,'This execution is no longer running.');
    }
    controller?.abort();
  }
}
