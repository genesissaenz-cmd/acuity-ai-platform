import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, ArrowDown, ArrowRight, BookOpen, ChevronRight, CircleDollarSign, Compass, FilePenLine, FlaskConical, Layers3, LayoutGrid, Menu, MessageSquare, Plus, Settings2, Target, X } from 'lucide-react';
import type { Skill } from '../server/skills.ts';
import type { Run } from '../server/store.ts';
import type { Source } from '../server/provider.ts';
import './style.css';

const pages = [
  ['overview', 'Overview', LayoutGrid], ['workspace', 'AI Workspace', MessageSquare],
  ['skills', 'Skills Library', Layers3], ['knowledge', 'Knowledge Base', BookOpen],
  ['history', 'Execution History', Activity], ['usage', 'Usage & Costs', CircleDollarSign],
  ['settings', 'Settings', Settings2],
] as const;
type Page = typeof pages[number][0];
type CatalogSkill = Omit<Skill, 'instructions'>;
type Data = { skills: CatalogSkill[]; runs: Run[]; knowledge: Source[];
  settings: { mode: Run['mode']; model: string; dailyCap: number; role: string } };
const examples = [
  'Research the Northbridge territory and identify outreach opportunities.',
  'Plan a Northbridge enrollment campaign and draft an email.',
  'Draft a blog outline and social copy for an information session.'
];
const money = (value: number) => new Intl.NumberFormat('en-US', { style:'currency', currency:'USD', maximumFractionDigits: 6 }).format(value);
const timestamp = (date: string) => new Date(date).toLocaleString(undefined, { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' });
const getPage = () => pages.find(([key]) => location.hash === '#' + key)?.[0] ?? 'overview';

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'Request failed.');
  return data as T;
}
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
function RunDetails({ run, follow }: { run: Run; follow?: () => void }) {
  return <div className="run-details">
    <div className="run-meta"><Status run={run}/> <span>{run.mode === 'fixture' ? 'Fixture execution' : 'OpenAI execution'}</span><span>{run.duration} ms</span></div>
    <h3>{run.task}</h3>
    {run.error && <p className="error" role="alert">{run.error}</p>}
    <dl className="audit"><dt>Invoked skills</dt><dd>{run.invoked.join(' → ') || 'Pending'}</dd><dt>Tools</dt><dd>{run.tools.join(', ') || 'None'}</dd>
      <dt>Usage</dt><dd>{run.usage.length ? run.usage.reduce((sum, item) => sum + item.input + item.output, 0).toLocaleString() + ' tokens · ' + money(run.usage.reduce((sum, item) => sum + item.estimate, 0)) + ' estimated' : 'No billable usage recorded'}</dd></dl>
    {run.sections.map(section => <article className="result" key={section.heading}><h4>{section.heading}</h4><p>{section.body}</p>
      {run.sources.filter(source => section.sourceIds.includes(source.id)).map(source => <details key={source.id}><summary>{source.title} <small>{source.kind}</small></summary><p>{source.body}</p></details>)}</article>)}
    {follow && run.status === 'completed' && <button className="secondary" type="button" onClick={follow}>Use as follow-up context <ArrowDown size={15}/></button>}
  </div>;
}

