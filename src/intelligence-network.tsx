import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowUpRight, BookOpen, BriefcaseBusiness, Building2, ChevronRight,
  CircleHelp, Compass, GraduationCap, HeartHandshake, Landmark, Layers3, Network, Search, UsersRound, Workflow,
  type LucideIcon
} from 'lucide-react';
import type { Skill } from '../server/skills.ts';
import type { Run } from '../server/store.ts';
import { api } from './client.ts';

type CatalogSkill=Omit<Skill,'instructions'>;
type AssistantSummary={id:string;name:string;version:number;approval:boolean;domain:string};
type FrameworkFunction={department:string;capability:string;example:string};
type DomainRecord={name:string;functions:number;managers:number;skills:string[];references:string[];tools:string[];recentRuns:number;
  framework:{managerRole:string;positions:number;functions:FrameworkFunction[]}};
type GovernanceOverview={domains:DomainRecord[];organization:{governance:string;domains:string[]}};
type DomainStatus='available'|'unavailable'|'executing';
type IntegrationSummary={name:string;status:string};
type DomainItem={name:string;functions?:number;positions?:number;managerRole?:string;functionsList?:FrameworkFunction[];
  skills:CatalogSkill[];assistants:AssistantSummary[];activeRuns:number;status:DomainStatus};

const domainIcons:Record<string,LucideIcon>={
  Administrative:Landmark,'Teacher & Staff':GraduationCap,Student:UsersRound,Operational:Workflow,
  Marketing:BriefcaseBusiness,Parent:HeartHandshake,Stakeholder:Building2
};
const orbitAnchors=[
  {x:50,y:5},{x:81,y:22},{x:90,y:52},{x:77,y:83},{x:50,y:94},{x:20,y:82},{x:10,y:47}
];
const toTime=(value:string)=>new Date(value).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});

