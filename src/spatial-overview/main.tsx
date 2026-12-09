import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, ArrowUpRight, Bot, BookOpen, Building2, ChevronDown, Command, Compass, Layers3, Menu, MessageSquare, Network, Settings2, Sparkles, X } from 'lucide-react';
import { fullDomainFixture } from '../graphics-lab/domain-fixtures.js';
import { mountSpatialNucleus, type SpatialNucleusHandle } from './nucleus-runtime.js';
import './spatial-overview.css';

type Concept = 'photonic' | 'observatory' | 'studio';
const concept = (document.documentElement.dataset.concept ?? 'photonic') as Concept;
const concepts: Record<Concept, { title: string; shortTitle: string; description: string }> = {
  photonic: { title: 'Photonic intelligence', shortTitle: 'Shared view', description: 'A connected view across the institutional framework.' },
  observatory: { title: 'Spatial observatory', shortTitle: 'Institutional scope', description: 'Explore the structure of your institution in context.' },
  studio: { title: 'Intelligence studio', shortTitle: 'Overview', description: 'A focused view of the people, functions and work around you.' },
};

const navigation = [
  { label: 'AI Workspace', href: 'http://127.0.0.1:4190/#workspace', icon: MessageSquare },
  { label: 'Assistants', href: 'http://127.0.0.1:4190/#assistants', icon: Bot },
  { label: 'Domains', href: 'http://127.0.0.1:4190/#domains', icon: Network },
  { label: 'Knowledge', href: 'http://127.0.0.1:4190/#knowledge', icon: BookOpen },
  { label: 'Institutions', href: 'http://127.0.0.1:4190/#institutions', icon: Building2 },
  { label: 'Settings', href: 'http://127.0.0.1:4190/#providers', icon: Settings2 },
];

