import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { CatalogError } from './catalog.ts';
import { skillKey } from './skills.ts';
import type { Jobs } from './jobs.ts';
import type { Identity, Run } from './store.ts';

const sequence = ['territory-intelligence', 'campaign-strategy', 'content-development'];
const pending = new Set<Run['status']>(['queued', 'running']);
type AuditAction = 'created' | 'execution requested' | 'approved' | 'changes requested' | 'referral issued' | 'mock inquiry recorded' | 'mock enrollment recorded';
type Review = { decision:'approve' | 'revise'; by:string; executionId:string; at:string };
type FixtureEvent = { id:string; kind:'inquiry' | 'enrollment'; adapter:'local enrollment fixture'; referralId:string; recordedAt:string };
export type Campaign = {
  id:string; title:string; territory:string; affiliate:string; assistantId:string|null; createdAt:string;
  executeId:string|null; review:Review|null; referralId:string|null;
  events:FixtureEvent[]; audit:{ action:AuditAction; actor:string; at:string; executionId?:string }[];
};
export type CampaignView = Campaign & {
  stage:'ready' | 'drafting' | 'needs review' | 'revise' | 'approved' | 'referral issued' | 'inquiry received' | 'attributed';
  execution:{ id:string; status:Run['status']; skills:string[]; sections:Run['sections']; sources:Run['sources']; usage:Run['usage']; error:string|null } | null;
  attribution:{ status:'synthetic match'; referralId:string; affiliate:string; inquiryId:string; enrollmentId:string } | null;
};

export class MarketingWorkflows {
  private readonly jobs:Jobs;

  constructor(jobs:Jobs) {
    this.jobs = jobs;
  }

  private get identity() { return this.jobs.identity; }

  private async authorize() {
    await this.identity.refresh?.();
    if (this.identity.role !== 'admin' && this.identity.role !== 'marketer') throw new CatalogError(403,'Marketing workflow access is restricted.');
    const scope = (await this.jobs.governance?.resolve(this.identity.tenant,this.identity.user));
    if (scope && (!scope.org.domains.includes('Marketing') || !scope.member.domains.includes('Marketing'))) {
      throw new CatalogError(403,'This membership does not authorize the Marketing domain.');
    }
    if (this.jobs.provider.mode !== 'fixture') throw new CatalogError(403,'This demonstration requires the local fixture provider.');
  }

  private audit(record:Campaign, action:AuditAction, executionId?:string) {
    record.audit.push({ action, actor:this.identity.user, at:new Date().toISOString(), executionId });
  }

  private async get(id:string) {
    (await this.authorize());
    const row = (await this.jobs.store.db.prepare('SELECT value,revision FROM marketing_workflows WHERE tenant=? AND id=?')
      .get(this.identity.tenant,id));
    if (!row) throw new CatalogError(404,'Campaign not found.');
    const record = JSON.parse(String(row.value)) as Campaign;
    if (this.identity.role !== 'admin' && record.affiliate !== this.identity.user) throw new CatalogError(404,'Campaign not found.');
    return { record,revision:Number(row.revision) };
  }

  private async update(record:Campaign,revision:number) {
    const change = (await this.jobs.store.db.prepare('UPDATE marketing_workflows SET value=?, revision=revision+1 WHERE tenant=? AND id=? AND revision=?')
      .run(JSON.stringify(record),this.identity.tenant,record.id,revision));
    if (!change.changes) throw new CatalogError(409,'Campaign was updated. Reload before continuing.');
  }

  private async execution(record:Campaign) {
    const owner:Identity = { ...this.identity,user:record.affiliate };
    return record.executeId ? (await this.jobs.store.get(owner,record.executeId)) : null;
  }