export function IntelligenceNetwork({role,organization,domains,skills,assistants,runs,integrations,onOpenSkill,onUseSkill,onUseAssistant,onOpenRun,onRefresh,onManageDomains}: {
  role:string;organization?:string;domains:string[];skills:CatalogSkill[];assistants:AssistantSummary[];runs:Run[];
  integrations:IntegrationSummary[];onOpenSkill:(skill:CatalogSkill)=>void;onUseSkill:(skill:CatalogSkill,assistantId?:string)=>void;
  onUseAssistant:(assistant:AssistantSummary)=>void;onOpenRun:(run:Run)=>void;onRefresh:()=>void;onManageDomains:()=>void
}) {
  const admin=role==='admin';
  const [mode,setMode]=useState<'network'|'directory'>('network');
  const [selectedDomain,setSelectedDomain]=useState('Marketing');
  const [selectedAssistant,setSelectedAssistant]=useState('');
  const [search,setSearch]=useState('');
  const [governance,setGovernance]=useState<GovernanceOverview|null>(null);
  const [governanceState,setGovernanceState]=useState<'loading'|'ready'|'unavailable'>(admin?'loading':'ready');
  const [reducedMotion,setReducedMotion]=useState(false);

  useEffect(()=>{
    if(!admin)return;
    const controller=new AbortController();
    void api<GovernanceOverview>('/api/governance',{signal:controller.signal}).then(value=>{
      setGovernance(value);setGovernanceState('ready');
    }).catch(()=>{if(!controller.signal.aborted)setGovernanceState('unavailable');});
    return ()=>controller.abort();
  },[admin]);
  useEffect(()=>{
    const query=window.matchMedia('(prefers-reduced-motion: reduce)');
    const update=()=>setReducedMotion(query.matches);
    update();query.addEventListener('change',update);
    return ()=>query.removeEventListener('change',update);
  },[]);

  const accessibleNames=useMemo(()=>admin
    ? domains
    : [...new Set([...skills.map(skill=>skill.metadata.domain),...assistants.map(assistant=>assistant.domain)])],
  [admin,domains,skills,assistants]);
  const activeRuns=runs.filter(run=>run.status==='queued'||run.status==='running');
  const skillDomains=new Map(skills.map(skill=>[skill.name,skill.metadata.domain]));
  const domainItems:DomainItem[]=accessibleNames.map(name=>{
    const framework=admin?governance?.domains.find(item=>item.name===name):undefined;
    const domainSkills=skills.filter(skill=>skill.metadata.domain===name);
    const domainAssistants=assistants.filter(assistant=>assistant.domain===name);
    const activeForDomain=activeRuns.filter(run=>runDomainNames(run,skillDomains).includes(name)).length;
    return {name,functions:framework?.framework.functions.length,positions:framework?.framework.positions,managerRole:framework?.framework.managerRole,
      functionsList:framework?.framework.functions,skills:domainSkills,assistants:domainAssistants,activeRuns:activeForDomain,
      status:activeForDomain?'executing':domainSkills.length||domainAssistants.length?'available':'unavailable'};
  });
  const chosen=domainItems.find(item=>item.name===selectedDomain)??domainItems[0];
  const chosenAssistant=chosen?.assistants.find(item=>item.id===selectedAssistant);
  const visibleDomains=domainItems.filter(item=>{
    if(!search.trim())return true;
    const query=search.trim().toLocaleLowerCase();
    return [item.name,item.managerRole,...(item.functionsList??[]).flatMap(fn=>[fn.department,fn.capability]),
      ...item.skills.flatMap(skill=>[skill.metadata.title,skill.description]),...item.assistants.map(assistant=>assistant.name)]
      .some(value=>value?.toLocaleLowerCase().includes(query));
  });
  const integrationCount=integrations.length;
  const connectedCount=integrations.filter(item=>item.status!=='Disconnected').length;
  const totalFunctions=governance?.domains.reduce((sum,item)=>sum+item.framework.functions.length,0)??0;
  const totalPositions=governance?.domains.reduce((sum,item)=>sum+item.framework.positions,0)??0;

  function selectDomain(name:string){setSelectedDomain(name);setSelectedAssistant('');}

  return <section className="intelligence-dashboard" aria-label={admin?'Institution intelligence dashboard':'Personal intelligence workspace'}>
    <div className="command-heading">
      <div>
        <h1>{admin?'Institutional intelligence':'My intelligence workspace'}</h1>
        <p>{admin?'Explore governed capabilities across your institution.':'Open the assistants and skills available to your account.'}</p>
      </div>
      <div className="command-heading-actions">
        <div className="mode-switch" role="tablist" aria-label="Dashboard view">
          <button role="tab" aria-selected={mode==='network'} type="button" onClick={()=>setMode('network')}><Network size={16}/> Network</button>
          <button role="tab" aria-selected={mode==='directory'} type="button" onClick={()=>setMode('directory')}><BookOpen size={16}/> Directory</button>
        </div>
        <a className="primary dashboard-primary" href="#workspace"><ArrowUpRight size={17}/> New task</a>
      </div>
    </div>

    <div className="institution-line">
      <span className="institution-name"><span className="institution-symbol"><Building2 size={16}/></span>{organization??'Personal workspace'}</span>
      <span className="scope-note">{admin?'Administrator access':'Personal access'} · {accessibleNames.length} available domain{accessibleNames.length===1?'':'s'}</span>
      {admin&&governanceState==='ready'&&<span className="framework-summary">{domainItems.length} domains · {totalFunctions} defined functions · {totalPositions} allocated positions</span>}
      {admin&&governanceState==='unavailable'&&<span className="scope-note">Framework details unavailable</span>}
    </div>

    <div className="intelligence-layout">
      <section className="network-region" aria-label={mode==='network'?'Acuity Intelligence Network':'Institutional capability directory'}>
        <div className="region-heading">
          <div><h2>{mode==='network'?'Acuity Intelligence Network':'Capability directory'}</h2>
            <p>{mode==='network'?'One shared governed runtime, connected to authorized domains.':'Search the same authorized domains, assistants and skills.'}</p></div>
          <span className={'execution-indicator'+(activeRuns.length?' is-active':'')} role="status">
            <i/>{activeRuns.length?`${activeRuns.length} active execution${activeRuns.length===1?'':'s'}`:'No active executions'}
          </span>
        </div>
        {mode==='network' ? <NetworkScene domains={domainItems} selected={chosen?.name??''} reducedMotion={reducedMotion}
          onSelect={selectDomain}/> : <Directory domains={visibleDomains} selected={chosen?.name??''} search={search} onSearch={setSearch} onSelect={selectDomain} admin={admin}/>}
        {mode==='directory'&&<div className="directory-domain-index" aria-label="Select a domain">
          {domainItems.map(item=><button key={item.name} type="button" aria-pressed={item.name===chosen?.name} onClick={()=>selectDomain(item.name)}>{item.name}</button>)}
        </div>}
        {mode==='network'&&<div className="domain-index" aria-label="Available domains">
          {domainItems.map(item=><button key={item.name} type="button" data-domain={item.name} className={item.name===chosen?.name?'selected':''}
            aria-pressed={item.name===chosen?.name} onClick={()=>selectDomain(item.name)}>
            <DomainGlyph name={item.name}/><span>{item.name}</span><small>{admin?`${item.functions??'—'} functions`:item.skills.length+' skills'}</small>
          </button>)}
        </div>}
        <div className="network-legend">
          <span><i className="legend-dot available"/>Available</span><span><i className="legend-dot unavailable"/>Not configured</span>
          <span><i className="legend-dot executing"/>Executing</span>
          <span className="network-footnote">Motion is ambient; execution states use recorded activity.</span>
        </div>
      </section>

      <aside className="operations-rail" aria-label="Selected domain and operational activity">
        {chosen ? <>
          <section className="inspector-section domain-inspector" aria-labelledby="domain-inspector-title">
            <div className="inspector-kicker"><span className="inspector-glyph"><DomainGlyph name={chosen.name}/></span>
              <span className={'capability-state '+chosen.status}><i/>{chosen.status==='executing'?'Executing':chosen.status==='available'?'Available':'Not configured'}</span>
            </div>
            <div className="domain-title-row"><div><p className="muted-label">Selected domain</p><h2 id="domain-inspector-title">{chosen.name}</h2></div>
              {admin&&<button className="icon-button inspector-link" type="button" aria-label="Manage institutional domains" onClick={onManageDomains}><ArrowUpRight size={17}/></button>}
            </div>
            {admin&&chosen.managerRole&&<p className="manager-role">{chosen.managerRole}</p>}
            <div className="domain-metadata">
              {admin&&chosen.functions!==undefined&&<span><strong>{chosen.functions}</strong> defined functions</span>}
              {admin&&chosen.positions!==undefined&&<span><strong>{chosen.positions}</strong> proposed positions</span>}
              {!admin&&<span><strong>{chosen.skills.length}</strong> authorized skills</span>}
              <span><strong>{chosen.assistants.length}</strong> available assistant{chosen.assistants.length===1?'':'s'}</span>
            </div>
            {admin&&chosen.functionsList&&<details className="function-list">
              <summary>Review defined functions <ChevronRight size={15}/></summary>
              <ul>{chosen.functionsList.map(fn=><li key={fn.department}><strong>{fn.department}</strong><span>{fn.capability}</span></li>)}</ul>
              <p>Framework functions describe responsibilities; they are not separate AI agents.</p>
            </details>}
            {admin&&governance?.organization.governance&&<p className="governance-note"><CircleHelp size={14}/>{governance.organization.governance}</p>}
          </section>

          <section className="inspector-section capability-deck" aria-labelledby="capability-title">
            <div className="section-title-line"><div><p className="muted-label">Authorized capabilities</p><h3 id="capability-title">Assistants & skills</h3></div><span>{chosen.assistants.length+chosen.skills.length}</span></div>
            {chosen.assistants.length>0&&<div className="assistant-list" aria-label="Available assistants">
              {chosen.assistants.map(assistant=><article key={assistant.id} className={'assistant-entry'+(chosenAssistant?.id===assistant.id?' is-selected':'')}>
                <button type="button" className="assistant-select" aria-pressed={chosenAssistant?.id===assistant.id} onClick={()=>setSelectedAssistant(assistant.id)}>
                  <span className="assistant-icon"><DomainGlyph name={assistant.domain}/></span><span className="assistant-copy"><strong>{assistant.name}</strong><small>v{assistant.version}{assistant.approval?' · Human approval required':''}</small></span>
                </button>
                <button className="assistant-launch" aria-label={'Open '+assistant.name+' in AI Workspace'} type="button" onClick={()=>onUseAssistant(assistant)}><ArrowUpRight size={15}/></button>
              </article>)}
            </div>}
            {chosen.skills.length>0 ? <div className="skill-deck" aria-label="Available skills">
              {chosen.skills.map(skill=><article key={skill.name} className="deck-skill">
                <span className="skill-deck-icon"><Layers3 size={16}/></span><div className="deck-skill-copy">
                  <strong>{skill.metadata.title}</strong><small>{skill.name} · v{skill.metadata.version} · {skill.metadata.status}</small>
                  <p>{skill.description}</p>
                  {skill.approvalRequired&&<span className="approval-note">Run approval required</span>}
                </div>
                <button className="skill-open" type="button" aria-label={'Open '+skill.metadata.title+' in Skills Studio'} onClick={()=>onOpenSkill(skill)}><ArrowUpRight size={15}/></button>
                <button className="skill-run" type="button" aria-label={'Use '+skill.metadata.title+' in AI Workspace'} onClick={()=>onUseSkill(skill,chosenAssistant?.id)}><ChevronRight size={16}/></button>
              </article>)}
            </div>:<p className="empty-capabilities">No approved skills are available in this domain for your account.</p>}
          </section>
        </> : <section className="inspector-section empty-inspector"><h2>No domain is available</h2><p>Your account has no authorized assistants or skills to display.</p></section>}

        <section className="inspector-section activity-section" aria-labelledby="activity-title">
          <div className="section-title-line"><div><p className="muted-label">Recorded application activity</p><h3 id="activity-title">Recent executions</h3></div>
            <button className="icon-button refresh-activity" type="button" onClick={onRefresh} aria-label="Refresh dashboard activity"><Activity size={16}/></button>
          </div>
          {runs.length?<ul className="activity-list">{runs.slice(0,4).map(run=><li key={run.id}>
            <span className={'activity-mark '+run.status}><i/></span><button type="button" className="activity-task" onClick={()=>onOpenRun(run)}>
              <strong>{run.task}</strong><small>{run.status} · {toTime(run.started)}</small>
            </button><ChevronRight size={14}/>
          </li>)}</ul>:<p className="activity-empty">No executions have been recorded for this account.</p>}
          <a className="text-link activity-history" href="#history">Open execution history <ArrowUpRight size={14}/></a>
          <div className="connection-summary"><span><i/>{connectedCount} connected</span><span>{integrationCount-connectedCount} disconnected</span>
            <a href="#tools">Integration status <ArrowUpRight size={13}/></a></div>
        </section>
      </aside>
    </div>
    {admin&&governanceState==='loading'&&<p className="dashboard-loading" role="status">Loading institutional framework…</p>}
  </section>;
}

