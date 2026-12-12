import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { Assistant, Member, Organization } from '../server/governance.ts';
import { api, message, post } from './client.ts';
import { CollectionNavigation, useCollectionPage } from './collection-page.tsx';
import { InstitutionLifecycle } from './lifecycle.tsx';

type Profile = { id:string; active:number|null; versions:Assistant[] };
type Data = { organization:Organization; organizations:Organization[]; members:Member[]; profiles:Profile[];
  domains:{name:string;functions:number;managers:number;skills:string[];references:string[];tools:string[];recentRuns:number;framework:import('../server/institutional-framework.ts').FrameworkDomain}[]; permissions:Record<string,string[]>;
  audit:{actor:string;action:string;target:string;time:string}[] };
const list = (value:string) => [...new Set(value.split(',').map(item=>item.trim()).filter(Boolean))];
const policy = (value:string) => value.trim()==='*' ? null : list(value);
function field(data:FormData,name:string) { return String(data.get(name) ?? ''); }
function Input({label,name,value,type='text',required=true}: {label:string;name:string;value?:string|number;type?:string;required?:boolean}) {
  return <label>{label}<input name={name} defaultValue={value} type={type} min={type==='number'?0:undefined} step={type==='number'?'any':undefined} required={required}/></label>;
}
function Panel({title,children,action}: {title:string;children:ReactNode;action?:ReactNode}) {
  return <section className="panel"><div className="panel-head"><h2>{title}</h2>{action}</div>{children}</section>;
}
export function GovernanceConsole({page,refresh}: {page:'institutions'|'members'|'assistants'|'domains';refresh:()=>Promise<void>}) {
  const [slot,setSlot]=useState('');
  const [tenant,setTenant]=useState('');
  const [data,setData]=useState<Data|null>(null);
  const [edit,setEdit]=useState<string|null>(null);
  const [memberSearch,setMemberSearch]=useState('');
  const [candidate,setCandidate]=useState<Assistant|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const tenantFilter=tenant?'?tenant='+encodeURIComponent(tenant):'';
  const memberPage=useCollectionPage<Member>('/api/governance/members?'+new URLSearchParams({...(tenant?{tenant}:{}),search:memberSearch}),
    page==='members'&&Boolean(data),150);
  const auditPage=useCollectionPage<Data['audit'][number]>('/api/governance/audit'+tenantFilter,page!=='domains'&&Boolean(data));
  const shownMembers=memberPage.items ?? (!tenant&&!memberSearch&&memberPage.firstPage ? data?.members : []) ?? [];
  const shownAudit=auditPage.items ?? (!tenant&&auditPage.firstPage ? data?.audit : []) ?? [];
  async function load(target=tenant) { setData(await api<Data>('/api/governance'+(target ? '?tenant='+encodeURIComponent(target) : ''))); }
  useEffect(()=>{void load().catch(failure=>setError(message(failure)));},[]);
  async function action(work:()=>Promise<unknown>,label:string) {
    setBusy(true);setError('');setNotice('');
    try { await work(); await load(); memberPage.first(); auditPage.first(); await refresh(); setNotice(label); }
    catch(failure) { setError(message(failure)); }
    finally { setBusy(false); }
  }
  function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values=new FormData(event.currentTarget);
    const value=(name:string)=>field(values,name);
    const number=(name:string)=>Number(value(name));
    const key=edit || value('key');
    let payload:unknown;
    if(page==='institutions') payload={name:value('name'),description:value('description'),active:values.has('active'),governance:value('governance'),
      domains:values.getAll('domains'),skills:policy(value('skills')),tools:policy(value('tools')),references:policy(value('references')),
      dailyRuns:number('dailyRuns'),dailySpend:number('dailySpend')};
    if(page==='members') payload={name:value('name'),role:value('role'),status:value('status'),domains:values.getAll('domains'),
      skills:policy(value('skills')),tools:policy(value('tools')),references:policy(value('references')),dailyRuns:number('dailyRuns')};
    if(page==='assistants') payload={baseVersion:data?.profiles.find(profile=>profile.id===edit)?.versions.at(-1)?.version ?? 0,
      name:value('name'),description:value('description'),domain:value('domain'),instructions:value('instructions'),
      roles:values.getAll('roles'),users:list(value('users')),skills:list(value('skills')),tools:list(value('tools')),references:list(value('references')),
      maxSteps:number('maxSteps'),model:value('model'),approval:values.has('approval'),useHistory:values.has('history'),
      dailyRuns:number('dailyRuns'),dailySpend:number('dailySpend')};
    void action(async()=>{ await post('/api/governance/'+page+'/'+encodeURIComponent(key)+(page==='members'&&tenant?'?tenant='+encodeURIComponent(tenant):''),payload);setEdit(null); },'Saved.');
  }
  if(!data) return <p className={error?'error':'muted'} role={error?'alert':'status'}>{error || 'Loading institutional records…'}</p>;
  const org=edit ? data.organizations.find(item=>item.id===edit) : undefined;
  const member=edit ? shownMembers.find(item=>item.user===edit) : undefined;
  const profile=edit ? data.profiles.find(item=>item.id===edit) : undefined;
  const version=candidate ?? profile?.versions.at(-1);
  const choices=data.domains.map(item=>item.name);
  const values=(items:string[]|null|undefined)=>items?.join(', ') ?? '*';
  return <div className="stack">
    {error && <p role="alert" className="error">{error}</p>}{notice && <p role="status" className="notice">{notice}</p>}
    {page==='domains' ? <Panel title="Institutional framework"><div className="section-pad"><p>{data.organization.governance}</p></div><div className="scroll">
      <table><thead><tr><th>Domain</th><th>Functions</th><th>Proposed managers</th><th>Assigned users</th><th>Assistants</th><th>Status</th></tr></thead><tbody>
      {data.domains.map(domain=><tr key={domain.name}><td><button type="button" className="task-link" onClick={()=>{setSlot('');setEdit(domain.name);}}>{domain.name}</button></td><td>{domain.functions}</td><td>{domain.managers}</td>
        <td>{data.members.filter(member=>member.domains.includes(domain.name)&&member.status==='active').length}</td>
        <td>{data.profiles.filter(profile=>profile.versions.at(-1)?.domain===domain.name).length}</td>
        <td>{data.organization.domains.includes(domain.name)?'Enabled':'Inactive'}</td></tr>)}</tbody></table></div>
      <div className="section-pad"><a className="secondary" href="#institutions">Configure enabled domains</a></div></Panel> : <Panel title={page==='institutions'?'Institution registry':page==='members'?'Institution memberships':'Assistant profiles'} action={<button className="primary" type="button" onClick={()=>{setEdit('');setCandidate(null);}}>New {page==='institutions'?'institution':page==='members'?'membership':'assistant'}</button>}>
      {page==='members' && data.organizations.length>1 && <div className="section-pad"><label>Institution for membership administration<select aria-label="Institution for membership administration"
        value={data.organization.id} onChange={event=>{const target=event.target.value;setTenant(target);setEdit(null);void load(target).catch(failure=>setError(message(failure)));}}>
        {data.organizations.filter(item=>item.active).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label></div>}
      {page==='members'&&<div className="section-pad"><label>Search memberships<input type="search" value={memberSearch}
        onChange={event=>{setMemberSearch(event.target.value);setEdit(null);}}/></label></div>}

      <div className={'scroll'+(page==='members'?' member-table':'')}><table><thead><tr><th>Name</th><th>Identifier</th><th>Status</th>{page==='assistants' && <th>Versions</th>}</tr></thead><tbody>
      {page==='institutions'&&data.organizations.map(row=><tr key={row.id}><td><button className="task-link" onClick={()=>setEdit(row.id)}>{row.name}</button></td><td>{row.id.replace(/^demo-/, '')}</td><td>{row.active?'Active':'Inactive'}</td></tr>)}
      {page==='members'&&shownMembers.map(row=><tr key={row.user}><td><button className="task-link" onClick={()=>setEdit(row.user)}>{row.name}</button><small>{permissionsLabel(data,row.role)}</small></td><td>{row.user}</td><td>{row.status}</td></tr>)}
      {page==='assistants'&&data.profiles.map(row=><tr key={row.id}><td><button className="task-link" onClick={()=>{setEdit(row.id);setCandidate(null);}}>{row.versions.at(-1)?.name}</button></td><td>{row.id}</td><td>{row.active?'Active v'+row.active:'Inactive'}</td><td>{row.versions.length}</td></tr>)}
      </tbody></table></div>{page==='members'&&<CollectionNavigation {...memberPage}/>}</Panel>}
    {page==='domains' && edit && <Panel title={edit+' configuration'}>
      {data.domains.filter(item=>item.name===edit).map(item=><div className="section-pad" key={item.name}>
        <dl className="audit"><dt>Active skills</dt><dd>{item.skills.join(', ') || 'None'}</dd><dt>Approved references</dt><dd>{item.references.join(', ') || 'None'}</dd>
          <dt>Institution-allowed tools</dt><dd>{item.tools.join(', ') || 'None'}</dd><dt>Last 30 days</dt><dd>{item.recentRuns} executions</dd>
          <dt>Manager role group</dt><dd>{item.framework.managerRole} · {item.framework.positions} proposed positions</dd></dl>
        <details><summary>Departmental functions ({item.functions})</summary><div className="scroll"><table><thead><tr>
          <th>Department</th><th>Capability</th><th>Illustrative responsibility</th></tr></thead><tbody>
          {item.framework.functions.map(row=><tr key={row.department}><td>{row.department}</td><td>{row.capability}</td><td>{row.example}</td></tr>)}
        </tbody></table></div></details>
        <label>Framework assignment<select aria-label="Framework assignment" value={slot} onChange={event=>setSlot(event.target.value)}>
          <option value="">Choose a function or position</option>
          {item.framework.functions.map((row,index)=><option key={row.department} value={item.name+':function:'+(index+1)}>{row.department}</option>)}
          {Array.from({length:item.framework.positions},(_,index)=><option key={index} value={item.name+':position:'+(index+1)}>{item.framework.managerRole} · Position {index+1}</option>)}
        </select></label>
        {slot && <form className="form" key={slot} onSubmit={event=>{
          event.preventDefault();const values=new FormData(event.currentTarget);
          void action(()=>post('/api/governance/framework/'+encodeURIComponent(slot),{
            user:field(values,'user') || null,assistant:field(values,'assistant') || null
          }),'Framework assignment saved.');
        }}>
          <label>Assigned member<select name="user" defaultValue={data.organization.frameworkAssignments?.[slot]?.user ?? ''}>
            <option value="">Unassigned</option>{data.members.filter(member=>member.domains.includes(item.name)).map(member=><option value={member.user} key={member.user}>{member.name}</option>)}
          </select></label>
          <label>Related assistant<select name="assistant" defaultValue={data.organization.frameworkAssignments?.[slot]?.assistant ?? ''}>
            <option value="">None</option>{data.profiles.filter(profile=>profile.versions.at(-1)?.domain===item.name).map(profile=><option value={profile.id} key={profile.id}>{profile.versions.at(-1)?.name}</option>)}
          </select></label>
          <button type="submit" className="secondary" disabled={busy}>Save assignment</button>
        </form>}
      </div>)}
      <form key={edit} className="form" onSubmit={event=>{
        event.preventDefault();const data=new FormData(event.currentTarget);
        void action(()=>post('/api/governance/domains/'+encodeURIComponent(edit),{
          description:field(data,'description'),governance:field(data,'governance'),active:data.has('active')
        }),'Domain configuration saved.');
      }}>
        <label>Scope description<textarea name="description" required defaultValue={data.organization.domainDetails?.[edit]?.description}/></label>
        <label>Domain governance<textarea name="governance" required defaultValue={data.organization.domainDetails?.[edit]?.governance ?? data.organization.governance}/></label>
        <label className="check"><input type="checkbox" name="active" defaultChecked={data.organization.domains.includes(edit)}/> Domain enabled</label>
        <div className="actions"><button type="submit" className="primary" disabled={busy}>Save domain</button><button type="button" className="secondary" onClick={()=>setEdit(null)}>Close editor</button></div>
      </form>
    </Panel>}
    {page!=='domains' && edit!==null && <Panel title={edit?'Edit '+edit:'Create record'}>
      <form className="form" key={edit+'@'+(candidate?.version ?? 0)} onSubmit={save}>
        <div className="form-grid">
          {!edit&&<Input label="Identifier" name="key"/>}
          <Input label="Name" name="name" value={org?.name ?? member?.name ?? version?.name}/>
          {page!=='members' && <Input label="Description" name="description" value={org?.description ?? version?.description}/>}
          {page==='institutions' && <><label>Governance policy<textarea name="governance" required defaultValue={org?.governance}/></label>
            <label className="check"><input type="checkbox" name="active" defaultChecked={org?.active ?? true}/> Active institution</label></>}
          {page==='members' && <><label>Role<select name="role" defaultValue={member?.role ?? 'viewer'}>{Object.keys(data.permissions).map(role=><option key={role}>{role}</option>)}</select></label>
            <label>Membership status<select name="status" defaultValue={member?.status ?? 'active'}><option>active</option><option>suspended</option><option>inactive</option></select></label></>}
          <Input label="Daily execution limit" name="dailyRuns" type="number" value={org?.dailyRuns ?? member?.dailyRuns ?? version?.dailyRuns ?? 100}/>
          {page!=='members'&&<Input label="Daily spend limit (USD)" name="dailySpend" type="number" value={org?.dailySpend ?? version?.dailySpend ?? 0}/>}
          <Input label="Skill identifiers" name="skills" required={false} value={page==='assistants'?version?.skills.join(', '):values(org?.skills ?? member?.skills)}/>
          <Input label="Tool identifiers" name="tools" required={false} value={page==='assistants'?version?.tools.join(', '):values(org?.tools ?? member?.tools)}/>
          <Input label="Reference identifiers" name="references" required={false} value={page==='assistants'?version?.references.join(', '):values(org?.references ?? member?.references)}/>
        </div>
        {page!=='assistants' ? <><p className="muted">Use comma-separated identifiers or * to inherit the broader scope.</p>
          <fieldset><legend>{page==='institutions'?'Enabled domains':'Assigned domains'}</legend>{choices.map(domain=><label key={domain} className="check">
            <input type="checkbox" name="domains" value={domain} defaultChecked={(org?.domains ?? member?.domains ?? choices).includes(domain)}/>{domain}</label>)}</fieldset></> :
          <><div className="form-grid"><label>Domain<select name="domain" defaultValue={version?.domain ?? 'Marketing'}>{choices.map(domain=><option key={domain}>{domain}</option>)}</select></label>
            <Input label="Eligible user identifiers" name="users" required={false} value={version?.users.join(', ')}/>
            <Input label="Maximum workflow steps" name="maxSteps" type="number" value={version?.maxSteps ?? 3}/>
            <Input label="Model preference" name="model" value={version?.model ?? 'fixture'}/></div>
            <label>Assistant instructions<textarea name="instructions" required defaultValue={version?.instructions}/></label>
            <fieldset><legend>Eligible roles</legend>{Object.keys(data.permissions).map(role=><label className="check" key={role}>
              <input type="checkbox" name="roles" value={role} defaultChecked={(version?.roles as string[]|undefined ?? ['admin']).includes(role)}/>{role}</label>)}</fieldset>
            <label className="check"><input type="checkbox" name="approval" defaultChecked={version?.approval}/> Require administrator approval</label>
            <label className="check"><input type="checkbox" name="history" defaultChecked={version?.useHistory ?? true}/> Use bounded conversation history</label>
          </>}
        <div className="actions"><button className="primary" disabled={busy} type="submit">{page==='assistants'?'Save new version':'Save changes'}</button><button type="button" className="secondary" onClick={()=>setEdit(null)}>Close editor</button></div>
      </form>
      {profile&&<div className="section-pad stack"><h3>Version history</h3>
        <div className="scroll"><table><thead><tr><th>Version</th><th>Instructions</th><th>Skills</th><th>Actions</th></tr></thead><tbody>
          {profile.versions.slice().reverse().map(item=><tr key={item.version}><td>v{item.version}{profile.active===item.version?' · Active':''}</td><td>{item.instructions}</td><td>{item.skills.join(', ')}</td>
            <td><div className="actions"><button className="secondary" disabled={busy || (!item.skills.length && profile.active!==item.version)} type="button"
              onClick={()=>void action(()=>post('/api/governance/assistants/'+profile.id+'/activation',{version:profile.active===item.version?null:item.version}),'Activation saved.')}>
              {profile.active===item.version?'Deactivate':item.version===profile.versions.at(-1)?.version?'Activate':'Roll back'}</button>
              <button className="secondary" type="button" onClick={()=>{setCandidate(item);setEdit('');}}>Duplicate</button></div></td></tr>)}
        </tbody></table></div></div>}
    </Panel>}
    {page==='institutions' && <InstitutionLifecycle key={data.organization.id} tenant={data.organization.id}/>}
    {page!=='domains' && <Panel title="Administrative audit"><div className="scroll"><table><thead><tr><th>Action</th><th>Target</th><th>Operator</th></tr></thead><tbody>
      {shownAudit.map((item,index)=><tr key={index}><td>{item.action}</td><td>{item.target}</td><td>{item.actor}</td></tr>)}</tbody></table></div><CollectionNavigation {...auditPage}/></Panel>}
  </div>;
}
function permissionsLabel(data:Data,role:string) { return role+' · '+(data.permissions[role]?.[0] ?? ''); }
