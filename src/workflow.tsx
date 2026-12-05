import { useEffect, useState, type FormEvent } from 'react';
import { FlaskConical, Plus } from 'lucide-react';
import { api, download, message, post } from './client.ts';
import type { CampaignView } from '../server/workflow.ts';

type AssistantOption = { id:string; name:string };
const endpoint = '/api/marketing-workflows';
const labels = ['Plan territory and campaign','Review draft','Issue referral','Record mock events','Inspect attribution'];

export function MarketingWorkflow({ role, assistants = [] }: { role:string; assistants?:AssistantOption[] }) {
  const [campaigns,setCampaigns] = useState<CampaignView[]|null>(null);
  const [selected,setSelected] = useState('');
  const [showForm,setShowForm] = useState(false);
  const [title,setTitle] = useState('');
  const [territory,setTerritory] = useState('Northbridge');
  const [approveExecution,setApproveExecution] = useState(false);
  const [assistantId,setAssistantId] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  useEffect(() => {
    let active = true;
    void api<{ campaigns:CampaignView[] }>(endpoint).then(data => {
      if (active) setCampaigns(data.campaigns);
    }).catch(failure => { if (active) setError(message(failure)); });
    return () => { active=false; };
  },[]);
  const current = campaigns?.find(campaign => campaign.id === selected) ?? campaigns?.[0];
  async function change(path:string,form:unknown,success:string) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const updated = await post<CampaignView>(endpoint+path,form);
      setCampaigns(previous => [updated,...(previous ?? []).filter(item => item.id !== updated.id)]);
      setSelected(updated.id); setNotice(success);
      return updated;
    } catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  }
  async function create(event:FormEvent) {
    event.preventDefault();
    if (await change('',{ title,territory,assistantId:assistantId || null },'Synthetic campaign created.')) {
      setShowForm(false); setTitle('');
    }
  }
  const stageIndex = current ? ['ready','drafting','needs review','revise','approved','referral issued','inquiry received','attributed'].indexOf(current.stage) : -1;
  const done = [stageIndex>=2,stageIndex>=4,stageIndex>=5,stageIndex>=7,stageIndex>=7];
  return <div className="stack">
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <section className="panel">
      <div className="panel-head"><h2>Synthetic campaigns</h2><button className="primary" type="button" disabled={busy} onClick={() => setShowForm(!showForm)}><Plus size={16}/>{showForm ? 'Close form' : 'New campaign'}</button></div>
      {showForm && <form className="form section-pad" onSubmit={create}>
        <p className="muted">Use fictional territories and campaign names. Inquiry and enrollment events come from a local fixture.</p>
        <div className="form-grid">
          <label>Campaign title<input required maxLength={120} value={title} onChange={event => setTitle(event.target.value)}/></label>
          <label>Synthetic territory<input required maxLength={120} value={territory} onChange={event => setTerritory(event.target.value)}/></label>
        </div>
        {assistants.length > 0 && <label>Marketing assistant<select value={assistantId} onChange={event => setAssistantId(event.target.value)}>
          <option value="">Workflow drafting sequence</option>{assistants.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>}
        <button className="primary" type="submit" disabled={busy}>Create synthetic campaign</button>
      </form>}
      {campaigns?.length ? <div className="scroll"><table>
        <thead><tr><th>Campaign</th><th>Territory</th><th>Stage</th></tr></thead>
        <tbody>{campaigns.map(item => <tr key={item.id}><td><button className="task-link" type="button" aria-pressed={current?.id === item.id}
          onClick={() => { setSelected(item.id); setNotice(''); setApproveExecution(false); }}>{item.title}</button></td><td>{item.territory}</td><td>{item.stage}</td></tr>)}</tbody>
      </table></div> : <p className="section-pad muted">{campaigns ? 'Create a synthetic campaign to begin.' : 'Loading campaigns…'}</p>}
    </section>
    {current && <section className="panel">
      <div className="panel-head"><h2>{current.title}</h2>
        <button className="secondary" type="button" onClick={() => download('acuity-synthetic-campaign.json',JSON.stringify(current,null,2))}>Export workflow</button>
      </div>
      <div className="section-pad stack">
        <div><p className="muted">Synthetic territory: {current.territory}. Affiliate: {current.affiliate}.</p>
          <p className="muted">Stage: {current.stage}. Assistant: {assistants.find(item => item.id === current.assistantId)?.name ?? current.assistantId ?? 'Workflow drafting sequence'}.</p></div>
        <ol className="stack">{labels.map((label,index) => <li key={label}>{label} <small className="muted">{done[index] ? 'Done' : 'Pending'}</small></li>)}</ol>
        {current.execution?.error && <p className="error">{current.execution.error}</p>}
        {role === 'admin' && (current.stage === 'ready' || current.stage === 'revise') && <label className="check">
          <input type="checkbox" checked={approveExecution} onChange={event => setApproveExecution(event.target.checked)}/>
          Approve gated skills for this drafting run</label>}
        <div className="actions">
          {(current.stage === 'ready' || current.stage === 'revise') && <button className="primary" type="button" disabled={busy}
            onClick={() => {
              const approved = approveExecution;
              setApproveExecution(false);
              void change('/'+current.id+'/draft',{ approved },'Workflow execution updated.');
            }}><FlaskConical size={16}/> Run fixture drafting</button>}
          {current.stage === 'drafting' && <button className="secondary" type="button" disabled={busy}
            onClick={async () => {
              try { setCampaigns((await api<{ campaigns:CampaignView[] }>(endpoint)).campaigns); }
              catch (failure) { setError(message(failure)); }
            }}>Refresh execution</button>}
          {current.stage === 'needs review' && (role === 'admin' ? <>
            <button className="primary" type="button" disabled={busy}
              onClick={() => void change('/'+current.id+'/review',{decision:'approve'},'Draft approved for the synthetic workflow.')}>Approve draft</button>
            <button className="secondary" type="button" disabled={busy}
              onClick={() => void change('/'+current.id+'/review',{decision:'revise'},'Draft returned for revisions.')}>Request revisions</button>
          </> : <p className="muted">An administrator must review the completed draft.</p>)}
          {current.stage === 'approved' && <button className="primary" type="button" disabled={busy}
            onClick={() => void change('/'+current.id+'/referral',{},'Synthetic referral issued.')}>Issue synthetic referral</button>}
          {current.stage === 'referral issued' && <button className="primary" type="button" disabled={busy}
            onClick={() => void change('/'+current.id+'/inquiry',{},'Mock inquiry recorded.')}>Record mock inquiry</button>}
          {current.stage === 'inquiry received' && <button className="primary" type="button" disabled={busy}
            onClick={() => void change('/'+current.id+'/enrollment',{},'Mock enrollment attributed.')}>Record mock enrollment</button>}
        </div>
        {current.referralId && <p>Referral <code>{current.referralId}</code></p>}
        {current.attribution && <p className="notice">Synthetic match for {current.attribution.affiliate}. The local inquiry and enrollment use the same referral. Authoritative enrollment verification remains disconnected.</p>}
        {current.execution && <details>
          <summary>Execution and usage</summary>
          <p className="muted">Execution {current.execution.id}. Fixture mode. {current.execution.usage.length ? 'Usage records: '+current.execution.usage.length : 'No provider usage recorded.'}</p>
          {current.execution.sections.map((section,index) => <div key={section.heading+'-'+index} className="section-pad">
            <h3>{section.heading}</h3><pre className="code-view">{section.body}</pre>
            <p className="muted">{section.sourceIds.map(key => {
              const source = current.execution?.sources.find(item => item.id === key);
              return source ? source.title+' · '+source.kind : key;
            }).join(', ')}</p>
          </div>)}
        </details>}
        {current.events.length > 0 && <details><summary>Mock event records</summary><ul>
          {current.events.map(event => <li key={event.id}>{event.kind} · {event.adapter} · {new Date(event.recordedAt).toLocaleString()}</li>)}
        </ul></details>}
        <details><summary>Administrative history</summary><ul>
          {current.audit.map((event,index) => <li key={index}>{event.action} · {event.actor} · {new Date(event.at).toLocaleString()}{event.executionId && <small> · Execution {event.executionId}</small>}</li>)}
        </ul></details>
      </div>
    </section>}
  </div>;
}
