import { useState } from 'react';

export type CapabilityNode = {
  id: string;
  label: string;
  detail: string;
  prepare?: () => void;
};

export type CapabilityGroup = {
  label: string;
  nodes: CapabilityNode[];
  empty?: string;
};

export function RelationshipMode({ enabled, onChange }: { enabled: boolean; onChange(value: boolean): void }) {
  return <div className="relationship-mode" role="group" aria-label="Presentation">
    <button type="button" className="secondary" aria-pressed={!enabled} onClick={() => onChange(false)}>Directory</button>
    <button type="button" className="secondary" aria-pressed={enabled} onClick={() => onChange(true)}>Relationships</button>
  </div>;
}

export function CapabilityRelationships({ subject, groups, prepare }: {
  subject: string;
  groups: CapabilityGroup[];
  prepare?: () => void;
}) {
  const [selection, setSelection] = useState('');
  const selected = groups.flatMap(group => group.nodes).find(node => node.id === selection);

  return <section className="capability-relationships" aria-label={subject + ' relationships'}>
    <div className="relationship-root">
      <strong>{subject}</strong>
      {selected && <button type="button" className="secondary" onClick={() => setSelection('')}>Reset view</button>}
    </div>
    <div className="relationship-branches">
      {groups.map(group => <section key={group.label}>
        <h3>{group.label}</h3>
        {group.nodes.length ? <ul>{group.nodes.map(node => <li key={node.id}>
          <button type="button" aria-pressed={selected?.id === node.id} onClick={() => setSelection(node.id)}>{node.label}</button>
        </li>)}</ul> : <p className="muted">{group.empty ?? 'None available'}</p>}
      </section>)}
    </div>
    <div className="relationship-inspector" aria-live="polite">
      {selected && <><h3>{selected.label}</h3><p>{selected.detail}</p></>}
      {(selected?.prepare ?? prepare) && <button type="button" className="primary" onClick={selected?.prepare ?? prepare}>Prepare a task</button>}
    </div>
  </section>;
}
