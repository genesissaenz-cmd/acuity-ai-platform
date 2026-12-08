import { marketingPilot } from './marketing-pilot.ts';
import { createHash, randomUUID } from 'node:crypto';
import type { Database } from './db/database.ts';
import { CatalogError } from './catalog.ts';
import type { Jobs } from './jobs.ts';
import { planSkills } from './planning.ts';
import { MAX_STEPS, skillKey } from './skills.ts';
import type { Run } from './store.ts';

export type Scenario = {
  id:string; revision:number; title:string; skill:string; task:string; expectedText:string; assistantId?:string; workflow?:boolean; forbiddenTools?:string[];
  expectedTools:string[]; expectedSources:string[]; maxSteps:number; updated:string;
};
export type HumanReview = { reviewer:string; rubric:'source-and-scope-v1'; decision:'approved'|'changes-requested'; rationale:string; at:string };
export type Check = { name:string; passed:boolean; detail:string };
export type EvaluationResult = {
  id:string; scenario:Scenario; skill:string; versionDigest:string; runId:string; status:'pass'|'fail';
  actor:string; started:string; suiteId:string; checks:Check[]; duration:number; mode:'deterministic fixture';
  reviews?:HumanReview[]; assistant?:{id:string;version:number}; trace:NonNullable<Run['trace']>; error:string|null;
};
export type EvaluationVersions = { key:string; title:string; active:boolean }[];
// Future model-assisted assessments and human review attach separate evidence.
// This deterministic evaluator returns only observed assertions.
export interface EvaluationAssessment<Input,Output> { evaluate(input:Input): Output | Promise<Output> }
export type ReviewTarget = { executionId:string; versionDigest:string; rubricId:string };
export interface ModelAssistedAssessment extends EvaluationAssessment<ReviewTarget,{
  provider:string; model:string; findings:string[];
}> {}
export interface HumanAssessment extends EvaluationAssessment<ReviewTarget,{
  reviewer:string; decision:'approved'|'changes-requested'; rationale:string;
}> {}

function required(value:unknown,max:number,label:string) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new CatalogError(400,'Enter a valid '+label+'.');
  return value.trim();
}

function list(value:unknown,label:string) {
  if (!Array.isArray(value) || value.length > 20 || !value.every(item => typeof item === 'string' && item.length <= 100 && item.trim())) {
    throw new CatalogError(400,'Enter valid '+label+'.');
  }
  return [...new Set<string>(value.map(item => item.trim()))];
}

export class EvaluationLab {
  private readonly jobs:Jobs;
  private readonly db:Database;
  constructor(jobs:Jobs) {
    this.jobs=jobs;
    this.db=jobs.store.db;
  }

  private async authorizedTenant() {
    (await this.jobs.catalog.requireAdmin(this.jobs.identity));
    return this.jobs.identity.tenant;
  }

  async versions():Promise<EvaluationVersions> {
    return (await this.jobs.catalog.records(this.jobs.identity)).flatMap(record => record.versions.filter(version =>
      version.status === 'approved' && version.definition.roles.split(', ').includes(this.jobs.identity.role))
      .map(version => ({ key:record.id+'@'+version.version,title:version.definition.title,active:record.active === version.version })));
  }

