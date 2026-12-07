import { randomUUID } from 'node:crypto';
import { stringify } from 'yaml';
import { metadataList, parseSkillDocument } from './skill-document.ts';
import type { Attachment } from './attachments.ts';
import type { Database } from './db/database.ts';
import type { Identity } from './store.ts';
import type { Skill } from './skills.ts';

export const domains = ['Administrative','Teacher & Staff','Student','Operational','Marketing','Parent','Stakeholder'] as const;
export const appRoles = ['admin','marketer','viewer'] as const;
export const tools = [
  { id:'knowledge.lookup', name:'Knowledge lookup', description:'Find approved reference versions scoped to the current institution.',
    input:{ query:'string', domains:'string[]', sources:'string[]' }, output:{ references:'Source[]' },
    permissions:['admin','marketer','viewer'], access:'Read', integration:'Local knowledge', status:'Local', restrictions:'Approved references only', approval:'Approved reference and active skill',
    scope:'Current institution and authorized role', limits:'Up to four excerpts per skill step',
    audit:'Execution trace, source ID and revision', failures:'Deny access if authorization fails; return no matches when no records qualify' },
  { id:'synthetic.lookup', name:'Synthetic data lookup', description:'Return the fictional Northbridge outreach profile when requested.',
    input:{ query:'string' }, output:{ references:'Source[]' }, permissions:['admin','marketer','viewer'], access:'Read',
    integration:'Sandbox fixtures', status:'Local', restrictions:'Fixed fictional records only', approval:'Active skill',
    scope:'Local fixture available by policy to the current institution', limits:'Up to one fixture record per skill step',
    audit:'Execution trace and synthetic source ID', failures:'Deny access if authorization fails; return no matches for other territories' }
] as const;
export const integrations = ['Enrollment Atlas','Acuity SIS','HubSpot','Commission Academy','Acuity Learn','Acuity Butler','Acuity Data Systems','Acuity Courses','Circle','Stripe'].map(name => ({ name, status:'Disconnected' }));
export type Reference = { id: string; version:number; title:string; body:string; domain:string; provenance:string; status:'draft'|'approved'|'archived'; kind:string; roles?:Identity['role'][] };
export type Definition = Skill['metadata'] & { description:string; instructions:string; sourceIds:string[]; toolIds:string[]; dependencies?:string[]; approvalRequired?:boolean };
export type Version = { id:string; version:string; definition:Definition; status:'draft'|'approved'|'retired'; created:string };
export type SkillRecord = { id:string; active:string|null; origin:'repository'|'studio'; versions:Version[] };
export type Conversation = { attachments?:Attachment[]; archived?:boolean; id:string; title:string; created:string };
export type Audit = { action:string; target:string; actor:string; time:string };
type Row = { value:string };
export class CatalogError extends Error {
  status: number;
  constructor(status:number, message:string) { super(message); this.status = status; }
}
function check(condition:unknown, message:string, status=400): asserts condition {
  if (!condition) throw new CatalogError(status,message);
}
function text(value:unknown, max:number) {
  check(typeof value === 'string' && value.trim() && value.trim().length <= max, 'Complete all required fields within their length limits.');
  return value.trim();
}
const isDomain = (domain:string) => domains.some(value => value === domain);
const validVersion = (value:string) => /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value);

export class Catalog {
  db: Database;
  seed: Skill[];
  constructor(db:Database, seed:Skill[]) {
    this.db = db;
    this.seed = seed;
  }

  private decode<T>(row:unknown): T|null { return row ? JSON.parse((row as Row).value) : null; }