  private async view(record:Campaign):Promise<CampaignView> {
    const run = (await this.execution(record));
    const query = record.events.find(event => event.kind === 'inquiry' && event.referralId === record.referralId);
    const enrollment = record.events.find(event => event.kind === 'enrollment' && event.referralId === record.referralId);
    const attribution = record.referralId && query && enrollment ? {
      status:'synthetic match' as const,referralId:record.referralId,affiliate:record.affiliate,
      inquiryId:query.id,enrollmentId:enrollment.id
    } : null;
    let stage:CampaignView['stage'] = 'ready';
    if (attribution) stage = 'attributed';
    else if (query) stage = 'inquiry received';
    else if (record.referralId) stage = 'referral issued';
    else if (record.review?.decision === 'approve') stage = 'approved';
    else if (record.review?.decision === 'revise') stage = 'revise';
    else if (run?.status === 'completed') stage = 'needs review';
    else if (run && pending.has(run.status)) stage = 'drafting';
    const disclose=run && !run.erased && (this.identity.role==='admin' || !this.jobs.governance || (await this.jobs.governance.canUseRun(this.identity,run)));
    return {
      ...record,
      stage,attribution,
      execution:disclose ? { id:run.id,status:run.status,skills:run.invoked,sections:run.sections,
        sources:run.sources,usage:run.usage,error:run.error } : null
    };
  }

  async list() {
    (await this.authorize());
    const rows = (await this.jobs.store.db.prepare(`SELECT value FROM marketing_workflows WHERE tenant=?
      AND (? = 'admin' OR json_extract(value,'$.affiliate')=?) ORDER BY rowid DESC LIMIT 100`)
      .all(this.identity.tenant,this.identity.role,this.identity.user));
    const results=[];
    for (const row of rows) results.push(await this.view(JSON.parse(String(row.value))));
    return results;
  }

