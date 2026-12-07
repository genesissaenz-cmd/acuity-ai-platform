import { useState } from 'react';
import { api,message } from './client.ts';
import type { usageReport } from '../server/usage-report.ts';

export function UsageReport() {
  const [dimension,setDimension]=useState('assistant');
  const [since,setSince]=useState(()=>new Date(Date.now()-30*86400000).toISOString().slice(0,10));
  const [result,setResult]=useState<ReturnType<typeof usageReport>|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  return <section className="panel"><div className="panel-head"><h2>Institution usage report</h2></div>
    <form className="form" onSubmit={event=>{
      event.preventDefault();setBusy(true);setError('');setResult(null);
      void api<ReturnType<typeof usageReport>>('/api/usage/report?'+new URLSearchParams({dimension,since})).then(setResult)
        .catch(error=>setError(message(error))).finally(()=>setBusy(false));
    }}>
      <div className="form-grid"><label>Group by<select aria-label="Group by" value={dimension} onChange={event=>setDimension(event.target.value)}>
        {['assistant','user','domain','skill','provider','model','day','execution'].map(item=><option key={item}>{item}</option>)}</select></label>
        <label>Start date (UTC)<input type="date" required value={since} onChange={event=>setSince(event.target.value)}/></label></div>
      <button type="submit" className="primary" disabled={busy}>Run usage report</button>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
    {!!result && <><p className="section-pad muted">{result.groups.length ? 'Token counts and estimates reflect captured records.' : 'No executions in this date range.'}
      {result.groupsOverlap && ' A run may contribute to more than one group. Group totals cannot be added together.'}
      {result.capped && ' Showing the latest 10,000 executions.'}</p>{!!result.groups.length && <div className="scroll"><table>
      <thead><tr>{['Group','Runs','Fixture','Failures','Tools','Retries','Input','Output','Cached','Duration (ms)','Estimated USD','Reserved USD'].map(item=><th key={item}>{item}</th>)}</tr></thead>
      <tbody>{result.groups.map(item=><tr key={item.label}><td>{item.label}</td><td>{item.executions}</td><td>{item.fixture}</td><td>{item.failures}</td><td>{item.tools}</td><td>{item.retries}</td>
      <td>{item.input}</td><td>{item.output}</td><td>{item.cached}</td><td>{item.duration}</td><td>{item.estimated.toFixed(6)}</td><td>{item.reserved.toFixed(6)}</td></tr>)}</tbody></table></div>}</>}
  </section>;
}
