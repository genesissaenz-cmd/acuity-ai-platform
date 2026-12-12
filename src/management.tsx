import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowRight, Download, FlaskConical, Plus, Upload } from 'lucide-react';
import type { Audit, Definition, Reference, SkillRecord } from '../server/catalog.ts';
import type { Result } from '../server/provider.ts';
import { api, download, message, post } from './client.ts';
import { CollectionNavigation, useCollectionPage } from './collection-page.tsx';
import { ConfirmDeletion } from './lifecycle.tsx';

type StudioData = { records:SkillRecord[]; references:Reference[]; audit:Audit[] };
type RegistryTool = { id:string; name:string; description:string; access:string; integration:string; status:string;
  input:Record<string,string>; output:Record<string,string>; permissions:readonly string[]; restrictions:string; approval:string; scope:string; limits:string; audit:string; failures:string };
const roles = ['admin','marketer','viewer'];
const newDraft = ():Definition => ({
  title:'',description:'',instructions:'',version:'1.0.0',domain:'Marketing',owner:'',roles:'admin, marketer',
  tools:'',knowledge:'',sourceIds:[],toolIds:['knowledge.lookup'],input:'',output:'',approvals:'Human review before external use',
  evaluation:'',status:'Draft',match:'',order:'100'
});
const nextVersion = (record:SkillRecord, version:string) => {
  const [major,minor,patch] = version.split('.');
  let next = BigInt(patch) + 1n;
  while (record.versions.some(item => item.version === [major,minor,next].join('.'))) next++;
  return [major,minor,next].join('.');
};