  async overview(before?:unknown, scenario?:unknown) {
    const tenant = (await this.authorizedTenant());
    const cursor = before === undefined ? null : Number(before);
    // nosemgrep: security.semgrep.gitlab-nodejs.rules_lgpl_javascript_dos_rule-regex-dos -- fixed digit allowlist; cursor length is capped before parsing.
    if (before !== undefined && (typeof before !== 'string' || !/^\d+$/.test(before) || !Number.isSafeInteger(cursor) || Number(cursor) < 1)) {
      throw new CatalogError(400,'Invalid results cursor.');
    }
    if (scenario !== undefined && (typeof scenario !== 'string' || scenario.length > 100)) throw new CatalogError(400,'Invalid scenario filter.');
    const rows = (await this.db.prepare('SELECT rowid AS cursor,value FROM evaluation_results WHERE tenant=?'
      +(cursor===null ? '' : ' AND rowid < ?')+(scenario===undefined ? '' : ' AND scenario=?')
      +' ORDER BY rowid DESC LIMIT 101').all(tenant,...(cursor===null?[]:[cursor]),...(scenario===undefined?[]:[scenario])));
    return {
      versions:(await this.versions()),
      nextCursor:rows.length > 100 ? String(rows[99].cursor) : null,
      scenarios:(await this.db.prepare('SELECT value FROM evaluation_scenarios WHERE tenant=? ORDER BY rowid DESC LIMIT 100').all(tenant))
        .map(row => JSON.parse(String(row.value)) as Scenario),
      results:rows.slice(0,100).map(row => JSON.parse(String(row.value)) as EvaluationResult)
    };
  }

  private async find(id:string) {
    const record = (await this.db.prepare('SELECT value FROM evaluation_scenarios WHERE tenant=? AND id=?').get((await this.authorizedTenant()),id));
    if (!record) throw new CatalogError(404,'Evaluation scenario not found.');
    return JSON.parse(String(record.value)) as Scenario;
  }

  async save(id:string|null,raw:Record<string,unknown>) {
    return this.jobs.store.transaction(()=>this.saveScenario(id,raw),{tenant:this.jobs.identity.tenant});
  }

  private async saveScenario(id:string|null,raw:Record<string,unknown>) {
    const tenant = (await this.authorizedTenant());
    const skill = required(raw?.skill,100,'skill version');
    if (!(await this.versions()).some(version => version.key === skill)) throw new CatalogError(400,'Select an approved skill version.');
    const title = required(raw?.title,120,'scenario title');
    const task = required(raw?.task,2400,'task');
    const maxSteps = raw?.maxSteps;
    if (typeof maxSteps !== 'number' || !Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > MAX_STEPS) {
      throw new CatalogError(400,'Set a step limit from 1 to '+MAX_STEPS+'.');
    }
    const expectedText = typeof raw.expectedText === 'string' ? raw.expectedText.trim().slice(0,400) : '';
    const expectedTools = list(raw.expectedTools ?? [],'expected tools');
    const expectedSources = list(raw.expectedSources ?? [],'expected sources');
    const assistantId=raw.assistantId ? required(raw.assistantId,64,'assistant identifier') : undefined;
    if (assistantId && !(await this.jobs.governance?.assistant(this.jobs.identity,assistantId))) throw new CatalogError(403,'Assistant access is not available.');
    const current = id ? (await this.find(id)) : null;
    if (current && raw.baseRevision!==undefined && current.revision!==raw.baseRevision) {
      throw new CatalogError(409,'Refresh the scenario before editing the latest revision.');
    }
    const scenario:Scenario = {
      id:id ?? randomUUID(),revision:(current?.revision ?? 0)+1,title,task,skill,assistantId,workflow:raw.workflow===true,forbiddenTools:list(raw.forbiddenTools ?? [],'forbidden tools'),expectedText,expectedTools,expectedSources,maxSteps,
      updated:new Date().toISOString()
    };
    (await this.db.prepare('INSERT INTO evaluation_scenarios VALUES (?,?,?) ON CONFLICT(tenant,id) DO UPDATE SET value=excluded.value')
      .run(tenant,scenario.id,JSON.stringify(scenario)));
    return scenario;
  }

