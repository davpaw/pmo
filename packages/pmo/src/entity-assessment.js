/**
 * Provider-free Persistence inspection and relative Assess change (step 4.2.9). Browser-safe and pure.
 *
 * Everything here is computed from a validated entity snapshot (entity v1 plus the optional persistence extension) and a
 * metadata-only proposal. Nothing reads records, calls a model, writes a plan, a schema or a migration. The result keeps
 * three things apart: scoped facts (what the cited sources say about this variant and layer), estimates (a versioned
 * rubric applied to those facts and to labelled declarations) and unknowns (what no source records). Unknown is never
 * zero: an unrated dimension has no number, and a dependency table that hit its bound says so instead of claiming
 * complete coverage.
 */
import { entityValidators, fieldPresence } from './entities.js'
import { persistedFieldPresence, PERSISTENCE_LAYERS } from './entity-persistence.js'

export const ASSESSMENT_RULES_VERSION = 'entity-assessment-1'
export const ASSESSMENT_LIMITS = Object.freeze({ depth: 4, nodes: 100, edges: 500, variants: 5, notes: 20 })
export const PROPOSAL_OPERATIONS = Object.freeze(['add', 'change', 'remove', 'rename'])
export const EFFORT_SCALE = Object.freeze(['XS', 'S', 'M', 'L', 'XL'])
export const RISK_SCALE = Object.freeze(['low', 'medium', 'high'])
/** Fixed reading of the value anchors: 1, 3 and 5 are defined; 2 and 4 sit between them and need a rationale. */
export const VALUE_ANCHORS = Object.freeze({ 1: 'Convenience for few people; no workflow depends on it', 3: 'Removes a recurring step or error in a named workflow', 5: 'A named workflow, obligation or many beneficiaries cannot proceed without it' })
export const CHECKLIST = Object.freeze(['ownership', 'migration', 'backfill', 'nullability', 'indexes', 'constraints', 'relationships', 'apis', 'imports', 'readers-writers', 'ui', 'reports', 'policies', 'events', 'audit', 'institutional-memory', 'retention', 'consent', 'customer-extensions', 'deployment', 'rollback', 'tests', 'onboarding'])
const BASIS_ORDER = ['observed', 'reviewed', 'review-scope', 'hypothesis']
const FIELD_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/

/** A short, stable, non-cryptographic content identity (FNV-1a, 64 bit) that works in the browser and in Node. */
export const stableIdentity = value => {
  let hash = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(JSON.stringify(value))) { hash ^= BigInt(byte); hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn }
  return hash.toString(16).padStart(16, '0')
}
const publicText = value => { try { entityValidators.text(value); return true } catch { return false } }
const sorted = values => [...new Set(values)].sort()
const isCurrentPersistence = snapshot => snapshot?.persistence?.status === 'current'

/**
 * Validate and freeze a metadata-only proposal. Errors are fixed codes and never echo input.
 * Input keys (closed): operation, entityId, variants, field, newName, type, required, nullable, purpose, personal, value, assumptions.
 */