  private transaction<T>(work:()=>T):T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = work(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  logFixtureTest(identity:Identity,id:string,version:string) {
    this.requireAdmin(identity);
    this.log(identity,'skill.fixture-test',id+'@'+version);
  }

  private log(identity:Identity, action:string, target:string) {
    this.db.prepare('INSERT INTO studio_audit VALUES (?,?)').run(identity.tenant, JSON.stringify({
      action, target, actor:identity.user, time:new Date().toISOString()
    }));
  }

  audit(identity:Identity) {
    this.requireAdmin(identity);
    return this.db.prepare('SELECT value FROM studio_audit WHERE tenant=? ORDER BY rowid DESC LIMIT 30')
      .all(identity.tenant).map(row => this.decode<Audit>(row)!);
  }

  requireAdmin(identity:Identity) { check(identity.role === 'admin','Administrator permission is required.',403); }

  records(identity:Identity):SkillRecord[] {
    const records = this.db.prepare('SELECT value FROM studio_skills WHERE tenant=? ORDER BY id').all(identity.tenant)
      .map(row => this.decode<SkillRecord>(row)!);
    for (const skill of this.seed) {
      const existing = records.find(record => record.id === skill.name);
      if (existing) continue;
      const { metadata, description, instructions } = skill;
      records.push({ id:skill.name, origin:'repository', active:metadata.status === 'Active' ? metadata.version : null, versions:[{
        id:skill.name, version:metadata.version, status:'approved', created:'Repository baseline',
        definition:{ ...metadata,description,instructions,sourceIds:skill.sourceIds ?? [],toolIds:skill.toolIds ?? ['knowledge.lookup'],
          dependencies:skill.dependencies,approvalRequired:skill.approvalRequired }
      }] });
    }
    return records;
  }

  snapshot(identity:Identity) {
    return this.records(identity).filter(record => record.active).map(record => {
      const version = record.versions.find(item => item.version === record.active && item.status === 'approved')!;
      return this.asSkill(version);
    }).filter(skill => skill.metadata.roles.split(', ').includes(identity.role))
      .sort((a,b) => Number(a.metadata.order) - Number(b.metadata.order));
  }

  asSkill(version:Version):Skill {
    const { description, instructions, sourceIds, toolIds, dependencies, approvalRequired, ...metadata } = version.definition;
    const seed = this.seed.find(skill => skill.name === version.id && skill.metadata.version === version.version);
    return { name:version.id, description, instructions, sourceIds, toolIds, dependencies, approvalRequired,
      metadata:{ fixtureText:seed?.metadata.fixtureText,fixtureCitation:seed?.metadata.fixtureCitation,fallback:seed?.metadata.fallback,
        ...metadata, version:version.version, status:'Active' } };

  }

  export(version:Version) {
    const { description, instructions, sourceIds, toolIds, dependencies, approvalRequired, ...metadata } = version.definition;
    return '---\n' + stringify({ name:version.id, description, metadata:{
      ...metadata, version:version.version, status:version.status,
      tools:toolIds.join(', '), sources:sourceIds.join(', '), dependencies:(dependencies ?? []).join(', '),
      approvalRequired:String(approvalRequired ?? false)
    } }) + '---\n' + instructions + '\n';
  }

  validate(identity:Identity, raw:unknown):Definition {
    this.requireAdmin(identity);
    check(raw && typeof raw === 'object' && !Array.isArray(raw),'Provide a skill definition.');
    const data = raw as Record<string,unknown>;
    const domain = text(data.domain,40);
    check(isDomain(domain),'Choose an institutional domain.');
    const roles = Array.isArray(data.roles) ? data.roles : typeof data.roles === 'string' ? data.roles.split(', ') : [];
    check(roles.length && roles.every(role => appRoles.includes(role)), 'Select at least one valid role.');
    const toolIds = data.toolIds;
    check(Array.isArray(toolIds) && toolIds.every(id => tools.some(tool => tool.id === id && roles.every(role => tool.permissions.some(permission => permission === role)))),'Choose authorized registered tools.');
    const sourceIds = data.sourceIds;
    const sources = this.publishedReferences(identity).filter(source => source.status === 'approved');
    check(Array.isArray(sourceIds) && sourceIds.length <= 20 && sourceIds.every(id => typeof id === 'string' && sources.some(source => source.id === id)),
      'Choose approved references from this institution.');
    check(!sourceIds.length || toolIds.includes('knowledge.lookup'),'Reference associations require the knowledge lookup tool.');
    const version = text(data.version,32);
    check(validVersion(version),'Use a semantic version such as 1.0.0.');
    const match = typeof data.match === 'string' ? data.match.trim() : '';
    check(match.length <= 240 && (!match || /^[a-z0-9 ]+(, [a-z0-9 ]+)*$/.test(match)), 'Use lowercase routing phrases separated by comma and space.');
    const dependencies = data.dependencies ?? [];
    check(Array.isArray(dependencies) && dependencies.length <= 2 && dependencies.every(value =>
      typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*@\d+\.\d+\.\d+$/.test(value) && value.length <= 98),
      'Provide up to two exact dependency versions.');
    check(data.approvalRequired === undefined || typeof data.approvalRequired === 'boolean','Invalid approval setting.');
    return {
      dependencies:[...new Set(dependencies)], approvalRequired:data.approvalRequired === true,
      domain, version, roles:[...new Set(roles)].join(', '), toolIds:[...new Set(toolIds)], sourceIds:[...new Set(sourceIds)],
      tools:toolIds.join(', '), knowledge:sourceIds.join(', '), status:'Draft', order:'100', match,
      title:text(data.title,120), description:text(data.description,1000), owner:text(data.owner,120),
      input:text(data.input,800), output:text(data.output,800), approvals:text(data.approvals,800),
      evaluation:text(data.evaluation,800), instructions:text(data.instructions,6000)
    };
  }

  importSkill(identity:Identity, markdown:unknown, folder?:string) {
    this.requireAdmin(identity);
    let document;
    try { document = parseSkillDocument(markdown); }
    catch (failure) { throw new CatalogError(400,failure instanceof Error ? failure.message : 'Invalid SKILL.md.'); }
    const { name,description,instructions,metadata } = document;
    check(!folder || folder===name,'The skill directory must match the SKILL.md name.');
    check(metadata.approvalRequired === undefined || ['true','false'].includes(metadata.approvalRequired),'Provide a valid approval flag.');
    const definition = {
      description,instructions,title:metadata.title,domain:metadata.domain,owner:metadata.owner,version:metadata.version,
      roles:metadataList(metadata.roles),toolIds:metadataList(metadata.tools),sourceIds:metadataList(metadata.sources),
      dependencies:metadataList(metadata.dependencies),approvalRequired:metadata.approvalRequired === 'true',
      input:metadata.input,output:metadata.output,approvals:metadata.approvals,evaluation:metadata.evaluation,match:metadata.match
    };
    return this.changeSkill(identity,name,metadata.version,'import',definition);
  }

  changeSkill(identity:Identity, id:string, version:string, action:string, raw?:unknown):SkillRecord {
    this.requireAdmin(identity);
    check(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && id.length <= 64 && typeof version === 'string' && validVersion(version) && version.length <= 32,
      'Use a lowercase skill identifier and a valid version.');
    return this.transaction(() => {
      this.requireAdmin(identity);
      const record = this.records(identity).find(item => item.id === id)
        ?? { id, origin:'studio' as const, active:null, versions:[] };
      const existing = record.versions.find(item => item.version === version);
      if (action === 'save' || action === 'import') {
        check(action !== 'import' || !existing,'This skill version already exists. Change the version before importing.',409);
        check(!existing || existing.status === 'draft','Approved versions are immutable. Create a revision.',409);
        const definition = this.validate(identity,raw);
        check(definition.version === version,'The version must match the draft URL.');
        const draft:Version = { id, version, definition, status:'draft', created:existing?.created ?? new Date().toISOString() };
        record.versions = [draft, ...record.versions.filter(item => item.version !== version)];
      } else {
        check(existing,'Skill version not found.',404);
        if (action === 'approve') {
          check(existing.status === 'draft','Only a draft can be approved.',409);
          this.validate(identity,existing.definition);
          const records = this.records(identity);
          check((existing.definition.dependencies ?? []).every(key => records.some(record => record.id !== id &&
            record.versions.some(version => version.status === 'approved' && record.id+'@'+version.version === key))),
            'Dependencies must reference other approved skill versions.',409);
          existing.status = 'approved';
        } else if (action === 'activate') {
          check(existing.status === 'approved','Approve this version before activating it.',409);
          record.active = version;
        } else if (action === 'retire') {
          check(existing.status === 'approved','Only approved versions may be retired.',409);
          if (record.active === version) record.active = null;
          existing.status = 'retired';
        } else if (action === 'deactivate') {
          check(record.active === version,'This version is not active.',409);
          record.active = null;
        } else throw new CatalogError(400,'Unsupported skill action.');
      }
      this.db.prepare('INSERT INTO studio_skills VALUES (?,?,?) ON CONFLICT(tenant,id) DO UPDATE SET value=excluded.value')
        .run(identity.tenant,id,JSON.stringify(record));
      this.log(identity,'skill.'+action,id+'@'+version);
      return record;
    });
  }

  references(identity:Identity):Reference[] {
    const baseline = this.db.prepare('SELECT id,title,kind,body FROM knowledge WHERE tenant=? ORDER BY title').all(identity.tenant)
      .map(row => ({ id:String(row.id), title:String(row.title), kind:String(row.kind), body:String(row.body),
        version:1, domain:'Marketing', provenance:'Repository synthetic seed', status:'approved' as const }));
    const revisions = this.db.prepare('SELECT value FROM studio_references WHERE tenant=? ORDER BY id,version DESC').all(identity.tenant)
      .map(row => this.decode<Reference>(row)!);
    return [...revisions,...baseline];
  }

  private publishedReferences(identity:Identity) {
    return [...new Map(this.references(identity).filter(source => source.status !== 'draft').reverse()
      .map(source => [source.id,source])).values()];
  }

  approved(identity:Identity) {
    return this.publishedReferences(identity).filter(source => source.status === 'approved'
      && (!source.roles || source.roles.includes(identity.role)));
  }

  archiveReference(identity:Identity,id:string) {
    this.requireAdmin(identity);
    return this.transaction(() => {
      this.requireAdmin(identity);
      const current = this.publishedReferences(identity).find(source => source.id === id);
      check(current,'Approved reference not found.',404);
      check(current.status === 'approved','This reference is already archived.',409);
      const version = Math.max(...this.references(identity).filter(source => source.id === id).map(source => source.version))+1;
      const marker:Reference = { ...current,version,status:'archived' };
      this.db.prepare('INSERT INTO studio_references VALUES (?,?,?,?)').run(identity.tenant,id,version,JSON.stringify(marker));
      this.log(identity,'reference.archive',id+'@'+version);
      return marker;
    });
  }

  saveReference(identity:Identity, id:string|null, raw:Record<string,unknown>) {
    this.requireAdmin(identity);
    return this.transaction(() => {
      this.requireAdmin(identity);
      const domain = text(raw?.domain,40);
      check(isDomain(domain),'Choose an institutional domain.');
      const existing = id ? this.references(identity).filter(source => source.id === id) : [];
      check(!id || existing.length,'Reference not found.',404);
      const roles = raw.roles ?? [...appRoles];
      check(Array.isArray(roles) && roles.length > 0 && roles.every(role => appRoles.includes(role)),'Choose one or more access roles.');
      const body = text(raw?.body,12000);
      check(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(body),'Reference body must contain plain text.');
      const reference:Reference = {
        roles:[...new Set(roles)],
        id:id ?? randomUUID(), version:Math.max(0,...existing.map(source => source.version))+1, domain,
        title:text(raw?.title,140), provenance:text(raw?.provenance,500), body,
        status:'draft', kind:'Local reference'
      };
      this.db.prepare('INSERT INTO studio_references VALUES (?,?,?,?)')
        .run(identity.tenant,reference.id,reference.version,JSON.stringify(reference));
      this.log(identity,'reference.save',reference.id+'@'+reference.version);
      return reference;
    });
  }

  approveReference(identity:Identity,id:string,version:number) {
    this.requireAdmin(identity);
    return this.transaction(() => {
      this.requireAdmin(identity);
      const reference = this.references(identity).find(source => source.id === id && source.version === version);
      check(reference,'Reference version not found.',404);
      check(reference.status === 'draft','This reference is already approved.',409);
      reference.status = 'approved';
      this.db.prepare('UPDATE studio_references SET value=? WHERE tenant=? AND id=? AND version=?')
        .run(JSON.stringify(reference),identity.tenant,id,version);
      this.log(identity,'reference.approve',id+'@'+version);
      return reference;
    });
  }

  conversations(identity:Identity) {
    return this.db.prepare('SELECT value FROM conversations WHERE tenant=? AND actor=? ORDER BY rowid DESC')
      .all(identity.tenant,identity.user).map(row => this.decode<Conversation>(row)!);
  }

  conversation(identity:Identity,id:string) {
    return this.decode<Conversation>(this.db.prepare('SELECT value FROM conversations WHERE tenant=? AND actor=? AND id=?')
      .get(identity.tenant,identity.user,id));
  }

  archiveConversation(identity:Identity,id:string,archived:unknown) {
    return this.transaction(()=>{
      check(typeof archived === 'boolean','Provide an archive state.');
      const current=this.conversation(identity,id);
      check(current,'Conversation not found.',404);
      current.archived=archived;
      this.db.prepare('UPDATE conversations SET value=? WHERE tenant=? AND actor=? AND id=?')
        .run(JSON.stringify(current),identity.tenant,identity.user,id);
      return current;
    });
  }
  saveConversation(identity:Identity,id:string|null,title:unknown) {
    return this.transaction(()=>{
      const value = text(title,120);
      if (id) {
        const current = this.conversation(identity,id);
        check(current,'Conversation not found.',404);
        current.title = value;
        this.db.prepare('UPDATE conversations SET value=? WHERE tenant=? AND actor=? AND id=?')
          .run(JSON.stringify(current),identity.tenant,identity.user,id);
        return current;
      }
      const conversation:Conversation = { id:randomUUID(),title:value,created:new Date().toISOString() };
      this.db.prepare('INSERT INTO conversations VALUES (?,?,?,?)').run(identity.tenant,identity.user,conversation.id,JSON.stringify(conversation));
      return conversation;
    });
  }

}
