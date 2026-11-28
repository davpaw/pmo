import { createEnvelopeStore, EnvelopeError } from './record-envelope-store.js'
import { createEvent } from '../../../src/contracts/event.js'
import { validatePersonProfile, mayView, writeDecision, NAME_USE_RULES } from '../../../src/contracts/person-profile.js'

export const PROFILE_COLLECTION = 'person-profiles-v1'
const SELF_FIELDS = ['names.chosen', 'names.pronunciation', 'pronouns', 'visibility.chosenName', 'visibility.pronouns', 'visibility.pronunciation', 'visibility.shareWithProxy']
const LEGAL_FIELDS = ['names.legal', 'names.former']
const clone = (value) => structuredClone(value)
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const get = (value, path) => path.split('.').reduce((v, key) => v?.[key], value)
const put = (value, path, next) => {
  const parts = path.split('.'); const key = parts.pop()
  let target = value
  for (const part of parts) target = target[part] ??= {}
  target[key] = clone(next)
}
const fieldsOf = (patch) => {
  if (!object(patch)) throw new ProfileError('PROFILE_INVALID', 400)
  const found = []
  const walk = (value, prefix = '') => {
    for (const key of Object.keys(value)) {
      const path = prefix ? `${prefix}.${key}` : key
      if ([...SELF_FIELDS, ...LEGAL_FIELDS].includes(path)) found.push(path)
      else if (['names', 'visibility'].includes(path) && object(value[key])) walk(value[key], path)
      else throw new ProfileError('PROFILE_FIELD_INVALID', 400)
    }
  }
  walk(patch)
  if (!found.length) throw new ProfileError('PROFILE_INVALID', 400)
  return found
}
export class ProfileError extends Error {
  constructor(code, status = 409) {
    super('The profile request could not be completed. Check access, field ownership and the current version.')
    this.code = code; this.status = status
  }
}

