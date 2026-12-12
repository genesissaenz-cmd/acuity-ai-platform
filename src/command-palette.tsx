import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Command, Search, X } from 'lucide-react';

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
  const groups=useMemo(()=>{
    const term=query.trim().toLocaleLowerCase();
    const result=new Map<string,CommandItem[]>();
    for(const item of items){
      if(term && ![item.label,item.description,item.group,...(item.keywords??[])]
        .some(value=>value.toLocaleLowerCase().includes(term)))continue;
      const group=result.get(item.group);
      if(group)group.push(item);
      else result.set(item.group,[item]);
    }
    return [...result.entries()];
  },[items,query]);
  const filtered=groups.flatMap(([,groupItems])=>groupItems);
  useEffect(()=>setActiveIndex(0),[query]);
  function execute(item:CommandItem){onClose();item.run();}
  const itemId=(item:CommandItem)=>`command-${item.id.replace(/[^a-zA-Z0-9_-]/g,'-')}`;
  function moveSelection(step:number){
    if(!filtered.length)return;
    const next=(activeIndex+step+filtered.length)%filtered.length;
    setActiveIndex(next);
    document.getElementById(itemId(filtered[next]))?.scrollIntoView({block:'nearest'});
  }
  return <dialog ref={dialogRef} className="command-dialog" aria-label="Search Acuity" onCancel={event=>{event.preventDefault();onClose();}}
    onClose={()=>{if(open)onClose();}} onClick={event=>{if(event.target===dialogRef.current)onClose();}}>
    <div className="command-dialog-head"><span><Search size={17}/> Search Acuity</span><button type="button" className="command-close" aria-label="Close search" onClick={onClose}><X size={17}/></button></div>
    <label className="command-input-wrap"><span className="visually-hidden">Find a destination or institutional record</span>
      <input ref={inputRef} type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Find a page, record, assistant, function, position, or skill"
        aria-activedescendant={filtered[activeIndex]?itemId(filtered[activeIndex]):undefined}
        onKeyDown={event=>{
          if(event.key==='ArrowDown'&&filtered.length){event.preventDefault();moveSelection(1);}
          else if(event.key==='ArrowUp'&&filtered.length){event.preventDefault();moveSelection(-1);}
          else if(event.key==='Enter'&&filtered[activeIndex]){event.preventDefault();execute(filtered[activeIndex]);}
        }}/>
      <Command size={17}/>
    </label>
    <div className="command-results" aria-label="Search results">
      {groups.map(([group,groupItems])=><section className="command-group" key={group} aria-label={group}>
        <h2>{group}</h2>{groupItems.map(item=>{const index=filtered.indexOf(item);return <button id={itemId(item)} key={item.id} type="button"
          className={'command-result'+(index===activeIndex?' is-active':'')} onMouseEnter={()=>setActiveIndex(index)} onClick={()=>execute(item)}>
          <span><strong>{item.label}</strong><em>{item.description}</em></span><ArrowRight size={15}/>
        </button>;})}
      </section>)}
      {!filtered.length&&<p className="command-no-results">No matching pages, assistants, or skills.</p>}
    </div>
    <p className="command-hint">Choose a result to open its workspace.</p>
  </dialog>;
}