function DomainGlyph({name}:{name:string}){
  const Icon=domainIcons[name]??Compass;
  return <Icon size={17} strokeWidth={1.7} aria-hidden="true"/>;
}

function Directory({domains,selected,search,onSearch,onSelect,admin}:{domains:DomainItem[];selected:string;search:string;onSearch:(value:string)=>void;onSelect:(name:string)=>void;admin:boolean}){
  return <div className="directory-view">
    <label className="directory-search"><Search size={16}/><span className="visually-hidden">Search authorized domains, functions, assistants, and skills</span>
      <input type="search" value={search} onChange={event=>onSearch(event.target.value)} placeholder="Search domains, functions, assistants, and skills"/>
    </label>
    <div className="directory-list" role="list" aria-label="Authorized domains">
      {domains.map(domain=><button key={domain.name} type="button" role="listitem" className={'directory-entry'+(selected===domain.name?' selected':'')}
        aria-pressed={selected===domain.name} onClick={()=>onSelect(domain.name)}>
        <span className="directory-glyph"><DomainGlyph name={domain.name}/></span><span className="directory-entry-copy"><strong>{domain.name}</strong>
          <small>{admin&&domain.functions!==undefined?`${domain.functions} defined functions · ${domain.positions} proposed positions`: `${domain.skills.length} authorized skills`}</small>
        </span><span className={'directory-state '+domain.status}>{domain.activeRuns?`${domain.activeRuns} active`:domain.status==='available'?'Available':'Not configured'}</span><ChevronRight size={15}/>
      </button>)}
      {!domains.length&&<p className="activity-empty">No authorized domains match this search.</p>}
    </div>
    {admin&&<p className="directory-footnote">The directory includes only the current institution’s framework. Allocated positions are manager-role allocations, not individual job titles.</p>}
  </div>;
}

