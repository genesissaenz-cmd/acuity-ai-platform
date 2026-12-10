import { useEffect, useMemo, useRef, useState, type ReactNode, type FormEvent } from 'react';
import { Activity, Info, ArrowUpRight, Bot, BookOpen, Building2, ChevronDown, Command, Compass, Layers3, Menu, MessageSquare, Network, Settings2, Sparkles, X } from 'lucide-react';
import { fullDomainFixture } from '../graphics-lab/domain-fixtures.js';
import type { DomainVisualizationRecord } from '../graphics-lab/domain-contract.js';
import { mountSpatialNucleus, type SpatialNucleusHandle } from './nucleus-runtime.js';
import './spatial-overview.css';
import './optical-finishing.css';
import './instrument-layout.css';
import './blue-glass.css';
import './environment.css';

type Concept = 'photonic' | 'observatory' | 'studio';
const concept = (document.documentElement.dataset.concept ?? 'photonic') as Concept;
const concepts: Record<Concept, { title: string; shortTitle: string; description: string }> = {
  photonic: { title: 'Photonic intelligence', shortTitle: 'Shared view', description: 'A connected view across the institutional framework.' },
  observatory: { title: 'Spatial observatory', shortTitle: 'Institutional scope', description: 'Explore the structure of your institution in context.' },
  studio: { title: 'Intelligence studio', shortTitle: 'Overview', description: 'A focused view of the people, functions and work around you.' },
};

const navigation = [
  { label: 'AI Workspace', href: '#workspace', icon: MessageSquare },
  { label: 'Assistants', href: '#assistants', icon: Bot },
  { label: 'Domains', href: '#domains', icon: Network },
  { label: 'Knowledge', href: '#knowledge', icon: BookOpen },
  { label: 'Institutions', href: '#institutions', icon: Building2 },
  { label: 'Settings', href: '#providers', icon: Settings2 },
];

export type SpatialOverviewProps = {
  embedded?: boolean;
  domains?: string[];
  assistants?: Array<{ id: string; name: string; domain: string }>;
  skills?: Array<{ name: string; label: string; domain: string }>;
  organization?: string;
  runCount?: number;
  destinations?: readonly (typeof navigation)[number][];
  onSearch?: () => void;
  account?: ReactNode;
};