export const normalizeProposal = (input, snapshot) => {
  const errors = []
  const allowed = ['operation', 'entityId', 'variants', 'field', 'newName', 'type', 'required', 'nullable', 'purpose', 'personal', 'value', 'assumptions']
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !allowed.includes(k))) return { ok: false, errors: ['proposal-shape'] }
  const entity = snapshot?.entities?.find(e => e.id === input.entityId)
  if (!PROPOSAL_OPERATIONS.includes(input.operation)) errors.push('operation')
  if (!entity) errors.push('entity')
  const variants = sorted(input.variants?.length ? input.variants : [input.entityId])
  if (!Array.isArray(input.variants ?? []) || variants.length > ASSESSMENT_LIMITS.variants || !variants.includes(input.entityId) || variants.some(id => !snapshot?.entities?.some(e => e.id === id))) errors.push('variants')
  if (typeof input.field !== 'string' || !FIELD_NAME.test(input.field)) errors.push('field')
  const existing = entity?.fields.find(f => f.name.toLowerCase() === String(input.field).toLowerCase())
  if (entity && input.operation === 'add' && existing) errors.push('field-exists')
  if (entity && ['change', 'remove', 'rename'].includes(input.operation) && !existing) errors.push('field-missing')
  if (input.operation === 'rename' && (typeof input.newName !== 'string' || !FIELD_NAME.test(input.newName) || entity?.fields.some(f => f.name.toLowerCase() === input.newName.toLowerCase()))) errors.push('new-name')
  if (input.operation !== 'rename' && input.newName !== undefined && input.newName !== null) errors.push('new-name')
  for (const key of ['required', 'nullable', 'personal']) if (input[key] !== undefined && input[key] !== null && typeof input[key] !== 'boolean') errors.push(key)
  if (input.type !== undefined && input.type !== null && (!publicText(input.type) || input.type.length > 40)) errors.push('type')
  if (!publicText(input.purpose)) errors.push('purpose')
  const value = input.value ?? null
  if (value !== null) {
    if (typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !['anchor', 'beneficiaries', 'workflow', 'rationale'].includes(k))) errors.push('value')
    else {
      if (value.anchor !== null && value.anchor !== undefined && ![1, 2, 3, 4, 5].includes(value.anchor)) errors.push('value-anchor')
      if ([2, 4].includes(value.anchor) && !publicText(value.rationale)) errors.push('value-rationale')
      if (value.beneficiaries !== undefined && (!Array.isArray(value.beneficiaries) || value.beneficiaries.length > ASSESSMENT_LIMITS.notes || value.beneficiaries.some(b => !publicText(b)))) errors.push('value-beneficiaries')
      for (const key of ['workflow', 'rationale']) if (value[key] !== undefined && value[key] !== null && !publicText(value[key])) errors.push(`value-${key}`)
    }
  }
  const assumptions = input.assumptions ?? []
  if (!Array.isArray(assumptions) || assumptions.length > ASSESSMENT_LIMITS.notes || assumptions.some(a => !publicText(a))) errors.push('assumptions')
  if (errors.length) return { ok: false, errors: sorted(errors) }
  const proposal = {
    operation: input.operation, entityId: input.entityId, variants, field: existing?.name ?? input.field, newName: input.operation === 'rename' ? input.newName : null,
    type: input.type ?? null, required: input.required ?? null, nullable: input.nullable ?? null, purpose: input.purpose, personal: input.personal ?? null,
    value: { anchor: value?.anchor ?? null, beneficiaries: sorted(value?.beneficiaries ?? []), workflow: value?.workflow ?? null, rationale: value?.rationale ?? null },
    assumptions: sorted(assumptions),
  }
  return { ok: true, proposal: Object.freeze({ ...proposal, identity: `proposal-${stableIdentity(proposal)}` }) }
}

/** Every directional edge the snapshot declares, each with a rule id and its basis. Sorted by id. */
export const dependencyEdges = snapshot => {
  const edges = []
  for (const entity of snapshot?.entities ?? []) {
    for (const rel of entity.relationships) edges.push({ id: `G1:${entity.id}>${rel.target}:${rel.id}`, rule: 'G1-declared-relationship', from: entity.id, to: rel.target, kind: 'references', basis: 'reviewed', fields: sorted([rel.field, rel.targetField].filter(Boolean)), owner: entity.id, evidence: [...rel.evidence] })
    for (const consumer of entity.consumers) edges.push({ id: `G3:consumer:${consumer}>${entity.id}`, rule: 'G3-declared-consumer', from: `consumer:${consumer}`, to: entity.id, kind: 'reads', basis: 'review-scope', fields: [], owner: entity.id, evidence: [] })
  }
  if (isCurrentPersistence(snapshot)) {
    const names = new Map((snapshot.entities ?? []).map(e => [e.id, new Map(e.fields.map(f => [f.id, f.name]))]))
    for (const dep of snapshot.persistence.document.dependencies) edges.push({ id: `G2:${dep.from}>${dep.to}:${dep.id}`, rule: 'G2-persistence-dependency', from: dep.from, to: dep.to, kind: dep.kind, basis: dep.basis, fields: dep.fieldId ? [names.get(dep.to)?.get(dep.fieldId) ?? dep.fieldId] : [], owner: dep.from, evidence: [...dep.evidence] })
  }
  return edges.sort((a, b) => a.id.localeCompare(b.id))
}