function OverviewApp() {
  const stageRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<SpatialNucleusHandle | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [task, setTask] = useState('');
  const [message, setMessage] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [webglAvailable, setWebglAvailable] = useState(true);
  const [renderMessage, setRenderMessage] = useState('');
  const selectedDomain = useMemo(() => fullDomainFixture.find(domain => domain.id === selectedId) ?? null, [selectedId]);
  const copy = concepts[concept] ?? concepts.photonic;

  useEffect(() => {
    if (!stageRef.current || !canvasRef.current) return;
    const handle = mountSpatialNucleus(canvasRef.current, stageRef.current, concept, {
      onSelectDomain: setSelectedId,
      onReturnToOverview: () => setSelectedId(null),
      onWebglUnavailable: () => setWebglAvailable(false),
      onContextState: state => setRenderMessage(state === 'lost' ? 'The spatial view was interrupted. It will resume when the graphics context is restored.' : ''),
    });
    rendererRef.current = handle;
    return () => { handle.dispose(); rendererRef.current = null; };
  }, []);

  function returnToOverview() {
    setSelectedId(null);
    rendererRef.current?.returnToOverview();
  }

  function submitSyntheticTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!task.trim()) return;
    setMessage('Preview only. No task was sent and no AI inference was run.');
  }

  return <main className={`spatial-os concept-${concept}`} data-concept={concept}>
    <section className="spatial-stage" ref={stageRef} aria-label="Interactive institutional intelligence visualization">
      <canvas ref={canvasRef} className="nucleus-canvas" aria-label="Real-time three-dimensional intelligence nucleus. Drag to rotate; select a domain to explore." role="img" />
      <svg className="domain-leaders" data-leaders aria-hidden="true" />
      <div className="domain-annotations" data-annotations aria-label="Spatial institutional domains" />
      <nav className="domain-directory" aria-label="Institutional domains">
        <div className="directory-heading">
          <span>Institutional domains</span>
          <button type="button" onClick={returnToOverview} aria-label="Return to the overview" title="Return to overview">{selectedDomain ? <X size={15} /> : <Compass size={15} />}</button>
        </div>
        <div className="directory-list" data-domain-directory />
        <p className="directory-caption">Seven domains · framework reference</p>
      </nav>
    </section>

    <header className="overview-header">
      <a className="acuity-brand" href="http://127.0.0.1:4190/#overview" target="_blank" rel="noreferrer" aria-label="Acuity AI overview in the existing application">
        <span className="brand-mark"><img src="/acuity-gears.svg" alt="" /></span>
        <span>Acuity <b>AI</b></span>
      </a>
      <nav className={`product-navigation${mobileNavOpen ? ' is-open' : ''}`} aria-label="Product navigation">
        <a className="current" href="http://127.0.0.1:4190/#overview" target="_blank" rel="noreferrer" aria-current="page"><Layers3 size={15}/><span>Overview</span></a>
        {navigation.map(({ label, href, icon: Icon }) => <a href={href} target="_blank" rel="noreferrer" key={label} aria-label={label}>
          <Icon size={15}/><span>{label}</span><ArrowUpRight className="nav-external" size={11}/>
        </a>)}
      </nav>
      <div className="header-end">
        <span className="demo-badge"><i aria-hidden="true"/> Synthetic demo</span>
        <a className="header-settings" href="http://127.0.0.1:4190/#providers" target="_blank" rel="noreferrer" aria-label="Open settings in the existing application"><Settings2 size={17}/></a>
        <button className="mobile-nav-toggle" type="button" onClick={() => setMobileNavOpen(value => !value)} aria-label={mobileNavOpen ? 'Close product navigation' : 'Open product navigation'} aria-expanded={mobileNavOpen}>
          {mobileNavOpen ? <X size={19}/> : <Menu size={19}/>}<span>{mobileNavOpen ? 'Close' : 'Explore'}</span>
        </button>
      </div>
    </header>

    <aside className="orientation-note" aria-label="Overview description">
      <div className="orientation-icon"><Sparkles size={16}/></div>
      <div className="orientation-copy">
        <span className="section-overline">{concept === 'studio' ? 'Institutional overview' : 'Shared intelligence'}</span>
        <h1>{concept === 'photonic' ? 'One connected view.' : concept === 'observatory' ? 'See the whole institution.' : 'Work with the full picture.'}</h1>
        <p>{copy.description}</p>
      </div>
      {concept === 'photonic' && <div className="orientation-state"><i aria-hidden="true"/> Seven framework domains</div>}
    </aside>

    {concept === 'observatory' && <div className="observatory-marker" aria-hidden="true"><span>Shared intelligence</span><i/></div>}
    {concept === 'studio' && <div className="studio-caption" aria-hidden="true"><span>Institutional framework</span><b>Connected by shared intelligence</b></div>}

    <aside className={`context-inspector${selectedDomain ? ' has-selection' : ''}`} aria-live="polite" aria-label={selectedDomain ? `${selectedDomain.label} domain details` : 'Institutional framework summary'}>
      {selectedDomain ? <>
        <div className="inspector-topline"><span className={`availability-dot ${selectedDomain.availability}`} aria-hidden="true"/>
          <span>{selectedDomain.availability === 'configured' ? 'Configured sample' : selectedDomain.availability === 'unconfigured' ? 'No assistant configured' : 'Configuration not supplied'}</span>
          <button type="button" onClick={returnToOverview} aria-label="Close domain details"><X size={15}/></button>
        </div>
        <div className="inspector-title-row"><span className="section-overline">Domain</span><h2>{selectedDomain.label}</h2></div>
        <p className="domain-description">{selectedDomain.description ?? 'No domain purpose description is supplied in this framework reference.'}</p>
        <div className="domain-facts">
          <div><span>Defined functions</span><strong>{selectedDomain.definedFunctionCount}</strong></div>
          <div><span>Allocated positions</span><strong>{selectedDomain.allocatedPositions ?? '—'}</strong></div>
        </div>
        <div className="inspector-section">
          <span>Available assistants</span>
          <p>{selectedDomain.availableAssistants?.length ? selectedDomain.availableAssistants.map(item => item.label).join(', ') : 'No assistant configuration supplied.'}</p>
        </div>
        <div className="inspector-section">
          <span>Approved skills</span>
          <p>{selectedDomain.approvedSkills?.length ? selectedDomain.approvedSkills.map(item => item.label).join(', ') : 'No approved skills supplied.'}</p>
        </div>
        <div className="inspector-footer"><Activity size={14}/><span>{selectedDomain.execution ? `${selectedDomain.execution.recordedCount} recorded executions` : 'No execution information supplied'}</span></div>
        <a className="inspector-action" href="http://127.0.0.1:4190/#workspace" target="_blank" rel="noreferrer">Open AI Workspace <ArrowUpRight size={14}/></a>
      </> : <>
        <div className="inspector-topline"><span className="availability-dot configured" aria-hidden="true"/><span>Framework reference</span></div>
        <span className="section-overline">{concept === 'studio' ? 'Institutional scope' : 'A shared foundation'}</span>
        <h2>{concept === 'studio' ? 'Built around seven domains.' : 'A clear view of the whole.'}</h2>
        <p className="domain-description">The framework organizes institutional responsibilities across seven connected domains.</p>
        <div className="framework-facts">
          <div><strong>82</strong><span>defined functions</span></div>
          <div><strong>30</strong><span>allocated positions</span></div>
        </div>
        <p className="fact-footnote">Framework totals. They describe defined work and allocated workforce positions, not active assistants.</p>
        <button className="explore-prompt" type="button" onClick={() => document.querySelector<HTMLButtonElement>('.directory-entry')?.focus()}>
          Explore a domain <ChevronDown size={14}/>
        </button>
      </>}
    </aside>

    <form className={`task-composer${message ? ' has-message' : ''}`} onSubmit={submitSyntheticTask} aria-label="Synthetic task composer">
      <div className="composer-context">
        <span className="composer-symbol"><Command size={16}/></span>
        <label className="sr-only" htmlFor="task-context">Task context</label>
        <select id="task-context" value={selectedId ?? ''} onChange={event => {
          const id = event.target.value || null;
          if (id) { setSelectedId(id); rendererRef.current?.selectDomain(id); } else returnToOverview();
        }}>
          <option value="">Institution-wide context</option>
          {fullDomainFixture.map(domain => <option key={domain.id} value={domain.id}>{domain.label}</option>)}
        </select>
      </div>
      <label className="sr-only" htmlFor="task-prompt">Describe an institutional task</label>
      <textarea id="task-prompt" rows={1} maxLength={1200} value={task} onChange={event => { setTask(event.target.value); setMessage(''); }} placeholder="Describe a task for your institution…" />
      <span className="composer-separator" aria-hidden="true"/>
      <button className="composer-submit" type="submit" disabled={!task.trim()} aria-label="Preview synthetic task"><span>Preview task</span><ArrowUpRight size={16}/></button>
      <span className="composer-message" aria-live="polite">{message || 'Synthetic preview · no task is sent'}</span>
    </form>

    <div className="spatial-disclaimer" role="status"><span className="disclaimer-dot" aria-hidden="true"/>{webglAvailable ? 'Synthetic demonstration · no live inference' : '3D rendering is unavailable · domain navigation remains available'}</div>
    {(!webglAvailable || renderMessage) && <div className="render-fallback" role="status"><strong>{webglAvailable ? 'Spatial view paused' : '3D rendering is unavailable'}</strong><span>{renderMessage || 'You can still explore domains and use the local demonstration controls.'}</span></div>}
    <div className="sr-only" role="status" aria-live="polite">{webglAvailable ? 'Three-dimensional visualization ready.' : 'Three-dimensional visualization unavailable.'}</div>
    <footer className="overview-footer"><span>{copy.shortTitle}</span><span>Drag the nucleus to explore</span></footer>
  </main>;
}

const root = createRoot(document.getElementById('acuity-spatial-overview')!);
root.render(<OverviewApp />);
