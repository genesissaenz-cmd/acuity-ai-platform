import { Operations } from './operations.js';
import { Research } from './research.js';
import { useOpticalRelighting } from './optical-relighting.js';
import { CapabilityRelationships, RelationshipMode } from './capability-relationships.js';
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { Activity, ArrowDown, ArrowRight, ArrowUpRight, BookOpen, CircleDollarSign, Compass, Copy, Download, FilePenLine, FlaskConical, Layers3, LayoutGrid, Menu, MessageSquare, Network, Plug, Plus, Settings2, Target, X, Building2, Users, Bot, Search, ChevronDown, ChevronRight, Command } from 'lucide-react';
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
import { ClerkAccountControls, ClerkHostedRoot } from './clerk-hosted.tsx';
import { AssistantDiscovery, type DiscoverableAssistant } from './assistant-discovery.tsx';
import type { InstitutionalFrameworkSnapshot } from './institutional-data.ts';
import './style.css';
import './spatial-shell.css';
import './interface-tokens.css';
import './interface-system.css';

const SpatialOverview = lazy(() => import('./spatial-overview/main.js').then(module => ({ default: module.SpatialOverview })));

const clerkHostedAuth=import.meta.env.VITE_ACUITY_CLERK_AUTH==='true';

const pages = [
  ['overview', 'Overview', LayoutGrid], ['workspace', 'AI Workspace', MessageSquare], ['marketing-workflows','Marketing Workflow',Target],
  ['institutions','Institutions',Building2], ['members','Users & Roles',Users], ['assistants','Assistants',Bot], ['domains', 'Domains', Network],
  ['knowledge', 'Knowledge Base', BookOpen], ['tools', 'Tools & Integrations', Plug], ['providers', 'AI Providers', Settings2],
  ['history', 'Execution History', Activity], ['usage', 'Usage & Costs', CircleDollarSign], ['evaluations', 'Evaluation Lab', FlaskConical],
  ['skills', 'Skills Studio', Layers3], ['research','Research',Search], ['operations','Operations',Activity],
] as const;
type Page = typeof pages[number][0];
type CatalogSkill = Omit<Skill, 'instructions'>;
type WorkspaceConversation=Omit<Conversation,'attachments'> & {attachments?:{id:string;name:string}[]};
type ConversationDetail={conversation:WorkspaceConversation;runs:Run[];nextCursor?:string|null};
type Data = { organization?:string; assistants?:DiscoverableAssistant[]; skills: CatalogSkill[]; runs: Run[]; knowledge: Reference[]; domains:string[]; tools:typeof tools; integrations:typeof integrations; conversations:WorkspaceConversation[];
  framework?: InstitutionalFrameworkSnapshot | null;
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
  'Summarize current priorities and identify open decisions.',
  'Draft a clear update for the relevant audience.',
  'Compare available guidance and recommend practical next steps.'
];
const money = (value: number) => new Intl.NumberFormat('en-US', { style:'currency', currency:'USD', maximumFractionDigits: 6 }).format(value);
const timestamp = (date: string) => new Date(date).toLocaleString(undefined, { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' });
const getPage = () => location.hash === '#settings' ? 'providers' : pages.find(([key]) => location.hash === '#' + key)?.[0] ?? 'overview';

function Panel({ title, action, children, className = '' }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`panel ${className}`.trim()}><div className="panel-head"><h2>{title}</h2>{action}</div>{children}</section>;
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
    {runs.map(run => <tr key={run.id}><td><button className="task-link" type="button" onClick={() => open(run)}>{run.task}</button><small>{run.mode === 'fixture' ? 'Preview' : 'Provider'} · {run.invoked.length} skills</small></td><td><Status run={run}/></td><td>{timestamp(run.started)}</td></tr>)}
  </tbody></table></div> : <div className="empty"><span className="empty-icon"><Activity size={22}/></span><strong>No executions yet</strong><p>Submitted tasks and their results will appear here.</p><a className="text-link" href="#workspace">Go to AI Workspace <ArrowRight size={15}/></a></div>;
}
function RunDetails({ run, follow, compact = false }: { run: Run; follow?: () => void; compact?:boolean }) {
  const [copyNotice,setCopyNotice] = useState('');
  const output = run.sections.map(section => section.heading+'\n'+section.body+'\n'+run.sources
    .filter(source => section.sourceIds.includes(source.id)).map(source => 'Source: '+source.title+' ('+source.kind+')').join('\n')).join('\n\n');
  return <div className="run-details">
    <div className="run-meta"><Status run={run}/> <span>{run.mode === 'fixture' ? 'Preview execution' : 'Provider execution'}</span><span>{run.duration} ms</span></div>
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
  useOpticalRelighting();
  const [page, setPage] = useState(getPage);
  const [displayPage, setDisplayPage] = useState<Page>(getPage);
  const [overviewDissipated, setOverviewDissipated] = useState(false);
  const [transitionPhase, setTransitionPhase] = useState<'stable'|'exit'|'enter'>('stable');
  const [transitionFrom,setTransitionFrom]=useState<Page|null>(null);
  const [menu, setMenu] = useState(false);
  const [manageOpen,setManageOpen]=useState(false);
  const [manageMenuStyle,setManageMenuStyle]=useState<CSSProperties>({});
  const manageDetails=useRef<HTMLDetailsElement>(null);
  const manageTrigger=useRef<HTMLElement>(null);
  const manageMenu=useRef<HTMLDivElement>(null);
  const [manageAssistants,setManageAssistants]=useState(false);
  const [manageDomains,setManageDomains]=useState(false);
  const [domainToOpen,setDomainToOpen]=useState('');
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
  useEffect(()=>{
    if (page==='overview') setOverviewDissipated(false);
    if (page===displayPage) {
      if (transitionPhase==='exit') { setTransitionPhase('stable'); setTransitionFrom(null); }
      return;
    }
    setTransitionFrom(displayPage);
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTransitionPhase('exit');
    const finishExit=()=>{
      setDisplayPage(page);
      setTransitionPhase('enter');
    };
    if (reduced || (displayPage==='overview' && overviewDissipated)) {
      finishExit();
      return;
    }
    // Bound the wait if WebGL cannot submit frames.
    const exitTimer=window.setTimeout(finishExit,displayPage==='overview'?1200:230);
    return ()=>window.clearTimeout(exitTimer);
  },[page,displayPage,transitionPhase,overviewDissipated]);
  useEffect(()=>{
    if(transitionPhase!=='enter')return;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const settle=window.setTimeout(()=>{setTransitionPhase('stable');setTransitionFrom(null);},reduced?0:400);
    return ()=>window.clearTimeout(settle);
  },[transitionPhase]);
  useEffect(() => {
    if (!conversationId) return;
    const controller=new AbortController();
    void refreshConversation(conversationId,controller.signal).catch(failure=>{
      if (!controller.signal.aborted) setError(message(failure));
    });
    return ()=>controller.abort();
  },[conversationId]);
  async function load() {
    try {
      const next=await api<Data>('/api/bootstrap');
      let framework:InstitutionalFrameworkSnapshot|null=null;
      if(next.settings.role==='admin'&&next.organization){
        try { framework=await api<InstitutionalFrameworkSnapshot>('/api/governance'); } catch { /* Framework metrics remain unavailable when this existing endpoint is unavailable. */ }
      }
      setData({...next,framework}); setLoadError('');
    }
    catch(error) { setLoadError(message(error)); }
  }
  useEffect(() => {
    void load();
    function navigate() {
      const nextPage = getPage();
      setPage(nextPage);
      if(nextPage!=='assistants')setManageAssistants(false);
      if(nextPage!=='domains')setManageDomains(false);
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
    document.querySelector<HTMLElement>('.spatial-primary-nav a[aria-current="page"]')?.focus();
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setMenu(false);
      document.querySelector<HTMLElement>('.shell-mobile-toggle')?.focus();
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
  const adminOnly=['skills','providers','evaluations','institutions','members'];
  const admin=data?.settings.role==='admin';
  const workspaceScenePage:Page=transitionPhase==='exit'&&page!=='overview'&&displayPage!=='overview'?page:displayPage;
  const canDisplay=!data || admin || (!adminOnly.includes(workspaceScenePage) && !(workspaceScenePage==='marketing-workflows' && data.settings.role!=='marketer'));
  const title = pages.find(item => item[0] === page)?.[1];
  useEffect(() => { document.title = title + ' · Acuity AI'; }, [title]);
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
  const mode = data?.settings.mode === 'openai' ? 'Provider execution' : 'Preview';
  const selectedAssistant = data?.assistants?.find(item => item.id === assistantId);
  const selectedSkillLabel = selection === 'auto' ? 'Automatic discovery' : data?.skills.find(item => selection.startsWith(item.name+'@'))?.metadata.title ?? 'Selected skill';
  const metered = data?.runs.flatMap(run => run.usage.map(item => ({ item,run }))) ?? [];
  const totals = metered.map(entry => entry.item);
  const estimate = totals.reduce((sum, item) => sum + item.estimate, 0);
  const intro: Partial<Record<Page,string>> = {
    workspace:'Prepare institutional work, choose its context, and review it before running.',
    'marketing-workflows':'Prepare campaigns from approved content and review each step before execution.',
    institutions:'Review institution records, lifecycle settings, and configured domains.',
    members:'Manage institution memberships, roles, and each member’s access.',
    assistants:'Find assistants by domain and review the skills, knowledge, and tools available to them.',
    skills:'Develop, validate and govern versioned institutional skills.',
    domains:'Organize shared runtime capabilities across Acuity’s institutional domains.',
    tools:'Inspect the registered tools and their integration boundaries.',
    evaluations:'Run deterministic assertions against exact approved skill versions.',
    providers:'Review provider readiness and execution settings.',
    knowledge:'Browse and manage institutional reference material.',
    history:'Review tasks, invoked skills, and execution outcomes.',
    usage:'Review model-reported token counts and estimated processing costs.',

  };
  const visiblePages=pages.filter(([key]) => admin || (!adminOnly.includes(key) && (key!=='marketing-workflows'||data?.settings.role==='marketer')));
  const commandItems:CommandItem[]=[
    ...visiblePages.map(([key,label])=>({id:'page:'+key,label,description:intro[key as Page]??'Open '+label+'.',group:['overview','workspace','marketing-workflows'].includes(key)?'Workspace':['institutions','members','domains','providers'].includes(key)?'Administration':['knowledge','tools','assistants','skills'].includes(key)?'Resources':['history','usage','evaluations'].includes(key)?'Operations':'Workspace',keywords:[key],run:()=>{location.hash=key;}})),
    ...(data?.assistants??[]).map(assistant=>({id:'assistant:'+assistant.id,label:assistant.name,description:`${assistant.domain} assistant · v${assistant.version}`,group:'Assistants',keywords:[assistant.domain],run:()=>useDashboardAssistant(assistant)})),
    ...(data?.skills??[]).map(skill=>({id:'skill:'+skill.name,label:skill.metadata.title,description:`${skill.metadata.domain} skill · v${skill.metadata.version}`,group:'Skills',keywords:[skill.name,skill.metadata.domain],run:()=>useDashboardSkill(skill)})),
    ...(data?.domains??[]).map(domain=>({id:'domain:'+domain,label:domain,description:'Open this authorized institutional domain.',group:'Domains',keywords:[domain],run:()=>{location.hash='domains';}})),
    ...(data?.framework?.domains.filter(domain=>data.domains.includes(domain.name)).flatMap(domain=>domain.framework.functions.map((fn,index)=>({
      id:`function:${domain.name}:${index}`,label:fn.department,description:`${domain.name} · ${fn.capability}`,group:'Defined functions',keywords:[domain.name,fn.capability,fn.example],run:()=>{setDomainToOpen(domain.name);location.hash='domains';}
    })))??[])
    ,...(data?.framework?.domains.filter(domain=>data.domains.includes(domain.name)).map(domain=>({
      id:`position:${domain.name}`,label:domain.framework.managerRole,description:`${domain.framework.positions} allocated position slots · ${domain.name}`,group:'Workforce positions',keywords:[domain.name,domain.framework.managerRole],run:()=>{setDomainToOpen(domain.name);location.hash='domains';}
    }))??[])
    ,...(data?.knowledge??[]).map(reference=>({id:'knowledge:'+reference.id,label:reference.title,description:`Knowledge resource · ${reference.kind}`,group:'Knowledge',keywords:[reference.kind],run:()=>{location.hash='knowledge';}}))
  ];
  const menuPage=displayPage==='overview'?displayPage:page;
  const overviewSceneVisible=displayPage==='overview';
  const overviewLeaving=transitionFrom==='overview'&&page!=='overview';
  const overviewEntering=overviewSceneVisible&&transitionPhase==='enter';
  useLayoutEffect(()=>{
    if(!manageOpen)return;
    const placeMenu=()=>{
      const trigger=manageTrigger.current?.getBoundingClientRect();
      if(!trigger)return;
      const width=Math.min(660,window.innerWidth-40);
      const left=Math.max(20,Math.min(trigger.right-width,window.innerWidth-width-20));
      setManageMenuStyle({left,top:trigger.bottom+10,width,maxHeight:`calc(100dvh - ${trigger.bottom+26}px)`});
    };
    placeMenu();
    window.addEventListener('resize',placeMenu);
    window.addEventListener('scroll',placeMenu,true);
    return()=>{window.removeEventListener('resize',placeMenu);window.removeEventListener('scroll',placeMenu,true);};
  },[manageOpen]);
  const closeManage=()=>{setManageOpen(false);if(manageDetails.current)manageDetails.current.open=false;};
  return <div className={`acuity-app${transitionPhase==='exit'?' is-transitioning-out':''}`} data-transition={transitionPhase} data-page={page}>
    <div className="acuity-atmosphere" aria-hidden="true">
      <span className="atmosphere-field atmosphere-field--one" />
      <span className="atmosphere-field atmosphere-field--two" />
      <span className="atmosphere-field atmosphere-field--three" />
    </div>
    <a className="skip" href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
    <header className="acuity-shell-header">
      <a className="acuity-shell-brand" href="#overview" aria-label="Acuity AI overview"><span className="acuity-shell-mark"><img alt="" src="/acuity-gears.svg"/></span><span>Acuity <b>AI</b><small>Spatial Intelligence OS</small></span></a>
      <button className="shell-mobile-toggle" aria-label={menu?'Close navigation':'Explore'} aria-expanded={menu} aria-controls="spatial-primary-navigation" type="button" onClick={()=>setMenu(!menu)}>{menu?<X size={18}/>:<Menu size={18}/>}<span>{menu?'Close':'Explore'}</span></button>
      <nav id="spatial-primary-navigation" className={`spatial-primary-nav${menu?' is-open':''}`} aria-label="Primary navigation" onClick={event=>{
        if(!(event.target instanceof Element)||!event.target.closest('a'))return;
        setMenu(false);
        closeManage();
      }} onKeyDown={event=>{
        if(event.key!=='Escape')return;
        if(manageOpen){closeManage();manageTrigger.current?.focus();}
      }}>
        {visiblePages.filter(([key])=>['overview','workspace','assistants','domains','knowledge','research'].includes(key)).map(([key,label,Icon])=><a key={key} href={'#'+key} aria-current={menuPage===key?'page':undefined} className={menuPage===key?'is-current':''}><Icon size={15}/><span>{label}</span></a>)}
        <details ref={manageDetails} className="spatial-manage" onToggle={event=>setManageOpen(event.currentTarget.open)}><summary ref={manageTrigger} onKeyDown={event=>{
          if(event.key!=='Enter'&&event.key!==' ')return;
          event.preventDefault();
          const disclosure=event.currentTarget.parentElement;
          if(disclosure instanceof HTMLDetailsElement)disclosure.open=!disclosure.open;
          if(!manageOpen)requestAnimationFrame(()=>manageMenu.current?.querySelector('a')?.focus());
        }}>Manage <ChevronDown size={13}/></summary></details>
      </nav>
      {createPortal(<div ref={manageMenu} className={`spatial-manage-menu spatial-manage-menu--overlay${manageOpen?' is-open':''}`} style={manageMenuStyle} aria-label="Management workspaces" aria-hidden={!manageOpen} inert={!manageOpen} onClick={event=>{
        if(event.target instanceof Element&&event.target.closest('a'))closeManage();
      }} onKeyDown={event=>{
        if(event.key==='Escape'){event.preventDefault();closeManage();manageTrigger.current?.focus();}
        if(event.key==='Tab'&&event.shiftKey&&event.target===manageMenu.current?.querySelector('a')){closeManage();manageTrigger.current?.focus();event.preventDefault();}
      }}>
          {([
            ['Institution', ['institutions', 'members']],
            ['Capabilities', ['skills', 'tools', 'providers']],
            ['Operations', ['operations','marketing-workflows', 'history', 'usage', 'evaluations']],
          ] as const).map(([group, destinations]) => {
            const links = destinations.flatMap(destination => visiblePages.filter(([key]) => key === destination));
            if (!links.length) return null;
            return <div className="spatial-manage-group" key={group} role="group" aria-label={group}>
              <span aria-hidden="true">{group}</span>
              {links.map(([key, label, Icon]) => <a key={key} href={'#'+key} aria-current={menuPage===key?'page':undefined}>
                <Icon size={15} aria-hidden="true"/>{label}
              </a>)}
            </div>;
          })}
      </div>,document.body)}
      <div className="acuity-shell-actions">
        <span className="shell-institution" title={data?.organization??'Personal workspace'}>{data?.organization??'Personal workspace'}</span>
        <button className="shell-search" type="button" onClick={()=>setCommandOpen(true)} aria-label="Search Acuity"><Search size={15}/><span>Search</span><kbd><Command size={11}/> K</kbd></button>
        {clerkHostedAuth ? <ClerkAccountControls/> : <details className="profile-menu"><summary aria-label="Account controls"><span className="profile-avatar">LO</span><span className="profile-copy"><strong>Account</strong><small>{data?.settings.role??'Account'}</small></span><ChevronDown size={13}/></summary><div className="profile-popover"><strong>{data?.organization??'Personal workspace'}</strong>{admin&&<a href="#institutions">Institution settings <ArrowUpRight size={13}/></a>}</div></details>}
      </div>
    </header>
    <main id="main" className="acuity-main" tabIndex={-1}>
      {loadError && <p className="error" role="alert">{loadError} <button type="button" onClick={load}>Retry</button></p>}
      {!data && !loadError && <p role="status">Loading Acuity AI…</p>}
      {data && <>
        <div className={`spatial-overview-layer${overviewSceneVisible?' is-active':' is-inactive'}${overviewLeaving?' is-exiting':''}${overviewEntering?' is-entering':''}`} aria-hidden={page!=='overview'} inert={page!=='overview'}>
          <Suspense fallback={<div className="overview-loading" role="status">Preparing the spatial overview…</div>}>
            <SpatialOverview embedded sharedShell onDissipated={setOverviewDissipated} departing={page!=='overview'} active={overviewSceneVisible} domains={data.domains} framework={data.framework} organization={data.organization} runCount={data.runs.length}
              assistants={(data.assistants ?? []).map(({id,name,domain})=>({id,name,domain}))}
              skills={data.skills.map(({name,metadata})=>({name,label:metadata.title,domain:metadata.domain}))}
              destinations={visiblePages.map(([key,label,icon])=>({ href: '#'+key,label,icon }))}
              onSearch={()=>setCommandOpen(true)} account={clerkHostedAuth ? <ClerkAccountControls/> : undefined}/>
          </Suspense>
        </div>
        {workspaceScenePage!=='overview' && <section key={workspaceScenePage} className={`spatial-workspace-view${transitionPhase==='exit'&&page==='overview'?' is-exiting':''}${transitionPhase==='enter'&&page==='overview'?' is-exiting':''}${transitionFrom!==null&&page==='overview'?' is-outgoing':''}${transitionFrom!==null&&workspaceScenePage===page?' is-entering':''}`} data-workspace={workspaceScenePage} aria-label={`${pages.find(item=>item[0]===workspaceScenePage)?.[1]??'Workspace'} workspace`} aria-hidden={workspaceScenePage!==page} inert={workspaceScenePage!==page}>
        {canDisplay && <>
        <div className="workspace-page-head"><div><h1>{pages.find(item=>item[0]===workspaceScenePage)?.[1]}</h1><p>{intro[workspaceScenePage]}</p></div></div>
        {workspaceScenePage === 'workspace' && <div className="workspace-grid conversation-layout">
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
          <div className="stack workspace-task-stack">
            <Panel className="workspace-task-panel optical-window" title={activeConversation?.title ?? 'New task'}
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
                <label htmlFor="task">Objective</label><textarea id="task" name="task" required maxLength={2400} rows={4} value={task}
                  onChange={event => setTask(event.target.value)} placeholder={conversationRuns.length ? 'Add the next objective…' : 'Describe the institutional work you want to complete…'}/>
                <div className="field-note">{task.length.toLocaleString()} / 2,400</div>
                <label htmlFor="selection">Skill selection</label>
                <select id="selection" value={selection} onChange={event => setSelection(event.target.value)}><option value="auto">Automatic discovery</option>
                {data.skills.map(skill => <option key={skill.name} value={skill.name+'@'+skill.metadata.version}>{skill.metadata.title} · v{skill.metadata.version}</option>)}</select>
                {parentId && <p className="context-note">Follow-up context attached <button type="button" onClick={() => setParentId(null)}>Remove</button></p>}
                {!!data.assistants?.length && <label>Assistant<select aria-label="Assistant" value={assistantId} onChange={event=>setAssistantId(event.target.value)}>
                  <option value="">Shared workspace</option>{data.assistants.map(assistant=><option key={assistant.id} value={assistant.id}>{assistant.name} · v{assistant.version}</option>)}
                </select></label>}
                {data.settings.role === 'admin' && (data.skills.some(skill => skill.approvalRequired) || data.assistants?.some(assistant=>assistant.id===assistantId && assistant.approval)) && <label className="check">
                  <input type="checkbox" checked={runApproval} onChange={event => setRunApproval(event.target.checked)}/> Approve gated skills for this run</label>}
                <aside className="workspace-context-disclosure" role="complementary" aria-label="Current task context"><details><summary>Task context · Review before run <span>{selectedAssistant?.name ?? 'Shared workspace'} · {selectedSkillLabel}</span></summary>
                  <dl><div><dt>Institution</dt><dd>{data.organization ?? 'Personal workspace'}</dd></div><div><dt>Assistant</dt><dd>{selectedAssistant?.name ?? 'Shared workspace'}</dd></div>
                    <div><dt>Domain</dt><dd>{selectedAssistant?.domain ?? data.skills.find(item=>selection===item.name+'@'+item.metadata.version)?.metadata.domain ?? 'Institution-wide'}</dd></div>
                    <div><dt>Skill</dt><dd>{selectedSkillLabel}</dd></div><div><dt>Knowledge</dt><dd>{selectedAssistant?.references.length ?? data.knowledge.length} available references</dd></div><div><dt>Execution</dt><dd>{mode} · review before run</dd></div></dl>
                </details></aside>
                {error && <p className="error" role="alert">{error}</p>}
                <div className="actions"><button type="submit" className="primary" disabled={busy || !task.trim() || Boolean(activeConversation?.archived)}>{busy ? 'Running skills…' : 'Run task'} <ArrowRight size={17}/></button>
                  {pendingRun && !cancelled && <button className="secondary" type="button" onClick={cancelRun}>Cancel execution</button>}</div>
                {busy && <span role="status">{cancelled ? 'Cancellation requested.' : 'Execution is in progress.'}</span>}
              </form>
            </Panel>
          </div>
        </div>}
        {workspaceScenePage === 'skills' && <Studio key={activeSkill} domains={data.domains} tools={[...data.tools]} initialSkill={activeSkill} refresh={load}/>}
        {workspaceScenePage === 'knowledge' && <Knowledge domains={data.domains} initial={data.knowledge} admin={data.settings.role === 'admin'} refresh={load}/>}
        {workspaceScenePage === 'tools' && <Tools tools={[...data.tools]} integrations={data.integrations}/>}
        {workspaceScenePage === 'providers' && <Providers/>}
        {workspaceScenePage==='marketing-workflows' && <MarketingWorkflow role={data.settings.role} assistants={data.assistants?.filter(item=>item.domain==='Marketing')}/> }
        {workspaceScenePage === 'operations' && <Operations/>}
        {workspaceScenePage === 'research' && <Research admin={admin}/>}
        {workspaceScenePage === 'evaluations' && <EvaluationLab onRun={load} assistants={data.assistants}/>}
        {workspaceScenePage==='assistants' && data.organization && data.settings.role==='admin' && manageAssistants
          ? <><button className="secondary discovery-back" type="button" onClick={()=>setManageAssistants(false)}>Back to assistant discovery</button><GovernanceConsole page="assistants" refresh={load}/></> : workspaceScenePage==='assistants' && <AssistantDiscovery assistants={data.assistants??[]} domains={data.domains} framework={data.framework}
              onPrepare={assistant=>useDashboardAssistant(assistant)} onPrepareSkill={(assistant,name,version)=>{
                const skill=data.skills.find(item=>item.name===name&&item.metadata.version===version);
                if(skill)useDashboardSkill(skill,assistant.id);
              }} onManage={data.settings.role==='admin'&&data.organization?()=>setManageAssistants(true):undefined}/>}
        {workspaceScenePage==='domains' && data.organization && data.settings.role==='admin' && manageDomains
          ? <><button className="secondary discovery-back" type="button" onClick={()=>setManageDomains(false)}>Back to domain directory</button><GovernanceConsole page="domains" refresh={load}/></> : workspaceScenePage==='domains' && <DomainsWorkspace data={data} initialDomain={domainToOpen} onPrepareAssistant={useDashboardAssistant} onPrepareSkill={useDashboardSkill} onManage={data.settings.role==='admin'&&data.organization?()=>setManageDomains(true):undefined}/>}
        {(['institutions','members'] as const).map(section => workspaceScenePage===section && data.organization
          && data.settings.role==='admin' ? <GovernanceConsole key={section} page={section} refresh={load}/> : null)}
        {workspaceScenePage === 'history' && <div className="stack"><Panel title="Execution log"><RunList runs={history.items ?? (history.firstPage ? data.runs : [])} open={openRun}/><CollectionNavigation {...history}/></Panel>
          {current && <Panel title="Execution details" action={<button className="icon-button" aria-label="Close execution details" onClick={() => setCurrent(null)} type="button"><X size={19}/></button>}><RunDetails run={current}/></Panel>}</div>}
        {workspaceScenePage === 'usage' && <div className="stack"><div className="metrics usage-metrics">
          <Metric icon={<Activity size={18}/>} label="Preview executions" value={String(data.runs.filter(run => run.mode === 'fixture').length)} note="No provider charges"/>
          <Metric icon={<Activity size={18}/>} label="Input tokens" value={totals.reduce((sum,item) => sum+item.input,0).toLocaleString()} note="Provider reported"/>
          <Metric icon={<Activity size={18}/>} label="Output tokens" value={totals.reduce((sum,item) => sum+item.output,0).toLocaleString()} note="Provider reported"/>
          <Metric icon={<CircleDollarSign size={18}/>} label="Estimated model cost" value={money(estimate)} note="Up to 100 recent executions"/>
          </div><Panel title="Usage ledger">{totals.length ? <div className="scroll"><table><thead><tr><th>Execution</th><th>Provider model</th><th>Input</th><th>Output</th><th>Cached</th><th>Rate date</th><th>Estimate</th></tr></thead><tbody>{metered.map(({item,run},index) => <tr key={run.id+'-'+index}><td><button className="task-link" type="button" onClick={() => openRun(run)}>{run.id.slice(0,8)}</button><small>{run.mode==='fixture'?'Preview':'Provider'} · {run.tenant ?? 'Local'}</small></td><td>{item.model}</td><td>{item.input}</td><td>{item.output}</td><td>{item.cached ?? '—'}</td><td>{item.rateDate}</td><td>{money(item.estimate)}</td></tr>)}</tbody></table></div> : <p className="section-pad muted">No provider usage recorded. Preview executions make no provider calls.</p>}<p className="section-pad muted">Estimates use configured model rates. Provider billing and external tool charges are not included.</p></Panel>{data.settings.role==='admin' && <UsageReport/>}</div>}
        <footer><span>Acuity AI · {data.organization??'Personal workspace'}</span><span><i/> {mode}</span></footer>
        </>}
        {!canDisplay && <p className="error" role="alert">This page requires an authorized role.</p>}
        </section>}
      </>}
      </main>
    <CommandPalette open={commandOpen} items={commandItems} onClose={()=>setCommandOpen(false)}/>
  </div>;
}

function Metric({ icon, label, value, note }: { icon: ReactNode; label: string; value: string; note: string }) {
  return <div className="metric"><span className="metric-label">{icon}{label}</span><strong>{value}</strong><small>{note}</small></div>;
}

function DomainsWorkspace({data,initialDomain,onManage,onPrepareAssistant,onPrepareSkill}:{
  data:Data;initialDomain?:string;onManage?:()=>void;
  onPrepareAssistant(assistant:{id:string}):void;onPrepareSkill(skill:CatalogSkill):void;
}){
  const [relationships,setRelationships]=useState(false);
  const [query,setQuery]=useState('');
  const [selected,setSelected]=useState(initialDomain??'');
  const [tab,setTab]=useState<'functions'|'positions'|'assistants'|'skills'>('functions');
  useEffect(()=>{if(initialDomain)setSelected(initialDomain);},[initialDomain]);
  const records=(data.framework?.domains??[]).filter(domain=>data.domains.includes(domain.name));
  const visible=data.domains.filter(domain=>{
    const record=records.find(item=>item.name===domain);
    return !query.trim()||[domain,...(record?.framework.functions??[]).flatMap(fn=>[fn.department,fn.capability,fn.example])]
      .some(value=>value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  });
  const active=visible.includes(selected)?selected:visible[0]??'';
  const record=records.find(item=>item.name===active);
  const assigned=record?.framework.positions??null;
  const functions=record?.framework.functions??[];
  const domainAssistants=(data.assistants??[]).filter(item=>item.domain===active);
  const domainSkills=data.skills.filter(item=>item.metadata.domain===active);
  const assignments=Object.entries(data.framework?.organization.frameworkAssignments??{})
    .flatMap(([key,value])=>{
      const prefix=`${active}:position:`;
      if(!key.startsWith(prefix))return [];
      const slot=Number(key.slice(prefix.length));
      if(!Number.isInteger(slot)||slot<1)return [];
      const assistant=domainAssistants.find(item=>item.id===value.assistant);
      return [{slot,user:value.user,assistant:assistant?.name??(value.assistant?'Assigned assistant':'Unassigned')}];
    }).sort((left,right)=>left.slot-right.slot);
  const tabs=[['functions','Functions'],['positions','Positions'],['assistants','Assistants'],['skills','Skills']] as const;
  const activateTab=(key:(typeof tabs)[number][0])=>setTab(key);
  return <div className="domain-workspace">
    <section className="domains-optical-window optical-window" aria-label="Institutional domain explorer">
    <div className="domain-directory-bar"><label className="domain-workspace-search"><Search size={15}/><span className="visually-hidden">Search domains and defined functions</span><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search domains and functions"/></label>{onManage&&<button className="secondary" type="button" onClick={onManage}>Manage domain access</button>}</div>
    <RelationshipMode enabled={relationships} onChange={setRelationships}/>
    <div className="domain-workspace-grid"><nav className="domain-workspace-list" aria-label="Institutional domains">{visible.map(domain=><button type="button" key={domain} aria-current={active===domain?'true':undefined} onClick={()=>setSelected(domain)}><span>{domain}</span><small>{records.find(item=>item.name===domain)?.framework.functions.length??'—'} functions</small></button>)}{!visible.length&&<p className="muted section-pad">No matching domains.</p>}</nav>
      {active&&<section className="domain-workspace-detail" aria-label={`${active} domain details`}><div className="domain-workspace-title"><div><span className="eyebrow">Institutional domain</span><h2>{active}</h2></div>{record&&<span className="domain-configured">Framework configured</span>}</div>
        <div className="domain-config-metrics"><div><small>Defined functions</small><strong>{record?functions.length:'Unavailable'}</strong></div><div><small>Allocated positions</small><strong>{record?assigned:'Unavailable'}</strong></div><div><small>Configured assistants</small><strong>{data.assistants?.filter(item=>item.domain===active).length??0}</strong></div><div><small>Available skills</small><strong>{data.skills.filter(item=>item.metadata.domain===active).length}</strong></div></div>
        {!record&&<p className="framework-unavailable">Framework definitions are unavailable for this identity. Domain access, functions and position quantities are not inferred from skill counts.</p>}
        {relationships?<CapabilityRelationships key={active} subject={active} groups={[
          {label:'Defined functions',nodes:functions.map((fn,index)=>({id:'function:'+index,label:fn.department,detail:fn.capability+' · '+fn.example}))},
          {label:'Allocated positions',nodes:assignments.map(item=>({id:'position:'+item.slot,label:'Position '+item.slot,detail:item.user??item.assistant})),empty:record?assigned+' allocated slots. No individual mappings available.':'Allocation data unavailable.'},
          {label:'Configured assistants',nodes:domainAssistants.map(item=>({id:'assistant:'+item.id,label:item.name,detail:'Version '+item.version,prepare:()=>onPrepareAssistant(item)}))},
          {label:'Available skills',nodes:domainSkills.map(item=>({id:'skill:'+item.name+'@'+item.metadata.version,label:item.metadata.title||item.name,detail:'Version '+item.metadata.version,prepare:()=>onPrepareSkill(item)}))}
        ]}/>:<>
        <div className="domain-tabs" role="tablist" aria-label={`${active} domain information`} onKeyDown={event=>{
          if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
          event.preventDefault();
          const current=tabs.findIndex(([key])=>key===tab);
          const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(current+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
          const key=tabs[next][0]; activateTab(key); event.currentTarget.querySelector<HTMLElement>(`[data-domain-tab="${key}"]`)?.focus();
        }}>{tabs.map(([key,label])=><button key={key} id={`domain-tab-${key}`} data-domain-tab={key} type="button" role="tab" aria-selected={tab===key} aria-controls="domain-tabpanel" tabIndex={tab===key?0:-1} onClick={()=>activateTab(key)}>{label}</button>)}</div>
        <div className="domain-tabpanel" id="domain-tabpanel" role="tabpanel" aria-labelledby={`domain-tab-${tab}`}>
          {tab==='functions'&&<section className="defined-function-list"><div className="defined-function-heading"><h3>Defined functions</h3><span>{record?functions.length:'Unavailable'}</span></div>{record&&functions.map((fn,index)=><details key={`${fn.department}-${index}`}><summary><span>{fn.department}</span><small>{fn.capability}</small></summary><p>{fn.example}</p></details>)}{record&&!functions.length&&<p className="muted">No functions are defined for this domain.</p>}{!record&&<p className="muted">Function definitions are not available for this identity.</p>}</section>}
          {tab==='positions'&&<section className="domain-data-list"><div className="defined-function-heading"><h3>Workforce allocations</h3><span>{assigned??'Unavailable'}</span></div>{record&&<p className="domain-position-note"><strong>{record.framework.managerRole}</strong><span>{assigned} allocated position slots</span></p>}{record&&assignments.length>0?<div className="scroll"><table><thead><tr><th>Slot</th><th>Assigned to</th><th>Status</th></tr></thead><tbody>{assignments.map(item=><tr key={item.slot}><td>{item.slot}</td><td>{item.user??item.assistant}</td><td>{item.user||item.assistant?'Assigned':'Unassigned'}</td></tr>)}</tbody></table></div>:<p className="muted">{record?'The registry provides an aggregate allocation count; it has no individual assignment records to display.':'Position details are not available for this identity.'}</p>}</section>}
          {tab==='assistants'&&<section className="domain-data-list"><div className="defined-function-heading"><h3>Configured assistants</h3><span>{domainAssistants.length}</span></div>{domainAssistants.length?<ul>{domainAssistants.map(item=><li key={item.id}><strong>{item.name}</strong><span>v{item.version} · {item.approval?'Approval required':'Available'}</span></li>)}</ul>:<p className="muted">No assistants are configured for this domain.</p>}</section>}
          {tab==='skills'&&<section className="domain-data-list"><div className="defined-function-heading"><h3>Available skills</h3><span>{domainSkills.length}</span></div>{domainSkills.length?<ul>{domainSkills.map(item=><li key={item.name}><strong>{item.metadata.title||item.name}</strong><span>v{item.metadata.version}</span></li>)}</ul>:<p className="muted">No skills are available for this domain.</p>}</section>}
        </div></>}
      </section>}
    </div>
    </section>
    {record&&<p className="framework-readonly-note">Function definitions and workforce position quantities are currently read-only: the existing persistent registry exposes no supported create, edit, archive or quantity mutation endpoint.</p>}
  </div>;
}

createRoot(document.getElementById('root')!).render(clerkHostedAuth
  ? <ClerkHostedRoot renderApp={organizationId=><App key={organizationId}/>}/>
  : <App/>);