  async create(raw:unknown) {
    (await this.authorize());
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw) ||
      Object.keys(raw).some(key => !['title','territory','assistantId'].includes(key))) {
      throw new CatalogError(400,'Only campaign title, synthetic territory and Marketing assistant may be supplied.');
    }
    const form = raw as Record<string,unknown> | undefined;
    const title = typeof form?.title === 'string' ? form.title.trim() : '';
    const territory = typeof form?.territory === 'string' ? form.territory.trim() : '';
    const assistantId = form?.assistantId ?? null;
    if (!title || title.length > 120 || !territory || territory.length > 120 ||
      (assistantId !== null && (typeof assistantId !== 'string' || !/^[\w-]{1,100}$/.test(assistantId)))) {
      throw new CatalogError(400,'Enter a campaign title, synthetic territory and eligible assistant.');
    }
    if (assistantId && (await this.jobs.governance?.assistant(this.identity,assistantId))?.domain !== 'Marketing') {
      throw new CatalogError(403,'Select an eligible Marketing assistant.');
    }
    const record:Campaign = {
      id:randomUUID(),title,territory,assistantId,affiliate:this.identity.user,createdAt:new Date().toISOString(),
      executeId:null,review:null,referralId:null,events:[],audit:[]
    };
    this.audit(record,'created');
    (await this.jobs.store.db.prepare('INSERT INTO marketing_workflows (tenant,id,value) VALUES (?,?,?)')
      .run(this.identity.tenant,record.id,JSON.stringify(record)));
    return (await this.view(record));
  }

  async draft(id:string,raw:unknown) {
    const { record,revision } = (await this.get(id));
    if (record.affiliate !== this.identity.user) throw new CatalogError(403,'Only the assigned affiliate may run drafting.');
    const existing = (await this.execution(record));
    if (record.review?.decision === 'approve') throw new CatalogError(409,'Drafting is closed after approval.');
    if (existing && !existing.erased && (existing.status === 'completed' || pending.has(existing.status)) && record.review?.decision !== 'revise') {
      return (await this.view(record));
    }
    const available = (await this.jobs.catalog.snapshot(this.identity));
    const plan = sequence.map(name => {
      const skill = available.find(item => item.name === name && item.metadata.domain === 'Marketing');
      if (!skill) throw new CatalogError(403,'An active Marketing workflow skill is unavailable for this affiliate.');
      return skill;
    });
    for (const [index,skill] of plan.entries()) {
      if (skill.dependencies?.some(dependency => !plan.slice(0,index).some(item => skillKey(item) === dependency))) {
        throw new CatalogError(409,'A workflow skill dependency is outside the approved sequence.');
      }
    }
    const granted = (raw as { approved?:unknown } | undefined)?.approved === true;
    if (plan.some(skill => skill.approvalRequired) && (!granted || this.identity.role !== 'admin')) {
      throw new CatalogError(403,'This skill sequence requires administrator approval before execution.');
    }
    const task = 'Prepare a synthetic marketing and enrollment campaign for '+record.territory+'. Campaign: '+record.title+
      '. Research the territory, plan campaign strategy and draft marketing content for local human review.';
    const requestId = record.executeId && !existing ? record.executeId : randomUUID();
    const execution = (await this.jobs.schedule({ task,plan,requestId,requestHash:'marketing-workflow:'+record.id+':'+requestId,approved:granted,
      assistantId:record.assistantId ?? undefined,purpose:'marketing-workflow',onReserve:async ()=>{
        (await this.authorize());
        record.executeId=requestId;
        record.review=null;
        this.audit(record,'execution requested',requestId);
        (await this.update(record,revision));
      } }));
    await execution.done;
    return (await this.view(record));
  }

  async act(id:string,action:string,raw:unknown) {
    return (await this.jobs.store.transaction(async ()=>{
      const { record,revision } = (await this.get(id));
      const run = (await this.execution(record));
      const stamp = new Date().toISOString();
      switch (action) {
        case 'review': {
          if (this.identity.role !== 'admin') throw new CatalogError(403,'Only an administrator may review the draft.');
          const decision = (raw as { decision?:unknown }|undefined)?.decision;
          if (decision !== 'approve' && decision !== 'revise') throw new CatalogError(400,'Choose a review decision.');
          if (run?.erased || run?.status !== 'completed' || record.review?.executionId === run.id) {
            throw new CatalogError(409,'A completed, unreviewed draft is required.');
          }
          record.review = { decision,by:this.identity.user,executionId:run.id,at:stamp };
          this.audit(record,decision === 'approve' ? 'approved' : 'changes requested',run.id);
          break;
        }
        case 'referral':
          if (record.referralId) return (await this.view(record));
          if (run?.erased || record.review?.decision !== 'approve' || record.review.executionId !== run?.id) {
            throw new CatalogError(409,'Human approval is required before issuing a referral.');
          }
          record.referralId = 'DEMO-'+record.id.toUpperCase();
          this.audit(record,'referral issued');
          break;
        case 'inquiry':
        case 'enrollment':
          if (!record.referralId || (action === 'enrollment' && !record.events.some(event => event.kind === 'inquiry'))) {
            throw new CatalogError(409,'Issue a referral and record its mock inquiry before recording an enrollment.');
          }
          if (record.events.some(event => event.kind === action)) return (await this.view(record));
          record.events.push({ id:record.id+':'+action,kind:action,adapter:'local enrollment fixture',referralId:record.referralId,recordedAt:stamp });
          this.audit(record,action === 'inquiry' ? 'mock inquiry recorded' : 'mock enrollment recorded');
          break;
        default:
          throw new CatalogError(404,'Unknown workflow action.');
      }
      (await this.update(record,revision));
      return (await this.view(record));
    },{tenant:this.identity.tenant}));
  }
}

export function marketingWorkflowRouter(jobs:Jobs) {
  const workflow = new MarketingWorkflows(jobs);
  const router = Router();
  router.get('/',async (_req,res) => res.json({ campaigns:(await workflow.list()) }));
  router.post('/',async (req,res) => res.status(201).json((await workflow.create(req.body))));
  router.post('/:id/draft',async (req,res) => res.json(await workflow.draft(req.params.id,req.body)));
  router.post('/:id/:action',async (req,res) => res.json((await workflow.act(req.params.id,req.params.action,req.body))));
  return router;
}
