import { useState } from 'react';
import { api,message } from './client.ts';
import type { usageReport } from '../server/usage-report.ts';
import { CollectionNavigation } from './collection-page.tsx';

export function UsageReport() {
  const [dimension,setDimension]=useState('assistant');
  const [since,setSince]=useState(()=>new Date(Date.now()-30*86400000).toISOString().slice(0,10));
  const [basis,setBasis]=useState<{dimension:string;since:string}|null>(null);
  const [cursor,setCursor]=useState('');
  const [result,setResult]=useState<Awaited<ReturnType<typeof usageReport>>|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function load(filters:{dimension:string;since:string},after='') {
    setBusy(true);setError('');
    try {
      const query=new URLSearchParams(filters);
      if (after) query.set('cursor',after);
      setResult(await api<Awaited<ReturnType<typeof usageReport>>>('/api/usage/report?'+query));
      setBasis(filters);setCursor(after);
    } catch(error) {setError(message(error));}
    finally {setBusy(false);}
  }
  return <section className="panel"><div className="panel-head"><h2>Institution usage report</h2></div>
    <form className="form" onSubmit={event=>{
      event.preventDefault();
      void load({dimension,since});
    }}>
      <div className="form-grid"><label>Group by<select aria-label="Group by" value={dimension} onChange={event=>setDimension(event.target.value)}>
        {['assistant','user','domain','skill','provider','model','day','execution'].map(item=><option key={item}>{item}</option>)}</select></label>
        <label>Start date (UTC)<input type="date" required value={since} onChange={event=>setSince(event.target.value)}/></label></div>
      <button type="submit" className="primary" disabled={busy}>Run usage report</button>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
    {!!result && <><p className="section-pad muted">{result.groups.length ? `${result.scanned} executions included. ${result.accounting}` : 'No executions in this date range.'}
      {result.groupsOverlap && ' A run may contribute to more than one group. Group totals cannot be added together.'}
      </p>{!!result.groups.length && <div className="scroll"><table>
      <thead><tr>{['Group','Runs','Preview','Failures','Tools','Retries','Input','Output','Cached','Duration (ms)','Estimated USD','Provider reported USD','Reserved USD'].map(item=><th key={item}>{item}</th>)}</tr></thead>
      <tbody>{result.groups.map(item=><tr key={item.label}><td>{item.label}</td><td>{item.executions}</td><td>{item.fixture}</td><td>{item.failures}</td><td>{item.tools}</td><td>{item.retries}</td>
      <td>{item.input}</td><td>{item.output}</td><td>{item.cached}</td><td>{item.duration}</td><td>{item.estimated.toFixed(6)}</td><td>{item.providerReported.toFixed(6)}</td><td>{item.reserved.toFixed(6)}</td></tr>)}</tbody></table></div>}
      <CollectionNavigation firstPage={!cursor} hasNext={Boolean(result.nextCursor)} pending={busy}
        first={()=>{if (basis) void load(basis);}} next={()=>{if (basis&&result.nextCursor) void load(basis,result.nextCursor);}}/></>}
  </section>;
}