/**
 * Bounded breadth-first traversal in both directions from one entity.
 *   reverse: who depends on it (the blast radius); direct: what it depends on.
 * Order of the input never changes the output; a cycle is reported once; past the bounds the result says `overflow`
 * and never claims complete coverage. Entity-level consumers are review scope, not proof that a field is read.
 */
export const dependencyGraph = (snapshot, entityId, limits = {}) => {
  const bounds = { ...ASSESSMENT_LIMITS, ...limits }
  const edges = dependencyEdges(snapshot)
  const rows = [], cycles = new Map()
  let overflow = edges.length > bounds.edges, visitedEdges = 0
  for (const direction of ['reverse', 'direct']) {
    const next = node => edges.filter(e => (direction === 'reverse' ? e.to : e.from) === node)
    const seen = new Map([[entityId, []]])
    let frontier = [entityId]
    for (let depth = 1; frontier.length; depth++) {
      const following = []
      for (const node of frontier) for (const edge of next(node)) {
        if (++visitedEdges > bounds.edges) { overflow = true; break }
        const other = direction === 'reverse' ? edge.from : edge.to
        if (seen.has(other)) {
          // Back to an ancestor on this path is a cycle; reaching a node already found another way is deduplication.
          // A cycle is keyed by its set of edges, so the same loop found in both directions is reported once.
          const path = seen.get(node), ancestors = [entityId, ...path.map(e => (direction === 'reverse' ? e.from : e.to))]
          const at = ancestors.indexOf(other)
          if (at >= 0) { const loop = [...path.slice(at), edge].map(e => e.id).sort(); cycles.set(loop.join('|'), loop) }
          continue
        }
        if (depth > bounds.depth || seen.size >= bounds.nodes) { overflow = true; continue }
        const path = [...seen.get(node), edge]
        seen.set(other, path); following.push(other)
        rows.push({
          node: other, direction, depth, transitive: depth > 1, path: path.map(e => e.id), kinds: path.map(e => e.kind), rules: sorted(path.map(e => e.rule)),
          basis: path.map(e => e.basis).sort((a, b) => BASIS_ORDER.indexOf(b) - BASIS_ORDER.indexOf(a))[0],
          fields: sorted(path.at(-1).fields), evidence: path.flatMap(e => e.evidence.map(ref => ({ entityId: e.owner, id: ref }))),
        })
      }
      frontier = following.sort()
    }
  }
  rows.sort((a, b) => a.direction.localeCompare(b.direction) || a.depth - b.depth || a.node.localeCompare(b.node))
  const unknowns = ['Consumers outside the declared metadata are not recorded']
  if (!isCurrentPersistence(snapshot)) unknowns.push(`Persistence dependencies are not recorded (extension ${snapshot?.persistence?.status ?? 'absent'})`)
  if (overflow) unknowns.push('The traversal reached its bound; further dependencies are unknown')
  return { entityId, rows, cycles: [...cycles.keys()].sort().map(key => cycles.get(key)), overflow, complete: false, unknowns, bounds: { depth: bounds.depth, nodes: bounds.nodes, edges: bounds.edges } }
}

