import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import ReactFlow, { Background, Controls } from 'reactflow'
import 'reactflow/dist/style.css'
import { PhysicalGraphLabel, PhysicalInspector, SecurityInspector } from './physical-view.jsx'
import { physicalEntityGraph } from '../entity-physical.js'
import { visibleEntities, entityEvidenceLink } from '../entities.js'
import { persistenceView, assessChange, isAssessmentCurrent, EFFORT_SCALE, RISK_SCALE } from '../entity-assessment.js'

const shown = value => value === null ? 'unknown' : typeof value === 'boolean' ? value ? 'yes' : 'no' : value
const Evidence = ({ entity, repository, ids = entity.evidence.map(e => e.id) }) => <ul>{entity.evidence.filter(e => ids.includes(e.id)).map(e => <li key={e.id}>
  {entityEvidenceLink(repository, e) ? <a href={entityEvidenceLink(repository, e)} target="_blank" rel="noopener noreferrer">{e.path}:{e.line}–{e.endLine}</a> : <code>{e.path}:{e.line}–{e.endLine}</code>} · {e.symbol} · content SHA-256 <code>{e.sha256}</code> · declared revision {e.revision || 'unknown'} ({e.verifiedRevision ? 'reachable matching commit' : 'not commit-verified'}) · schema version {e.schemaVersion || 'not recorded'} · {e.verifiedCurrentContent ? 'current content matches declaration; not proof of claim truth' : 'unverified/stale evidence'}
</li>)}</ul>