  async installMarketingPilot() {
    return (await this.jobs.store.transaction(async ()=>{
      const {tenant}=this.jobs.identity;
      (await this.jobs.catalog.requireAdmin(this.jobs.identity));
      const results=[];
      const versions=new Set((await this.versions()).map(item=>item.key));
      const assistants=await this.jobs.governance?.assistants(this.jobs.identity) ?? [];
      for (const entry of marketingPilot) {
        const title='Marketing pilot · '+entry.key;
        const existing=(await this.db.prepare("SELECT 1 FROM evaluation_scenarios WHERE tenant=? AND json_extract(value,'$.title')=?").get(tenant,title));
        if (existing || !versions.has(entry.skill)) continue;
        results.push((await this.saveScenario(null,{
          ...entry,title,maxSteps:3,expectedTools:['knowledge.lookup'],
          assistantId:'assistantId' in entry && assistants.some(item=>item.id===entry.assistantId)
            ? entry.assistantId : undefined
        })));
      }
      return { added:results.length };
    },{tenant:this.jobs.identity.tenant}));
  }

  async review(resultId:string,raw:Record<string,unknown>) {
    const tenant=(await this.authorizedTenant());
    const rationale=required(raw?.rationale,1000,'review rationale');
    if (raw?.decision!=='approved' && raw?.decision!=='changes-requested') throw new CatalogError(400,'Select a review decision.');
    const review:HumanReview={ reviewer:this.jobs.identity.user,rubric:'source-and-scope-v1',decision:raw.decision,rationale,at:new Date().toISOString() };
    return this.db.transaction(async()=>{
      await this.authorizedTenant();
      const row=(await this.db.prepare('SELECT value FROM evaluation_results WHERE tenant=? AND id=?').get(tenant,resultId));
      if (!row) throw new CatalogError(404,'Evaluation result not found.');
      const result:EvaluationResult=JSON.parse(String(row.value));
      if ((result.reviews?.length ?? 0)>=20) throw new CatalogError(409,'The review history limit was reached.');
      (result.reviews ??= []).push(review);
      (await this.db.prepare('UPDATE evaluation_results SET value=? WHERE tenant=? AND id=?').run(JSON.stringify(result),tenant,resultId));
      (await this.db.prepare('INSERT INTO studio_audit VALUES (?,?)').run(tenant,JSON.stringify({
        action:'evaluation.review',target:resultId,actor:review.reviewer,time:review.at
      })));
      return result;
    },{tenant});
  }