export function Studio({ domains, tools, initialSkill, refresh }: {
  domains:string[]; tools:RegistryTool[]; initialSkill:string; refresh:()=>Promise<void>;
}) {
  const [data,setData] = useState<StudioData|null>(null);
  const [query,setQuery] = useState('');
  const [domain,setDomain] = useState('');
  const [status,setStatus] = useState('');
  const [versionFilter,setVersionFilter] = useState('');
  const [id,setId] = useState(initialSkill);
  const [version,setVersion] = useState('');
  const [draft,setDraft] = useState<Definition|null>(null);
  const [draftId,setDraftId] = useState('');
  const [fixedDraftKey,setFixedDraftKey] = useState(false);
  const [fixtureTask,setFixtureTask] = useState('');
  const [result,setResult] = useState<(Result & { tools:string[] })|null>(null);
  const [markdown,setMarkdown] = useState('');
  const [compareVersion,setCompareVersion] = useState('');
  const [importing,setImporting] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const auditPage=useCollectionPage<StudioData['audit'][number]>('/api/governance/audit',Boolean(data));
  const displayedAudit=auditPage.items ?? (auditPage.firstPage ? data?.audit : []) ?? [];
  async function load() { setData(await api<StudioData>('/api/studio')); auditPage.first(); }
  useEffect(() => { void load().catch(failure => setError(message(failure))); }, []);
  const record = data?.records.find(item => item.id === id);
  const chosen = record?.versions.find(item => item.version === (version || record.active))
    ?? record?.versions[0];
  const comparison = record?.versions.find(item => item.version === compareVersion && item.version !== chosen?.version);
  function select(nextId:string, nextVersion = '') {
    setId(nextId); setVersion(nextVersion); setDraft(null); setResult(null); setMarkdown(''); setCompareVersion(''); setError(''); setNotice('');
  }
  async function perform(work:()=>Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await work(); }
    catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  }
  function startDraft(definition:Definition, key:string, fixed:boolean) {
    setDraft(definition); setDraftId(key); setFixedDraftKey(fixed); setError(''); setNotice(''); setResult(null);
  }
  async function save(event:FormEvent) {
    event.preventDefault();
    if (!draft) return;
    await perform(async () => {
      await post('/api/studio/'+encodeURIComponent(draftId)+'/'+encodeURIComponent(draft.version)+'/save',{...draft,dependencies:draft.dependencies?.map(item => item.trim()).filter(Boolean)});
      select(draftId,draft.version);
      await load(); await refresh();
      setNotice('Draft saved.');
    });
  }
  async function lifecycle(action:string) {
    if (!chosen) return;
    await perform(async () => {
      await post('/api/studio/'+id+'/'+chosen.version+'/'+action);
      setMarkdown('');
      await load(); await refresh();
      setNotice(action === 'approve' ? 'Version approved.' : action === 'activate' ? 'Active version updated.' : action === 'retire' ? 'Version retired.' : 'Version deactivated.');
    });
  }
  async function importFile(event:ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setImporting(true);
    await perform(async () => {
      const zip=/\.zip$/i.test(file.name);
      if ((!zip && !/^skill(?: \(\d+\))?\.md$/i.test(file.name)) || file.size > 48000) throw new Error('Choose a UTF-8 SKILL.md or skill ZIP up to 48 KB.');
      const buffer=await file.arrayBuffer();
      const payload=zip ? { archive:btoa(String.fromCharCode(...new Uint8Array(buffer))) }
        : { markdown:new TextDecoder('utf-8',{fatal:true}).decode(buffer) };
      const imported = await post<SkillRecord>('/api/studio/import',payload);
      select(imported.id,imported.versions[0]?.version);
      await load(); await refresh();
      setNotice('SKILL.md imported as a draft.');
    });
    setImporting(false);
  }
  const skillStatus = (record:SkillRecord,revision:SkillRecord['versions'][number]) => {
    if (record.active === revision.version) return 'active';
    if (revision.status === 'approved' && !record.active) return 'inactive';
    return revision.status;
  };
  const matching = data?.records.flatMap(item => item.versions.filter(revision =>
    (!query || (item.id+' '+revision.definition.title+' '+revision.definition.description).toLowerCase().includes(query.toLowerCase()))
    && (!domain || revision.definition.domain === domain) && (!versionFilter || revision.version.includes(versionFilter))
    && (!status || skillStatus(item,revision) === status)).map(revision => ({ item,revision }))) ?? [];
  const latestApproved = [...new Map((data?.references ?? []).filter(source => source.status !== 'draft').reverse()
    .map(source => [source.id,source])).values()].filter(source => source.status === 'approved');
  return <div className="stack">
    <section className="panel">
      <div className="panel-head"><h2>Skill registry</h2><div className="actions">
        <input ref={importInput} type="file" accept=".md,.zip,text/markdown,application/zip" hidden aria-label="Choose SKILL.md" onChange={event => void importFile(event)}/>
        <button type="button" className="secondary" disabled={busy || importing} onClick={() => importInput.current?.click()}><Upload size={16}/> Import SKILL.md</button>
        <button type="button" className="primary" onClick={() => startDraft(newDraft(),'',false)}><Plus size={16}/> New draft</button>
      </div></div>
      <div className="filter-bar">
        <label>Search skills<input value={query} onChange={e => setQuery(e.target.value)} placeholder="Name or description"/></label>
        <label>Filter by domain<select aria-label="Filter by domain" value={domain} onChange={e => setDomain(e.target.value)}><option value="">All domains</option>{domains.map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Status<select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="draft">Draft</option><option value="approved">Approved</option><option value="inactive">Inactive</option><option value="retired">Retired</option></select></label>
        <label>Version filter<input value={versionFilter} onChange={e => setVersionFilter(e.target.value)} placeholder="1.0.0"/></label>
      </div>
      <div className="scroll"><table><thead><tr><th>Skill</th><th>Domain</th><th>Version</th><th>Status</th></tr></thead><tbody>
        {matching.map(({item,revision}) => <tr key={item.id+'@'+revision.version}>
          <td><button className="task-link" type="button" onClick={() => select(item.id,revision.version)}>{revision.definition.title}</button><small>{item.id}</small></td>
          <td>{revision.definition.domain}</td><td>{revision.version}</td><td><span className="mode">{skillStatus(item,revision).replace(/^./,letter => letter.toUpperCase())}</span></td>
        </tr>)}
      </tbody></table></div>
      {!matching.length && <p className="section-pad muted">{data ? 'No versions match these filters.' : 'Loading the skill registry…'}</p>}
    </section>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {draft ? <section className="panel">
      <div className="panel-head"><h2>{fixedDraftKey ? 'Edit skill draft' : 'Create skill draft'}</h2><button className="secondary" type="button" onClick={() => setDraft(null)}>Close editor</button></div>
      <form className="form" onSubmit={save}>
        <div className="form-grid">
          <label>Skill identifier<input required value={draftId} readOnly={fixedDraftKey || Boolean(record?.id === draftId && chosen)} onChange={e => setDraftId(e.target.value)} placeholder="community-brief"/></label>
          <label>Version<input required value={draft.version} readOnly={fixedDraftKey} onChange={e => setDraft({...draft,version:e.target.value})}/></label>
          <label>Skill title<input required value={draft.title} onChange={e => setDraft({...draft,title:e.target.value})}/></label>
          <label>Skill domain<select aria-label="Skill domain" value={draft.domain} onChange={e => setDraft({...draft,domain:e.target.value})}>{domains.map(item => <option key={item}>{item}</option>)}</select></label>
          {(['owner','description','input','output','approvals','evaluation','match'] as const).map((key,index) =>
            <label key={key}>{['Owner','Description','Expected input','Expected output','Approval requirements','Evaluation criteria','Routing phrases'][index]}
              <input required={key !== 'match'} value={draft[key]} onChange={e => setDraft({...draft,[key]:e.target.value})} placeholder={key==='match'?'community brief, outreach summary':undefined}/></label>
          )}
        </div>
        <div className="form-grid">
          <label>Dependency versions<input placeholder="skill-name@1.0.0" value={(draft.dependencies ?? []).join(',')}
            onChange={e => setDraft({...draft,dependencies:e.target.value.split(',')})}/></label>
          <label className="check"><input type="checkbox" checked={draft.approvalRequired ?? false}
            onChange={e => setDraft({...draft,approvalRequired:e.target.checked})}/> Require administrator approval before execution</label>
        </div>
        <label>Instructions<textarea required rows={5} value={draft.instructions} onChange={e => setDraft({...draft,instructions:e.target.value})}/></label>
        <div className="form-grid">
          <fieldset><legend>Authorized roles</legend>{roles.map(role => <label className="check" key={role}><input type="checkbox" checked={draft.roles.split(', ').includes(role)}
            onChange={e => setDraft({...draft,roles:toggle(draft.roles.split(', ').filter(Boolean),role,e.target.checked).join(', ')})}/>{role}</label>)}</fieldset>
          <fieldset><legend>Registered tools</legend>{tools.map(tool => <label className="check" key={tool.id}><input type="checkbox" checked={draft.toolIds.includes(tool.id)}
            onChange={e => setDraft({...draft,toolIds:toggle(draft.toolIds,tool.id,e.target.checked)})}/>{tool.name}</label>)}</fieldset>
          <fieldset><legend>Approved references</legend>{latestApproved.map(source => <label className="check" key={source.id}><input type="checkbox" checked={draft.sourceIds.includes(source.id)}
            onChange={e => setDraft({...draft,sourceIds:toggle(draft.sourceIds,source.id,e.target.checked)})}/>{source.title}</label>)}</fieldset>
        </div>
        <div className="actions"><button type="submit" disabled={busy} className="primary">Save draft</button>
          <button type="button" disabled={busy} className="secondary" onClick={() => void perform(async () => { await post('/api/studio/validate',{...draft,dependencies:draft.dependencies?.map(item => item.trim()).filter(Boolean)}); setNotice('Skill definition validated.'); })}>Validate</button></div>
      </form>
    </section> : chosen && record && <section className="panel">
      <div className="panel-head"><h2>{chosen.definition.title}</h2><span className="mode">v{chosen.version} · {skillStatus(record,chosen).replace(/^./,letter => letter.toUpperCase())}</span></div>
      <div className="section-pad stack">
        <p>{chosen.definition.description}</p>
        <dl className="audit"><dt>Skill</dt><dd>{record.id}</dd><dt>Tools</dt><dd>{chosen.definition.toolIds.join(', ') || 'None'}</dd>
        <dt>Domain</dt><dd>{chosen.definition.domain}</dd><dt>Roles</dt><dd>{chosen.definition.roles}</dd>
        <dt>Expected input</dt><dd>{chosen.definition.input}</dd><dt>Expected output</dt><dd>{chosen.definition.output}</dd>
        <dt>References</dt><dd>{latestApproved.filter(source => chosen.definition.sourceIds.includes(source.id)).map(source => source.title).join(', ') || 'No pinned associations'}</dd><dt>Approvals</dt><dd>{chosen.definition.approvals}</dd></dl>
        <div className="actions">
          {chosen.status === 'draft' && <><button type="button" className="secondary" onClick={() => startDraft(chosen.definition,id,true)}>Edit draft</button>
            <button type="button" className="primary" disabled={busy} onClick={() => void lifecycle('approve')}>Approve version</button></>}
          {chosen.status === 'approved' && <><button type="button" disabled={busy} className="primary" onClick={() => void lifecycle(record.active === chosen.version ? 'deactivate' : 'activate')}>{record.active === chosen.version ? 'Deactivate' : record.active ? (record.versions.findIndex(item => item.version === record.active) < record.versions.indexOf(chosen) ? 'Roll back to this version' : 'Set active version') : 'Activate'}</button>
            <button type="button" className="secondary" onClick={() => {
              if (window.confirm('Retire this version? It will stay in history but cannot be activated again.')) void lifecycle('retire');
            }}>Retire version</button></>}
          {chosen.status !== 'draft' && <button type="button" className="secondary"
            onClick={() => startDraft({...chosen.definition,version:nextVersion(record,chosen.version)},id,false)}>Create revision</button>}
          <button className="secondary" type="button" onClick={() => void perform(async () => setMarkdown((await api<{markdown:string}>('/api/studio/'+id+'/'+chosen.version+'/export')).markdown))}>Inspect SKILL.md</button>
        </div>
        {record.versions.length > 1 && <label>Compare with another version
          <select aria-label="Compare skill version" value={compareVersion} onChange={event => setCompareVersion(event.target.value)}>
            <option value="">Select a version</option>{record.versions.filter(item => item.version !== chosen.version)
              .map(item => <option key={item.version}>{item.version}</option>)}</select></label>}
        {comparison && <div className="scroll"><table aria-label="Skill version comparison">
          <thead><tr><th>Field</th><th>{chosen.version}</th><th>{comparison.version}</th></tr></thead>
          <tbody>{(['title','description','domain','owner','roles','input','output','approvals','evaluation','toolIds','sourceIds','dependencies','instructions'] as const)
            .map(field => <tr key={field}><th scope="row">{field}</th><td>{field === 'instructions'
              ? <pre className="code-view">{chosen.definition.instructions}</pre> : String(chosen.definition[field] ?? '—')}</td>
              <td>{field === 'instructions' ? <pre className="code-view">{comparison.definition.instructions}</pre>
                : String(comparison.definition[field] ?? '—')}</td></tr>)}</tbody>
        </table></div>}
        {markdown && <div><pre className="code-view">{markdown}</pre><button className="secondary" type="button" onClick={() => download('SKILL.md',markdown)}><Download size={15}/> Export SKILL.md</button> <a className="secondary" href={'/api/studio/'+id+'/'+chosen.version+'/export.zip'}><Download size={15}/> Export ZIP</a></div>}
        {chosen.status !== 'retired' && <form className="fixture-test" onSubmit={event => { event.preventDefault(); void perform(async () => {
          setResult(await post('/api/studio/'+id+'/'+chosen.version+'/test',{ task:fixtureTask })); }); }}>
          <label>Sample task<input required maxLength={2400} value={fixtureTask} onChange={e => setFixtureTask(e.target.value)} placeholder="Try one representative task"/></label>
          <button type="submit" disabled={busy} className="secondary"><FlaskConical size={16}/> Test version</button>
        </form>}
        {result?.section && <div className="result" role="status"><h3>Test result</h3><p>{result.section.body}</p><small>Tools: {result.tools.join(', ') || 'None'}. This test exercises the configured workflow.</small></div>}
      </div>
    </section>}
    {data && (displayedAudit.length>0 || !auditPage.firstPage) && <details className="panel library-item"><summary><strong>Recent governance activity</strong></summary><div className="scroll">
      <table><thead><tr><th>Action</th><th>Target</th><th>Actor</th></tr></thead><tbody>{displayedAudit.map((entry,index) =>
        <tr key={index}><td>{entry.action}</td><td>{entry.target}</td><td>{entry.actor}</td></tr>)}</tbody></table></div><CollectionNavigation {...auditPage}/></details>}
  </div>;
}

