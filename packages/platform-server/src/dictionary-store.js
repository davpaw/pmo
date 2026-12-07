import { createHash, randomUUID } from 'node:crypto'
import { createEvent } from '../../../src/contracts/event.js'
import { DICTIONARY_GOVERNANCE_POLICIES } from '@highered/policy-engine'
import { KNOWN_PLATFORM_ROLES } from './auth.js'
import { checkDictionaryFieldDrift, dictionaryForValidation } from './dictionary-governance.js'
import {
  DATA_DICTIONARY_VERSION,
  resolveEntity,
  validateDictionary,
  validateRecord,
  indexDictionary,
} from '../../../src/contracts/data-dictionary.js'

const clone = (value) => JSON.parse(JSON.stringify(value))
const asList = (value) => (Array.isArray(value) ? value : [])
const dayOf = (value) => String(value).slice(0, 10)

export class DictionaryStoreError extends Error {
  constructor(code, message, details = undefined) {
    super(message)
    this.name = 'DictionaryStoreError'
    this.code = code
    this.details = details
  }
}

const buildDictionary = ({ delivered = null, institution = null, namespace = null } = {}) => {
  const out = {
    version: DATA_DICTIONARY_VERSION,
    namespace: namespace ?? delivered?.namespace ?? institution?.namespace ?? null,
    types: [...asList(delivered?.types), ...asList(institution?.types)],
    entities: [...asList(delivered?.entities), ...asList(institution?.entities)],
    extensions: [...asList(delivered?.extensions), ...asList(institution?.extensions)],
  }
  const seen = new Set()
  for (const item of out.entities) {
    if (!item || typeof item !== 'object') continue
    if (!item.id || typeof item.id !== 'string') continue
    seen.add(item.id)
  }
  return out
}

/**
 * Personal-data attributes the delivered dictionary leaves unprotected today. They are the recorded exception
 * unprotected-staff-directory-attributes (step 7.10.55 removes it); publication holds everything else to a protection.
 */
export const UNPROTECTED_PERSONAL_DATA_EXCEPTIONS = Object.freeze(['staff.department', 'staff.role'])

/** validateDictionary with every personal-data attribute held to a protection (guardrail G-038), less the recorded exceptions. */
export const validateForPublication = (dictionary, { roles } = {}) => {
  const result = validateDictionary(dictionary, { roles, allPersonalData: true })
  const errors = result.errors.filter((item) => !(item.code === 'unprotected' && UNPROTECTED_PERSONAL_DATA_EXCEPTIONS.includes(item.path)))
  return { ...result, errors, ok: errors.length === 0 }
}

