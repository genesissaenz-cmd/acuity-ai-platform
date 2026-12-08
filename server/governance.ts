import { filterAsync } from './async-filter.ts';
import type { Source } from './provider.ts';
import { institutionalFramework } from './institutional-framework.ts';
import type { Database } from './db/database.ts';
import { CatalogError, domains, tools, type Catalog, type Reference } from './catalog.ts';
import type { Identity, Run } from './store.ts';
import { skillKey, type Skill } from './skills.ts';

export type Status = 'active'|'inactive'|'suspended';
export type Organization = { id:string; name:string; description:string; active:boolean; offboarded?:boolean; domains:string[]; governance:string;
  tools:string[]|null; references:string[]|null; skills:string[]|null; dailyRuns:number; dailySpend:number;
  domainDetails?:Record<string,{description:string;governance:string}>;
  frameworkAssignments?:Record<string,{user:string|null;assistant:string|null}> };
export type Member = { user:string; name:string; role:Identity['role']; status:Status; domains:string[]; skills:string[]|null;
  tools:string[]|null; references:string[]|null; dailyRuns:number };
export type Assistant = { id:string; version:number; name:string; description:string; domain:string; instructions:string;
  roles:Identity['role'][]; users:string[]; skills:string[]; tools:string[]; references:string[]; maxSteps:number; model:string;
  approval:boolean; useHistory:boolean; dailyRuns:number; dailySpend:number };
type Profile = { id:string; active:number|null; versions:Assistant[] };

export const domainCounts = domains.map(name=>({name,functions:institutionalFramework[name].functions.length,managers:institutionalFramework[name].positions}));
export const permissions = {
  admin:['Manage institution members, profiles and content','Run approved skills','Inspect institution audit'],
  marketer:['Run assigned skills','Manage own conversations'],
  viewer:['Inspect approved references','Run skills explicitly assigned to viewer']
};
const roles = Object.keys(permissions);
const allowed = (list:string[]|null, key:string) => list === null || list.includes(key);
const array = (value:unknown, label:string, optional=false):string[]|null => {
  if (optional && value === null) return null;
  if (!Array.isArray(value) || value.length > 100 || value.some(v => typeof v !== 'string' || !v.trim() || v.length>110)) {
    throw new CatalogError(400,'Invalid '+label+'.');
  }
  return [...new Set(value)];
};
const text = (value:unknown,label:string,max=180) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new CatalogError(400,'Enter a valid '+label+'.');
  return value.trim();
};
const id = (value:unknown) => {
  const key = text(value,'identifier',64);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key)) throw new CatalogError(400,'Use lowercase slug identifiers.');
  return key;
};
const cap = (value:unknown, ceiling=100000) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > ceiling) throw new CatalogError(400,'Invalid usage limit.');
  return value;
};
const runCap = (value:unknown) => {
  const limit = cap(value);
  if (!Number.isInteger(limit)) throw new CatalogError(400,'Execution limits must be whole numbers.');
  return limit;
};
const validDomains = (value:unknown) => {
  const keys = array(value,'enabled domains')!;
  if (keys.some(k => !domains.some(domain => domain === k))) throw new CatalogError(400,'Unknown institutional domain.');
  return keys;
};

export class Governance {
  private db:Database;
  private catalog:Catalog;
  constructor(db:Database,catalog:Catalog) {
    this.db=db; this.catalog=catalog;
  }