function toggle(items:string[], item:string, add:boolean) { return add ? [...items,item] : items.filter(value => value !== item); }
const blankReference = { title:'', provenance:'', domain:'Marketing', body:'', roles:[...roles] };
export function Knowledge({ domains, initial, admin, refresh }: {
  domains:string[]; initial:Reference[]; admin:boolean; refresh:()=>Promise<void>;
}) {
  const [query,setQuery] = useState('');
  const [domain,setDomain] = useState('');
  const [editing,setEditing] = useState(false);
  const [sourceId,setSourceId] = useState<string|null>(null);
  const [selectedReference,setSelectedReference] = useState('');
  const [form,setForm] = useState(blankReference);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const filters=new URLSearchParams({search:query,view:admin?'history':'approved'});
  if (domain) filters.set('domain',domain);
  const page=useCollectionPage<Reference & {currentPublished?:boolean}>('/api/references?'+filters,true,150);
  const matched:(Reference & {currentPublished?:boolean})[]=page.items ?? (!admin && page.firstPage && !query && !domain ? initial : []);
  const selected=matched.find(row=>row.id+'@'+row.version===selectedReference)
    ?? matched.find(row=>row.status==='approved'&&row.currentPublished)
    ?? matched.find(row=>row.status!=='archived')
    ?? matched[0]
    ?? null;

  async function perform(work:()=>Promise<void>) {
    setError(''); setNotice(''); setBusy(true);
    try { await work(); page.first(); await refresh(); }
    catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  }
  function edit(reference?:Reference) {
    setSourceId(reference?.id ?? null);
    setForm(reference ? { title:reference.title,provenance:reference.provenance,domain:reference.domain,body:reference.body,roles:reference.roles ?? [...roles] } : blankReference);
    setEditing(true);
  }
  return <div className="stack">
    {error && <p role="alert" className="error">{error}</p>}
    {notice && <p role="status" className="notice">{notice}</p>}
    <section className="panel optical-window reference-directory" aria-labelledby="reference-directory-title">
      <h2 id="reference-directory-title" className="visually-hidden">Reference materials</h2>
      <div className="filter-bar knowledge-filters">
        <label>Search references<input type="search" value={query} onChange={e => setQuery(e.target.value)}/></label>
        <label>Filter by domain<select aria-label="Filter by domain" value={domain} onChange={e => setDomain(e.target.value)}><option value="">All domains</option>{domains.map(item => <option key={item}>{item}</option>)}</select></label>
        {admin && <button type="button" className="primary" onClick={() => edit()}><Plus size={16} aria-hidden="true"/> Add reference</button>}
      </div>
      {matched.length ? <div className="knowledge-browser">
        <nav className="knowledge-results" aria-label="Reference materials">
          <p className="knowledge-results-count">{matched.length} {matched.length===1?'reference':'references'}</p>
          {matched.map(row => <button key={row.id+'@'+row.version} type="button" className="knowledge-result"
            aria-current={selected?.id===row.id&&selected.version===row.version?'true':undefined}
            onClick={()=>setSelectedReference(row.id+'@'+row.version)}>
            <strong>{row.title}</strong><span>{row.domain} · v{row.version}</span><small>{row.status}</small>
          </button>)}
          <CollectionNavigation {...page}/>
        </nav>
        {selected&&<article className="knowledge-inspector" aria-label={`${selected.title} details`}>
          <header><span>{selected.domain}</span></header>
          <h2>{selected.title}</h2><p className="knowledge-provenance">{selected.provenance}</p>
          <dl><div><dt>Version</dt><dd>{selected.version}</dd></div><div><dt>Access roles</dt><dd>{(selected.roles ?? roles).join(', ')}</dd></div></dl>
          {selected.status!=='archived'&&<div className="knowledge-body">{selected.body}</div>}
          {admin&&<div className="actions">
            {selected.status==='draft'&&<button className="primary" type="button" disabled={busy} onClick={()=>void perform(async()=>{
              await post('/api/references/'+selected.id+'/'+selected.version+'/approve');setNotice('Reference version approved.');
            })}>Approve reference</button>}
            <button type="button" className="secondary" onClick={()=>edit(selected)}>{selected.status==='archived'?'Restore as draft':'Create reference revision'}</button>
            {selected.status==='approved'&&selected.currentPublished&&<button type="button" className="secondary" disabled={busy} onClick={()=>void perform(async()=>{
              await post('/api/references/'+selected.id+'/archive');setNotice('Reference archived.');
            })}>Archive reference</button>}
            {selected.status==='archived'&&selected.currentPublished&&/^[0-9a-f-]{36}$/i.test(selected.id)&&
              <ConfirmDeletion label="Delete reference" id={selected.id} path={'/references/'+selected.id+'/delete'} disabled={busy}
                onDone={()=>perform(async()=>{setNotice('Reference permanently deleted.');})}/>}
          </div>}
        </article>}
      </div> : <p className="section-pad muted">{page.pending?'Loading references…':'No references match your search.'}</p>}
    </section>
    {editing && <section className="panel"><div className="panel-head"><h2>{sourceId ? 'New reference revision' : 'New reference'}</h2>
      <button type="button" className="secondary" onClick={() => setEditing(false)}>Close editor</button></div>
      <form className="form" onSubmit={event => { event.preventDefault(); void perform(async () => {
        await post(sourceId ? '/api/references/'+sourceId+'/revise' : '/api/references',form);
        setEditing(false); setNotice('Reference draft saved. Approve it to make it available to skills.');
      }); }}>
        <div className="form-grid">
          <label>Source title<input required value={form.title} onChange={e => setForm({...form,title:e.target.value})}/></label>
          <label>Provenance<input required value={form.provenance} onChange={e => setForm({...form,provenance:e.target.value})}/></label>
          <label>Reference domain<select aria-label="Reference domain" value={form.domain} onChange={e => setForm({...form,domain:e.target.value})}>{domains.map(item => <option key={item}>{item}</option>)}</select></label>
          <label>Import plain text<input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={async event => {
            const file = event.target.files?.[0];
            if (!file) return;
            try {
              if (!/\.(txt|md)$/i.test(file.name) || file.size > 48000) throw new Error('Choose a .txt or .md file up to 48 KB.');
              const content = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
              if (content.includes('\0') || content.length > 12000) throw new Error('Use plain text up to 12,000 characters.');
              setForm(current => ({ ...current, title:current.title || file.name, provenance:current.provenance || 'Local text import: '+file.name, body:content }));
            } catch (failure) { setError(message(failure)); }
          }}/></label>
        </div>
        <fieldset><legend>Reference access roles</legend>
          {roles.map(role => <label className="check" key={role}><input type="checkbox" checked={form.roles.includes(role)}
            onChange={event => setForm({...form,roles:toggle(form.roles,role,event.target.checked)})}/>{role}</label>)}
        </fieldset>
        <label>Reference text<textarea required rows={7} maxLength={12000} value={form.body} onChange={e => setForm({...form,body:e.target.value})}/></label>
        <button type="submit" className="primary" disabled={busy}>Save reference draft <ArrowRight size={16}/></button>
      </form></section>}
  </div>;
}

