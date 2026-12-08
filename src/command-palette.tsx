import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Command, Search } from 'lucide-react';

export type CommandItem={id:string;label:string;description:string;group:string;keywords?:string[];run:()=>void};

export function CommandPalette({open,items,onClose}:{open:boolean;items:CommandItem[];onClose:()=>void}){
  const dialogRef=useRef<HTMLDialogElement>(null);
  const inputRef=useRef<HTMLInputElement>(null);
  const [query,setQuery]=useState('');
  const [activeIndex,setActiveIndex]=useState(0);
  useEffect(()=>{
    const dialog=dialogRef.current;if(!dialog)return;
    if(open&&!dialog.open){setQuery('');setActiveIndex(0);dialog.showModal();requestAnimationFrame(()=>inputRef.current?.focus());}
    else if(!open&&dialog.open)dialog.close();
  },[open]);
  const filtered=useMemo(()=>{
    const term=query.trim().toLocaleLowerCase();
    return items.filter(item=>!term||[item.label,item.description,item.group,...(item.keywords??[])]
      .some(value=>value.toLocaleLowerCase().includes(term)));
  },[items,query]);
  useEffect(()=>setActiveIndex(0),[query]);
  function execute(item:CommandItem){onClose();item.run();}
  const groups=useMemo(()=>{
    const result=new Map<string,CommandItem[]>();
    filtered.forEach(item=>result.set(item.group,[...(result.get(item.group)??[]),item]));
    return [...result.entries()];
  },[filtered]);
  return <dialog ref={dialogRef} className="command-dialog" aria-label="Search Acuity" onCancel={event=>{event.preventDefault();onClose();}}
    onClose={()=>{if(open)onClose();}} onClick={event=>{if(event.target===dialogRef.current)onClose();}}>
    <div className="command-dialog-head"><span><Search size={17}/> Search Acuity</span><kbd>ESC</kbd></div>
    <label className="command-input-wrap"><span className="visually-hidden">Find a page, assistant, or skill</span>
      <input ref={inputRef} type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Find a page, assistant, or skill"
        aria-activedescendant={filtered[activeIndex]?`command-${filtered[activeIndex].id.replace(/[^a-zA-Z0-9_-]/g,'-')}`:undefined}
        onKeyDown={event=>{
          if(event.key==='ArrowDown'&&filtered.length){event.preventDefault();setActiveIndex(index=>(index+1)%filtered.length);}
          else if(event.key==='ArrowUp'&&filtered.length){event.preventDefault();setActiveIndex(index=>(index-1+filtered.length)%filtered.length);}
          else if(event.key==='Enter'&&filtered[activeIndex]){event.preventDefault();execute(filtered[activeIndex]);}
        }}/>
      <Command size={17}/>
    </label>
    <div className="command-results" role="list" aria-label="Search results">
      {groups.map(([group,groupItems])=><section className="command-group" key={group} aria-label={group}>
        <h2>{group}</h2>{groupItems.map(item=>{const index=filtered.indexOf(item);return <button id={`command-${item.id.replace(/[^a-zA-Z0-9_-]/g,'-')}`} key={item.id} type="button"
          className={'command-result'+(index===activeIndex?' is-active':'')} role="listitem" onMouseEnter={()=>setActiveIndex(index)} onClick={()=>execute(item)}>
          <span><strong>{item.label}</strong><em>{item.description}</em></span><ArrowRight size={15}/>
        </button>;})}
      </section>)}
      {!filtered.length&&<p className="command-no-results">No matching pages, assistants, or skills.</p>}
    </div>
    <p className="command-hint">Choose a result to open its workspace.</p>
  </dialog>;
}
