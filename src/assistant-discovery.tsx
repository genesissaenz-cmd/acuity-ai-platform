import { CapabilityRelationships, RelationshipMode } from './capability-relationships.js';
import { useMemo, useState } from 'react';
import { ArrowUpRight, Bot, BookOpen, Search, ShieldCheck, Wrench } from 'lucide-react';
import type { InstitutionalFrameworkSnapshot } from './institutional-data.js';

export type DiscoverableAssistant={
  id:string;name:string;version:number;approval:boolean;domain:string;description:string;
  skills:{name:string;title:string;version:string}[];tools:{id:string;name:string}[];references:{id:string;title:string;kind:string}[];
};

export function AssistantDiscovery({assistants,domains,framework,onPrepare,onPrepareSkill,onManage}:{
  assistants:DiscoverableAssistant[];domains:string[];framework?:InstitutionalFrameworkSnapshot|null;
  onPrepare(assistant:DiscoverableAssistant):void;onPrepareSkill?(assistant:DiscoverableAssistant, name:string, version:string):void;onManage?:()=>void;
}){
  const [relationships,setRelationships]=useState(false);
  const [query,setQuery]=useState('');
  const [domainFilter,setDomainFilter]=useState('all');
  const [selectedId,setSelectedId]=useState('');
  const filtered=useMemo(()=>assistants.filter(assistant=>{
    const term=query.trim().toLocaleLowerCase();
    return (domainFilter==='all'||assistant.domain===domainFilter)
      &&(!term||[assistant.name,assistant.domain,assistant.description,...assistant.skills.map(item=>item.title)]
        .some(value=>value.toLocaleLowerCase().includes(term)));
  }),[assistants,domainFilter,query]);
  const selected=filtered.find(item=>item.id===selectedId)??filtered[0]??null;
  const assignedPositions=selected&&framework?.organization.frameworkAssignments
    ? framework.domains.filter(domain=>domains.includes(domain.name)&&domain.name===selected.domain).flatMap(domain=>
      Array.from({length:domain.framework.positions},(_,index)=>({domain:domain.name,index:index+1,assignment:framework.organization.frameworkAssignments?.[`${domain.name}:position:${index+1}`]}))
        .filter(item=>item.assignment?.assistant===selected.id).map(item=>`${item.domain} · ${item.index}`))
    : [];

  return <div className="assistant-discovery"><section className="assistant-optical-window optical-window" aria-label="Assistant directory">
    <div className="assistant-directory-tools">
      <label className="assistant-search"><Search size={16}/><span className="visually-hidden">Search assistants</span><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Find an assistant or capability"/></label>
      <label className="assistant-domain-filter"><span>Domain</span><select aria-label="Filter assistants by domain" value={domainFilter} onChange={event=>setDomainFilter(event.target.value)}><option value="all">All accessible domains</option>{domains.map(domain=><option key={domain} value={domain}>{domain}</option>)}</select></label>
      {onManage&&<button className="secondary" type="button" onClick={onManage}>Manage assistants</button>}
    </div>
    <RelationshipMode enabled={relationships} onChange={setRelationships}/>
    {assistants.length===0 ? <div className="assistant-empty"><Bot size={25}/><strong>No assistants are available</strong><p>Configured assistants for your accessible domains will appear here.</p></div> :
      filtered.length===0 ? <div className="assistant-empty"><Search size={23}/><strong>No assistants match</strong><p>Try a different name, capability or domain.</p></div> :
      <div className="assistant-discovery-grid">
        <nav className="assistant-results" aria-label="Available assistants">
          {filtered.map(assistant=><button key={assistant.id} type="button" className={`assistant-result${selected?.id===assistant.id?' is-selected':''}`} aria-pressed={selected?.id===assistant.id} onClick={()=>setSelectedId(assistant.id)}>
            <span className="assistant-result-mark"><Bot size={17}/></span><span className="assistant-result-copy"><strong>{assistant.name}</strong><small>{assistant.domain} · v{assistant.version}</small></span><ArrowUpRight size={14}/>
          </button>)}
        </nav>
        {selected&&relationships&&<CapabilityRelationships key={selected.id} subject={selected.name} prepare={()=>onPrepare(selected)} groups={[
          {label:'Institutional domain',nodes:[{id:'domain',label:selected.domain,detail:'The domain this assistant is configured to support.'}]},
          {label:'Assigned skills',nodes:selected.skills.map(skill=>({id:'skill:'+skill.name+'@'+skill.version,label:skill.title,detail:'Version '+skill.version,prepare:onPrepareSkill?()=>onPrepareSkill(selected,skill.name,skill.version):undefined}))},
          {label:'Knowledge references',nodes:selected.references.map(item=>({id:'reference:'+item.id,label:item.title,detail:item.kind}))},
          {label:'Available tools',nodes:selected.tools.map(item=>({id:'tool:'+item.id,label:item.name,detail:'Available to '+selected.name+'.'}))},
          {label:'Defined functions',nodes:[],empty:'No direct function mapping is available for this assistant.'}
        ]}/>}
        {selected&&!relationships&&<aside className="assistant-detail optical-window" aria-label={`${selected.name} details`}>
          <div className="assistant-detail-heading"><span className="assistant-detail-mark"><Bot size={20}/></span><div><p>{selected.domain}</p><h2>{selected.name}</h2><span>Version {selected.version}</span></div></div>
          <p className="assistant-description">{selected.description||'No assistant description is available.'}</p>
          <div className="assistant-availability"><span className="assistant-status-dot"/>{selected.approval?'Requires approval for gated runs':'Available in your workspace'}</div>
          {assignedPositions.length>0&&<section className="assistant-detail-section"><h3>Assigned positions</h3><ul>{assignedPositions.map(position=><li key={position}>{position}</li>)}</ul></section>}
          <section className="assistant-detail-section"><h3>Skills <span>{selected.skills.length}</span></h3>{selected.skills.length?<ul>{selected.skills.map(skill=><li key={skill.name}>{skill.title}<small>v{skill.version}</small></li>)}</ul>:<p>No accessible skills are assigned.</p>}</section>
          <section className="assistant-detail-section"><h3>Knowledge <span>{selected.references.length}</span></h3>{selected.references.length?<ul>{selected.references.map(reference=><li key={reference.id}><BookOpen size={13}/>{reference.title}<small>{reference.kind}</small></li>)}</ul>:<p>No accessible knowledge sources are assigned.</p>}</section>
          <section className="assistant-detail-section"><h3>Tools <span>{selected.tools.length}</span></h3>{selected.tools.length?<ul>{selected.tools.map(tool=><li key={tool.id}><Wrench size={13}/>{tool.name}</li>)}</ul>:<p>No tools are available to this assistant.</p>}</section>
          <button className="primary assistant-prepare" type="button" onClick={()=>onPrepare(selected)}>Prepare a task <ArrowUpRight size={15}/></button>
        </aside>}
      </div>}
  </section></div>;
}
