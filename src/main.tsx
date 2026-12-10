import { Suspense, lazy, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, ArrowDown, ArrowRight, ArrowUpRight, BookOpen, ChevronRight, ChevronLeft, CircleDollarSign, Compass, Copy, Download, FilePenLine, FlaskConical, Layers3, LayoutGrid, Menu, MessageSquare, Network, Plug, Plus, Settings2, Target, X, Building2, Users, Bot, Search, ChevronDown, Command } from 'lucide-react';
import type { Skill } from '../server/skills.ts';
import type { Run } from '../server/store.ts';
import type { Conversation, Reference, tools, integrations } from '../server/catalog.ts';
import { Studio, Knowledge, Tools, Providers } from './management.tsx';
import { UsageReport } from './usage-report.tsx';
import { MarketingWorkflow } from './workflow.tsx';
import { GovernanceConsole } from './governance.tsx';
import { EvaluationLab } from './evaluation.tsx';
import { api, post, message, download } from './client.ts';
import { CollectionNavigation, useCollectionPage } from './collection-page.tsx';
import { ConfirmDeletion } from './lifecycle.tsx';
import { CommandPalette, type CommandItem } from './command-palette.tsx';
import { IntelligenceNetwork } from './intelligence-network.tsx';
import { ClerkAccountControls, ClerkHostedRoot } from './clerk-hosted.tsx';
import './style.css';

const SpatialOverview = lazy(() => import('./spatial-overview/main.js').then(module => ({ default: module.SpatialOverview })));

const clerkHostedAuth=import.meta.env.VITE_ACUITY_CLERK_AUTH==='true';

const pages = [
  ['overview', 'Overview', LayoutGrid], ['workspace', 'AI Workspace', MessageSquare], ['marketing-workflows','Marketing Workflow',Target],
  ['institutions','Institutions',Building2], ['members','Users & Roles',Users], ['assistants','Assistants',Bot], ['domains', 'Domains', Network],
  ['knowledge', 'Knowledge Base', BookOpen], ['tools', 'Tools & Integrations', Plug], ['providers', 'AI Providers', Settings2],
  ['history', 'Execution History', Activity], ['usage', 'Usage & Costs', CircleDollarSign], ['evaluations', 'Evaluation Lab', FlaskConical],
  ['skills', 'Skills Studio', Layers3],
] as const;
type Page = typeof pages[number][0];
type CatalogSkill = Omit<Skill, 'instructions'>;
type WorkspaceConversation=Omit<Conversation,'attachments'> & {attachments?:{id:string;name:string}[]};
type ConversationDetail={conversation:WorkspaceConversation;runs:Run[];nextCursor?:string|null};
type Data = { organization?:string; assistants?:{id:string;name:string;version:number;approval:boolean;domain:string}[]; skills: CatalogSkill[]; runs: Run[]; knowledge: Reference[]; domains:string[]; tools:typeof tools; integrations:typeof integrations; conversations:WorkspaceConversation[];
  settings: { mode: Run['mode']; model: string; dailyCap: number; role: string } };