function NetworkScene({domains,selected,reducedMotion,onSelect}:{domains:DomainItem[];selected:string;reducedMotion:boolean;onSelect:(name:string)=>void}){
  const canvasRef=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const element=canvasRef.current;if(!element)return;
    const canvas:HTMLCanvasElement=element;
    const ctx=canvas.getContext('2d');if(!ctx)return;
    let width=1,height=1,dpr=1,frame=0,last=0,visible=true,disposed=false;
    const points=particlePoints;
    const edges=particleEdges;
    function resize(){
      const box=canvas.getBoundingClientRect();width=Math.max(1,box.width);height=Math.max(1,box.height);
      dpr=Math.min(window.devicePixelRatio||1,1.5);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
      ctx!.setTransform(dpr,0,0,dpr,0,0);paint(0);
    }
    function paint(time:number){
      if(!ctx)return;
      ctx.clearRect(0,0,width,height);
      const cx=width*.5,cy=height*.52,radius=Math.min(width*.23,height*.34,182),rotation=time*.000055;
      ctx.save();
      ctx.strokeStyle='rgba(104,167,221,.22)';ctx.lineWidth=1;
      ctx.beginPath();ctx.ellipse(cx,cy,radius*1.5,radius*.52,-.18,0,Math.PI*2);ctx.stroke();
      ctx.setLineDash([3,9]);ctx.strokeStyle='rgba(104,167,221,.10)';
      ctx.beginPath();ctx.ellipse(cx,cy,radius*1.69,radius*.72,.14,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
      for(let band=1;band<=4;band++){
        const scale=Math.sin(Math.PI*band/5);
        ctx.beginPath();ctx.ellipse(cx,cy,radius*scale,radius*scale*.18,0,0,Math.PI*2);
        ctx.strokeStyle=`rgba(121,184,232,${.07+scale*.07})`;ctx.stroke();
      }
      for(let meridian=0;meridian<7;meridian++){
        const lon=meridian*Math.PI/7+rotation;
        ctx.beginPath();
        for(let step=0;step<=48;step++){
          const lat=-Math.PI/2+Math.PI*step/48;
          const x=Math.sin(lon)*Math.cos(lat),z=Math.cos(lon)*Math.cos(lat);
          const px=cx+x*radius,py=cy+Math.sin(lat)*radius*.98;
          if(step===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
          if(step===24){ctx.globalAlpha=.58+.42*z;}
        }
        ctx.strokeStyle='rgba(111,174,225,.16)';ctx.stroke();ctx.globalAlpha=1;
      }
      const projected=points.map(([x,y,z])=>{
        const rx=x*Math.cos(rotation)-z*Math.sin(rotation),rz=x*Math.sin(rotation)+z*Math.cos(rotation);
        const perspective=1+rz*.12;
        return {x:cx+rx*radius*perspective,y:cy+y*radius*perspective,z:rz};
      });
      for(const [a,b] of edges){
        const first=projected[a],second=projected[b];
        const depth=(first.z+second.z)/2;
        if(depth<-.15)continue;
        ctx.beginPath();ctx.moveTo(first.x,first.y);ctx.lineTo(second.x,second.y);
        ctx.strokeStyle=`rgba(99,174,237,${.035+Math.max(0,depth)*.13})`;ctx.lineWidth=.65;ctx.stroke();
      }
      for(const point of projected){
        const alpha=.16+Math.max(0,point.z)*.58;
        const size=point.z>.25?1.7:1.05;
        ctx.beginPath();ctx.arc(point.x,point.y,size,0,Math.PI*2);
        ctx.fillStyle=`rgba(170,216,255,${alpha})`;ctx.fill();
      }
      const glow=ctx.createRadialGradient(cx,cy,4,cx,cy,radius*.62);
      glow.addColorStop(0,'rgba(67,143,217,.25)');glow.addColorStop(.45,'rgba(43,105,170,.10)');glow.addColorStop(1,'rgba(7,20,37,0)');
      ctx.beginPath();ctx.arc(cx,cy,radius*.64,0,Math.PI*2);ctx.fillStyle=glow;ctx.fill();
      const selectedIndex=domains.findIndex(item=>item.name===selected);
      const executingIndices=domains.flatMap((item,index)=>item.status==='executing'?[index]:[]);
      for(const index of [...new Set([...executingIndices,...(selectedIndex>=0?[selectedIndex]:[])])]){
        const anchor=orbitAnchors[index%orbitAnchors.length];
        const tx=anchor.x/100*width,ty=anchor.y/100*height;
        ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(tx,ty);
        ctx.strokeStyle=domains[index]?.status==='executing'?'rgba(120,218,200,.7)':'rgba(101,181,255,.52)';
        ctx.lineWidth=domains[index]?.status==='executing'?1.6:1.1;ctx.stroke();
      }
      ctx.restore();
    }
    function draw(time:number){
      if(disposed||!visible||document.visibilityState==='hidden')return;
      if(time-last>=32){last=time;paint(time);}
      frame=requestAnimationFrame(draw);
    }
    function sync(){
      cancelAnimationFrame(frame);
      if(reducedMotion||!visible||document.visibilityState==='hidden'){paint(0);return;}
      frame=requestAnimationFrame(draw);
    }
    resize();
    const observer=new ResizeObserver(resize);observer.observe(canvas);
    const visibility=new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting??true;sync();});visibility.observe(canvas);
    const onVisibility=()=>sync();document.addEventListener('visibilitychange',onVisibility);
    if(!reducedMotion)sync();
    return ()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();visibility.disconnect();document.removeEventListener('visibilitychange',onVisibility);};
  },[domains,selected,reducedMotion]);

  return <div className={'network-scene'+(reducedMotion?' reduced-motion':'')} data-motion={reducedMotion?'reduced':'ambient'}>
    <canvas ref={canvasRef} aria-hidden="true" className="network-canvas"/>
    <div className="network-core" aria-label="Acuity shared intelligence runtime">
      <span className="core-orbit core-orbit-a"/><span className="core-orbit core-orbit-b"/>
      <span className="core-logo"><img src="/acuity-gears.svg" alt=""/></span>
      <span className="core-name">Shared intelligence</span><small>Governed runtime</small>
    </div>
    <div className="network-nodes">
      {domains.map((domain,index)=>{
        const anchor=orbitAnchors[index%orbitAnchors.length];
        const Icon=domainIcons[domain.name]??Compass;
        return <button key={domain.name} type="button" data-domain={domain.name} className={'domain-node '+domain.status+(domain.name===selected?' selected':'')}
          style={{'--node-x':anchor.x+'%','--node-y':anchor.y+'%'} as React.CSSProperties}
          aria-pressed={domain.name===selected} aria-label={`Select ${domain.name} domain, ${domain.status==='unavailable'?'not configured':domain.status}${domain.functions!==undefined?', '+domain.functions+' defined functions':''}`}
          onClick={()=>onSelect(domain.name)}>
          <span className="domain-node-icon"><Icon size={17} strokeWidth={1.7}/></span><span className="domain-node-copy"><strong>{domain.name}</strong>
            <small>{domain.status==='executing'?`${domain.activeRuns} active`:domain.skills.length?`${domain.skills.length} skills`:domain.functions!==undefined?`${domain.functions} functions`:'Not configured'}</small>
          </span>
        </button>;
      })}
    </div>
    <div className="network-caption"><span><i className="ambient-dot"/>Institutional capability map</span><span>{reducedMotion?'Motion reduced':'Ambient field'}</span></div>
  </div>;
}

function runDomainNames(run:Run,skillDomains:Map<string,string>){
  const names=new Set<string>();
  for(const skill of run.plan??[])names.add(skill.metadata.domain);
  for(const name of run.invoked){const domain=skillDomains.get(name);if(domain)names.add(domain);}
  if(run.assistant?.domain)names.add(run.assistant.domain);
  return [...names];
}

const particlePoints=Array.from({length:132},(_,index)=>{
  const y=1-2*(index+.5)/132,radius=Math.sqrt(1-y*y),angle=index*Math.PI*(3-Math.sqrt(5));
  return [Math.cos(angle)*radius,y,Math.sin(angle)*radius] as const;
});
const particleEdges=(()=>{
  const pairs=new Set<string>();
  particlePoints.forEach((point,index)=>{
    const near=particlePoints.map((candidate,target)=>({target,d:Math.hypot(point[0]-candidate[0],point[1]-candidate[1],point[2]-candidate[2])}))
      .filter(item=>item.target!==index).sort((a,b)=>a.d-b.d).slice(0,3);
    for(const item of near){const a=Math.min(index,item.target),b=Math.max(index,item.target);pairs.add(a+':'+b);}
  });
  return [...pairs].map(pair=>pair.split(':').map(Number) as [number,number]);
})();