  private async get<T>(table:'institution_members'|'assistant_profiles',tenant:string,key:string):Promise<T|null> {
    const row = (await this.db.prepare('SELECT value FROM '+table+' WHERE tenant=? AND id=?').get(tenant,key));
    return row ? JSON.parse(String(row.value)) : null;
  }
  private async list<T>(table:'institution_members'|'assistant_profiles',tenant:string):Promise<T[]> {
    return (await this.db.prepare('SELECT value FROM '+table+' WHERE tenant=? ORDER BY id LIMIT 1000').all(tenant)).map(row => JSON.parse(String(row.value)));
  }
  private async save(table:'institution_members'|'assistant_profiles',tenant:string,key:string,value:unknown,insertOnly=false) {
    (await this.db.prepare('INSERT INTO '+table+' VALUES (?,?,?) ON CONFLICT(tenant,id) DO '+(insertOnly ? 'NOTHING' : 'UPDATE SET value=excluded.value'))
      .run(tenant,key,JSON.stringify(value)));
  }
  private async audit(tenant:string,actor:string,action:string,target:string) {
    (await this.db.prepare('INSERT INTO studio_audit VALUES (?,?)').run(tenant,JSON.stringify({ actor,action,target,time:new Date().toISOString() })));
  }
  private async organization(key:string):Promise<Organization|null> {
    const row=(await this.db.prepare('SELECT value FROM institutions WHERE id=?').get(key));
    return row ? JSON.parse(String(row.value)) : null;
  }
  async seed() {
    for (const [tenant,name] of [['demo-institution','Northbridge Learning Institute'],['demo-satellite','Cedar Valley Learning Center']]) {
      await this.db.transaction(async()=>{
      const existing=await this.organization(tenant);
      if (existing?.offboarded) return;
      const org:Organization={ id:tenant,name,description:'Synthetic development institution',active:true,domains:[...domains],governance:'Human review before publication or consequential decisions.',
        tools:null,references:null,skills:null,dailyRuns:1000,dailySpend:0 };
      if ((existing as (Organization & {fixtureSeedPlaceholder?:boolean}) | null)?.fixtureSeedPlaceholder) {
        (await this.db.prepare('UPDATE institutions SET value=? WHERE id=?').run(JSON.stringify(org),tenant));
      } else (await this.db.prepare('INSERT OR IGNORE INTO institutions VALUES (?,?)').run(tenant,JSON.stringify(org)));
      for (const [user,display,role] of [['local-operator','Local operator','admin'],['fixture-affiliate','Synthetic marketing affiliate','marketer']]) {
        const member:Member={user,name:display,role:role as Member['role'],status:'active',domains:role==='admin' ? [...domains] : ['Marketing'],
          skills:null,tools:null,references:null,dailyRuns:100};
        (await this.save('institution_members',tenant,user,member,true));
      }
      const syntheticAdmin:Identity={tenant,user:'local-operator',role:'admin'};
      for (const name of ['parent-onboarding-guide','administrative-brief']) {
        const record=(await this.catalog.records(syntheticAdmin)).find(item=>item.id===name);
        if (record?.origin==='repository' && !record.active && !(await this.db.prepare('SELECT 1 FROM studio_skills WHERE tenant=? AND id=?').get(tenant,name))) {
          record.active=record.versions[0].version;
          await this.db.prepare('INSERT OR IGNORE INTO studio_skills VALUES (?,?,?)').run(tenant,name,JSON.stringify(record));
        }
      }
      const demoProfiles = [
        ['marketing-assistant','Marketing Assistant','Marketing',['territory-intelligence','campaign-strategy','content-development']],
        ['parent-support','Parent Support','Parent',['parent-onboarding-guide']],['administrative-assistant','Administrative Assistant','Administrative',['administrative-brief']]
      ] as const;
      for (const [key,title,domain,skills] of demoProfiles) {
        const assistant:Assistant={ id:key,version:1,name:title,description:'Synthetic demonstration configuration',domain,
          instructions:'Draft reviewable output using authorized references only.',roles:['admin','marketer'],users:[],skills:[...skills],
          tools:['knowledge.lookup','synthetic.lookup'],references:[],maxSteps:3,model:'fixture',approval:false,useHistory:true,dailyRuns:100,dailySpend:0 };
        (await this.save('assistant_profiles',tenant,key,{id:key,active:skills.length ? 1 : null,versions:[assistant]},true));
      }
      },{tenant});
    }
  }
  async resolve(tenant:string,user:string) {
    const org=(await this.organization(tenant));
    const member=(await this.get<Member>('institution_members',tenant,user));
    if (!org?.active || member?.status !== 'active') throw new CatalogError(403,'Active institution membership is required.');
    return { org,member };
  }
  async admin(identity:Identity) {
    if ((await this.resolve(identity.tenant,identity.user)).member.role !== 'admin') throw new CatalogError(403,'Administrator permission is required.');
  }
  async managementIdentity(identity:Identity,target:unknown):Promise<Identity> {
    (await this.admin(identity));
    if (target===undefined || target===identity.tenant) return identity;
    if (typeof target!=='string' || !identity.fixtureOperator) throw new CatalogError(403,'Institution administration is restricted.');
    const {member}=await this.db.withTenantContext(target,()=>this.resolve(target,identity.user));
    if (member.role!=='admin') throw new CatalogError(403,'Administrator permission is required.');
    return {tenant:target,user:identity.user,role:member.role,fixtureOperator:identity.fixtureOperator};
  }
  async overview(identity:Identity) {
    (await this.admin(identity));
    const { org } = (await this.resolve(identity.tenant,identity.user));
    const organizations=identity.fixtureOperator ? await this.db.withTenantContext(await this.db.activeTenants(),async()=>filterAsync(
      (await this.db.prepare('SELECT value FROM institutions ORDER BY id LIMIT 200').all())
        .map(row=>JSON.parse(String(row.value)) as Organization),
      item=>this.isInstitutionAdmin(item.id,identity.user))) : [org];
    const catalog=(await this.catalog.records(identity));
    const references=(await this.catalog.approved(identity));
    const executions=(await this.db.prepare(`SELECT DISTINCT execution.id, json_extract(step.value,'$.metadata.domain') AS domain
      FROM executions execution, json_each(execution.payload,'$.plan') step WHERE execution.tenant=? AND execution.started>=? LIMIT 10000`)
      .all(identity.tenant,new Date(Date.now()-30*86400000).toISOString()));
    const registry=domainCounts.map(domain=>({ ...domain,framework:institutionalFramework[domain.name],
      skills:catalog.flatMap(record=>record.versions.filter(version=>version.version===record.active && version.definition.domain===domain.name)
        .map(version=>version.definition.title)),references:references.filter(source=>source.domain===domain.name).map(source=>source.title),
      tools:tools.filter(tool=>allowed(org.tools,tool.id)).map(tool=>tool.id),
      recentRuns:executions.filter(run=>run.domain===domain.name).length }));
    return { organization:org,organizations,members:(await this.list<Member>('institution_members',identity.tenant)),
      profiles:(await this.list<Profile>('assistant_profiles',identity.tenant)),domains:registry,permissions,
      audit:(await this.catalog.audit(identity)) };
  }
  private async isInstitutionAdmin(tenant:string,user:string) {
    const member=(await this.get<Member>('institution_members',tenant,user));
    return member?.status==='active' && member.role==='admin';
  }
  async saveOrganization(identity:Identity,key:string,raw:Record<string,unknown>) {
    return this.db.transaction(async ()=>{
      (await this.admin(identity)); id(key);
      if (key!==identity.tenant && !identity.fixtureOperator) throw new CatalogError(403,'Institution administration is restricted.');
      const existing=(await this.organization(key));
      if (existing?.offboarded) throw new CatalogError(409,'This institution has been offboarded.');
      if (existing && key!==identity.tenant && !(await this.isInstitutionAdmin(key,identity.user))) throw new CatalogError(403,'Institution administration is restricted.');
      if (typeof raw.active !== 'boolean' || (identity.tenant===key && !raw.active)) throw new CatalogError(400,'The current institution must remain active.');
      const org:Organization={ id:key,name:text(raw.name,'organization name'),description:text(raw.description,'description',1000),
        governance:text(raw.governance,'governance policy',1500),active:raw.active,domains:validDomains(raw.domains),
        skills:array(raw.skills,'skill policy',true),tools:array(raw.tools,'tool policy',true),
        references:array(raw.references,'reference policy',true),domainDetails:existing?.domainDetails,frameworkAssignments:existing?.frameworkAssignments,dailyRuns:runCap(raw.dailyRuns),dailySpend:cap(raw.dailySpend) };
      (await this.db.prepare('INSERT INTO institutions VALUES (?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value').run(key,JSON.stringify(org)));
      if (!existing) {
        const current=(await this.resolve(identity.tenant,identity.user)).member;
        (await this.save('institution_members',key,identity.user,{...current,domains:[...domains]},true));
      }
      (await this.audit(key,identity.user,'institution.save',key));
      return org;
    }, {tenant:[identity.tenant,key]});
  }
  async saveDomain(identity:Identity,domain:string,raw:Record<string,unknown>) {
    return this.db.transaction(async ()=>{
      (await this.admin(identity));
      validDomains([domain]);
      const {org}=(await this.resolve(identity.tenant,identity.user));
      if (typeof raw.active!=='boolean') throw new CatalogError(400,'Select a domain state.');
      const description=text(raw.description,'domain description',600);
      const governance=text(raw.governance,'domain governance',1500);
      org.domains=raw.active ? [...new Set([...org.domains,domain])] : org.domains.filter(item=>item!==domain);
      org.domainDetails={...org.domainDetails,[domain]:{description,governance}};
      (await this.db.prepare('UPDATE institutions SET value=? WHERE id=?').run(JSON.stringify(org),org.id));
      (await this.audit(org.id,identity.user,'domain.save',domain));
      return org;
    }, {tenant:identity.tenant});
  }
  async assignFramework(identity:Identity,key:string,raw:Record<string,unknown>) {
    return this.db.transaction(async ()=>{
      (await this.admin(identity));
      const [domain,kind,indexText,...rest]=key.split(':');
      const entry=Object.hasOwn(institutionalFramework,domain) ? institutionalFramework[domain] : undefined;
      const maximum=kind==='position' ? entry?.positions : kind==='function' ? entry?.functions.length : undefined;
      const index=Number(indexText);
      if (rest.length || !maximum || String(index)!==indexText || index<1 || index>maximum) {
        throw new CatalogError(400,'Choose a registered departmental function or manager position.');
      }
      const user=raw?.user ?? null;
      const assistant=raw?.assistant ?? null;
      if (user!==null && (typeof user!=='string' || !(await this.get<Member>('institution_members',identity.tenant,user))?.domains.includes(domain))) {
        throw new CatalogError(400,'Select a member assigned to this domain.');
      }
      if (assistant!==null && (typeof assistant!=='string' ||
        !(await this.get<Profile>('assistant_profiles',identity.tenant,assistant))?.versions.some(version=>version.domain===domain))) {
        throw new CatalogError(400,'Select an assistant assigned to this domain.');
      }
      const {org}=(await this.resolve(identity.tenant,identity.user));
      org.frameworkAssignments={...org.frameworkAssignments,[key]:{user,assistant}};
      (await this.db.prepare('UPDATE institutions SET value=? WHERE id=?').run(JSON.stringify(org),org.id));
      (await this.audit(org.id,identity.user,'framework.assignment',key));
      return org;
    }, {tenant:identity.tenant});
  }
  async saveMember(identity:Identity,key:string,raw:Record<string,unknown>) {
    return this.db.transaction(async ()=>{
      (await this.admin(identity)); id(key);
      if (key === identity.user) throw new CatalogError(403,'An administrator cannot edit their own membership.');
      if (typeof raw.role!=='string' || !roles.includes(raw.role) || typeof raw.status!=='string'
          || !['active','inactive','suspended'].includes(raw.status)) throw new CatalogError(400,'Invalid role or membership status.');
      const member:Member={user:key,name:text(raw.name,'name'),role:raw.role as Member['role'],status:raw.status as Status,
        domains:validDomains(raw.domains),skills:array(raw.skills,'skill assignment',true),tools:array(raw.tools,'tool assignment',true),
        references:array(raw.references,'reference assignment',true),dailyRuns:runCap(raw.dailyRuns)};
      (await this.save('institution_members',identity.tenant,key,member));
      (await this.audit(identity.tenant,identity.user,'membership.save',key));
      return member;
    }, {tenant:identity.tenant});
  }
  async saveAssistant(identity:Identity,key:string,raw:Record<string,unknown>) {
    return this.db.transaction(async ()=>{
      (await this.admin(identity)); id(key);
      const current=(await this.get<Profile>('assistant_profiles',identity.tenant,key)) ?? { id:key,active:null,versions:[] };
      if (raw.baseVersion !== (current.versions.at(-1)?.version ?? 0)) throw new CatalogError(409,'Refresh the assistant before saving another version.');
      if (current.versions.length>=40) throw new CatalogError(409,'Assistant version limit reached.');
      const count=Number((await this.db.prepare('SELECT count(*) AS total FROM assistant_profiles WHERE tenant=?').get(identity.tenant))?.total ?? 0);
      if (!current.versions.length && count>=300) throw new CatalogError(409,'Assistant profile limit reached.');
      const domain=validDomains([raw.domain])[0];
      const skillIds=array(raw.skills,'skills')!;
      const records=(await this.catalog.records(identity));
      if (skillIds.some(value => !records.some(record => record.id===value || record.versions.some(version => version.status==='approved' && record.id+'@'+version.version===value)))) {
        throw new CatalogError(400,'Select a registered skill or an approved exact version in this institution.');
      }
      const roleIds=array(raw.roles,'roles')!;
      if (!roleIds.length || roleIds.some(value => !roles.includes(value))) throw new CatalogError(400,'Select valid roles.');
      const users=array(raw.users,'users')!;
      const references=array(raw.references,'references')!;
      const tools=array(raw.tools,'tools')!;
      const members=new Set((await this.list<Member>('institution_members',identity.tenant)).map(item=>item.user));
      const approved=new Set((await this.catalog.approved(identity)).map(item=>item.id));
      if (users.some(user=>!members.has(user)) || references.some(reference=>!approved.has(reference))
        || tools.some(tool=>!['knowledge.lookup','synthetic.lookup'].includes(tool))) throw new CatalogError(400,'Unknown institution assignment.');
      const maxSteps=runCap(raw.maxSteps);
      if (maxSteps<1 || maxSteps>3 || typeof raw.approval!=='boolean' || typeof raw.useHistory!=='boolean') throw new CatalogError(400,'Invalid assistant execution policy.');
      const next:Assistant={ id:key,version:current.versions.length+1,name:text(raw.name,'assistant name'),description:text(raw.description,'description',600),
        instructions:text(raw.instructions,'instructions',2400),domain,roles:roleIds as Assistant['roles'],users,skills:skillIds,tools,references,
        maxSteps,model:text(raw.model,'model preference',100),approval:raw.approval,useHistory:raw.useHistory,dailyRuns:runCap(raw.dailyRuns),dailySpend:cap(raw.dailySpend) };
      current.versions.push(next);
      (await this.save('assistant_profiles',identity.tenant,key,current));
      (await this.audit(identity.tenant,identity.user,'assistant.version',key+'@'+next.version));
      return current;
    }, {tenant:identity.tenant});
  }
  async activate(identity:Identity,key:string,version:unknown) {
    return this.db.transaction(async ()=>{
      (await this.admin(identity));
      const current=(await this.get<Profile>('assistant_profiles',identity.tenant,key));
      if (!current || (version!==null && !current.versions.some(candidate=>candidate.version===version && candidate.skills.length))) throw new CatalogError(404,'Assistant version is unavailable.');
      current.active=version as number|null;
      (await this.save('assistant_profiles',identity.tenant,key,current));
      (await this.audit(identity.tenant,identity.user,'assistant.activation',key+'@'+String(version)));
      return current;
    }, {tenant:identity.tenant});
  }
  async assistants(identity:Identity):Promise<Assistant[]> {
    const {org,member}=(await this.resolve(identity.tenant,identity.user));
    return (await this.list<Profile>('assistant_profiles',identity.tenant)).flatMap(profile => {
      const config=profile.versions.find(item=>item.version===profile.active);
      return config && org.domains.includes(config.domain) && member.domains.includes(config.domain)
        && config.roles.includes(member.role) && (!config.users.length || config.users.includes(member.user)) ? [config] : [];
    });
  }
  async assistant(identity:Identity,key:string|null) {
    if (!key) return undefined;
    const config=(await this.assistants(identity)).find(assistant=>assistant.id===key);
    if (!config) throw new CatalogError(403,'Assistant access is not available.');
    return config;
  }
  async policy(identity:Identity) {
    const {org,member}=await this.resolve(identity.tenant,identity.user);
    return {
      skill:(skill:Skill,assistant?:Assistant)=>org.domains.includes(skill.metadata.domain) && member.domains.includes(skill.metadata.domain)
        && allowed(org.skills,skill.name) && allowed(member.skills,skill.name)
        && (!assistant || assistant.skills.includes(skill.name) || assistant.skills.includes(skillKey(skill))),
      reference:(reference:{id:string;domain:string},assistant?:Assistant)=>org.domains.includes(reference.domain) && member.domains.includes(reference.domain)
        && allowed(org.references,reference.id) && allowed(member.references,reference.id)
        && (!assistant || (!assistant.references.length ? reference.domain===assistant.domain : assistant.references.includes(reference.id))),
      tool:(tool:string,assistant?:Assistant)=>allowed(org.tools,tool) && allowed(member.tools,tool) && (!assistant || assistant.tools.includes(tool)),
      role:member.role
    };
  }
  async visibleSkill(identity:Identity,skill:Skill,assistant?:Assistant) {
    return (await this.policy(identity)).skill(skill,assistant);
  }
  async visibleReference(identity:Identity,reference:{id:string;domain:string},assistant?:Assistant) {
    return (await this.policy(identity)).reference(reference,assistant);
  }
  async visibleTool(identity:Identity,tool:string,assistant?:Assistant) {
    return (await this.policy(identity)).tool(tool,assistant);
  }
  private sourcesAllowed(policy:Awaited<ReturnType<Governance['policy']>>,sources:Source[],current:Reference[],assistant?:Assistant) {
    return sources.every(source=>source.origin==='synthetic.lookup' ? policy.tool(source.origin,assistant)
      : policy.tool('knowledge.lookup',assistant) && current.some(reference=>
        reference.id===source.id && reference.version===source.version && policy.reference(reference,assistant)));
  }
  async canUseSources(identity:Identity,sources:Source[],current:Reference[],assistant?:Assistant) {
    return this.sourcesAllowed(await this.policy(identity),sources,current,assistant);
  }
  async canUseRun(identity:Identity,run:Run,assistant?:Assistant) {
    return (await this.canUseHistory(identity,[run],assistant));
  }
  async canUseHistory(identity:Identity,turns:Run[],assistant?:Assistant,limit=100) {
    const policy=await this.policy(identity);
    const current=await this.catalog.approved({...identity,role:policy.role});
    const assistants=(await this.assistants(identity));
    const visited=new Set<string>();
    const remaining=[...turns];
    while (remaining.length) {
      const turn=remaining.pop()!;
      if (visited.has(turn.id)) continue;
      // A pathological history must fail closed rather than consume the whole worker.
      if (visited.size>=limit) return false;
      visited.add(turn.id);
      const pinned=turn.assistant;
      const eligible=pinned ? assistants.find(item=>item.id===pinned.id && item.version===pinned.version) : undefined;
      if (pinned && !eligible) return false;
      const profile=assistant ?? eligible;
      if (!(turn.plan ?? []).every(skill=>skill.metadata.roles.split(', ').includes(policy.role)
        && policy.skill(skill,profile) && (skill.toolIds ?? ['knowledge.lookup']).every(tool=>policy.tool(tool,profile)))
        || !this.sourcesAllowed(policy,turn.sources,current,profile)) return false;
      for (const id of turn.contextTurns ?? []) {
        if (visited.has(id)) continue;
        const row=(await this.db.prepare('SELECT payload FROM executions WHERE tenant=? AND actor=? AND id=?')
          .get(identity.tenant,identity.user,id));
        if (!row) return false;
        const previous=JSON.parse(String(row.payload)) as Run;
        if (previous.status!=='completed' || previous.conversationId!==turn.conversationId
            || previous.assistant?.id!==pinned?.id || previous.assistant?.version!==pinned?.version) return false;
        remaining.push(previous);
      }
    }
    return true;
  }
  async authorizePlan(identity:Identity,plan:Skill[],assistant?:Assistant) {
    if (assistant && plan.length>assistant.maxSteps) throw new CatalogError(403,'Assistant execution limit exceeded.');
    const policy=await this.policy(identity);
    if (plan.some(skill=>!skill.metadata.roles.split(', ').includes(policy.role) || !policy.skill(skill,assistant)
      || (skill.toolIds ?? ['knowledge.lookup']).some(tool=>!policy.tool(tool,assistant)))) {
      throw new CatalogError(403,'The requested skill or tool is outside the effective access policy.');
    }
    if (assistant && (await this.assistant(identity,assistant.id))?.version!==assistant.version) throw new CatalogError(403,'The pinned assistant is no longer active.');
  }
}
