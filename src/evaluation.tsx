import { useEffect, useState, type FormEvent } from 'react';
import { Download, FlaskConical, Plus } from 'lucide-react';
import type { EvaluationResult, EvaluationVersions, Scenario } from '../server/evaluation.ts';
import { api, download, message, post } from './client.ts';
import { CollectionNavigation, useCollectionPage } from './collection-page.tsx';

type LabData = { scenarios:Scenario[]; results:EvaluationResult[]; versions:EvaluationVersions; nextCursor:string|null };
type Editor = { workflow:boolean; forbiddenTools:string; assistantId:string; id:string|null; revision?:number; title:string; skill:string; task:string; expectedText:string; tools:string; sources:string; maxSteps:number };
const blank:Editor = { id:null,workflow:false,forbiddenTools:'',assistantId:'',title:'',skill:'',task:'',expectedText:'',tools:'',sources:'',maxSteps:3 };
const split = (value:string) => value.split(',').map(text => text.trim()).filter(Boolean);

export function EvaluationLab({ onRun, assistants=[] }: { onRun:()=>Promise<void>; assistants?:{id:string;name:string;version:number}[] }) {
  const [data,setData] = useState<LabData|null>(null);
  const [editor,setEditor] = useState<Editor|null>(null);
  const [selected,setSelected] = useState<string[]>([]);
  const [compare,setCompare] = useState('');
  const [approved,setApproved] = useState(false);
  const [historyFilter,setHistoryFilter] = useState('');
  const [comparisonResultId,setComparisonResultId] = useState('');
  const [resultId,setResultId] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const scenariosPage=useCollectionPage<Scenario>('/api/evaluations/scenarios',Boolean(data));
  const resultsPage=useCollectionPage<EvaluationResult>('/api/evaluations/results'+
    (historyFilter?'?'+new URLSearchParams({scenario:historyFilter}):''),Boolean(data));
  const scenarios=scenariosPage.items ?? (scenariosPage.firstPage ? data?.scenarios : []) ?? [];
  const history=resultsPage.items ?? (!historyFilter && resultsPage.firstPage ? data?.results : []) ?? [];
  async function reload() {
    setData(await api<LabData>('/api/evaluations'));
    scenariosPage.first();
    resultsPage.first();
  }
  useEffect(() => { void reload().catch(failure => setError(message(failure))); },[]);
  async function action(work:()=>Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await work(); } catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  }
  function edit(scenario?:Scenario) {
    setEditor(scenario ? { id:scenario.id,revision:scenario.revision,workflow:scenario.workflow ?? false,forbiddenTools:(scenario.forbiddenTools ?? []).join(', '),assistantId:scenario.assistantId ?? '',title:scenario.title,skill:scenario.skill,task:scenario.task,
      expectedText:scenario.expectedText,tools:scenario.expectedTools.join(', '),sources:scenario.expectedSources.join(', '),
      maxSteps:scenario.maxSteps } : { ...blank,skill:data?.versions[0]?.key ?? '' });
  }
  function save(event:FormEvent) {
    event.preventDefault();
    if (!editor) return;
    void action(async () => {
      const request = { baseRevision:editor.revision,title:editor.title,skill:editor.skill,assistantId:editor.assistantId,workflow:editor.workflow,forbiddenTools:split(editor.forbiddenTools),task:editor.task,expectedText:editor.expectedText,
        expectedTools:split(editor.tools),expectedSources:split(editor.sources),maxSteps:editor.maxSteps };
      const scenario = await post<Scenario>('/api/evaluations/scenarios'+(editor.id ? '/'+editor.id : ''),request);
      setEditor(null); setSelected([scenario.id]); setCompare('');
      await reload();
      setNotice('Scenario saved.');
    });
  }
  async function run(useComparison:boolean) {
    const humanApproval = approved;
    setApproved(false);
    await action(async () => {
      const { results,deferred } = await post<{ results:EvaluationResult[]; deferred:string[] }>('/api/evaluations/run',{
        ids:selected,version:useComparison ? compare : null,approved:humanApproval
      });
      setResultId(results[0]?.id ?? '');
      setHistoryFilter('');
      await reload();
      await onRun();
      setNotice(results.length+' '+(results.length === 1 ? 'evaluation' : 'evaluations')+' recorded.'+(deferred.length ? ' '+deferred.length+' deferred by the execution limit.' : ''));
    });
  }
  const scenario = selected.length === 1 ? scenarios.find(item=>item.id===selected[0]) : undefined;
  const comparable = data?.versions.filter(item => item.key.split('@')[0] === scenario?.skill.split('@')[0] && item.key !== scenario?.skill) ?? [];
  const result = history.find(item => item.id === resultId);
  const comparisons = result ? history.filter(candidate => candidate.scenario.id === result.scenario.id
    && candidate.scenario.revision === result.scenario.revision && candidate.skill !== result.skill) : [];
  const comparisonResult = comparisons.find(candidate => candidate.id === comparisonResultId);
  return <div className="stack evaluation-lab">
    {error && <p role="alert" className="error">{error}</p>}
    {notice && <p role="status" className="notice">{notice}</p>}
    <section className="panel">
      <div className="panel-head"><h2>Evaluation scenarios</h2>
        <button className="primary" type="button" disabled={busy || !data?.versions.length} onClick={() => edit()}><Plus size={15}/> New scenario</button></div>
      <div className="section-pad"><button type="button" className="secondary" disabled={busy} onClick={()=>void action(async()=>{
        const result=await post<{added:number}>('/api/evaluations/marketing-pilot');
        await reload();setNotice(result.added+' pilot scenarios added.');
      })}>Install marketing pilot scenarios</button></div>
      {scenarios.length ? <div className="scroll"><table className="scenario-table"><thead><tr><th>Select</th><th>Scenario</th><th>Skill version</th><th>Step limit</th></tr></thead>
        <tbody>{scenarios.map(item => <tr key={item.id}>
          <td><input className="eval-checkbox" type="checkbox" disabled={busy} aria-label={'Select '+item.title}
            checked={selected.includes(item.id)} onChange={event => { setCompare('');setSelected(event.target.checked ? [...selected,item.id] : selected.filter(id => id !== item.id)); }}/></td>
          <td><button type="button" className="task-link" onClick={() => edit(item)}>{item.title}</button><small>Revision {item.revision}</small></td>
          <td>{item.skill}</td><td>{item.maxSteps}</td>
        </tr>)}</tbody></table></div>
      : <p className="section-pad muted">{data ? 'Create a scenario for an approved skill version.' : 'Loading evaluations…'}</p>}
      <CollectionNavigation {...scenariosPage}/>
      {selected.length > 0 || scenarios.length ? <div className="section-pad evaluation-actions">
        <label className="check"><input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)}/> Approve gated fixture steps for this run</label>
        <div className="actions"><button type="button" className="primary" disabled={!selected.length || selected.length > 10 || busy}
          onClick={() => void run(false)}><FlaskConical size={15}/>{selected.length > 1 ? 'Run selected suite' : 'Run selected scenario'}</button>
          {comparable.length > 0 && <><select aria-label="Comparison version" value={compare} onChange={event => setCompare(event.target.value)}>
            <option value="">Select comparison version</option>{comparable.map(item => <option key={item.key} value={item.key}>{item.key}</option>)}</select>
            <button className="secondary" type="button" disabled={!compare || busy} onClick={() => void run(true)}>Run comparison</button></>}
        </div>
      </div> : null}
    </section>
    {editor && <section className="panel"><div className="panel-head"><h2>{editor.id ? 'Edit scenario' : 'New evaluation scenario'}</h2>
      <button className="secondary" type="button" onClick={() => setEditor(null)}>Close editor</button></div>
      <form className="form" onSubmit={save}>
        <div className="form-grid">
          <label>Scenario title<input required maxLength={120} value={editor.title} onChange={e => setEditor({...editor,title:e.target.value})}/></label>
          <label>Approved skill version<select aria-label="Approved skill version" required value={editor.skill} onChange={e => setEditor({...editor,skill:e.target.value})}>
            {data?.versions.map(item => <option key={item.key} value={item.key}>{item.title} · {item.key.split('@')[1]}{item.active ? ' · Active' : ''}</option>)}</select></label>
        </div>
        {!!assistants.length && <label>Evaluation assistant<select aria-label="Evaluation assistant" value={editor.assistantId} onChange={e=>setEditor({...editor,assistantId:e.target.value})}>
          <option value="">Shared runtime</option>{assistants.map(item=><option key={item.id} value={item.id}>{item.name} · v{item.version}</option>)}</select></label>}
        <label>Scenario task<textarea required rows={3} maxLength={2400} value={editor.task} onChange={e => setEditor({...editor,task:e.target.value})}/></label>
        <div className="form-grid">
          <label>Expected text<input maxLength={400} value={editor.expectedText} onChange={e => setEditor({...editor,expectedText:e.target.value})}/></label>
          <label>Expected tools<input value={editor.tools} placeholder="knowledge.lookup" onChange={e => setEditor({...editor,tools:e.target.value})}/></label>
          <label>Expected source IDs<input value={editor.sources} placeholder="demo-territory" onChange={e => setEditor({...editor,sources:e.target.value})}/></label>
          <label>Maximum steps<input type="number" min={1} max={3} required value={editor.maxSteps} onChange={e => setEditor({...editor,maxSteps:Number(e.target.value)})}/></label>
        </div>
        <label className="check"><input type="checkbox" checked={editor.workflow} onChange={e=>setEditor({...editor,workflow:e.target.checked})}/> Discover a workflow that includes the selected skill version</label>
        <label>Forbidden tools<input value={editor.forbiddenTools} onChange={e=>setEditor({...editor,forbiddenTools:e.target.value})}/></label>
        <p className="muted">Separate multiple tools or source IDs with commas. Leave an expected field blank to skip that specific assertion.</p>
        <button className="primary" type="submit" disabled={busy}>Save scenario</button>
      </form>
    </section>}
    <section className="panel"><div className="panel-head"><h2>Result history</h2>
      {history.length > 0 && <button className="secondary" type="button" onClick={() => download('acuity-evaluations.json',JSON.stringify(history,null,2))}><Download size={15}/> Export report</button>}</div>
      <div className="section-pad"><label>Filter result history<select aria-label="Filter result history" value={historyFilter} disabled={busy}
        onChange={event => {
          const value = event.target.value;
          setHistoryFilter(value); setResultId('');
        }}><option value="">All scenarios</option>{scenarios.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label></div>
      {history.length ? <div className="scroll"><table className="evaluation-history"><thead><tr><th>Scenario</th><th>Version evaluated</th><th>Assertions</th><th>Run at</th></tr></thead>
        <tbody>{history.map(item => <tr key={item.id}>
          <td><button className="task-link" type="button" onClick={() => { setResultId(item.id); setComparisonResultId(''); }}>{item.scenario.title}</button><small>Scenario revision {item.scenario.revision}</small></td>
          <td>{item.skill}</td><td><span className={'status '+(item.status === 'fail' ? 'failed' : 'completed')}><i/>{item.status}</span></td>
          <td>{new Date(item.started).toLocaleString()}</td>
        </tr>)}</tbody></table></div>
      : <p className="section-pad muted">{historyFilter ? 'No results for this scenario.' : 'Run a scenario to record its deterministic assertions.'}</p>}
      <CollectionNavigation {...resultsPage} firstLabel="Latest results" nextLabel="Load older results"/>
    </section>
    {result && <section className="panel">
      <div className="panel-head"><h2>Result details</h2><button type="button" className="secondary" onClick={() => setResultId('')}>Close details</button></div>
      <div className="section-pad stack"><div>
        <h3>{result.scenario.title}</h3>
        <p className="muted">{result.skill}{result.assistant && ' · '+result.assistant.id+' v'+result.assistant.version} · Ran as {result.mode} · {result.duration} ms</p>
      </div>
      <dl className="audit"><dt>Execution ID</dt><dd>{result.runId}</dd><dt>Plan digest</dt><dd>{result.versionDigest}</dd></dl>
      {result.error && <p className="error">{result.error}</p>}
      <div className="scroll"><table className="evaluation-checks"><thead><tr><th>Assertion</th><th>Result</th><th>Observed</th></tr></thead>
        <tbody>{result.checks.map(check => <tr key={check.name}><td>{check.name}</td><td>{check.passed ? 'Pass' : 'Fail'}</td><td>{check.detail}</td></tr>)}</tbody></table></div>
      <section className="stack"><div><h3>Human review</h3><p className="muted">Check source accuracy, institutional scope, tool permissions and suitability for review.</p></div>
        {(result.reviews ?? []).map(review=><div className="notice" key={review.at}>{review.decision} · {review.reviewer} · {review.rationale}</div>)}
        <form className="form" onSubmit={event=>{
          event.preventDefault();
          const form=event.currentTarget;
          const fields=new FormData(form);
          void action(async()=>{await post('/api/evaluations/results/'+result.id+'/reviews',{
            decision:fields.get('decision'),rationale:fields.get('rationale')
          });await reload();form.reset();setNotice('Human review recorded.');});
        }}>
          <label>Review decision<select name="decision" aria-label="Review decision"><option value="approved">Approved</option><option value="changes-requested">Changes requested</option></select></label>
          <label>Review rationale<textarea name="rationale" required maxLength={1000} rows={2}/></label>
          <button className="secondary" type="submit" disabled={busy}>Record review</button>
        </form>
      </section>
      {comparisons.length > 0 && <label>Compare retained result<select aria-label="Compare retained result"
        value={comparisonResultId} onChange={event => setComparisonResultId(event.target.value)}>
        <option value="">Select another version from this scenario revision</option>
        {comparisons.map(item => <option key={item.id} value={item.id}>{item.skill} · {new Date(item.started).toLocaleString()} · {item.status}</option>)}
      </select></label>}
      {comparisonResult && <div className="scroll"><table className="evaluation-checks">
        <caption>Comparison for scenario revision {result.scenario.revision}</caption>
        <thead><tr><th>Assertion</th><th>{result.skill}</th><th>{comparisonResult.skill}</th></tr></thead>
        <tbody>{result.checks.map(check => {
          const compared = comparisonResult.checks.find(candidate => candidate.name === check.name);
          return <tr key={check.name}><td>{check.name}</td><td>{check.passed ? 'Pass' : 'Fail'}</td>
            <td>{compared ? compared.passed ? 'Pass' : 'Fail' : 'Unavailable'}</td></tr>;
        })}</tbody>
      </table></div>}
      <div className="scroll"><table className="evaluation-trace"><thead><tr><th>Step</th><th>Tools</th><th>Status</th></tr></thead>
        <tbody>{result.trace.map(step => <tr key={step.skill}><td>{step.skill}</td><td>{step.tools.join(', ') || 'None'}</td><td>{step.status}</td></tr>)}</tbody></table></div>
      </div>
    </section>}
  </div>;
}
