import { useId, useEffect, useState } from 'react';
import { api, download, message, post } from './client.ts';

const base='/api/lifecycle';
type Policy={archivedConversationDays:number|null;archivedReferenceDays:number|null};
type ExportPage={collection:string;records:unknown[];next:string|null};
const exportChoices={
  members:'Members',assistants:'Assistants',skills:'Skills',references:'References',
  evaluationScenarios:'Evaluation scenarios',evaluationResults:'Evaluation results',campaigns:'Campaigns',audit:'Audit',executionLedger:'Execution ledger'
} as const;

export function ConfirmDeletion({label,id,path,disabled=false,onDone}: {
  label:string;id:string;path:string;disabled?:boolean;onDone:()=>void|Promise<void>
}) {
  const identifier=useId();
  const [open,setOpen]=useState(false);
  const [confirmation,setConfirmation]=useState('');
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState('');
  if (!open) return <button type="button" className="secondary" disabled={disabled} onClick={()=>setOpen(true)}>{label}</button>;

  async function remove() {
    setBusy(true);
    setFailure('');
    try {
      await post(base+path,{confirmation});
    } catch(error) {
      setFailure(message(error));
      setBusy(false);
      return;
    }
    setOpen(false);
    setConfirmation('');
    setBusy(false);
    await onDone();
  }

  return <div className="stack" aria-label={label}>
    <label htmlFor={identifier}>Enter {id} to confirm permanent deletion</label>
    <input id={identifier} value={confirmation} onChange={event=>setConfirmation(event.target.value)}
      autoComplete="off" onKeyDown={event=>{if (event.key==='Enter') event.preventDefault();}}/>
    {failure && <p className="error" role="alert">{failure}</p>}
    <div className="actions">
      <button type="button" className="secondary" disabled={busy || disabled || confirmation!==id} onClick={()=>void remove()}>{label}</button>
      <button type="button" className="secondary" disabled={busy} onClick={()=>{setOpen(false);setConfirmation('');setFailure('');}}>Cancel deletion</button>
    </div>
  </div>;
}

export function InstitutionLifecycle({tenant}: {tenant:string}) {
  const [policy,setPolicy]=useState<Policy|null>(null);
  const [confirmation,setConfirmation]=useState('');
  const [collection,setCollection]=useState<keyof typeof exportChoices>('members');
  const [next,setNext]=useState<string|null>(null);
  const [page,setPage]=useState(0);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [failure,setFailure]=useState('');
  const [offboarded,setOffboarded]=useState(false);
  useEffect(()=>{
    let current=true;
    void api<Policy>(base+'/retention').then(value=>{if(current) setPolicy(value);})
      .catch(error=>{if(current) setFailure(message(error));});
    return ()=>{current=false;};
  },[tenant]);
  async function action(work:()=>Promise<void>) {
    setBusy(true);setFailure('');setNotice('');
    try { await work(); }
    catch(error) { setFailure(message(error)); }
    finally { setBusy(false); }
  }
  const enabled=!busy && confirmation===tenant && policy!==null && !offboarded;
  const edit=(key:keyof Policy,value:string)=>{
    if (policy) setPolicy({...policy,[key]:value==='' ? null : Number(value)});
  };
  async function save() {
    setPolicy(await post<Policy>(base+'/retention',{...policy,confirmation}));
    setNotice('Retention settings saved.');
  }
  async function apply() {
    const result=await post<{conversations:number;references:number;mayHaveMore:boolean}>(base+'/retention/apply',{confirmation});
    setNotice(`${result.conversations} conversations and ${result.references} references removed.${result.mayHaveMore ? ' Run retention again to check for more.' : ''}`);
  }
  async function exportPage(continuation:boolean) {
    const data=await post<ExportPage>(base+'/export',{collection,confirmation,cursor:continuation ? next : null});
    const number=continuation ? page+1 : 1;
    download(`acuity-${collection}-${number}.json`,JSON.stringify(data,null,2));
    setNext(data.next);
    setPage(number);
    setNotice(`${data.records.length} records downloaded.`);
  }
  return <section className="panel lifecycle-controls"><div className="panel-head"><h2>Data lifecycle</h2></div>
    <div className="form">
      {failure && <p className="error" role="alert">{failure}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {!offboarded && <>
        <label>Institution identifier for confirmation
          <input value={confirmation} disabled={busy} placeholder={tenant} autoComplete="off" onChange={event=>setConfirmation(event.target.value)}/>
        </label>
        {policy && <form onSubmit={event=>{event.preventDefault();if(enabled) void action(save);}} className="stack">
          <div className="form-grid">
            <label>Archived conversation retention in days
              <input type="number" min="1" max="36500" disabled={busy} value={policy.archivedConversationDays ?? ''}
                onChange={event=>edit('archivedConversationDays',event.target.value)}/></label>
            <label>Archived reference retention in days
              <input type="number" min="1" max="36500" disabled={busy} value={policy.archivedReferenceDays ?? ''}
                onChange={event=>edit('archivedReferenceDays',event.target.value)}/></label>
          </div>
          <p className="muted">Leave a period blank to disable it. Applying saved retention removes eligible archived records and derived content.</p>
          <div className="actions"><button type="submit" className="secondary" disabled={!enabled}>Save retention settings</button>
            <button type="button" className="secondary" disabled={!enabled} onClick={()=>void action(apply)}>Apply saved retention</button></div>
        </form>}
        <label>Institutional export collection
          <select value={collection} disabled={busy} onChange={event=>{setCollection(event.target.value as typeof collection);setNext(null);setPage(0);}}>
            {Object.entries(exportChoices).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <div className="actions"><button type="button" className="secondary" disabled={!enabled} onClick={()=>void action(()=>exportPage(false))}>Download export</button>
          {next && <button type="button" className="secondary" disabled={!enabled} onClick={()=>void action(()=>exportPage(true))}>Download next page</button>}</div>
        <details><summary>Offboard institution</summary>
          <p>Offboarding removes active institutional data and ends access. Export any approved records first.</p>
          <ConfirmDeletion label="Permanently offboard institution" id={tenant} path="/offboard" disabled={!enabled}
            onDone={()=>{setOffboarded(true);setNotice('Institution offboarded. Reload to clear records from this view.');window.location.reload();}}/>
        </details>
      </>}
    </div>
  </section>;
}