const ERROR_TEXT = { operation: 'Choose add, change, remove or rename.', entity: 'Select an entity first.', variants: 'Compare up to five variants, including the selected one.', field: 'Field names start with a letter and use letters, digits or underscores.', 'field-exists': 'That field is already recorded in this variant; choose change or rename.', 'field-missing': 'That field is not recorded in this variant.', 'new-name': 'Give a new, unused field name for a rename.', type: 'Use a short public type name.', purpose: 'State the purpose in public words (no addresses, links or secrets).', 'value-anchor': 'Choose a value from 1 to 5 or leave it unrated.', 'value-rationale': 'Values 2 and 4 need a rationale.', 'value-beneficiaries': 'List beneficiaries in public words.', 'value-workflow': 'Describe the workflow in public words.', assumptions: 'Write each assumption in public words.', required: 'Choose yes, no or unknown.', nullable: 'Choose yes, no or unknown.', personal: 'Choose yes, no or unknown.', 'proposal-shape': 'The proposal could not be read.' }
const tri = value => value === '' ? null : value === 'yes'
const TriSelect = ({ label, value, onChange }) => <label>{label} <select value={value} onChange={e => onChange(e.target.value)}><option value="">Unknown</option><option value="yes">Yes</option><option value="no">No</option></select></label>
function PersistencePanel({ snapshot, entityId, repository }) {
  const view = persistenceView(snapshot, entityId)
  if (!view) return null
  const entity = snapshot.entities.find(e => e.id === entityId)
  return <details className="entity-persistence"><summary>Persistence</summary>
    <p role="note">{view.statusText}{view.recorded && view.stale ? ' Some cited sources changed since this was described; treat it as stale.' : ''}</p>
    <dl><dt>Backend</dt><dd>{view.backend}</dd><dt>Resource</dt><dd>{view.resource || 'not recorded'}</dd><dt>Owner</dt><dd>{view.owner || 'not recorded'}</dd><dt>Steward</dt><dd>{view.steward || 'not recorded'}</dd></dl>
    <div className="entity-table"><table><caption>Layers: each layer only describes itself; production deployment is not verified</caption><thead><tr>{['Layer', 'Coverage', 'Limitations'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{view.layers.map(l => <tr key={l.kind}><th scope="row">{l.kind}</th><td>{l.coverage}</td><td>{l.limitations.join('; ') || (l.coverage === 'not-recorded' ? 'unknown' : 'none recorded')}</td></tr>)}</tbody></table></div>
    {view.recorded && <>
      <div className="entity-table"><table><caption>Persisted fields by layer</caption><thead><tr>{['Field', 'Layer', 'Required', 'Nullable', 'When missing', 'Key', 'Constraints'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{view.fields.map(f => <tr key={`${f.layer}/${f.fieldId}`}><th scope="row">{f.name}</th><td>{f.layer}</td><td>{shown(f.required)}</td><td>{shown(f.nullable)}</td><td>{f.missing}</td><td>{shown(f.key)}</td><td>{f.constraints.join(', ') || 'not recorded'}</td></tr>)}</tbody></table></div>
      <div className="entity-table"><table><caption>Indexes</caption><thead><tr>{['Index', 'Layer', 'Columns', 'Unique'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{view.indexes.map(i => <tr key={i.id}><th scope="row">{i.name}</th><td>{i.layer}</td><td>{i.columns.map(c => entity.fields.find(f => f.id === c)?.name || c).join(', ')}</td><td>{shown(i.unique)}</td></tr>)}</tbody></table></div>
      <h5>Migrations, in source order</h5><ol>{view.migrations.map(m => <li key={m.id}>{m.summary}</li>)}</ol>
      <h5>Serializers, readers and writers</h5><ul>{view.serializers.map(x => <li key={x.id}>{x.role}: <code>{x.symbol}</code></li>)}</ul>
    </>}
  </details>
}
const EMPTY_PROPOSAL = { operation: 'add', field: '', newName: '', type: '', required: '', nullable: '', personal: '', purpose: '', anchor: '', rationale: '', workflow: '', beneficiaries: '', assumptions: '', variants: [] }
function AssessChange({ snapshot, entity }) {
  const [form, setForm] = useState(EMPTY_PROPOSAL), [result, setResult] = useState(null), [input, setInput] = useState(null)
  const heading = useRef(null), errors = useRef(null)
  // Move focus after the result is on screen: to the assessment heading, or to the errors.
  useEffect(() => { if (result) (result.ok ? heading : errors).current?.focus() }, [result])
  const set = patch => setForm(current => ({ ...current, ...patch }))
  const lines = value => value.split('\n').map(v => v.trim()).filter(Boolean)
  const siblings = snapshot.entities.filter(e => e.id !== entity.id && e.name === entity.name)
  const submit = event => {
    event.preventDefault()
    const proposal = { operation: form.operation, entityId: entity.id, variants: [entity.id, ...form.variants], field: form.field.trim(), purpose: form.purpose.trim(), required: tri(form.required), nullable: tri(form.nullable), personal: tri(form.personal), type: form.type.trim() || null, assumptions: lines(form.assumptions),
      value: { anchor: form.anchor ? Number(form.anchor) : null, rationale: form.rationale.trim() || null, workflow: form.workflow.trim() || null, beneficiaries: lines(form.beneficiaries) }, ...(form.operation === 'rename' ? { newName: form.newName.trim() } : {}) }
    const next = assessChange(snapshot, proposal)
    setResult(next); setInput(proposal)
  }
  const current = result?.ok && isAssessmentCurrent(result, snapshot, input)
  const rating = d => d.rating === null ? 'not rated (unknown is not zero)' : String(d.rating)
  return <details className="entity-assess"><summary>Assess change</summary>
    <p>Compare a proposed field with the recorded structure of this variant. Metadata only: no records, no model call, nothing is saved or approved.</p>
    <form onSubmit={submit} noValidate>
      <label>Change <select value={form.operation} onChange={e => set({ operation: e.target.value })}>{['add', 'change', 'remove', 'rename'].map(o => <option key={o} value={o}>{o}</option>)}</select></label>
      <label>Field name <input value={form.field} list={`fields-${entity.id}`} onChange={e => set({ field: e.target.value })} autoComplete="off" /></label>
      <datalist id={`fields-${entity.id}`}>{entity.fields.map(f => <option key={f.id} value={f.name} />)}</datalist>
      {form.operation === 'rename' && <label>New name <input value={form.newName} onChange={e => set({ newName: e.target.value })} autoComplete="off" /></label>}
      {['add', 'change'].includes(form.operation) && <><label>Type <input value={form.type} onChange={e => set({ type: e.target.value })} /></label><TriSelect label="Required" value={form.required} onChange={v => set({ required: v })} /><TriSelect label="May be null" value={form.nullable} onChange={v => set({ nullable: v })} /></>}
      <TriSelect label="Describes people" value={form.personal} onChange={v => set({ personal: v })} />
      <label>Purpose <textarea value={form.purpose} onChange={e => set({ purpose: e.target.value })} rows={2} /></label>
      <fieldset><legend>Value (stakeholder declaration, optional)</legend>
        <label>Value <select value={form.anchor} onChange={e => set({ anchor: e.target.value })}><option value="">Not rated</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
        <label>Rationale <input value={form.rationale} onChange={e => set({ rationale: e.target.value })} /></label>
        <label>Workflow <input value={form.workflow} onChange={e => set({ workflow: e.target.value })} /></label>
        <label>Beneficiaries, one per line <textarea value={form.beneficiaries} onChange={e => set({ beneficiaries: e.target.value })} rows={2} /></label></fieldset>
      <label>Assumptions, one per line <textarea value={form.assumptions} onChange={e => set({ assumptions: e.target.value })} rows={2} /></label>
      {siblings.length > 0 && <fieldset><legend>Also compare variants</legend>{siblings.slice(0, 4).map(v => <label key={v.id}><input type="checkbox" checked={form.variants.includes(v.id)} onChange={e => set({ variants: e.target.checked ? [...form.variants, v.id] : form.variants.filter(id => id !== v.id) })} />{v.variant}</label>)}</fieldset>}
      <button type="submit">Assess</button>
    </form>
    {result && !result.ok && <div role="alert" tabIndex={-1} ref={errors}><p>The proposal needs changes:</p><ul>{result.errors.map(code => <li key={code}>{ERROR_TEXT[code] || 'Check the proposal.'}</li>)}</ul></div>}
    {result?.ok && <section aria-label="Change assessment">
      <h5 ref={heading} tabIndex={-1}>{result.planHandoff.title}</h5>
      {!current && <p role="alert">The metadata, proposal or assumptions changed since this assessment. Assess again.</p>}
      <p role="note">Planning estimate, not approval. Rules {result.rubric.version}. Facts: {result.factConfidence} confidence, scoped to the cited variants. Production is not verified.</p>
      <div className="entity-table"><table><caption>Current structure by variant and layer</caption><thead><tr>{['Variant', 'Field in variant', 'Layers'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{result.facts.map(f => <tr key={f.entityId}><th scope="row">{f.name} · {f.variant}{f.stale ? ' · stale' : ''}</th><td>{f.presence}</td><td>{f.layers.map(l => `${l.kind}: ${l.presence}`).join('; ') || 'persistence not recorded'}</td></tr>)}</tbody></table></div>
      <div className="entity-table"><table><caption>Relative value, effort and risk (separate; never combined into one score)</caption><thead><tr>{['Dimension', 'Rating', 'Confidence', 'Rules', 'Reasons'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{[['Value 1–5', result.rubric.value], [`Effort ${EFFORT_SCALE.join('/')}`, result.rubric.effort], [`Risk ${RISK_SCALE.join('/')}`, result.rubric.risk]].map(([name, d]) => <tr key={name}><th scope="row">{name}</th><td>{rating(d)}</td><td>{d.confidence}</td><td>{d.rules.join(', ')}</td><td>{[...d.reasons, ...d.basis].join('; ')}</td></tr>)}</tbody></table></div>
      {result.rubric.risk.requiresReview && <p role="note">Ownership or privacy is unresolved: an owner must review before any planning.</p>}
      <div className="entity-table"><table><caption>Dependency table ({result.dependencies.overflow ? 'bounded: more dependencies are unknown' : 'declared dependencies only'})</caption><thead><tr>{['Entity or consumer', 'Direction', 'Depth', 'Basis', 'Via', 'Fields', 'Rules'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{result.dependencies.rows.map(r => <tr key={`${r.direction}:${r.node}`}><th scope="row">{snapshot.entities.find(e => e.id === r.node)?.name || r.node}</th><td>{r.direction === 'reverse' ? 'depends on this' : 'this depends on it'}</td><td>{r.depth}{r.transitive ? ' (transitive)' : ''}</td><td>{r.basis}</td><td>{r.kinds.join(' → ')}</td><td>{r.fields.join(', ') || 'entity level'}</td><td>{r.rules.join(', ')}</td></tr>)}</tbody></table></div>
      {result.dependencies.cycles.length > 0 && <p>{result.dependencies.cycles.length} dependency cycle(s) recorded.</p>}
      <div className="entity-table"><table><caption>Change checklist</caption><thead><tr>{['Area', 'Status', 'Reason'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{result.checklist.map(c => <tr key={c.id}><th scope="row">{c.id}</th><td>{c.status}</td><td>{c.reason}</td></tr>)}</tbody></table></div>
      <h5>Alternatives</h5><ul>{result.alternatives.map(a => <li key={a.id}><strong>{a.title}.</strong> {a.consequence}</li>)}</ul>
      {result.ownerQuestions.length > 0 && <><h5>Questions for the owner</h5><ul>{result.ownerQuestions.map(q => <li key={q}>{q}</li>)}</ul></>}
      <h5>Unknowns</h5><ul>{result.unknowns.map(u => <li key={u}>{u}</li>)}</ul>
      <h5>Review-only plan summary</h5><p>Copy into a reviewed plan change if the owner agrees. Nothing here writes the plan.</p><pre className="entity-handoff">{[result.planHandoff.title, result.planHandoff.summary, ...result.planHandoff.acceptance.map(a => `- ${a}`), ...result.planHandoff.questions.map(q => `? ${q}`)].join('\n')}</pre>
    </section>}
  </details>
}
export function EntityViewer({ client, onAsk = null, repository = null }) {
  const [, repaint] = useState(0)
  const search = useRef(null), inspector = useRef(null), previous = useRef(client.state.selected)
  useEffect(() => { if (previous.current && !client.state.selected) search.current?.focus(); previous.current = client.state.selected })
  const [layers, setLayers] = useState({ relationships: true, owners: false, consumers: false, security: false })
  const [diagram, setDiagram] = useState('logical')
  useEffect(() => { const off = client.subscribe(() => repaint(n => n + 1)); client.load().catch(() => {}); return off }, [client])
  const state = client.state, snapshot = state.snapshot, visible = visibleEntities(snapshot, state)
  const selected = snapshot?.entities.find(e => e.id === state.selected)
  const physical = physicalEntityGraph(snapshot, visible, diagram, layers.security)
  const logicalNodes = visible.map((e, i) => ({ id: e.id, position: { x: (i % 3) * 240, y: Math.floor(i / 3) * 140 }, data: { label: `${e.name} · ${e.variant}` } }))
  const logicalEdges = layers.relationships ? visible.flatMap(e => e.relationships.filter(r => visible.some(t => t.id === r.target)).map(r => ({ id: `${e.id}:${r.id}`, source: e.id, target: r.target, label: `declared · ${r.cardinality || 'cardinality unknown'}` }))) : []
  const nodes = diagram === 'logical' ? logicalNodes : physical.nodes.map((node) => ({ ...node, data: { ...node.data, label: <PhysicalGraphLabel data={node.data} showSecurity={layers.security} /> } }))
  const edges = diagram === 'logical' ? logicalEdges : layers.relationships ? [...physical.edges] : []
  const graphId = (entityId) => diagram === 'logical' ? entityId : physical.nodes.find((node) => node.data.entityId === entityId)?.id
  const modules = new Map()
  for (const entity of visible) for (const [kind, values] of [['owners', entity.schemaOwner ? [entity.schemaOwner] : []], ['consumers', entity.consumers]]) if (layers[kind]) for (const label of values) {
    if (!graphId(entity.id)) continue
    const id = `module:${label}`
    if (!modules.has(id)) modules.set(id, { id, position: { x: 760, y: modules.size * 100 }, data: { label: `${kind === 'owners' ? 'schema owner' : 'consumer'}: ${label}` } })
    edges.push({ id: `${entity.id}:${kind}:${id}`, source: kind === 'owners' ? id : graphId(entity.id), target: kind === 'owners' ? graphId(entity.id) : id, label: `declared ${kind}` })
  }
  const filter = (key, label, values) => <label key={key}>{label} <select value={state[key]} onChange={e => client.update({ [key]: e.target.value })}><option value="">All</option>{[...new Set(values.filter(Boolean))].sort().map(v => <option key={v}>{v}</option>)}</select></label>
  return <section className="entities" aria-label="Entity metadata browser">
    <header className="architecture-heading"><div><h2>Entities</h2><p>Public schema metadata only. No records or live deployment verification.</p></div><button type="button" disabled={state.busy} onClick={() => client.load(true).catch(() => {})}>Refresh entities</button></header>
    <div className="architecture-filters"><label>Search entities and fields <input ref={search} type="search" value={state.query} onChange={e => client.update({ query: e.target.value })} /></label>
      {filter('schemaOwner', 'Schema owner', snapshot?.entities.map(e => e.schemaOwner) || [])}
      {filter('consumer', 'Consumer', snapshot?.entities.flatMap(e => e.consumers) || [])}
      {filter('workspace', 'Workspace', snapshot?.entities.flatMap(e => e.workspaces) || [])}
      {filter('supply', 'Supply', snapshot?.entities.map(e => e.supply) || [])}
      {filter('evidenceClass', 'Evidence class', snapshot?.entities.map(e => e.evidenceClass) || [])}
      {filter('coverage', 'Field coverage', snapshot?.entities.map(e => e.coverage) || [])}</div>
    <p role="status" aria-live="polite">{state.busy ? 'Refreshing public metadata…' : snapshot ? `${visible.length} entities · generated ${snapshot.generatedAt} · ${snapshot.mode === 'static' ? 'DATED STATIC artifact; no local scan' : snapshot.stale ? 'STALE snapshot' : 'current local read'} · ${snapshot.coverage.truncated ? 'TRUNCATED' : 'bounded metadata'} · selected ${selected?.name || 'none'}` : 'Field schema not recorded.'}</p>
    {state.error && <p role="alert">{state.error} {snapshot ? 'Previous valid metadata retained, marked stale.' : ''}</p>}
    {snapshot && <><p>Snapshot identity <code>{snapshot.identity}</code>. Generation time is not production freshness. {snapshot.workingTree}</p>
      <label>Diagram view <select aria-label="Diagram view" value={diagram} onChange={event => setDiagram(event.target.value)}><option value="logical">Logical entities</option><option value="table">Physical tables</option><option value="csv">CSV layouts</option></select></label>
      {diagram !== 'logical' && <p role="status">Declared storage only. {physical.nodes.length} layouts shown. {physical.hiddenForeignKeys} foreign keys have a target outside the current filter. {physical.nodes.length === 0 ? 'Physical metadata is not recorded for this selection; legacy metadata remains supported.' : ''}</p>}
      <fieldset><legend>Graph layers</legend>{Object.keys(layers).map(key => <label key={key}><input type="checkbox" checked={layers[key]} onChange={e => setLayers({ ...layers, [key]: e.target.checked })} />{key} </label>)}</fieldset>
      <div className="entity-canvas" aria-label="Optional relationship graph; equivalent information follows in lists"><ReactFlow nodes={[...nodes, ...modules.values()]} edges={edges} fitView nodesDraggable={false} nodesConnectable={false} deleteKeyCode={null} onNodeClick={(_, node) => { const entityId = node.data.entityId || node.id; if (snapshot.entities.some(e => e.id === entityId)) client.update({ selected: entityId }) }}><Background /><Controls showInteractive={false} /></ReactFlow></div>
      <h3>Accessible entity list</h3><ul>{visible.map(e => <li key={e.id}><button type="button" aria-pressed={state.selected === e.id} onClick={() => client.update({ selected: e.id })}>{e.name} · {e.variant} · {e.coverage}{e.stale ? ' · stale' : ''}{e.conflict ? ' · declaration conflict' : ''}</button></li>)}</ul>
      <aside aria-label="Entity inspector">{selected ? <>
        <h3 ref={inspector} tabIndex={-1}>{selected.name} · {selected.variant}</h3><button type="button" onClick={() => client.update({ selected: null })}>Clear selection</button>{onAsk && <button type="button" onClick={() => onAsk({ entityId: selected.id, snapshotIdentity: snapshot.identity })}>Ask PMO Agent about entity</button>}
        <dl>{['id', 'schemaOwner', 'steward', 'supply', 'sourceSystem', 'privacy', 'evidenceClass', 'coverage'].map(k => <React.Fragment key={k}><dt>{k}</dt><dd>{shown(selected[k])}</dd></React.Fragment>)}<dt>Consumers</dt><dd>{selected.consumers.join(', ') || 'unknown'}</dd><dt>Workspaces</dt><dd>{selected.workspaces.join(', ') || 'unknown'}</dd></dl>
        {selected.conflict && <p role="note">Separate declaration variant: compare base {selected.override.baseEntity}, identity {selected.override.baseIdentity}, owner {selected.override.owner}, version {selected.override.version}. No source facts are overwritten.</p>}
        {selected.coverage === 'not-recorded' && <p>Field schema not recorded; missing fields are unknown, not proven absent.</p>}
        <div className="entity-table"><table><caption>Fields in this scoped variant, not production records</caption><thead><tr>{['Field', 'Type', 'Required', 'Nullable', 'Key', 'Privacy', 'Constraints', 'Evidence'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{selected.fields.map(f => <tr key={f.id}><th scope="row">{f.name}</th><td>{shown(f.type)}</td><td>{shown(f.required)}</td><td>{shown(f.nullable)}</td><td>{shown(f.key)}</td><td>{f.privacy}</td><td>{f.constraints.join(', ') || 'not recorded'}</td><td><Evidence entity={selected} repository={repository} ids={f.evidence} /></td></tr>)}</tbody></table></div>
        <h4>Explicit relationships</h4><div className="entity-table"><table><caption>Declared relationships, not inferred joins</caption><thead><tr>{['Target', 'Field', 'Target field', 'Cardinality', 'Evidence'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{selected.relationships.map(r => <tr key={r.id}><th scope="row"><button type="button" onClick={() => { client.update({ selected: r.target }); inspector.current?.focus() }}>Inspect {snapshot.entities.find(e => e.id === r.target)?.name}</button></th><td>{r.field || 'field unknown'}</td><td>{r.targetField || 'target field unknown'}</td><td>{r.cardinality || 'cardinality unknown'}</td><td><Evidence entity={selected} repository={repository} ids={r.evidence} /></td></tr>)}</tbody></table></div>
        <PhysicalInspector snapshot={snapshot} entity={selected} onSelect={entityId => client.update({ selected: entityId })} />
        {layers.security && <SecurityInspector snapshot={snapshot} entity={selected} />}
        <h4>Source provenance</h4><Evidence entity={selected} repository={repository} />
        <PersistencePanel key={`persistence:${selected.id}`} snapshot={snapshot} entityId={selected.id} repository={repository} />
        <AssessChange key={`assess:${selected.id}`} snapshot={snapshot} entity={selected} />
      </> : <p>Select an entity in the list or graph.</p>}</aside>
      {snapshot.governance && <section aria-label="Declaration governance"><h3>Declaration governance</h3><p>Artifact generated {snapshot.governance.generatedAt || 'date not recorded'} · {snapshot.governance.mode} · deployment unverified</p><ul>{snapshot.governance.declarations.map((d, i) => <li key={i}>{d.entityId || 'unresolved declaration'} · {d.status}</li>)}</ul></section>}
      <details><summary>Coverage and limitations</summary><p>Unsupported {snapshot.coverage.unsupported}; skipped {snapshot.coverage.skipped}; unresolved {snapshot.coverage.unresolved}; truncated {String(snapshot.coverage.truncated)}. Only reviewed public descriptors are supported; arbitrary language extraction and deployment introspection are unsupported.</p><ul>{snapshot.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details>
    </>}
  </section>
}
export const mountEntities = (host, client, options = {}) => { const root = createRoot(host); root.render(<EntityViewer client={client} {...options} />); return () => root.unmount() }