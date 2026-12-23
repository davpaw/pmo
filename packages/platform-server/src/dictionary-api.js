import { createHash, randomUUID } from 'node:crypto'
import { createDictionaryStore, validateForPublication } from './dictionary-store.js'
import { dictionaryForValidation, dictionaryGovernanceReport, isValidDictionaryOrLegacyMetadata } from './dictionary-governance.js'
import { validateDictionary, resolveEntity, classifyChange } from '../../../src/contracts/data-dictionary.js'
import { KNOWN_PLATFORM_ROLES } from './auth.js'
import { createEvent } from '../../../src/contracts/event.js'
import { evaluateDictionaryChange } from '@highered/policy-engine'

const ENTITY = new Set('id kind extends module workspace title description status version abstract owner source supply holdsPersonalData changesOverTime businessKeys attributes relationships lifecycle'.split(' '))
const ATTRIBUTE = new Set('name type cardinality description label classification personalData authority sourceOfTruth retention deprecated vocabulary unit composite allowedValues min max minLength maxLength pattern required minItems maxItems tightens protection'.split(' '))
const RELATIONSHIP = new Set('name to cardinality ownership description tightens minItems maxItems'.split(' '))
const EXTENSION = new Set(['id', 'target', 'attributes', 'relationships'])
const clone = value => JSON.parse(JSON.stringify(value))
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = value => typeof value === 'string' && value.trim().length > 0
const select = (value, keys) => Object.fromEntries(Object.entries(value || {}).filter(([key]) => keys.has(key)))
const canonical = value => Array.isArray(value) ? value.map(canonical) : object(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
const fingerprint = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex')
export class DictionaryApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code }
}
const fail = (status, code, message) => { throw new DictionaryApiError(status, code, message) }
const strict = (value, keys) => object(value) && Object.keys(value).every(key => keys.has(key))
const unsupportedKeys = (value, keys) => object(value) ? Object.keys(value).filter(key => !keys.has(key)).sort() : []
const definitionOnly = definition => {
  const out = select(definition, ENTITY)
  if (definition?.attributes) out.attributes = definition.attributes.map(attribute => ({ ...select(attribute, ATTRIBUTE), ...(attribute.origin ? { origin: select(attribute.origin, new Set(['layer', 'entity'])) } : {}) }))
  if (definition?.relationships) out.relationships = definition.relationships.map(relationship => select(relationship, RELATIONSHIP))
  if (out.lifecycle) out.lifecycle = select(out.lifecycle, new Set(['initial', 'states', 'terminal']))
  return out
}
const validShape = (definition, kind) => strict(definition, kind === 'extension' ? EXTENSION : ENTITY)
  && (!definition.attributes || (Array.isArray(definition.attributes) && definition.attributes.every(attribute => strict(attribute, ATTRIBUTE))))
  && (!definition.relationships || (Array.isArray(definition.relationships) && definition.relationships.every(relationship => strict(relationship, RELATIONSHIP))))
  && (!definition.lifecycle || strict(definition.lifecycle, new Set(['initial', 'states', 'terminal'])))