export const createDictionaryStore = ({
  storage,
  audit = null,
  legacyGaps = [],
  keyFor = () => 'dictionary-v1',
  now = () => new Date().toISOString(),
  newId = () => randomUUID(),
  // Masked values may be unmasked only for roles the platform knows (step 3.10.16).
  roles = KNOWN_PLATFORM_ROLES,
} = {}) => {
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    throw new TypeError('createDictionaryStore needs a storage object with getItem/setItem.')
  }

  const loadDoc = () => {
    const raw = storage.getItem(keyFor('dictionary'))
    if (raw === null || raw === undefined) return { version: 0, updatedAt: null, dictionary: null, history: [] }
    try {
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object') throw new Error('must be an object')
      return {
        version: Number.isInteger(parsed.version) ? parsed.version : 0,
        updatedAt: parsed.updatedAt ?? null,
        dictionary: parsed.dictionary ?? null,
        history: Array.isArray(parsed.history) ? parsed.history : [],
      }
    } catch (error) {
      throw new DictionaryStoreError('DICTIONARY_STORE_CORRUPT', 'The dictionary store is unreadable. Restore it from backup before starting.', { cause: error })
    }
  }

  const saveDoc = (doc) => {
    storage.setItem(keyFor('dictionary'), JSON.stringify(doc))
    return doc
  }

  const withVersion = (dictionary, source = 'load', { actor = null, policyVersions = [], legacySource = null } = {}) => {
    const next = clone(dictionary)
    // A college's layer is held to a protection for every personal-data attribute (guardrail G-038): none is stored or shown
    // unprotected. The delivered layer is the product's own and is held to it by the conformance test, with its recorded exceptions.
    const result = source === 'institution-layer' || legacySource ? validateForPublication(next, { roles }) : validateDictionary(next, { roles })
    if (!result.ok && (!legacySource || !validateForPublication(dictionaryForValidation(next, { legacySource }), { roles }).ok)) throw new DictionaryStoreError('DICTIONARY_INVALID', 'The dictionary did not validate.', { errors: result.errors })
    const doc = loadDoc()
    const entry = {
      version: (doc.version || 0) + 1,
      at: now(),
      source,
      loadedAt: now(),
      summary: { entities: next.entities?.length || 0, types: next.types?.length || 0, extensions: next.extensions?.length || 0 },
      dictionary: clone(next),
      id: newId(),
    }
    const history = [...doc.history, entry]
    const saved = {
      version: entry.version,
      updatedAt: entry.at,
      dictionary: clone(next),
      history,
    }
    const recordedPolicyVersions = Array.isArray(policyVersions) && policyVersions.length
      ? policyVersions
      : DICTIONARY_GOVERNANCE_POLICIES.map(({ id, version }) => ({ id, version }))
    audit?.append({ event: createEvent({
      type: 'dictionary.changed',
      actor: actor || { kind: 'system', id: source },
      at: entry.at,
      entityRefs: next.entities.filter((item) => item?.id).map((item) => ({ type: 'dictionary-entity', id: item.id })),
      policyVersions: recordedPolicyVersions,
      payload: {
        previousVersion: doc.version || 0,
        dictionaryVersion: entry.version,
        source,
        entityVersions: next.entities.filter((item) => item?.id).map(({ id, version }) => ({ id, version: Number.isInteger(version) ? version : null })),
        fingerprint: createHash('sha256').update(JSON.stringify(next)).digest('hex'),
      },
    }) })
    return saveDoc(saved)
  }

  const snapshotAt = (date) => {
    const doc = loadDoc()
    const list = doc.history.filter((entry) => typeof entry?.at === 'string' && entry.at <= date)
    return list.length > 0 ? clone(list.at(-1).dictionary) : doc.dictionary ? clone(doc.dictionary) : null
  }

  const base = {
    keyFor,
    current() {
      const doc = loadDoc()
      return doc.dictionary ? clone(doc.dictionary) : null
    },
    history() {
      return clone(loadDoc().history)
    },
    asOf(date) {
      if (!date) return this.current()
      return snapshotAt(String(date))
    },
    load(delivered, institution = null, options = {}) {
      const { namespace = null, source = 'dictionary-load', actor = null, policyVersions = [] } = options
      const dictionary = buildDictionary({ delivered, institution, namespace })
      const doc = withVersion(dictionary, source, { actor, policyVersions })
      return { version: doc.version, updatedAt: doc.updatedAt, dictionary: clone(doc.dictionary), history: clone(doc.history) }
    },
    appendLayer(layer, options = {}) {
      const doc = loadDoc()
      const current = doc.dictionary || { version: DATA_DICTIONARY_VERSION, namespace: null, entities: [], types: [], extensions: [] }
      const next = { ...current, ...layer }
      next.entities = [...asList(current.entities), ...asList(layer.entities)]
      next.types = [...asList(current.types), ...asList(layer.types)]
      next.extensions = [...asList(current.extensions), ...asList(layer.extensions)]
      next.namespace = layer.namespace ?? current.namespace ?? null
      const saved = withVersion(next, options.source || 'institution-layer', { actor: options.actor, policyVersions: options.policyVersions || [], legacySource: current })
      return { version: saved.version, updatedAt: saved.updatedAt, dictionary: clone(saved.dictionary) }
    },
    resolve(entityId, { at = null } = {}) {
      const current = at ? snapshotAt(String(at)) : this.current()
      if (!current) return { ok: false, errors: [{ code: 'no_dictionary', path: '', message: 'There is no current dictionary to resolve.' }], entity: null }
      return resolveEntity(dictionaryForValidation(current), entityId)
    },
    validateDefinition(entity) {
      return validateDictionary({ version: DATA_DICTIONARY_VERSION, entities: [entity], types: [] }, { roles })
    },
    validateRecord(entityId, record) {
      const resolved = this.resolve(entityId)
      if (!resolved.ok || !resolved.entity) {
        return { ok: false, reasons: [{ path: '', code: 'unknown_entity', message: 'The entity is not in the dictionary.' }] }
      }
      return validateRecord(resolved.entity, record)
    },
    query(entityId) {
      const current = this.current()
      if (!current) return { ok: false, errors: [{ code: 'no_dictionary', path: '', message: 'No dictionary is loaded.' }], descendants: [], references: [], attributes: [] }
      const validated = dictionaryForValidation(current)
      const index = indexDictionary(validated)
      const descendants = [...index.entities.keys()].filter((id) => {
        if (id === entityId) return false
        const chain = resolveEntity(validated, id)
        if (!chain.ok) return false
        return chain.entity.chain.some((item) => item.id === entityId)
      })
      const references = [...index.entities.values()].filter((entity) => (entity.relationships || []).some((relationship) => relationship.to === entityId)).map((entity) => entity.id)
      const byClassification = []
      for (const entity of [...index.entities.values()].sort((a, b) => a.id.localeCompare(b.id))) {
        const resolved = resolveEntity(validated, entity.id)
        if (!resolved.ok) continue
        for (const attribute of resolved.entity.attributes) {
          byClassification.push({ entityId: entity.id, attribute: attribute.name, classification: attribute.classification, personalData: attribute.personalData })
        }
      }
      return {
        ok: true,
        entityId,
        descendants,
        references,
        attributes: byClassification,
      }
    },
    attributesByClassification(classification, { at = null } = {}) {
      const current = at ? snapshotAt(String(at)) : this.current()
      if (!current) return []
      const result = []
      const validated = dictionaryForValidation(current)
      for (const entity of [...indexDictionary(validated).entities.values()]) {
        const resolved = resolveEntity(validated, entity.id)
        if (!resolved.ok) continue
        for (const attribute of resolved.entity.attributes) {
          if (attribute.classification === classification) result.push({ entityId: entity.id, name: attribute.name, origin: attribute.origin })
        }
      }
      return result
    },
    writeRecord(entityId, record, { at = now(), source = 'record-write', dictionaryVersion = this.current()?.version ?? DATA_DICTIONARY_VERSION } = {}) {
      const { ok, entity } = this.resolve(entityId)
      if (!ok || !entity) throw new DictionaryStoreError('UNKNOWN_ENTITY', 'The entity is not in the loaded dictionary.')
      const usages = record !== null && typeof record === 'object' && !Array.isArray(record)
        ? Object.keys(record).map((field) => ({ entityId, field, location: source }))
        : []
      const drift = checkDictionaryFieldDrift(this.current(), usages, { legacyGaps })
      const unknownFields = drift.errors.filter((item) => item.code === 'undocumented-field').map((item) => item.field).sort()
      if (unknownFields.length) {
        throw new DictionaryStoreError('RECORD_INVALID', `The record for ${entityId} contains fields not described by its dictionary entity: ${unknownFields.join(', ')}.`, { unknownFields })
      }
      const untrackedLegacy = drift.errors.filter((item) => item.code === 'legacy-gap-untracked')
      if (untrackedLegacy.length) {
        const fields = untrackedLegacy.map((item) => item.field).sort()
        throw new DictionaryStoreError('RECORD_INVALID', `Legacy fields require an owner and due date before they can be used: ${fields.join(', ')}.`, { unknownFields: fields })
      }
      const result = validateRecord(entity, record)
      if (!result.ok) {
        const declared = new Set(entity.attributes.map((attribute) => attribute.name))
        const unknownFields = record !== null && typeof record === 'object' && !Array.isArray(record)
          ? Object.keys(record).filter((name) => !declared.has(name)).sort()
          : []
        const message = unknownFields.length
          ? `The record for ${entityId} contains fields not described by its dictionary entity: ${unknownFields.join(', ')}.`
          : 'The record failed the entity validation rules.'
        throw new DictionaryStoreError('RECORD_INVALID', message, { reasons: result.reasons, ...(unknownFields.length ? { unknownFields } : {}) })
      }
      const stamped = { ...record, __dictionaryVersion: dictionaryVersion || this.current()?.version || DATA_DICTIONARY_VERSION, __entityId: entityId, __writtenAt: at, __source: source }
      return stamped
    },
    reload() {
      return loadDoc()
    },
  }

  const store = { ...base }

  if (typeof storage.withLock === 'function') {
    const lock = (fn) => storage.withLock(keyFor('dictionary'), fn)
    store.load = (...args) => lock(() => base.load(...args))
    store.appendLayer = (...args) => lock(() => base.appendLayer(...args))
    store.writeRecord = (...args) => lock(() => base.writeRecord(...args))
  }

  return store
}

export const loadDictionaryLayer = (storage, delivered, institution = null, options = {}) => {
  const store = createDictionaryStore({ storage })
  return store.load(delivered, institution, options)
}

export const resolveDictionaryEntity = (storage, entityId, options = {}) => {
  const store = createDictionaryStore({ storage })
  return store.resolve(entityId, options)
}

export const queryDictionaryEntity = (storage, entityId) => {
  const store = createDictionaryStore({ storage })
  return store.query(entityId)
}