/** What the Persistence panel shows for one entity. Every entity gets a view, including not-recorded and unsupported states. */
export const persistenceView = (snapshot, entityId) => {
  const entity = snapshot?.entities?.find(e => e.id === entityId)
  if (!entity) return null
  const status = snapshot.persistence?.status ?? 'absent'
  const statusText = {
    absent: 'Persistence not recorded for this metadata; storage, layers and migrations are unknown.',
    'unsupported-version': 'The persistence description uses an unsupported version; nothing from it is shown.',
    invalid: 'The persistence description is invalid; nothing from it is shown.',
    'stale-base': 'The persistence description was written for different entity metadata; nothing from it is shown.',
    current: 'Persistence described by reviewed public sources. Production deployment is not verified.',
  }[status]
  const variant = status === 'current' ? snapshot.persistence.document.variants.find(v => v.entityId === entityId) ?? null : null
  const freshness = status === 'current' ? snapshot.persistence.freshness.find(f => f.entityId === entityId) ?? null : null
  const names = new Map(entity.fields.map(f => [f.id, f.name]))
  return {
    entityId, status, statusText, recorded: Boolean(variant), stale: variant ? freshness?.stale !== false : null,
    owner: variant?.owner ?? null, steward: variant?.steward ?? null, backend: variant?.backend ?? 'unknown', resource: variant?.resource ?? null,
    layers: PERSISTENCE_LAYERS.map(kind => { const layer = variant?.layers.find(l => l.kind === kind); return { kind, coverage: layer?.coverage ?? 'not-recorded', evidence: layer?.evidence ?? [], limitations: layer?.limitations ?? [] } }),
    fields: (variant?.fields ?? []).map(f => ({ ...f, name: names.get(f.fieldId) ?? f.fieldId })),
    indexes: variant?.indexes ?? [], migrations: variant?.migrations ?? [], serializers: variant?.serializers ?? [], evidence: variant?.evidence ?? [],
    assessment: status === 'current' ? snapshot.persistence.document.assessment : null,
  }
}

const item = (id, status, reason, evidence = [], rule = `C-${id}`) => ({ id, status, reason, evidence, rule })
const ladder = points => EFFORT_SCALE[Math.max(0, Math.min(EFFORT_SCALE.length - 1, points))]

/**
 * Assess one proposal against one snapshot. Returns `{ ok: false, errors }` for an invalid proposal, otherwise the facts,
 * dependency table, checklist, rubric, alternatives, owner questions and a review-only plan summary. Pure: recompute it
 * whenever the snapshot, the persistence extension, the proposal or its assumptions change (identity says which).
 */