export function Tools({ tools, integrations }: { tools:RegistryTool[]; integrations:{ name:string; status:string }[] }) {
  return <div className="stack"><section className="panel"><div className="panel-head"><h2>Available tools</h2></div>
    {tools.map(tool => <details className="library-item" key={tool.id}><summary><span><strong>{tool.name}</strong><small>{tool.access} · {tool.status}</small></span></summary>
      <p>{tool.description}</p><dl className="audit"><dt>Input schema</dt><dd>{JSON.stringify(tool.input)}</dd><dt>Output schema</dt><dd>{JSON.stringify(tool.output)}</dd>
      <dt>Permissions</dt><dd>{tool.permissions.join(', ')}</dd><dt>Integration</dt><dd>{tool.integration}</dd><dt>Restrictions</dt><dd>{tool.restrictions}</dd><dt>Approval</dt><dd>{tool.approval}</dd><dt>Scope</dt><dd>{tool.scope}</dd><dt>Limits</dt><dd>{tool.limits}</dd>
      <dt>Audit</dt><dd>{tool.audit}</dd><dt>Errors</dt><dd>{tool.failures}</dd></dl>
    </details>)}</section><section className="panel"><div className="panel-head"><h2>Integration boundaries</h2></div>
    <table><thead><tr><th>System</th><th>Status</th></tr></thead><tbody>{integrations.map(item => <tr key={item.name}><td>{item.name}</td><td>{item.status}</td></tr>)}</tbody></table></section></div>;
}