/** Trusted server seam. No request supplies writer, viewer or source metadata. */
export const createPersonProfileStore = ({ storage, audit, now = () => new Date().toISOString(), sourceFor = () => null } = {}) => {
  const records = createEnvelopeStore({ storage, now })
  const current = (personId) => {
    records.reload(PROFILE_COLLECTION)
    const held = records.current(PROFILE_COLLECTION, personId)
    if (held && (!object(held.values) || !validatePersonProfile(held.values.profile).ok || held.values.profile.personId !== personId || !object(held.values.provenance) || !['student', 'staff', 'applicant', 'proxy'].includes(held.values.kind))) throw new ProfileError('PROFILE_STORE_UNAVAILABLE', 503)
    return held
  }
  const record = (type, personId, actor, fields, version) => audit?.append({ event: createEvent({
    type, actor: { kind: actor.kind || 'person', id: actor.id }, at: now(),
    entityRefs: [{ type: 'person', id: personId }], payload: { fields, ...(version === undefined ? {} : { version }) },
  }) })
  const baseFor = (personId) => {
    const held = current(personId)
    if (held) return { version: held.version, ...held.values }
    const source = sourceFor(personId)
    if (!source) throw new ProfileError('PROFILE_NOT_LOADED', 404)
    const profile = { personId, names: { legal: clone(source.legal) } }
    if (!validatePersonProfile(profile).ok) throw new ProfileError('PROFILE_SOURCE_INVALID', 409)
    return { version: 0, profile, kind: source.kind, provenance: { 'names.legal': clone(source.provenance || { actorId: null, source: 'published-record', at: null }) } }
  }
  const write = (personId, patch, { actor, writer, expectedVersion, evidenceRef, seedKind } = {}) => {
    if (!actor?.id) throw new ProfileError('PROFILE_ACTOR_REQUIRED', 403)
    const fields = fieldsOf(patch)
    const denied = () => { record('profile.change_refused', personId, actor, fields); throw new ProfileError('PROFILE_FIELD_OWNERSHIP', 403) }
    if (actor.kind && actor.kind !== 'person' && writer !== 'import') denied()
    if (writer === 'person' && actor.id !== personId) denied()
    const allowed = writer === 'person' ? SELF_FIELDS : LEGAL_FIELDS
    if (fields.some(field => !allowed.includes(field) || !writeDecision({ field: field === 'names.legal' ? 'names.legal.full' : field === 'names.pronunciation' ? 'names.pronunciation.text' : field, writer }).allowed)) denied()
    let base
    try { base = baseFor(personId) } catch (error) {
      if (error.code !== 'PROFILE_NOT_LOADED' || writer !== 'import' || !['student', 'staff', 'applicant', 'proxy'].includes(seedKind)) throw error
      base = { version: 0, profile: { personId, names: {} }, kind: seedKind, provenance: {} }
    }
    if (writer !== 'person' && writer !== 'import') {
      if (writer !== (base.kind === 'staff' ? 'hr' : 'registrar')) denied()
      if (typeof evidenceRef !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(evidenceRef)) throw new ProfileError('PROFILE_EVIDENCE_REQUIRED', 400)
    }
    if (!Number.isInteger(expectedVersion) || expectedVersion < 0) throw new ProfileError('PROFILE_VERSION_REQUIRED', 400)
    if (expectedVersion !== base.version) throw new ProfileError('PROFILE_VERSION_CONFLICT')
    const profile = clone(base.profile)
    for (const field of fields) put(profile, field, get(patch, field))
    if (!validatePersonProfile(profile).ok) throw new ProfileError('PROFILE_INVALID', 400)
    const changed = fields.filter(field => JSON.stringify(get(base.profile, field)) !== JSON.stringify(get(profile, field)))
    if (!changed.length) return { version: base.version, profile: clone(base.profile) }
    const provenance = clone(base.provenance)
    for (const field of changed) provenance[field] = { actorId: actor.id, source: writer, at: now(), ...(evidenceRef ? { evidenceRef } : {}) }
    try {
      records.apply(PROFILE_COLLECTION, [{ key: personId, values: { profile, kind: base.kind, provenance }, expectedVersion }], { actor, sourceSystem: `profile-${writer}` })
    } catch (error) {
      if (error instanceof EnvelopeError) throw new ProfileError(error.code === 'VERSION_CONFLICT' ? 'PROFILE_VERSION_CONFLICT' : 'PROFILE_STORE_UNAVAILABLE', error.code === 'VERSION_CONFLICT' ? 409 : 503)
      throw error
    }
    const saved = current(personId)
    record('profile.changed', personId, actor, changed, saved.version)
    return { version: saved.version, profile: clone(saved.values.profile) }
  }
  return {
    self(personId) { const base = baseFor(personId); return { version: base.version, profile: clone(base.profile), provenance: clone(base.provenance) } },
    history(personId) { current(personId); return records.history(PROFILE_COLLECTION, personId) },
    updateSelf(personId, patch, options) { return write(personId, patch, { ...options, writer: 'person' }) },
    updateLegal(personId, patch, options) { return write(personId, patch, options) },
    importRecord(personId, patch, options) { return write(personId, patch, { ...options, writer: 'import' }) },
    /** Called only after the API establishes the audience and legal purpose. No history or provenance escapes this projection. */
    view(personId, { viewer, context }) {
      const rule = NAME_USE_RULES[context]
      if (!rule || !['staff-with-need', 'instructor-of-my-courses', 'campus', 'proxy'].includes(viewer)) throw new ProfileError('PROFILE_VIEW_DENIED', 403)
      const { profile } = baseFor(personId)
      const visible = (field) => mayView({ viewer, visibility: profile.visibility?.[field], shareWithProxy: profile.visibility?.shareWithProxy })
      const chosen = !rule.legalOnly && visible('chosenName') && profile.names.chosen?.state === 'provided'
      const result = { personId, displayName: chosen ? profile.names.chosen.value : profile.names.legal.full, nameKind: chosen ? 'chosen' : 'legal' }
      if (!rule.legalOnly && rule.showsPronouns && visible('pronouns') && profile.pronouns) result.pronouns = clone(profile.pronouns)
      if (!rule.legalOnly && visible('pronunciation') && profile.names.pronunciation) result.pronunciation = clone(profile.names.pronunciation)
      return result
    },
  }
}