/** No record reader is accepted here. Only the existing published dictionary and unapplied drafts are accessed. */
export const createDictionaryApi = ({ storage, audit, failed = () => false, now = () => new Date().toISOString(), legacyGaps = [] }) => {
  const store = createDictionaryStore({ storage, audit, now, legacyGaps })
  const key = 'dictionary-drafts-v1'
  const doc = () => {
    try {
      if (failed()) throw Error()
      const value = store.reload()
      if (value.dictionary && (value.version < 1 || (!validateDictionary(value.dictionary).ok && !isValidDictionaryOrLegacyMetadata(value.dictionary)))) throw Error()
      return value
    } catch { return fail(503, 'DICTIONARY_UNAVAILABLE', 'The dictionary store is unavailable.') }
  }
  const reportDoc = () => {
    try {
      if (failed()) throw Error()
      const current = store.reload()
      if (!current.dictionary) return current
      if ((current.version < 1) || !isValidDictionaryOrLegacyMetadata(current.dictionary)) throw Error()
      return current
    } catch { return fail(503, 'DICTIONARY_UNAVAILABLE', 'The dictionary store is unavailable.') }
  }
  const drafts = () => {
    try {
      if (failed()) throw Error()
      const raw = storage.getItem(key)
      const rows = raw === null ? [] : JSON.parse(raw)
      if (!Array.isArray(rows) || rows.some(row => !row?.id || row.status !== 'draft' || !row.requestId || !row.fingerprint || !validShape(row.definition, row.kind))) throw Error()
      return rows
    } catch { return fail(503, 'DICTIONARY_UNAVAILABLE', 'The dictionary draft store is unavailable.') }
  }
  const publicDraft = draft => clone(select(draft, new Set(['id', 'status', 'actorId', 'expectedVersion', 'kind', 'definition', 'compatibility', 'createdAt', 'applied', 'requiredReviews', 'policyVersions'])))
  const summary = value => ({ version: value.version || 0, updatedAt: value.updatedAt || null })
  const missing = value => ({ ...summary(value), found: false, notLoaded: true })
  const result = {
    store,
    list({ q = '', module, workspace } = {}) {
      const current = doc()
      if (!current.dictionary) return missing(current)
      const query = String(q).trim().toLowerCase().slice(0, 200)
      const entities = current.dictionary.entities.filter(entity => (!module || entity.module === module) && (!workspace || entity.workspace === workspace))
        .map(entity => select(entity, new Set(['id', 'title', 'description', 'module', 'workspace', 'kind', 'version', 'extends'])))
        .filter(entity => !query || [entity.id, entity.title, entity.description].some(value => String(value || '').toLowerCase().includes(query)))
      return { ...summary(current), found: true, entities }
    },
    serviceAttributes(id) {
      const current = doc()
      if (!current.dictionary?.entities.some(entity => entity.id === id)) return {}
      const resolved = resolveEntity(dictionaryForValidation(current.dictionary), id)
      if (!resolved.ok) return fail(503, 'DICTIONARY_UNAVAILABLE', 'The service field definitions could not be resolved.')
      return Object.fromEntries(resolved.entity.attributes.map(attribute => [attribute.name, attribute]))
    },
    detail(id) {
      const current = doc()
      if (!current.dictionary) return missing(current)
      const resolved = resolveEntity(dictionaryForValidation(current.dictionary), id)
      if (!resolved.ok) return fail(404, 'DICTIONARY_ENTITY_NOT_FOUND', 'The entity is not in the published dictionary.')
      const related = store.query(id)
      return { ...summary(current), found: true, entity: definitionOnly(resolved.entity), descendants: related.descendants, references: related.references }
    },
    listDrafts() {
      return { ...summary(doc()), drafts: drafts().map(publicDraft) }
    },
    governanceReport() {
      const current = reportDoc()
      if (!current.dictionary) return missing(current)
      return { ...dictionaryGovernanceReport(current.dictionary, { generatedAt: now(), legacyGaps }), version: current.version }
    },
    createDraft(actor, body) {
      const run = () => {
        const bodyKeys = new Set(['requestId', 'expectedVersion', 'kind', 'definition'])
        const definitionKeys = body?.kind === 'extension' ? EXTENSION : ENTITY
        const unsupported = [
          ...unsupportedKeys(body, bodyKeys),
          ...unsupportedKeys(body?.definition, definitionKeys),
          ...(Array.isArray(body?.definition?.attributes) ? body.definition.attributes.flatMap(attribute => unsupportedKeys(attribute, ATTRIBUTE)) : []),
          ...(Array.isArray(body?.definition?.relationships) ? body.definition.relationships.flatMap(relationship => unsupportedKeys(relationship, RELATIONSHIP)) : []),
        ]
        if (unsupported.length) return fail(400, 'DICTIONARY_FIELD_UNDESCRIBED', `Unsupported dictionary field(s): ${[...new Set(unsupported)].sort().join(', ')}.`)
        if (!strict(body, bodyKeys) || !/^[A-Za-z0-9_-]{8,100}$/.test(body.requestId || '') || !['entity', 'descendant', 'extension'].includes(body.kind) || !Number.isInteger(body.expectedVersion) || !validShape(body.definition, body.kind)) return fail(400, 'DICTIONARY_DRAFT_INVALID', 'Send a request id, dictionary version and supported definition fields only.')
        const layer = body.kind === 'descendant' ? 'descendant' : 'institution'
        const governance = evaluateDictionaryChange({ actor, layer, definition: body.definition, now: now() })
        if (!governance.allowed) return fail(403, 'DICTIONARY_POLICY_DENIED', governance.explanation)
        const current = doc()
        const rows = drafts()
        const digest = fingerprint({ expectedVersion: body.expectedVersion, kind: body.kind, definition: body.definition })
        const previous = rows.find(row => row.actorId === actor.id && row.requestId === body.requestId)
        if (previous) {
          if (previous.fingerprint !== digest) return fail(409, 'DICTIONARY_REQUEST_CONFLICT', 'This request id was already used for a different draft.')
          return { draft: publicDraft(previous), replay: true }
        }
        if (!current.dictionary) return fail(409, 'DICTIONARY_NOT_LOADED', 'Load the published dictionary before proposing a change.')
        if (body.expectedVersion !== current.version) return fail(409, 'DICTIONARY_VERSION_CONFLICT', 'The published dictionary changed. Reload before drafting.')
        const candidate = clone(current.dictionary)
        const definition = clone(body.definition)
        const existing = candidate.entities.find(entity => entity.id === definition.id)
        if (body.kind === 'extension') {
          if (candidate.extensions?.some(extension => extension.id === definition.id)) return fail(409, 'DICTIONARY_DEFINITION_EXISTS', 'This extension already exists.')
          candidate.extensions = [...(candidate.extensions || []), definition]
        } else {
          if (definition.kind !== (body.kind === 'entity' ? 'institution' : 'descendant')) return fail(400, 'DICTIONARY_KIND_INVALID', 'Create an institution entity or a descendant; delivered definitions cannot be replaced.')
          if (definition.version !== (existing ? existing.version + 1 : 1)) return fail(409, 'DICTIONARY_ENTITY_VERSION_CONFLICT', 'Use the next entity version, or version one for a new entity.')
          if (existing?.kind === 'delivered') return fail(403, 'DICTIONARY_DELIVERED_IMMUTABLE', 'Use an extension or descendant of a delivered definition.')
          candidate.entities = [...candidate.entities.filter(entity => entity.id !== definition.id), definition]
        }
        const candidateForValidation = dictionaryForValidation(candidate, { legacySource: current.dictionary })
        if (!validateForPublication(candidate, { roles: KNOWN_PLATFORM_ROLES }).ok && !validateForPublication(candidateForValidation, { roles: KNOWN_PLATFORM_ROLES }).ok) return fail(400, 'DICTIONARY_DEFINITION_INVALID', 'The definition does not satisfy the dictionary contract or inheritance rules.')
        const target = body.kind === 'extension' ? definition.target : definition.id
        const before = resolveEntity(dictionaryForValidation(current.dictionary), target)
        const after = resolveEntity(candidateForValidation, target)
        const compatibility = before.ok ? classifyChange(before.entity, after.entity) : { level: 'additive', reasons: [] }
        if (compatibility.level === 'refused') return fail(409, 'DICTIONARY_CHANGE_REFUSED', 'The change weakens or replaces a protected definition.')
        const draft = { id: `dictionary-draft-${randomUUID()}`, status: 'draft', actorId: actor.id, requestId: body.requestId, fingerprint: digest, expectedVersion: current.version, kind: body.kind, definition, compatibility, requiredReviews: governance.requiredReviews, policyVersions: governance.policyVersions, createdAt: now(), applied: false }
        const next = [...rows, draft]
        try {
          audit?.append({ event: createEvent({ type: 'dictionary.draft_requested', actor: { kind: 'person', id: actor.id }, at: now(), entityRefs: [{ type: 'dictionary-draft', id: draft.id }, { type: 'dictionary-entity', id: target }], policyVersions: governance.policyVersions, payload: { dictionaryVersion: current.version, entityVersion: Number.isInteger(definition.version) ? definition.version : null, kind: body.kind, fingerprint: digest, requiredReviewCount: governance.requiredReviews.length } }) })
          if (failed()) throw Error()
          storage.setItem(key, JSON.stringify(next))
          if (failed() || fingerprint(drafts()) !== fingerprint(next)) throw Error()
        } catch { return fail(503, 'DICTIONARY_UNAVAILABLE', 'The draft could not be confirmed as stored. Reuse its request id when retrying.') }
        return { draft: publicDraft(draft), replay: false }
      }
      return storage.withLock ? storage.withLock('dictionary-v1', run) : run()
    },
  }
  doc(); drafts()
  return Object.freeze(result)
}