const resumeKey='acuity-pending-run';
type Pending = { key:string;id:string;approved:boolean;destination:string;assistantId:string;selection?:string;parentId?:string|null; attachmentIds?:string[] };
function readPending():Pending|null {
  try {
    const value=JSON.parse(sessionStorage.getItem(resumeKey) ?? 'null');
    return value && ['id','key','destination','assistantId'].every(key=>typeof value[key]==='string')
      && typeof value.approved==='boolean' ? value : null;
  } catch { return null; }
}
async function requestFingerprint(parts:unknown[]) {
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(parts)));
  return [...new Uint8Array(hash)].map(value=>value.toString(16).padStart(2,'0')).join('');
}
const examples = [
  'Research the Northbridge territory and identify outreach opportunities.',
  'Plan a Northbridge enrollment campaign and draft an email.',
  'Draft a blog outline and social copy for an information session.'
];
const money = (value: number) => new Intl.NumberFormat('en-US', { style:'currency', currency:'USD', maximumFractionDigits: 6 }).format(value);
const timestamp = (date: string) => new Date(date).toLocaleString(undefined, { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' });
const getPage = () => location.hash === '#settings' ? 'providers' : pages.find(([key]) => location.hash === '#' + key)?.[0] ?? 'overview';

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <section className="panel"><div className="panel-head"><h2>{title}</h2>{action}</div>{children}</section>;
}
function SkillIcon({ name }: { name: string }) {
  const Icon = name === 'territory-intelligence' ? Compass : name === 'campaign-strategy' ? Target : FilePenLine;
  return <span className={'skill-icon ' + name}><Icon size={19} /></span>;
}
function Status({ run }: { run: Run }) {
  return <span className={'status ' + run.status}><i />{run.status}</span>;
}
function RunList({ runs, open }: { runs: Run[]; open: (run: Run) => void }) {
  return runs.length ? <div className="scroll"><table><thead><tr><th>Task</th><th>Status</th><th>Started</th></tr></thead><tbody>
    {runs.map(run => <tr key={run.id}><td><button className="task-link" type="button" onClick={() => open(run)}>{run.task}</button><small>{run.mode === 'fixture' ? 'Fixture' : 'OpenAI'} · {run.invoked.length} skills</small></td><td><Status run={run}/></td><td>{timestamp(run.started)}</td></tr>)}
  </tbody></table></div> : <div className="empty"><span className="empty-icon"><Activity size={22}/></span><strong>No executions yet</strong><p>Submitted tasks and their results will appear here.</p><a className="text-link" href="#workspace">Go to AI Workspace <ArrowRight size={15}/></a></div>;
}
function RunDetails({ run, follow, compact = false }: { run: Run; follow?: () => void; compact?:boolean }) {
  const [copyNotice,setCopyNotice] = useState('');
  const output = run.sections.map(section => section.heading+'\n'+section.body+'\n'+run.sources
    .filter(source => section.sourceIds.includes(source.id)).map(source => 'Source: '+source.title+' ('+source.kind+')').join('\n')).join('\n\n');
  return <div className="run-details">
    <div className="run-meta"><Status run={run}/> <span>{run.mode === 'fixture' ? 'Fixture execution' : 'OpenAI execution'}</span><span>{run.duration} ms</span></div>
    {!compact && <h3>{run.task}</h3>}
    {run.error && <p className="error" role="alert">{run.error}</p>}
    {!compact && <dl className="audit"><dt>Execution ID</dt><dd>{run.id}</dd>{run.tenant && <><dt>Organization</dt><dd>{run.tenant}</dd><dt>Operator</dt><dd>{run.actor}</dd></>}<dt>Invoked skills</dt><dd>{run.invoked.join(' → ') || 'Pending'}</dd><dt>Tools</dt><dd>{run.tools.join(', ') || 'None'}</dd>
      <dt>Usage</dt><dd>{run.usage.length ? run.usage.reduce((sum, item) => sum + item.input + item.output, 0).toLocaleString() + ' tokens · ' + money(run.usage.reduce((sum, item) => sum + item.estimate, 0)) + ' estimated' : 'No billable usage recorded'}</dd></dl>}
    {run.sections.map(section => <article className="result" key={section.heading}><h4>{section.heading}</h4><p>{section.body}</p>
      {run.sources.filter(source => section.sourceIds.includes(source.id)).map(source => <details key={source.id}><summary>{source.title} <small>{source.kind}</small></summary><p>{source.body}</p></details>)}</article>)}
    {!compact && run.plan?.length ? <details className="execution-plan"><summary>Pinned skill instructions</summary>
      {run.plan.map(skill => <div key={skill.name+'@'+skill.metadata.version}><strong>{skill.name}@{skill.metadata.version}</strong>
        <pre className="code-view">{skill.instructions}</pre></div>)}
      <p className="muted">Conversation turns used: {run.contextTurns?.length ?? 0}{run.runApproval ? ' · Approved by '+run.runApproval : ''}</p>
    </details> : null}
    {run.trace?.length ? <details className="trace"><summary>Skill and tool trace</summary><div className="scroll"><table><thead><tr><th>Skill version</th><th>Tools</th><th>Outcome</th><th>Duration</th><th>Retries</th></tr></thead><tbody>
      {run.trace.map(step => <tr key={step.skill}><td>{step.skill}</td><td>{step.tools.join(', ') || 'None'}</td><td>{step.status}{step.failureCode && <small>{step.failureCode}</small>}</td><td>{step.duration} ms</td><td>{step.retries ?? 0}</td></tr>)}</tbody></table></div></details> : null}
    {output && <div className="actions"><button className="secondary" type="button" onClick={() => void navigator.clipboard.writeText(output)
      .then(() => setCopyNotice('Copied.')).catch(() => setCopyNotice('Clipboard unavailable. Download the result instead.'))}><Copy size={15}/> Copy result</button>
      <button className="secondary" type="button" onClick={() => download('acuity-result.txt',output)}><Download size={15}/> Download result</button>
      <span role="status">{copyNotice}</span></div>}
    {follow && run.status === 'completed' && <button className="secondary" type="button" onClick={follow}>Use as follow-up context <ArrowDown size={15}/></button>}
  </div>;
}

function App() {
  const [page, setPage] = useState(getPage);
  const [menu, setMenu] = useState(false);
  const [commandOpen,setCommandOpen]=useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [task, setTask] = useState('');
  const [selection, setSelection] = useState('auto');
  const [current, setCurrent] = useState<Run | null>(null);
  const [parentId, setParentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [activeSkill, setActiveSkill] = useState('');
  const [collapsed,setCollapsed] = useState(() => localStorage.getItem('acuity-sidebar') !== 'expanded');
  const [conversationId,setConversationId] = useState('');
  const [conversationTitle,setConversationTitle] = useState('');
  const [editingConversation,setEditingConversation] = useState<'create'|'rename'|null>(null);
  const [conversationDetail,setConversationDetail]=useState<ConversationDetail|null>(null);
  const [olderTurns,setOlderTurns]=useState<string|null>(null);
  const [loadingTurns,setLoadingTurns]=useState(false);
  const displayedConversationId=useRef(conversationId);
  displayedConversationId.current=conversationId;
  const [runApproval,setRunApproval] = useState(false);
  const submission = useRef<Pending|null>(readPending());
  const [conversationSearch,setConversationSearch]=useState('');
  const [showArchived,setShowArchived]=useState(false);
  const conversations=useCollectionPage<WorkspaceConversation>('/api/conversations?'+new URLSearchParams({search:conversationSearch,
    archived:showArchived?'all':'active'}),page==='workspace'&&Boolean(data),150);
  const history=useCollectionPage<Run>('/api/runs',page==='history'&&Boolean(data));
  const currentDetail=conversationDetail?.conversation.id===conversationId ? conversationDetail : null;
  const activeConversation=currentDetail?.conversation
    ?? conversations.items?.find(item=>item.id===conversationId) ?? data?.conversations.find(item=>item.id===conversationId);
  const conversationRuns=currentDetail?.runs ?? [];
  const [assistantId,setAssistantId]=useState(()=>localStorage.getItem('acuity-workspace-assistant') ?? '');
  useEffect(()=>{ localStorage.setItem('acuity-workspace-assistant',assistantId); },[assistantId]);
  const [attachmentIds,setAttachmentIds]=useState<string[]>([]);
  const [preview,setPreview]=useState<{conversation:string;name:string;text:string}|null>(null);
  const previewRequest=useRef(0);
  const [pendingRun,setPendingRun] = useState('');
  const [cancelled,setCancelled] = useState(false);
  useEffect(() => {
    localStorage.setItem('acuity-sidebar',collapsed ? 'collapsed' : 'expanded');
  },[collapsed]);
  useEffect(() => {
    if (!conversationId) return;
    const controller=new AbortController();
    void refreshConversation(conversationId,controller.signal).catch(failure=>{
      if (!controller.signal.aborted) setError(message(failure));
    });
    return ()=>controller.abort();
  },[conversationId]);
  async function load() {
    try { setData(await api<Data>('/api/bootstrap')); setLoadError(''); }
    catch(error) { setLoadError(message(error)); }
  }
  useEffect(() => {
    void load();
    function navigate() {
      const nextPage = getPage();
      setPage(nextPage);
      if (nextPage === 'workspace') {
        const draft = sessionStorage.getItem('acuity.workspace.draft');
        const domain = sessionStorage.getItem('acuity.workspace.domain');
        if (draft) setTask(domain ? `Domain context: ${domain}\n\n${draft}` : draft);
        sessionStorage.removeItem('acuity.workspace.draft');
        sessionStorage.removeItem('acuity.workspace.domain');
      }
      setMenu(false);
      window.scrollTo(0, 0);
      document.getElementById('main')?.focus({ preventScroll:true });
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  useEffect(() => {
    if (!menu) return;
    document.querySelector<HTMLElement>('.sidebar nav a[aria-current="page"]')?.focus();
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setMenu(false);
      document.querySelector<HTMLElement>('.menu-toggle')?.focus();
    }
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [menu]);
  useEffect(()=>{
    function shortcut(event:KeyboardEvent){
      if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){
        event.preventDefault();setCommandOpen(true);
      }
    }
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  },[]);
  const adminOnly=['skills','providers','evaluations','institutions','members','assistants'];
  const admin=data?.settings.role==='admin';
  const canOpen=!data || admin || (!adminOnly.includes(page) && !(page==='marketing-workflows' && data.settings.role!=='marketer'));
  const title = pages.find(item => item[0] === page)?.[1];
  useEffect(() => { document.title = title + ' · Acuity AI Sandbox'; }, [title]);
  useEffect(()=>{
    const remembered=submission.current;
    if (!remembered || !data) return;
    setConversationId(remembered.destination);
    setAssistantId(remembered.assistantId);
    setSelection(remembered.selection ?? 'auto');
    setParentId(remembered.parentId ?? null);
    setAttachmentIds(remembered.attachmentIds ?? []);
    setBusy(true);
    setPendingRun(remembered.id);
    void api<Run>('/api/runs/'+remembered.id,{signal:AbortSignal.timeout(10_000)}).then(run=>watchRun(run,remembered.destination,true))
      .catch(()=>{ /* Retain the request ID for safe retry if the request never arrived. */ })
      .finally(()=>{setBusy(false);setPendingRun('');});
  // Restore once when the initial server data becomes available.
  },[Boolean(data)]);
  function chooseConversation(id:string) {
    previewRequest.current++;
    setConversationId(id); setAttachmentIds([]);setPreview(null); setConversationDetail(null);setOlderTurns(null); setParentId(null); setTask(''); setCurrent(null); setError('');
  }
  async function saveConversation(event:FormEvent) {
    event.preventDefault();
    try {
      const saved = await post<Conversation>(editingConversation === 'rename' ? '/api/conversations/'+conversationId+'/rename' : '/api/conversations',
        { title:conversationTitle });
      if (editingConversation === 'create') chooseConversation(saved.id);
      else await refreshConversation(saved.id);
      setEditingConversation(null);
      conversations.first();
      await load();
    } catch (failure) { setError(message(failure)); }
  }
  async function cancelRun() {
    if (!pendingRun) return;
    setCancelled(true);
    try { await post('/api/runs/'+pendingRun+'/cancel'); }
    catch (failure) {
      setError(message(failure)); setCancelled(false);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      setCancelled(false);
      let destination = conversationId;
      if (!destination) {
        const created = await post<Conversation>('/api/conversations',{ title:task.trim().slice(0,80) });
        destination = created.id;
        setConversationId(destination);
      }
      const key = await requestFingerprint([destination,task.trim(),selection,parentId,assistantId,[...attachmentIds].sort()]);
      const remembered = submission.current;
      const retry = remembered?.key === key && (!runApproval || remembered.approved);
      const requestId = retry ? remembered.id : crypto.randomUUID();
      const approval = retry ? remembered.approved : runApproval;
      submission.current = { key,id:requestId,approved:approval,destination,assistantId,selection,parentId,attachmentIds };
      sessionStorage.setItem(resumeKey,JSON.stringify(submission.current));
      setPendingRun(requestId);
      setRunApproval(false);
      const run = await post<Run>('/api/runs',{ task, selection, parentId, conversationId:destination, requestId, background:true, approved:approval,assistantId:assistantId || null,attachmentIds });
      await watchRun(run,destination);
    } catch (failure) { setError(message(failure)); }
    finally { setBusy(false); setPendingRun(''); }
  }

  async function watchRun(initial:Run,destination:string,recovering=false) {
    let run=initial;
    const deadline=Date.now()+75_000;
    while (run.status==='queued' || run.status==='running') {
      setCurrent(run);
      if (Date.now()>deadline) throw new Error('Progress is temporarily unavailable. Reopen the workspace to check the execution.');
      await new Promise(resolve=>setTimeout(resolve,350));
      run=await api<Run>('/api/runs/'+initial.id,{signal:AbortSignal.timeout(10_000)});
    }
    setCurrent(run);
    if (!recovering) {
      submission.current=null;
      sessionStorage.removeItem(resumeKey);
      if (run.status==='completed') { setTask('');setParentId(null);setAttachmentIds([]); }
    }
    await refreshConversation(destination);
    conversations.first();
    history.first();
    await load();
  }

  async function refreshConversation(id:string,signal?:AbortSignal) {
    const result=await api<ConversationDetail>('/api/conversations/'+encodeURIComponent(id),{signal});
    if (!signal?.aborted && displayedConversationId.current===id) {
      setConversationDetail(result);
      setOlderTurns(null);
    }
  }

  async function previousTurns(cursor:string) {
    const id=conversationId;
    setLoadingTurns(true);
    try {
      const result=await api<{items:Run[];nextCursor:string|null}>('/api/conversations/'+encodeURIComponent(id)+'/runs?cursor='+encodeURIComponent(cursor));
      if (displayedConversationId.current===id) {
        setConversationDetail(detail=>detail?.conversation.id===id
          ? {...detail,runs:[...result.items].reverse(),nextCursor:result.nextCursor} : detail);
        setOlderTurns(cursor);
      }
    } catch(error) {
      if (displayedConversationId.current===id) setError(message(error));
    } finally { setLoadingTurns(false); }
  }

  async function previewAttachment(id:string) {
    const request=++previewRequest.current;
    try {
      const result=await api<{name:string;text:string}>('/api/conversations/'+conversationId+'/attachments/'+id);
      if (request===previewRequest.current) setPreview({...result,conversation:conversationId});
    } catch(error) {
      if (request===previewRequest.current) setError(message(error));
    }
  }

  function openRun(run: Run) { setCurrent(run); location.hash = 'history'; }
  function openSkill(name: string) { setActiveSkill(name); location.hash = 'skills'; }
  function useDashboardSkill(skill:CatalogSkill,assistant?:string){
    setSelection(skill.name+'@'+skill.metadata.version);setAssistantId(assistant??'');setTask('');setError('');location.hash='workspace';
  }
  function useDashboardAssistant(assistant:{id:string}){
    setAssistantId(assistant.id);setSelection('auto');setTask('');setError('');location.hash='workspace';
  }
  const mode = data?.settings.mode === 'openai' ? 'OpenAI enabled' : 'Fixture mode';
  const metered = data?.runs.flatMap(run => run.usage.map(item => ({ item,run }))) ?? [];
  const totals = metered.map(entry => entry.item);
  const estimate = totals.reduce((sum, item) => sum + item.estimate, 0);
  const intro: Partial<Record<Page,string>> = {
    workspace:'Submit an enrollment task, combine skills, and review the results.',
    skills:'Develop, validate and govern versioned institutional skills.',
    domains:'Organize shared runtime capabilities across Acuity’s institutional domains.',
    tools:'Inspect the registered tools and their integration boundaries.',
    evaluations:'Run deterministic assertions against exact approved skill versions.',
    providers:'Review provider readiness and the current offline execution policy.',
    knowledge:'Inspect reference material available to the sandbox.',
    history:'Review tasks, invoked skills, and execution outcomes.',
    usage:'Review model-reported token counts and estimated processing costs.',

  };
  const visiblePages=pages.filter(([key]) => admin || (!adminOnly.includes(key) && (key!=='marketing-workflows'||data?.settings.role==='marketer')));
  const commandItems:CommandItem[]=[
    ...visiblePages.map(([key,label])=>({id:'page:'+key,label,description:intro[key as Page]??'Open '+label+'.',group:['overview','workspace','marketing-workflows'].includes(key)?'Workspace':['institutions','members','domains','providers'].includes(key)?'Administration':['knowledge','tools','assistants','skills'].includes(key)?'Resources':['history','usage','evaluations'].includes(key)?'Operations':'Workspace',keywords:[key],run:()=>{location.hash=key;}})),
    ...(data?.assistants??[]).map(assistant=>({id:'assistant:'+assistant.id,label:assistant.name,description:`${assistant.domain} assistant · v${assistant.version}`,group:'Assistants',keywords:[assistant.domain],run:()=>useDashboardAssistant(assistant)})),
    ...(data?.skills??[]).map(skill=>({id:'skill:'+skill.name,label:skill.metadata.title,description:`${skill.metadata.domain} skill · v${skill.metadata.version}`,group:'Skills',keywords:[skill.name,skill.metadata.domain],run:()=>useDashboardSkill(skill)}))
  ];
  if (page==='overview' && data && canOpen) return <><Suspense fallback={<div className="overview-loading" role="status">Preparing the spatial overview…</div>}>
    <SpatialOverview embedded domains={data.domains} organization={data.organization} runCount={data.runs.length}
      assistants={(data.assistants ?? []).map(({id,name,domain})=>({id,name,domain}))}
      skills={data.skills.map(({name,metadata})=>({name,label:metadata.title,domain:metadata.domain}))}
      destinations={visiblePages.map(([key,label,icon])=>({ href: '#'+key,label,icon }))}
      onSearch={()=>setCommandOpen(true)} account={clerkHostedAuth ? <ClerkAccountControls/> : undefined}/>
  </Suspense><CommandPalette open={commandOpen} items={commandItems} onClose={()=>setCommandOpen(false)}/></>;
  return <div className={'shell' + (collapsed ? ' collapsed' : '')}>
    <a className="skip" href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
    <aside className={'sidebar ' + (menu ? 'open' : '')} aria-label="Sidebar">
      <a className="brand" href="#overview" aria-label="Acuity AI overview"><span className="brand-mark"><img alt="" src="/acuity-gears.svg"/></span><span className="nav-label">Acuity <b>AI</b><small>{admin ? 'Control Center' : 'Personal Workspace'}</small></span></a>
      <nav aria-label="Primary navigation">
        {visiblePages.map(([key,label,Icon]) => <div key={key}>
          {({overview:'Work',institutions:'Manage',knowledge:'',history:'',skills:''} as Partial<Record<Page,string>>)[key]
            && <p className="nav-label">{({overview:'Work',institutions:'Manage'} as Partial<Record<Page,string>>)[key]}</p>}
          <a className={page === key ? 'selected' : ''} aria-current={page === key ? 'page' : undefined} href={'#'+key} title={collapsed ? label : undefined} aria-label={label}><Icon size={18}/><span className="nav-label">{label}</span></a>
        </div>)}
      </nav>
      <div className="sidebar-bottom"><div className="avatar">DO</div><div className="nav-label"><strong>{data?.organization ?? 'Demo Organization'}</strong><small>Local operator</small></div></div>
    </aside>
    <div className="surface">
      <header className="topbar"><div className="crumb"><button className="icon-button menu-toggle" aria-label={menu ? 'Close navigation' : 'Open navigation'} aria-expanded={menu} type="button" onClick={() => setMenu(!menu)}>{menu ? <X size={22}/> : <Menu size={22}/>}</button><button className="icon-button collapse-toggle" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} type="button" onClick={() => setCollapsed(!collapsed)}>{collapsed ? <ChevronRight size={18}/> : <ChevronLeft size={18}/>}</button></div>
        <div className="topbar-actions">
          <button className="command-trigger" type="button" onClick={()=>setCommandOpen(true)} aria-label="Search Acuity"><Search size={16}/><span>Search Acuity</span><kbd><Command size={12}/> K</kbd></button>
          <a className="topbar-activity" href="#history" aria-label={`${data?.runs.filter(run=>run.status==='queued'||run.status==='running').length??0} active executions. Open execution history`}>
            <Activity size={17}/>{Boolean(data?.runs.some(run=>run.status==='queued'||run.status==='running'))&&<i/>}
          </a>
          {clerkHostedAuth ? <ClerkAccountControls/> : <>
            <details className="profile-menu"><summary aria-label="Account controls"><span className="profile-avatar">LO</span><span className="profile-copy"><strong>Local operator</strong><small>{data?.settings.role??'Account'}</small></span><ChevronDown size={14}/></summary>
              <div className="profile-popover"><strong>{data?.organization??'Personal workspace'}</strong><small>Fixture identity · {data?.settings.role??'loading'}</small>
                {admin&&<a href="#institutions">Institution settings <ArrowUpRight size={13}/></a>}
              </div>
            </details>
            <span className="environment" role="status" aria-label="Fixture mode" title="Fixture mode"><i/> Fixture mode</span>
          </>}
        </div>
      </header>
      <main id="main" tabIndex={-1}>
      {loadError && <p className="error" role="alert">{loadError} <button type="button" onClick={load}>Retry</button></p>}
      {!data && !loadError && <p role="status">Loading sandbox…</p>}
      {data && canOpen && <>
        {page!=='overview'&&<div className="page-head"><div><h1>{title}</h1><p>{intro[page]}</p></div></div>}
        {page==='overview'&&<IntelligenceNetwork role={data.settings.role} organization={data.organization} domains={data.domains} skills={data.skills}
          assistants={data.assistants??[]} runs={data.runs} integrations={data.integrations} onOpenSkill={skill=>openSkill(skill.name)}
          onUseSkill={useDashboardSkill} onUseAssistant={useDashboardAssistant} onOpenRun={openRun} onRefresh={load}
          onManageDomains={()=>{location.hash='domains';}}/>}
        {page === 'workspace' && <div className="workspace-grid conversation-layout">
          <div className="stack conversation-sidebar">
            <Panel title="Conversations" action={<button className="icon-button" type="button" aria-label="New conversation" disabled={busy}
              onClick={() => { setEditingConversation('create'); setConversationTitle(''); }}><Plus size={19}/></button>}>
              {editingConversation && <form className="form" onSubmit={saveConversation}>
                <label>Conversation title<input required maxLength={120} value={conversationTitle} onChange={event => setConversationTitle(event.target.value)}/></label>
                <div className="actions"><button type="submit" className="primary">{editingConversation === 'rename' ? 'Save title' : 'Create conversation'}</button><button type="button" className="secondary" onClick={() => setEditingConversation(null)}>Cancel</button></div>
              </form>}
              <div className="section-pad"><label>Search conversations<input type="search" value={conversationSearch} onChange={event=>setConversationSearch(event.target.value)}/></label>
                <label className="check"><input type="checkbox" checked={showArchived} onChange={event=>setShowArchived(event.target.checked)}/> Show archived</label></div>
              {(conversations.items ?? (conversations.firstPage && !conversationSearch && !showArchived ? data.conversations.filter(item=>!item.archived) : [])).map(conversation => <button key={conversation.id} type="button" className={'example'+(conversation.id === conversationId ? ' current-conversation' : '')}
                aria-pressed={conversation.id === conversationId} disabled={busy} onClick={() => chooseConversation(conversation.id)}><MessageSquare size={15}/><span>{conversation.title}</span></button>)}
              {conversations.items?.length===0 && !editingConversation && <p className="section-pad muted">{conversationSearch?'No conversations match your search.':'Your first task starts a conversation.'}</p>}
              <CollectionNavigation {...conversations}/>
            </Panel>
            <Panel title="Example tasks"><div className="workspace-examples">{examples.map(example => <button type="button" key={example} className="example" onClick={() => { setTask(example); document.getElementById('task')?.focus(); }}>{example}<ArrowRight size={16}/></button>)}</div></Panel>
            {!conversationId && data.runs.some(run => !run.conversationId) && <Panel title="Earlier workspace tasks">
              {data.runs.filter(run => !run.conversationId).map(run => <button type="button" key={run.id} className="example" onClick={() => openRun(run)}>{run.task}<ChevronRight size={15}/></button>)}
            </Panel>}
          </div>
          <div className="stack">
            <Panel title={activeConversation?.title ?? 'New task'}
              action={conversationId && <button type="button" className="secondary" disabled={busy}
                onClick={() => { setConversationTitle(activeConversation?.title ?? ''); setEditingConversation('rename'); }}>Rename</button>}>
              {conversationRuns.length > 0 && <div className="timeline" aria-label="Conversation history">{conversationRuns.map(run =>
                <details className="conversation-turn" key={run.id} open={current?.id === run.id || undefined}>
                  <summary><span>{run.task}</span><Status run={run}/></summary>
                  <RunDetails run={run} compact follow={() => { setParentId(run.id); document.getElementById('task')?.focus(); }}/>
                  <div className="section-pad"><button className="text-link inline-button" type="button" onClick={() => openRun(run)}>Inspect execution <ArrowRight size={15}/></button></div>
                </details>)}</div>}
              <CollectionNavigation firstPage={!olderTurns} pending={loadingTurns} hasNext={Boolean(currentDetail?.nextCursor)}
                firstLabel="Latest turns" nextLabel="Older turns" first={()=>void refreshConversation(conversationId).catch(error=>setError(message(error)))}
                next={()=>{if (currentDetail?.nextCursor) void previousTurns(currentDetail.nextCursor);}}/>
              <form onSubmit={submit} className="form">
                {conversationId && <button className="secondary" type="button" disabled={busy} onClick={()=>void post('/api/conversations/'+conversationId+'/archive',
                  {archived:!activeConversation?.archived}).then(async()=>{await refreshConversation(conversationId);conversations.first();await load();}).catch(error=>setError(message(error)))}>
                  {activeConversation?.archived?'Restore conversation':'Archive conversation'}</button>}
                {activeConversation && <ConfirmDeletion key={conversationId} label="Delete conversation" id={conversationId}
                  path={'/conversations/'+conversationId+'/delete'} disabled={busy} onDone={()=>{
                    chooseConversation('');conversations.first();history.first();void load();
                  }}/>}
                {conversationId && !activeConversation?.archived &&
                  <details><summary>Text attachments</summary>
                    <label>Attach UTF-8 text or Markdown<input type="file" accept=".txt,.md" disabled={busy} onChange={event=>{
                      const file=event.target.files?.[0];event.target.value='';
                      if (!file) return;
                      void (async()=>{
                        if (file.size>9600) throw new Error('Choose a text file up to 2,400 characters.');
                        const content=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
                        await post('/api/conversations/'+conversationId+'/attachments',{name:file.name,content}); await refreshConversation(conversationId); await load();
                      })().catch(error=>setError(message(error)));
                    }}/></label>
                    {(activeConversation?.attachments ?? []).map(item=><div className="actions" key={item.id}>
                      <label className="check"><input type="checkbox" checked={attachmentIds.includes(item.id)} disabled={busy || (!attachmentIds.includes(item.id) && attachmentIds.length>=2)}
                      onChange={event=>setAttachmentIds(event.target.checked?[...attachmentIds,item.id]:attachmentIds.filter(id=>id!==item.id))}/>{item.name}</label>
                      <button type="button" className="secondary" onClick={()=>void previewAttachment(item.id)}>Preview</button>
                      <ConfirmDeletion label="Delete attachment" id={item.id}
                        path={'/conversations/'+conversationId+'/attachments/'+item.id+'/delete'} disabled={busy}
                        onDone={()=>{
                          setAttachmentIds(items=>items.filter(id=>id!==item.id));setPreview(null);setCurrent(null);setParentId(null);
                          previewRequest.current++;history.first();void load();
                          void refreshConversation(conversationId).catch(error=>setError(message(error)));
                        }}/>
                    </div>)}
                    {preview?.conversation===conversationId && <div><strong>{preview.name}</strong><pre className="code-view">{preview.text}</pre></div>}
                  </details>}
                <label htmlFor="task">Task brief</label><textarea id="task" name="task" required maxLength={2400} rows={4} value={task}
                  onChange={event => setTask(event.target.value)} placeholder={conversationRuns.length ? 'Send a follow-up…' : 'Describe the territory, campaign goal, or draft you need…'}/>
                <div className="field-note">{task.length.toLocaleString()} / 2,400 · Fixture mode</div>
                <label htmlFor="selection">Skill selection</label>
                <select id="selection" value={selection} onChange={event => setSelection(event.target.value)}><option value="auto">Automatic discovery</option>
                {data.skills.map(skill => <option key={skill.name} value={skill.name+'@'+skill.metadata.version}>{skill.metadata.title} · v{skill.metadata.version}</option>)}</select>
                {parentId && <p className="context-note">Follow-up context attached <button type="button" onClick={() => setParentId(null)}>Remove</button></p>}
                {!!data.assistants?.length && <label>Assistant<select aria-label="Assistant" value={assistantId} onChange={event=>setAssistantId(event.target.value)}>
                  <option value="">Shared workspace</option>{data.assistants.map(assistant=><option key={assistant.id} value={assistant.id}>{assistant.name} · v{assistant.version}</option>)}
                </select></label>}
                {data.settings.role === 'admin' && (data.skills.some(skill => skill.approvalRequired) || data.assistants?.some(assistant=>assistant.id===assistantId && assistant.approval)) && <label className="check">
                  <input type="checkbox" checked={runApproval} onChange={event => setRunApproval(event.target.checked)}/> Approve gated skills for this run</label>}
                {error && <p className="error" role="alert">{error}</p>}
                <div className="actions"><button type="submit" className="primary" disabled={busy || !task.trim() || Boolean(activeConversation?.archived)}>{busy ? 'Running skills…' : 'Run task'} <ArrowRight size={17}/></button>
                  {pendingRun && !cancelled && <button className="secondary" type="button" onClick={cancelRun}>Cancel execution</button>}</div>
                {busy && <span role="status">{cancelled ? 'Cancellation requested.' : 'Execution is in progress.'}</span>}
              </form>
            </Panel>
          </div>
        </div>}
        {page === 'skills' && <Studio key={activeSkill} domains={data.domains} tools={[...data.tools]} initialSkill={activeSkill} refresh={load}/>}
        {page === 'knowledge' && <Knowledge domains={data.domains} initial={data.knowledge} admin={data.settings.role === 'admin'} refresh={load}/>}
        {page === 'tools' && <Tools tools={[...data.tools]} integrations={data.integrations}/>}
        {page === 'providers' && <Providers/>}
        {page==='marketing-workflows' && <MarketingWorkflow role={data.settings.role} assistants={data.assistants?.filter(item=>item.domain==='Marketing')}/> }
        {page === 'evaluations' && <EvaluationLab onRun={load} assistants={data.assistants}/>}
        {(['institutions','members','assistants','domains'] as const).map(section => page===section && data.organization
          && data.settings.role==='admin' ? <GovernanceConsole key={section} page={section} refresh={load}/> : null)}
        {page === 'domains' && (!data.organization || data.settings.role!=='admin') && <Panel title="Institutional domains"><div className="scroll"><table><thead><tr><th>Domain</th><th>Active skills</th><th>Development</th></tr></thead>
          <tbody>{data.domains.map(domain => <tr key={domain}><td>{domain}</td><td>{data.skills.filter(skill => skill.metadata.domain === domain).length}</td><td>{domain === 'Marketing' ? 'Initial focus' : 'Available for configuration'}</td></tr>)}</tbody>
        </table></div></Panel>}
        {page === 'history' && <div className="stack"><Panel title="Execution log"><RunList runs={history.items ?? (history.firstPage ? data.runs : [])} open={openRun}/><CollectionNavigation {...history}/></Panel>
          {current && <Panel title="Execution details" action={<button className="icon-button" aria-label="Close execution details" onClick={() => setCurrent(null)} type="button"><X size={19}/></button>}><RunDetails run={current}/></Panel>}</div>}
        {page === 'usage' && <div className="stack"><div className="metrics usage-metrics">
          <Metric icon={<Activity size={18}/>} label="Fixture executions" value={String(data.runs.filter(run => run.mode === 'fixture').length)} note="No model charges"/>
          <Metric icon={<Activity size={18}/>} label="Input tokens" value={totals.reduce((sum,item) => sum+item.input,0).toLocaleString()} note="Provider reported"/>
          <Metric icon={<Activity size={18}/>} label="Output tokens" value={totals.reduce((sum,item) => sum+item.output,0).toLocaleString()} note="Provider reported"/>
          <Metric icon={<CircleDollarSign size={18}/>} label="Estimated model cost" value={money(estimate)} note="Up to 100 recent executions"/>
          </div><Panel title="Usage ledger">{totals.length ? <div className="scroll"><table><thead><tr><th>Execution</th><th>Provider model</th><th>Input</th><th>Output</th><th>Cached</th><th>Rate date</th><th>Estimate</th></tr></thead><tbody>{metered.map(({item,run},index) => <tr key={run.id+'-'+index}><td><button className="task-link" type="button" onClick={() => openRun(run)}>{run.id.slice(0,8)}</button><small>{run.mode} · {run.tenant ?? 'Local'}</small></td><td>{item.model}</td><td>{item.input}</td><td>{item.output}</td><td>{item.cached ?? '—'}</td><td>{item.rateDate}</td><td>{money(item.estimate)}</td></tr>)}</tbody></table></div> : <p className="section-pad muted">No provider usage recorded. Fixture executions make no billable calls.</p>}<p className="section-pad muted">Estimates use configured model rates. Provider billing and external tool charges are unavailable in this sandbox.</p></Panel>{data.settings.role==='admin' && <UsageReport/>}</div>}
        {page!=='overview'&&<footer><span>Acuity AI · {data.organization??'Personal workspace'}</span><span><i/> {mode}</span></footer>}
      </>}
      {!canOpen && <p className="error" role="alert">This page requires an authorized role.</p>}
      </main>
    </div>
    <CommandPalette open={commandOpen} items={commandItems} onClose={()=>setCommandOpen(false)}/>
  </div>;
}

function Metric({ icon, label, value, note }: { icon: ReactNode; label: string; value: string; note: string }) {
  return <div className="metric"><span className="metric-label">{icon}{label}</span><strong>{value}</strong><small>{note}</small></div>;
}

createRoot(document.getElementById('root')!).render(clerkHostedAuth
  ? <ClerkHostedRoot renderApp={organizationId=><App key={organizationId}/>}/>
  : <App/>);