export function Providers() {
  const [data,setData] = useState<{ name:string; model:string; readiness:string; credentialsPresent:boolean; mode:string;
    capabilities:string[]; spendingLimit:number; connectionTest:string; error:string|null }|null>(null);
  const [error,setError] = useState('');
  useEffect(() => { void api<typeof data>('/api/providers').then(setData).catch(failure => setError(message(failure))); }, []);
  if (error) return <p role="alert" className="error">{error}</p>;
  if (!data) return <p role="status">Loading provider readiness…</p>;
  return <section className="panel"><div className="panel-head"><h2>{data.name}</h2></div>
    <div className="section-pad"><dl className="audit">
      <dt>Execution</dt><dd>{data.mode==='fixture'?'Preview':'Connected'}</dd><dt>Readiness</dt><dd>{data.readiness}</dd><dt>Configured model</dt><dd>{data.model==='sandbox-fixture'?'Preview':data.model}</dd><dt>Credential present</dt><dd>{data.credentialsPresent?'Yes':'No'}</dd>
      <dt>Adapter capabilities</dt><dd>{data.capabilities.join(', ')}</dd><dt>Spending limit</dt><dd>USD {data.spendingLimit.toFixed(2)}</dd><dt>Last connection test</dt><dd>{data.connectionTest}</dd>
    </dl>{data.error && <p className="notice">{data.error}</p>}</div></section>;
}