function App() {
  const [page, setPage] = useState(getPage);
  const [menu, setMenu] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [task, setTask] = useState('');
  const [selection, setSelection] = useState('auto');
  const [current, setCurrent] = useState<Run | null>(null);
  const [parentId, setParentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [activeSkill, setActiveSkill] = useState('');
  const [knowledgeFilter, setKnowledgeFilter] = useState('');
  async function load() {
    try { setData(await api<Data>('/api/bootstrap')); setLoadError(''); }
    catch { setLoadError('The sandbox is unavailable. Check that the local server is running.'); }
  }
  useEffect(() => {
    void load();
    function navigate() {
      setPage(getPage());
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
  const title = pages.find(item => item[0] === page)?.[1];
  useEffect(() => { document.title = title + ' · Acuity AI Sandbox'; }, [title]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const run = await api<Run>('/api/runs', { method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ task, selection, parentId }) });
      setCurrent(run);
      if (run.status === 'completed') { setTask(''); setParentId(null); }
      await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Execution failed.'); }
    finally { setBusy(false); }
  }
  function openRun(run: Run) { setCurrent(run); location.hash = 'history'; }
  function openSkill(name: string) { setActiveSkill(name); location.hash = 'skills'; }
  const mode = data?.settings.mode === 'openai' ? 'OpenAI enabled' : 'Fixture mode';
  const totals = data?.runs.flatMap(run => run.usage) ?? [];
  const estimate = totals.reduce((sum, item) => sum + item.estimate, 0);
  const intro: Partial<Record<Page,string>> = {
    workspace:'Submit an enrollment task, combine skills, and review the results.',
    skills:'Browse the versioned skills available to the shared runtime.',
    knowledge:'Inspect reference material available to the sandbox.',
    history:'Review tasks, invoked skills, and execution outcomes.',
    usage:'Review model-reported token counts and estimated processing costs.',
    settings:'View the provider and security settings for this local environment.'
  };
  return <div className="shell">
    <a className="skip" href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
    <aside className={'sidebar ' + (menu ? 'open' : '')} aria-label="Sidebar">
      <a className="brand" href="#overview"><span className="brand-mark"><i/><i/><i/></span><span>Acuity <b>AI</b><small>Agent Runtime Platform</small></span></a>
      <nav aria-label="Primary navigation"><p>WORKSPACE</p>{pages.map(([key,label,Icon], index) => <div key={key}>
        {index === 4 && <p>ADMINISTRATION</p>}
        <a className={page === key ? 'selected' : ''} aria-current={page === key ? 'page' : undefined} href={'#'+key}><Icon size={18}/>{label}</a>
      </div>)}</nav>
      <div className="sidebar-bottom"><div className="avatar">DO</div><div><strong>Demo Organization</strong><small>Local operator</small></div></div>
    </aside>
    <div className="surface">
      <header className="topbar"><div className="crumb"><button className="icon-button menu-toggle" aria-label={menu ? 'Close navigation' : 'Open navigation'} aria-expanded={menu} type="button" onClick={() => setMenu(!menu)}>{menu ? <X size={22}/> : <Menu size={22}/>}</button><span>Sandbox</span><ChevronRight size={14}/><strong>{title}</strong></div><span className="environment"><i/> Local environment</span></header>
      <main id="main" tabIndex={-1}>
      {loadError && <p className="error" role="alert">{loadError} <button type="button" onClick={load}>Retry</button></p>}
      {!data && !loadError && <p role="status">Loading sandbox…</p>}
      {data && <>
        <div className="page-head"><div><h1>{page === 'overview' ? 'Platform Overview' : title}</h1><p>{page === 'overview' ? 'Monitor your local AI runtime, marketing skills, and task activity.' : intro[page]}</p></div>
          {page === 'overview' && <a className="primary" href="#workspace"><Plus size={18}/> New task</a>}
        </div>
        {page === 'overview' && <>
          <section className="hero"><div className="hero-art" aria-hidden="true"><span/><span/><span/><span/><span/><span/></div><div className="hero-content"><span className="hero-label"><FlaskConical size={15}/> SANDBOX V1</span><h2>AI for enrollment operations</h2><p>Research territories, plan campaigns, and draft enrollment content with a shared, skills-first runtime.</p><a href="#workspace">Open AI Workspace <ArrowRight size={17}/></a></div></section>
          <div className="metrics">
            <Metric icon={<Layers3 size={18}/>} label="Registered skills" value={String(data.skills.length)} note="Marketing & enrollment"/>
            <Metric icon={<Activity size={18}/>} label="Executions" value={String(data.runs.length)} note="Up to 100 recent tasks"/>
            <Metric icon={<BookOpen size={18}/>} label="Knowledge sources" value={String(data.knowledge.length)} note="Approved synthetic references"/>
            <Metric icon={<CircleDollarSign size={18}/>} label="Estimated model cost" value={money(estimate)} note={mode}/>
          </div>
          <div className="overview-grid">
            <Panel title="Recent executions" action={<a className="text-link" href="#history">View history <ArrowRight size={15}/></a>}><RunList runs={data.runs.slice(0,4)} open={openRun}/></Panel>
            <Panel title="Available skills" action={<a className="text-link" href="#skills">View library <ArrowRight size={15}/></a>}>
              {data.skills.map(skill => <button key={skill.name} className="skill-row" type="button" onClick={() => openSkill(skill.name)}><SkillIcon name={skill.name}/><span><strong>{skill.metadata.title}</strong><small>{skill.metadata.domain} · v{skill.metadata.version}</small></span><ChevronRight size={16}/></button>)}
            </Panel>
          </div>
        </>}
        {page === 'workspace' && <div className="workspace-grid">
          <div className="stack">
            <Panel title="New task" action={<span className="mode"><i/>{mode}</span>}>
              <form onSubmit={submit} className="form">
                <label htmlFor="task">Task brief</label><textarea id="task" name="task" required maxLength={2400} rows={6} value={task} onChange={event => setTask(event.target.value)} placeholder="Describe the territory, campaign goal, or draft you need…"/>
                <div className="field-note">{task.length.toLocaleString()} / 2,400</div>
                <label htmlFor="selection">Skill selection</label>
                <select id="selection" value={selection} onChange={event => setSelection(event.target.value)}><option value="auto">Automatic discovery</option>
                {data.skills.map(skill => <option key={skill.name} value={skill.name}>{skill.metadata.title}</option>)}</select>
                {parentId && <p className="context-note">Follow-up context attached <button type="button" onClick={() => setParentId(null)}>Remove</button></p>}
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit" className="primary" disabled={busy || !task.trim()}>{busy ? 'Running skills…' : 'Run task'} <ArrowRight size={17}/></button>
                {busy && <span role="status">Execution is in progress.</span>}
              </form>
            </Panel>
            <Panel title="Execution result">{current ? <RunDetails run={current} follow={() => { setParentId(current.id); document.getElementById('task')?.focus(); }}/> : <p className="section-pad muted">Your structured result and sources will appear here.</p>}</Panel>
          </div>
          <div className="stack">
            <Panel title="Example tasks">{examples.map(example => <button type="button" key={example} className="example" onClick={() => { setTask(example); document.getElementById('task')?.focus(); }}>{example}<ArrowRight size={16}/></button>)}</Panel>
            <Panel title="Conversation history">{data.runs.length ? data.runs.map(run => <button key={run.id} type="button" className="example" onClick={() => setCurrent(run)}><span>{run.task}<small>{timestamp(run.started)}</small></span><ChevronRight size={15}/></button>) : <p className="section-pad muted">No conversation history yet.</p>}</Panel>
          </div>
        </div>}
        {page === 'skills' && <Panel title="Registered application skills">{data.skills.map(skill => <details className="library-item" key={skill.name} open={activeSkill === skill.name} onToggle={event => { if (event.currentTarget.open) setActiveSkill(skill.name); }}>
          <summary><SkillIcon name={skill.name}/><span><strong>{skill.metadata.title}</strong><small>{skill.description}</small></span><span className="version">v{skill.metadata.version}</span></summary>
          <dl className="audit">{(['domain','status','owner','roles','input','output','tools','knowledge','approvals','evaluation'] as const).map(field => <div key={field}><dt>{field}</dt><dd>{skill.metadata[field]}</dd></div>)}</dl>
          <a href="#workspace" className="secondary" onClick={() => setSelection(skill.name)}>Use skill <ArrowRight size={15}/></a>
        </details>)}</Panel>}
        {page === 'knowledge' && <Panel title="Reference materials">
          <div className="section-pad"><label htmlFor="knowledge-search">Search references</label><input id="knowledge-search" type="search" value={knowledgeFilter} onChange={event => setKnowledgeFilter(event.target.value)} placeholder="Search by title or content"/></div>
          {data.knowledge.filter(source => (source.title+' '+source.body).toLowerCase().includes(knowledgeFilter.toLowerCase())).map(source => <details className="library-item" key={source.id}><summary><span className="skill-icon"><BookOpen size={19}/></span><span><strong>{source.title}</strong><small>{source.kind}</small></span></summary><p>{source.body}</p></details>)}
          {!data.knowledge.some(source => (source.title+' '+source.body).toLowerCase().includes(knowledgeFilter.toLowerCase())) && <p className="section-pad muted">No references match your search.</p>}
          <p className="section-pad muted">The library contains synthetic references approved for sandbox use. Task briefs are user-provided context. External research is unavailable.</p>
        </Panel>}
        {page === 'history' && <div className="stack"><Panel title="Execution log"><RunList runs={data.runs} open={openRun}/></Panel>
          {current && <Panel title="Execution details" action={<button className="icon-button" aria-label="Close execution details" onClick={() => setCurrent(null)} type="button"><X size={19}/></button>}><RunDetails run={current}/></Panel>}</div>}
        {page === 'usage' && <div className="stack"><div className="metrics usage-metrics">
          <Metric icon={<Activity size={18}/>} label="Input tokens" value={totals.reduce((sum,item) => sum+item.input,0).toLocaleString()} note="Provider reported"/>
          <Metric icon={<Activity size={18}/>} label="Output tokens" value={totals.reduce((sum,item) => sum+item.output,0).toLocaleString()} note="Provider reported"/>
          <Metric icon={<CircleDollarSign size={18}/>} label="Estimated model cost" value={money(estimate)} note="Up to 100 recent executions"/>
          </div><Panel title="Usage ledger">{totals.length ? <div className="scroll"><table><thead><tr><th>Model</th><th>Input</th><th>Output</th><th>Rate date</th><th>Estimate</th></tr></thead><tbody>{totals.map((item,index) => <tr key={index}><td>{item.model}</td><td>{item.input}</td><td>{item.output}</td><td>{item.rateDate}</td><td>{money(item.estimate)}</td></tr>)}</tbody></table></div> : <p className="section-pad muted">No provider usage recorded. Fixture executions make no billable calls.</p>}<p className="section-pad muted">Estimates use configured model rates. Provider billing and external tool charges are unavailable in this sandbox.</p></Panel></div>}
        {page === 'settings' && <Panel title="Runtime configuration"><div className="section-pad"><dl className="audit"><dt>Provider mode</dt><dd>{mode}</dd><dt>Model</dt><dd>{data.settings.model}</dd><dt>Daily estimate cap</dt><dd>{data.settings.mode === 'openai' ? money(data.settings.dailyCap) + ' per UTC day' : 'Fixture mode incurs no model charges'}</dd><dt>Role</dt><dd>{data.settings.role}</dd><dt>External actions</dt><dd>Disabled</dd></dl><p className="muted">Configure the server using <code>.env.example</code> as a template and restart it to apply changes.</p></div></Panel>}
        <footer><span>Acuity AI Sandbox</span><span><i/> {mode}</span></footer>
      </>}
      </main>
    </div>
  </div>;
}

function Metric({ icon, label, value, note }: { icon: ReactNode; label: string; value: string; note: string }) {
  return <div className="metric"><span className="metric-label">{icon}{label}</span><strong>{value}</strong><small>{note}</small></div>;
}

createRoot(document.getElementById('root')!).render(<App/>);