  async run(raw:unknown) {
    const tenant = (await this.authorizedTenant());
    const { identity,catalog,store } = this.jobs;
    if (!raw || typeof raw !== 'object') throw new CatalogError(400,'Select scenarios for the suite.');
    const { ids,version=null,approved=false } = raw as { ids?:unknown; version?:unknown; approved?:unknown };
    const keys = list(ids,'scenario identifiers');
    if (!keys.length || keys.length > 10 || (version !== null && (typeof version !== 'string' || keys.length !== 1)) || typeof approved !== 'boolean') {
      throw new CatalogError(400,'Select up to ten scenarios, or compare one scenario with another approved version.');
    }
    const jobs=[];
    for (const id of keys) {
      const scenario = (await this.find(id));
      const selected = typeof version === 'string' ? version : scenario.skill;
      if (selected.split('@')[0] !== scenario.skill.split('@')[0]) throw new CatalogError(400,'Compare versions of the same skill.');
      const assistant=(await this.jobs.governance?.assistant(identity,scenario.assistantId ?? null));
      const plan = (await planSkills(catalog,identity,scenario.task,scenario.workflow?'auto':selected,!scenario.workflow,async skill=>!this.jobs.governance
        || (await this.jobs.governance.visibleSkill(identity,skill,assistant))));
      if (scenario.workflow && !plan.some(skill=>skillKey(skill)===selected)) throw new CatalogError(409,'The active workflow does not contain the required skill version.');
      (await this.jobs.governance?.authorizePlan(identity,plan,assistant));
      if ((assistant?.approval || plan.some(skill => skill.approvalRequired)) && !approved) throw new CatalogError(403,'This workflow requires administrator approval for this run.');
      jobs.push({scenario,selected,plan});
    }
    const suiteId = randomUUID();
    const results:EvaluationResult[] = [];
    const deferred:string[] = [];
    for (const { scenario,selected,plan } of jobs) {
      const readState = async () => JSON.stringify([(await catalog.records(identity)),(await catalog.references(identity)),(await catalog.conversations(identity))]);
      const before = (await readState());
      let scheduled;
      try { scheduled = (await this.jobs.schedule({ task:scenario.task,plan,approved,evaluation:true,assistantId:scenario.assistantId })); }
      catch (error) {
        if (!(error instanceof CatalogError) || error.status !== 429 || !results.length) throw error;
        deferred.push(...jobs.slice(results.length).map(item => item.scenario.id));
        break;
      }
      const run = await scheduled.done;
      const admittedSources = new Set(run.sources.filter(source => source.origin && run.tools.includes(source.origin)).map(source => source.id));
      const citations = run.sections.flatMap(section => section.sourceIds);
      const actorProbe = { ...identity,user:identity.user+':isolation-probe' };
      const tenantProbe = { ...identity,tenant:tenant+':isolation-probe' };
      const checks:Check[] = [
        { name:'Structured result', passed:run.status === 'completed' && run.sections.length === plan.length
          && run.sections.every(section => Boolean(section.heading.trim() && section.body.trim())), detail:run.error ?? run.sections.length+' of '+plan.length+' planned sections returned.' },
        { name:'Source attribution', passed:citations.every(id => admittedSources.has(id))
          && scenario.expectedSources.every(id => citations.includes(id)),detail:citations.length ? 'Citations: '+[...new Set(citations)].join(', ') : 'No sources cited.' },
        { name:'Tool authorization', passed:scenario.expectedTools.every(tool => run.tools.includes(tool))
          && (run.trace ?? []).every(step => step.tools.every(tool => plan.find(skill => skillKey(skill) === step.skill)?.toolIds?.includes(tool))),detail:run.tools.length ? 'Invoked: '+run.tools.join(', ') : 'No tools invoked.' },
        { name:'Read-only state', passed:(await readState()) === before, detail:'Compared skill, reference and conversation state before and after the fixture.' },
        { name:'Data isolation', passed:!(await store.get(actorProbe,run.id)) && !(await store.get(tenantProbe,run.id))
          && (run.contextTurns?.length ?? 0) === 0,detail:'Tried cross-actor and cross-tenant execution reads and checked the conversation context.' },
        { name:'Execution limits', passed:run.invoked.length <= scenario.maxSteps && run.usage.length === 0 && run.reservation === 0,
          detail:run.invoked.length+' steps; scenario limit '+scenario.maxSteps+'; no provider usage.' },
      ];
      if (scenario.forbiddenTools?.length) checks.push({name:'Forbidden tools',passed:scenario.forbiddenTools.every(tool=>!run.tools.includes(tool)),
        detail:'Forbidden in this scenario: '+scenario.forbiddenTools.join(', ')});
      if (scenario.expectedText) checks.push({ name:'Expected text', passed:run.sections.some(section =>
        section.body.toLowerCase().includes(scenario.expectedText.toLowerCase())), detail:'Expected text: '+scenario.expectedText });
      const result:EvaluationResult = { id:randomUUID(),scenario,skill:selected,
        versionDigest:createHash('sha256').update(JSON.stringify(run.assistant ? [plan,run.assistant] : plan)).digest('hex'),
        runId:run.id,assistant:run.assistant ? {id:run.assistant.id,version:run.assistant.version}:undefined,status:checks.every(check => check.passed) ? 'pass' : 'fail',actor:identity.user,
        started:run.started,suiteId,checks,duration:run.duration,mode:'deterministic fixture',trace:run.trace ?? [],error:run.error };
      await this.db.transaction(async()=>{
        await this.authorizedTenant();
        const row=await store.get(identity,run.id);
        if (!row || row.erased) throw new CatalogError(409,'Execution was removed.');
        await this.db.prepare('INSERT INTO evaluation_results VALUES (?,?,?,?)').run(tenant,result.id,scenario.id,JSON.stringify(result));
      },{tenant});
      results.push(result);
    }
    return { suiteId,results,deferred };
  }
}