export const assessChange = (snapshot, input) => {
  const normalized = normalizeProposal(input, snapshot)
  if (!normalized.ok) return normalized
  const proposal = normalized.proposal
  const entity = snapshot.entities.find(e => e.id === proposal.entityId)
  const field = entity.fields.find(f => f.name === proposal.field) ?? null
  const persistence = persistenceView(snapshot, entity.id)

  // Facts: per explicitly selected variant and per layer. Layers never vouch for each other.
  const facts = proposal.variants.map(id => {
    const variant = snapshot.entities.find(e => e.id === id), view = persistenceView(snapshot, id)
    return {
      entityId: id, name: variant.name, variant: variant.variant, evidenceClass: variant.evidenceClass, coverage: variant.coverage, stale: Boolean(variant.stale || snapshot.stale), conflict: Boolean(variant.conflict),
      presence: fieldPresence(snapshot, variant, proposal.field), persistence: view.status,
      layers: view.layers.filter(l => l.coverage !== 'not-recorded').map(l => ({ kind: l.kind, coverage: l.coverage, presence: persistedFieldPresence(snapshot, id, l.kind, proposal.field) })),
    }
  })
  const layersUsed = persistence.layers.filter(l => l.coverage !== 'not-recorded').map(l => l.kind)
  const factConfidence = snapshot.stale || entity.stale || entity.conflict || snapshot.coverage?.truncated ? 'low'
    : persistence.recorded && !persistence.stale && persistence.layers.some(l => l.coverage === 'complete') ? 'high'
      : entity.coverage === 'complete' ? 'medium' : entity.coverage === 'partial' ? 'low' : 'unknown'

  const graph = dependencyGraph(snapshot, entity.id)
  const touches = row => proposal.field && (row.fields.includes(proposal.field) || row.fields.includes(field?.id))
  const dependents = graph.rows.filter(r => r.direction === 'reverse')
  const fieldDependents = dependents.filter(touches)
  const hypotheses = graph.rows.filter(r => r.basis === 'hypothesis' || r.basis === 'review-scope')
  const declaredConsumers = entity.consumers.length > 0
  const ownerKnown = Boolean(entity.schemaOwner || entity.steward || persistence.owner)
  const privacy = field?.privacy ?? entity.privacy
  const personal = proposal.personal === true || privacy === 'sensitive-schema'
  const privacyUnknown = proposal.personal === null && privacy === 'unknown'
  const requiresData = (proposal.operation === 'add' && proposal.required === true) || (proposal.operation === 'change' && proposal.required === true && field?.required !== true)
  const breaking = ['remove', 'rename'].includes(proposal.operation) || (proposal.operation === 'change' && proposal.type !== null && proposal.type !== field?.type)
  const ev = layer => persistence.layers.find(l => l.kind === layer)?.evidence ?? []

  const checklist = [
    ownerKnown ? item('ownership', 'evidence', `Declared owner ${persistence.owner ?? entity.schemaOwner ?? entity.steward}`) : item('ownership', 'unknown', 'No owner or steward is declared; an owner must decide'),
    layersUsed.includes('physical-ddl') ? item('migration', 'affected', 'A physical schema layer is recorded; the change needs a reviewed migration', ev('physical-ddl')) : persistence.recorded ? item('migration', 'not-indicated', 'No physical schema layer is recorded for this variant') : item('migration', 'unknown', 'Storage is not recorded'),
    requiresData ? item('backfill', 'affected', 'A required value must exist for records that already exist') : proposal.operation === 'remove' ? item('backfill', 'review', 'Decide whether existing values are kept, archived or discarded') : item('backfill', 'not-indicated', 'The proposal does not require existing records to gain a value'),
    proposal.nullable === null && proposal.operation !== 'remove' ? item('nullability', 'unknown', 'Whether the field may be null is not stated') : item('nullability', 'evidence', 'Stated in the proposal'),
    persistence.indexes.some(i => i.columns.includes(field?.id)) ? item('indexes', 'affected', 'An index covers this field', persistence.indexes.filter(i => i.columns.includes(field?.id)).flatMap(i => i.evidence)) : persistence.recorded ? item('indexes', 'not-indicated', 'No recorded index covers this field') : item('indexes', 'unknown', 'Indexes are not recorded'),
    field?.constraints.length ? item('constraints', 'affected', `Declared constraints: ${field.constraints.join(', ')}`, field.evidence) : item('constraints', field ? 'not-indicated' : 'review', field ? 'No constraint is declared on this field' : 'Decide constraints for the new field'),
    fieldDependents.some(r => r.rules.includes('G1-declared-relationship')) ? item('relationships', 'affected', 'A declared relationship uses this field', fieldDependents.flatMap(r => r.evidence.map(e => e.id))) : item('relationships', entity.relationships.length || dependents.length ? 'review' : 'not-indicated', entity.relationships.length || dependents.length ? 'Relationships exist on this entity; none is recorded on this field' : 'No relationship is declared on this entity'),
    graph.rows.some(r => r.rules.includes('G2-persistence-dependency') && ['reads', 'writes'].includes(r.kinds[0])) ? item('apis', 'affected', 'Recorded readers or writers depend on this entity') : item('apis', declaredConsumers ? 'review' : 'unknown', declaredConsumers ? 'Declared consumers may call it; field use is not proven' : 'API consumers are not recorded'),
    entity.supply === 'import' || entity.evidenceClass === 'import' || graph.rows.some(r => r.kinds.includes('imports')) ? item('imports', 'affected', 'The entity is loaded by an import') : item('imports', 'unknown', 'Import paths are not recorded'),
    persistence.serializers.length ? item('readers-writers', 'affected', 'Recorded serializers, readers or writers handle this variant', persistence.serializers.flatMap(s => s.evidence)) : item('readers-writers', 'unknown', 'Serializers and writers are not recorded'),
    ...['ui', 'reports', 'policies', 'events', 'audit'].map(id => declaredConsumers ? item(id, 'review', 'Declared consumers are review scope; use of this field is a hypothesis') : item(id, 'unknown', 'Not recorded')),
    item('institutional-memory', 'review', 'Check decisions, plans and runbooks that name this field; they are not recorded here'),
    personal ? item('retention', 'review', 'Personal or sensitive data needs a stated retention period') : privacyUnknown ? item('retention', 'unknown', 'Whether this describes people is not stated') : item('retention', 'not-indicated', 'Not declared personal or sensitive'),
    personal ? item('consent', 'review', 'Purpose, consent and access must be decided by the policy owner') : privacyUnknown ? item('consent', 'unknown', 'Whether this describes people is not stated') : item('consent', 'not-indicated', 'Not declared personal or sensitive'),
    layersUsed.includes('customer') || entity.override ? item('customer-extensions', 'affected', 'A customer layer or declaration variant exists') : item('customer-extensions', 'unknown', 'Customer extensions are not recorded'),
    item('deployment', 'review', 'Deployed versions are not verified; order the change across every environment'),
    item('rollback', layersUsed.length ? 'review' : 'unknown', layersUsed.length ? 'State how the change is reverted without data loss' : 'Storage is not recorded'),
    item('tests', 'review', 'Add or update tests for every affected reader, writer and import'),
    item('onboarding', 'review', 'Check whether setup or onboarding documents describe this field'),
  ]

  // Rubric. Each dimension: rating or null, rule ids, reasons, cited evidence or labelled declarations, confidence.
  const value = proposal.value.anchor === null
    ? { rating: null, rules: ['V0-no-declaration'], reasons: ['No beneficiary or workflow is declared, so value is not rated'], basis: [], confidence: 'unknown' }
    : { rating: proposal.value.anchor, rules: [[1, 3, 5].includes(proposal.value.anchor) ? 'V1-anchor' : 'V2-between-anchors'], reasons: [VALUE_ANCHORS[proposal.value.anchor] ?? proposal.value.rationale, ...(proposal.value.workflow ? [`Workflow: ${proposal.value.workflow}`] : []), ...proposal.value.beneficiaries.map(b => `Beneficiary: ${b}`)], basis: ['stakeholder declaration (not verified)'], confidence: proposal.value.workflow && proposal.value.beneficiaries.length ? 'medium' : 'low' }
  let effort
  if (factConfidence === 'unknown') effort = { rating: null, rules: ['E0-structure-unknown'], reasons: ['The field structure of this variant is not recorded, so effort is not rated'], basis: [], confidence: 'unknown' }
  else {
    const steps = [
      [{ add: requiresData ? 2 : 0, change: 2, rename: 3, remove: 3 }[proposal.operation], `E1-operation-${proposal.operation}${requiresData ? '-required' : ''}`],
      [layersUsed.includes('physical-ddl') ? 1 : 0, 'E2-physical-migration'],
      [persistence.serializers.length || layersUsed.includes('payload') ? 1 : 0, 'E3-serialized-payload'],
      [fieldDependents.length >= 3 ? 2 : fieldDependents.length ? 1 : 0, 'E4-field-dependents'],
      [dependents.length > 5 ? 1 : 0, 'E5-many-entity-dependents'],
    ].filter(([points]) => points > 0)
    const points = steps.reduce((sum, [p]) => sum + p, 0)
    effort = { rating: ladder(points), rules: steps.length ? steps.map(([, r]) => r) : ['E1-operation-add'], reasons: steps.length ? steps.map(([p, r]) => `${r}: +${p}`) : ['An optional field with no recorded dependents'], basis: ['recorded layers and dependency table'], confidence: graph.overflow || hypotheses.length || !persistence.recorded ? 'low' : 'medium' }
  }
  const riskRules = []
  if (breaking && fieldDependents.length) riskRules.push(['high', 'R1-breaking-with-dependents', 'Recorded dependents use a field that is removed, renamed or retyped'])
  else if (breaking) riskRules.push(['medium', 'R2-breaking', 'Removing, renaming or retyping can break undeclared consumers'])
  if (requiresData) riskRules.push(['high', 'R3-required-on-existing', 'Existing records need a value before the field can be required'])
  if (personal) riskRules.push(['medium', 'R4-personal-or-sensitive', 'The field is personal or sensitive; privacy review is required'])
  if (graph.overflow) riskRules.push(['medium', 'R5-bounded-traversal', 'The dependency table is incomplete'])
  const riskRating = riskRules.length ? RISK_SCALE[Math.max(...riskRules.map(([r]) => RISK_SCALE.indexOf(r)))] : 'low'
  const risk = { rating: factConfidence === 'unknown' && !riskRules.length ? null : riskRating, rules: riskRules.length ? riskRules.map(([, r]) => r) : ['R0-none-raised'], reasons: riskRules.length ? riskRules.map(([, , why]) => why) : [factConfidence === 'unknown' ? 'Structure is not recorded, so risk is not rated' : 'No rule raised risk in the recorded scope; unrecorded consumers remain unknown'], basis: ['recorded facts and the dependency table'], confidence: factConfidence === 'unknown' ? 'unknown' : hypotheses.length || graph.overflow ? 'low' : 'medium', requiresReview: !ownerKnown || personal || privacyUnknown }

  const alternatives = [
    { id: 'no-change', title: 'Make no change', consequence: 'Nothing to migrate; the need stays unmet and should be recorded as declined or deferred' },
    ...({
      add: [{ id: 'optional-field', title: 'Add it as optional and nullable first', consequence: 'No backfill; readers must handle absence' }, { id: 'separate-entity', title: 'Keep it in a separate related entity', consequence: 'The existing entity and its consumers stay unchanged' }, { id: 'customer-declaration', title: 'Offer it as a customer extension', consequence: 'Only institutions that need it carry it' }],
      change: [{ id: 'add-and-migrate', title: 'Add a new field and migrate readers before removing the old one', consequence: 'Two fields for a period; reversible' }],
      rename: [{ id: 'alias-first', title: 'Add the new name as an alias, migrate readers, then remove the old name', consequence: 'Consumers move one at a time' }],
      remove: [{ id: 'deprecate-first', title: 'Deprecate and stop writing it before removal', consequence: 'Readers find out before data disappears' }],
    })[proposal.operation],
  ]
  const ownerQuestions = [
    ...(ownerKnown ? [] : ['Who owns this entity and can approve a structure change?']),
    ...(proposal.value.anchor === null ? ['Who benefits, in which workflow, and what happens today without it?'] : []),
    ...(privacyUnknown ? ['Does this field describe people? If so, what are its purpose, retention and access?'] : []),
    ...(personal ? ['Is the field voluntary, who may read it, and how long is it kept?'] : []),
    ...(persistence.recorded ? [] : ['Where is this entity stored, and is the value inside a serialized document?']),
    ...(hypotheses.length ? ['Which declared consumers actually read or write this field?'] : []),
  ]
  const verb = { add: 'Add', change: 'Change', remove: 'Remove', rename: 'Rename' }[proposal.operation]
  const planHandoff = {
    reviewOnly: true,
    title: `${verb} field ${proposal.field}${proposal.newName ? ` to ${proposal.newName}` : ''} on ${entity.name}`,
    summary: `${proposal.purpose} Proposal only; not approved schema work. Value ${value.rating ?? 'unrated'}, effort ${effort.rating ?? 'unrated'}, risk ${risk.rating ?? 'unrated'} (${ASSESSMENT_RULES_VERSION}).`,
    acceptance: checklist.filter(c => ['affected', 'review'].includes(c.status)).map(c => `${c.id}: ${c.reason}`).slice(0, 20),
    questions: ownerQuestions,
  }
  return {
    ok: true,
    identity: { snapshot: snapshot.identity, persistence: snapshot.persistence?.identity ?? null, proposal: proposal.identity, rules: ASSESSMENT_RULES_VERSION },
    proposal, facts, factConfidence, persistence: { status: persistence.status, recorded: persistence.recorded, layers: layersUsed },
    dependencies: graph, checklist, rubric: { version: ASSESSMENT_RULES_VERSION, value, effort, risk }, alternatives, ownerQuestions, planHandoff,
    unknowns: sorted([...graph.unknowns, ...checklist.filter(c => c.status === 'unknown').map(c => `${c.id}: ${c.reason}`)]),
  }
}

/** An assessment is current only for the exact snapshot, persistence extension, proposal and rules it was computed from. */
export const isAssessmentCurrent = (assessment, snapshot, input) => {
  if (!assessment?.ok) return false
  const normalized = normalizeProposal(input, snapshot)
  return normalized.ok && assessment.identity.snapshot === snapshot.identity && assessment.identity.persistence === (snapshot.persistence?.identity ?? null) && assessment.identity.proposal === normalized.proposal.identity && assessment.identity.rules === ASSESSMENT_RULES_VERSION
}
