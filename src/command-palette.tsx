import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Command, Search } from 'lucide-react';

export type CommandItem={id:string;label:string;description:string;group:string;keywords?:string[];run:()=>void};

export function CommandPalette({open,items,onClose}:{open:boolean;items:CommandItem[];onClose:()=>void}){
  const dialogRef=useRef<HTMLDialogElement>(null);
  const inputRef=useRef<HTMLInputElement>(null);
  const [query,setQuery]=useState('');
  useEffect(()=>{
    const dialog=dialogRef.current;if(!dialog)return;
    if(open&&!dialog.open){setQuery('');dialog.showModal();requestAnimationFrame(()=>inputRef.current?.focus());}
    else if(!open&&dialog.open)dialog.close();
  },[open]);
  const filtered=useMemo(()=>{
    const term=query.trim().toLocaleLowerCase();
    return items.filter(item=>!term||[item.label,item.description,item.group,...(item.keywords??[])]
      .some(value=>value.toLocaleLowerCase().includes(term)));
  },[items,query]);
  function execute(item:CommandItem){onClose();item.run();}
  return <dialog ref={dialogRef} className="command-dialog" aria-label="Search Acuity" onCancel={event=>{event.preventDefault();onClose();}}
    onClose={()=>{if(open)onClose();}} onClick={event=>{if(event.target===dialogRef.current)onClose();}}>
    <div className="command-dialog-head"><span><Search size={17}/> Search Acuity</span><kbd>ESC</kbd></div>
    <label className="command-input-wrap"><span className="visually-hidden">Find a page, assistant, or skill</span>
      <input ref={inputRef} type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Find a page, assistant, or skill"
        onKeyDown={event=>{if(event.key==='Enter'&&filtered[0]){event.preventDefault();execute(filtered[0]);}}}/>
      <Command size={17}/>
    </label>
    <div className="command-results" role="list" aria-label="Search results">
      {filtered.map(item=><button key={item.id} type="button" className="command-result" role="listitem" onClick={()=>execute(item)}>
        <span><small>{item.group}</small><strong>{item.label}</strong><em>{item.description}</em></span><ArrowRight size={16}/>
      </button>)}
      {!filtered.length&&<p className="command-no-results">No matching pages, assistants, or skills.</p>}
    </div>
    <p className="command-hint">Choose a result to open its workspace.</p>
  </dialog>;
}