export function SpatialOverview({ embedded = false, domains, assistants = [], skills = [], organization, destinations, onSearch, account }: SpatialOverviewProps) {
  const stageRef = useRef<HTMLElement>(null);
  const overviewRef = useRef<HTMLElement>(null);
  const productNavigationRef = useRef<HTMLElement>(null);
  const navigationToggleRef = useRef<HTMLButtonElement>(null);
  const managementRef = useRef<HTMLDetailsElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<SpatialNucleusHandle | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [task, setTask] = useState('');
  const [message, setMessage] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [webglAvailable, setWebglAvailable] = useState(true);
  const [renderMessage, setRenderMessage] = useState('');
  const domainRecords = useMemo<DomainVisualizationRecord[]>(() => {
    const allowed = domains ? new Set(domains) : null;
    return fullDomainFixture.filter(domain => !allowed || allowed.has(domain.label)).map(domain => {
      if (!embedded) return domain;
      const availableAssistants = assistants.filter(item => item.domain === domain.label).map(item => ({ id: item.id, label: item.name }));
      const approvedSkills = skills.filter(item => item.domain === domain.label).map(item => ({ id: item.name, label: item.label }));
      return { ...domain, availableAssistants, approvedSkills,
        availability: availableAssistants.length || approvedSkills.length ? 'configured' : 'unconfigured' };
    });
  }, [assistants, domains, embedded, skills]);
  const selectedDomain = useMemo(() => domainRecords.find(domain => domain.id === selectedId) ?? null, [domainRecords, selectedId]);
  const copy = concepts[concept] ?? concepts.photonic;
  const showStudies = !embedded && new URLSearchParams(location.search).get('study') === '1';
  const material = new URLSearchParams(location.search).get('material');
  const treatment = new URLSearchParams(location.search).get('treatment') === 'graphite' ? 'graphite' : 'photonic';
  const geometry = new URLSearchParams(location.search).get('geometry') ?? 'organic';
  const headerStudy = new URLSearchParams(location.search).get('nav');
  const header = headerStudy === 'integrated' || headerStudy === 'workspace' ? headerStudy : 'floating';
  const primary = ['#workspace', '#assistants', '#domains', '#knowledge'];
  const links = destinations ?? navigation;
  const workspaceHref = embedded ? '#workspace' : 'http://127.0.0.1:4190/#workspace';
  const overviewHref = embedded ? '#overview' : 'http://127.0.0.1:4190/#overview';
  const settingsHref = embedded ? '#providers' : 'http://127.0.0.1:4190/#providers';
  const studyHref = (key: string, value: string) => {
    const params = new URLSearchParams(location.search);
    params.set(key, value);
    return `${location.pathname}?${params.toString()}`;
  };

  useEffect(() => {
    if (!stageRef.current || !canvasRef.current) return;
    const handle = mountSpatialNucleus(canvasRef.current, stageRef.current, concept, {
      onSelectDomain: setSelectedId,
      onReturnToOverview: () => setSelectedId(null),
      onWebglUnavailable: () => setWebglAvailable(false),
      onContextState: state => setRenderMessage(state === 'lost' ? 'The spatial view was interrupted. It will resume when the graphics context is restored.' : ''),
    }, domainRecords);
    rendererRef.current = handle;
    return () => { handle.dispose(); rendererRef.current = null; };
  }, [domainRecords]);

  useEffect(() => {
    if (mobileNavOpen) productNavigationRef.current?.querySelector('a')?.focus();
  }, [mobileNavOpen]);

  function returnToOverview() {
    setSelectedId(null);
    rendererRef.current?.returnToOverview();
  }

  function submitSyntheticTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!task.trim()) return;
    if (embedded) {
      sessionStorage.setItem('acuity.workspace.draft', task);
      if (selectedDomain) sessionStorage.setItem('acuity.workspace.domain', selectedDomain.label);
      else sessionStorage.removeItem('acuity.workspace.domain');
      location.hash = '#workspace';
      return;
    }
    setMessage('Draft ready. Continue in AI Workspace to review it.');
  }

  return <main ref={overviewRef} id="overview-content" tabIndex={-1} className={`spatial-os concept-${concept} treatment-${treatment}`} data-concept={concept} data-treatment={treatment} data-material={material === 'obsidian' || material === 'previous' ? material : 'glass'}>
    <a className="spatial-skip-link" href="#overview-content" onClick={event => { event.preventDefault(); overviewRef.current?.focus(); }}>Skip to content</a>
    <header className={`overview-header header-${header}`} onKeyDown={event => {
      if (event.key !== 'Escape') return;
      const management = managementRef.current;
      if (management?.open) {
        management.open = false;
        management.querySelector('summary')?.focus();
      } else if (mobileNavOpen) {
        setMobileNavOpen(false);
        navigationToggleRef.current?.focus();
      }
    }}>
      <a className="acuity-brand" href={overviewHref} aria-label="Acuity AI overview">
        <span className="brand-mark"><img src="/acuity-gears.svg" alt="" /></span>
        <span>Acuity <b>AI</b><small className="brand-subtitle">Spatial Intelligence OS</small></span>
      </a>
      {showStudies && <nav className="treatment-switch" aria-label="Interface treatment">
        <a href={studyHref('treatment', 'photonic')} aria-current={treatment === 'photonic' ? 'page' : undefined}>Photonic</a>
        <a href={studyHref('treatment', 'graphite')} aria-current={treatment === 'graphite' ? 'page' : undefined}>Graphite</a>
      </nav>}
      <nav ref={productNavigationRef} className={`product-navigation${mobileNavOpen ? ' is-open' : ''}`} aria-label="Product navigation" id="overview-product-navigation" onClick={event => {
        if (!(event.target instanceof Element) || !event.target.closest('a')) return;
        if (managementRef.current) managementRef.current.open = false;
        if (mobileNavOpen) {
          setMobileNavOpen(false);
          navigationToggleRef.current?.focus();
        }
      }}>
        <a className="current" href={overviewHref} aria-current="page"><Layers3 size={15}/><span>Overview</span></a>
        {links.filter(item => primary.includes(item.href)).map(({ label, href, icon: Icon }) => <a href={embedded ? href : `http://127.0.0.1:4190/${href}`} target={embedded ? undefined : '_blank'} rel={embedded ? undefined : 'noreferrer'} key={label} aria-label={label}>
          <Icon size={15}/><span>{label}</span>{!embedded && <ArrowUpRight className="nav-external" size={11}/>}
        </a>)}
        <details ref={managementRef} className="spatial-management">
          <summary>Manage <ChevronDown size={12}/></summary>
          <div>{links.filter(item => item.href !== '#overview' && !primary.includes(item.href)).map(item =>
            <a key={item.href} href={embedded ? item.href : `http://127.0.0.1:4190/${item.href}`}>{item.label}</a>)}</div>
        </details>
      </nav>
      <div className="header-end">
        <span className="demo-badge" title={organization}><i aria-hidden="true"/> {organization ?? 'Synthetic demo'}</span>
        {onSearch && <button className="spatial-search" type="button" onClick={onSearch} aria-label="Search Acuity"><Command size={14}/> K</button>}
        {account ?? (links.some(item => item.href === '#providers') && <a className="header-settings" href={settingsHref} aria-label="Open settings"><Settings2 size={17}/></a>)}
        <button ref={navigationToggleRef} aria-controls="overview-product-navigation" className="mobile-nav-toggle" type="button" onClick={() => {
          if (mobileNavOpen && managementRef.current) managementRef.current.open = false;
          setMobileNavOpen(!mobileNavOpen);
        }} aria-label={mobileNavOpen ? 'Close product navigation' : 'Open product navigation'} aria-expanded={mobileNavOpen}>
          {mobileNavOpen ? <X size={19}/> : <Menu size={19}/>}<span>{mobileNavOpen ? 'Close' : 'Explore'}</span>
        </button>
      </div>
    </header>

    <aside className="orientation-note" aria-label="Overview description">
      <div className="orientation-icon" aria-hidden="true"><Sparkles size={16}/></div>
      <div className="orientation-copy">
        <span className="section-overline">{concept === 'studio' ? 'Institutional overview' : 'Shared intelligence'}</span>
        <h1>{concept === 'photonic' ? 'Institutional intelligence' : concept === 'observatory' ? 'See the whole institution.' : 'Work with the full picture.'}</h1>
        <p>{copy.description}</p>
      </div>
      {concept === 'photonic' && <div className="orientation-state"><i aria-hidden="true"/> {domainRecords.length} authorized domains</div>}
      {showStudies && <nav className="geometry-switch" aria-label="Nucleus geometry study">
        <span>Geometry</span>
        <a href={studyHref('geometry', 'photonic')} aria-current={geometry === 'photonic' ? 'page' : undefined}>Pure photonic</a>
        <a href={studyHref('geometry', 'organic')} aria-current={geometry === 'organic' ? 'page' : undefined}>Controlled organic</a>
        <a href={studyHref('geometry', 'legacy')} aria-current={geometry === 'legacy' ? 'page' : undefined}>Previous form</a>
      </nav>}
    </aside>

    <section className="spatial-stage" ref={stageRef} aria-label="Interactive institutional intelligence visualization">
      <canvas ref={canvasRef} className="nucleus-canvas" aria-label="Real-time three-dimensional intelligence nucleus. Drag to rotate; select a domain to explore." role="img" />
      <svg className="domain-leaders" data-leaders aria-hidden="true" />
      <div className="domain-annotations" data-annotations aria-label="Spatial institutional domains" />
      {(!webglAvailable || renderMessage) && <div className="render-fallback" role="status"><strong>{webglAvailable ? 'Spatial view paused' : '3D rendering is unavailable'}</strong><span>{renderMessage || 'You can still explore domains and use the local demonstration controls.'}</span></div>}
      <nav className="domain-directory" aria-label="Institutional domains">
        <div className="directory-heading">
          <span>Institutional domains</span>
          <button type="button" onClick={returnToOverview} aria-label="Return to the overview" title="Return to overview">{selectedDomain ? <X size={15} /> : <Compass size={15} />}</button>
        </div>
        <div className="directory-list" data-domain-directory />
        {!webglAvailable && <div className="directory-list">{domainRecords.map(domain =>
          <button type="button" className="directory-entry" key={domain.id} aria-pressed={selectedId === domain.id}
            onClick={() => setSelectedId(domain.id)}><span className="directory-label">{domain.label}</span>
            <span className="directory-count">{domain.definedFunctionCount} functions</span><ArrowUpRight size={12} aria-hidden="true"/></button>)}</div>}
        <p className="directory-caption">{domainRecords.length} authorized domains</p>
      </nav>
    </section>

    {concept === 'observatory' && <div className="observatory-marker" aria-hidden="true"><span>Shared intelligence</span><i/></div>}
    {concept === 'studio' && <div className="studio-caption" aria-hidden="true"><span>Institutional framework</span><b>Connected by shared intelligence</b></div>}

    <aside className={`context-inspector${selectedDomain ? ' has-selection' : ''}`} aria-live="polite" aria-label={selectedDomain ? `${selectedDomain.label} domain details` : 'Institutional framework summary'}>
      <div className="inspector-readout">
      {selectedDomain ? <>
        <div className="inspector-topline"><span className={`availability-dot ${selectedDomain.availability}`} aria-hidden="true"/>
          <span>{selectedDomain.availability === 'configured' ? 'Configured' : selectedDomain.availability === 'unconfigured' ? 'Not configured' : 'Configuration not supplied'}</span>
          <button type="button" onClick={returnToOverview} aria-label="Close domain details"><X size={15}/></button>
        </div>
        <div className="inspector-title-row"><h2 key={selectedDomain.id}>{selectedDomain.label}</h2></div>
        {selectedDomain.description && <p className="domain-description">{selectedDomain.description}</p>}
        <div className="domain-facts">
          <div><span>Defined functions</span><strong>{selectedDomain.definedFunctionCount}</strong></div>
          <div><span>Allocated positions</span><strong>{selectedDomain.allocatedPositions ?? '—'}</strong></div>
        </div>
        {(selectedDomain.availableAssistants?.length || selectedDomain.approvedSkills?.length) ? <details className="inspector-capabilities">
          <summary>Configured capabilities <ChevronDown size={13}/></summary>
          {selectedDomain.availableAssistants?.length ? <div className="inspector-section"><span>Assistants</span><p>{selectedDomain.availableAssistants.map(item => item.label).join(', ')}</p></div> : null}
          {selectedDomain.approvedSkills?.length ? <div className="inspector-section"><span>Approved skills</span><p>{selectedDomain.approvedSkills.map(item => item.label).join(', ')}</p></div> : null}
        </details> : null}
        {selectedDomain.execution && <div className="inspector-footer"><Activity size={14}/><span>{selectedDomain.execution.recordedCount} recorded executions</span></div>}

      </> : <>
        <div className="inspector-topline"><Layers3 size={17} aria-hidden="true"/><span>Framework summary</span></div>

        <h2>Framework at a glance</h2>
        <p className="domain-description">{domainRecords.length} authorized domains</p>
        <div className="framework-facts">
          <div><strong>{domainRecords.reduce((sum, domain) => sum + domain.definedFunctionCount, 0)}</strong><span>defined functions</span></div>
          <div><strong>{domainRecords.reduce((sum, domain) => sum + (domain.allocatedPositions ?? 0), 0)}</strong><span>allocated positions</span></div>
        </div>
        <p className="fact-footnote"><Info size={16} aria-hidden="true"/> <span>Allocated positions are defined workforce roles, not active assistants.</span></p>
      </>}
      </div>
      <div className="inspector-controls">
        {selectedDomain ? <a className="inspector-action" href={workspaceHref}>Open AI Workspace <ArrowUpRight size={14}/></a> :
          <button className="explore-prompt" type="button" onClick={() => document.querySelector<HTMLButtonElement>('.directory-entry')?.focus()}>
            Explore a domain <ArrowUpRight size={14}/>
          </button>}
      </div>
    </aside>

    <form className={`task-composer${embedded ? ' embedded-workspace' : ''}${message ? ' has-message' : ''}`} onSubmit={submitSyntheticTask} aria-label="Institutional task composer">
      <div className="composer-input-surface">
        <div className="composer-context">
          <span className="dock-context-label" aria-hidden="true">Task context</span>
          <label className="sr-only" htmlFor="task-context">Task context</label>
          <select id="task-context" value={selectedId ?? ''} onChange={event => {
            const id = event.target.value || null;
            if (id) { setSelectedId(id); rendererRef.current?.selectDomain(id); } else returnToOverview();
          }}>
            <option value="">Institution-wide</option>
            {domainRecords.map(domain => <option key={domain.id} value={domain.id}>{domain.label}</option>)}
          </select>
        </div>
        <label className="sr-only" htmlFor="task-prompt">Describe an institutional task</label>
        <textarea id="task-prompt" rows={1} maxLength={1200} value={task} onChange={event => { setTask(event.target.value); setMessage(''); }} onKeyDown={event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} placeholder="What would you like to accomplish?" />
      </div>

      <button className="composer-submit" type="submit" disabled={!task.trim()} aria-label="Review task: Continue to AI Workspace" title="Review in AI Workspace"><ArrowUpRight size={16} aria-hidden="true"/></button>
      <span className="composer-message" aria-live="polite">{message}</span>
    </form>

    <div className="spatial-disclaimer" role="status"><span className="disclaimer-dot" aria-hidden="true"/>{webglAvailable ? 'Synthetic demonstration · no live inference' : '3D rendering is unavailable · domain navigation remains available'}</div>
    <div className="sr-only" role="status" aria-live="polite">{webglAvailable ? 'Three-dimensional visualization ready.' : 'Three-dimensional visualization unavailable.'}</div>
    <footer className="overview-footer"><span>{copy.shortTitle}</span><span>Drag the nucleus to explore</span></footer>
  </main>;
}
