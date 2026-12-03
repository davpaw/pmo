import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'
import { applyMask, displayValue, MASKED, resolveEntity, storesBytes } from '../../../src/contracts/data-dictionary.js'
import { createEvent } from '../../../src/contracts/event.js'
import { isLocalMode } from './dev-tokens.js'
import { parseRecordKey } from './record-encryption.js'

/**
 * Dictionary protections at rest (step 3.10.17).
 *
 * The data dictionary (3.10.16) says which attributes are encrypted and which are kept only as a keyed hash. Here the
 * published records are written that way: each protected column of a published row, current or in its history, is
 * sealed with the column key its attribute names (`keyRef`), and each hashed column holds an HMAC-SHA-256 of the value
 * under its pepper instead of the value. Server-side readers get the decrypted value back through the store; a hash
 * never turns back into the value and is matched by equality (`hashFor`). Masks on what a caller is shown are step
 * 3.10.18; `revealRow` is the helper it uses, and audits unmasked reads by attribute name only.
 *
 *   encrypted   hedcol1:<key id>:<nonce>:<tag>:<ciphertext>   AES-256-GCM, fresh nonce, bound to entity and attribute
 *   lookup      hedcol1:<key id>:<nonce>:<tag>:<ciphertext>   deterministic: the nonce is an HMAC of the value, so equal
 *                                                              values seal alike and can be matched (the SIV construction)
 *   hashed      hedhash1:<pepper id>:<digest>                  HMAC-SHA-256 under the pepper, bound to entity and attribute
 *
 * Keys come from the secret store into the environment, by the reference the dictionary names (setup records only
 * the references, setup-orchestrator column-protection adapter):
 *   HIGHERED_COLUMN_KEYS   JSON: { "<keyRef>": "<key id>:<base64 32 bytes>[,<retired key id>:<base64>...]" }
 *   HIGHERED_HASH_PEPPERS  JSON: { "<keyRef>": "<pepper id>:<base64 32 bytes>[,<retired>...]" }
 * The first key in each list seals; every listed key opens. A retired pepper is kept for matching: a hash cannot be
 * recomputed without the value, so a hash made under it stays until the value is sent again.
 *
 * Outside local mode a keyRef the dictionary uses with no key stops the start; in local mode the columns stay in clear
 * (the records store is still sealed by the record key from 3.5.11) and a warning says so.
 */
export const COLUMN_KEYS_ENV = 'HIGHERED_COLUMN_KEYS'
export const HASH_PEPPERS_ENV = 'HIGHERED_HASH_PEPPERS'
export const COLUMN_PREFIX = 'hedcol1:'
export const HASH_PREFIX = 'hedhash1:'
const NONCE_BYTES = 12

export class FieldProtectionError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'FieldProtectionError'
    this.code = code
  }
}

const b64url = (buffer) => Buffer.from(buffer).toString('base64url')
const fromB64url = (text) => Buffer.from(text, 'base64url')
const contextOf = (entity, attribute) => `highered-column:${entity}:${attribute}`

/** Reads one JSON map of keyRef to key lists. Key text never appears in an error. */
const parseKeyMap = (text, label) => {
  if (!String(text ?? '').trim()) return new Map()
  let parsed
  try { parsed = JSON.parse(text) } catch { throw new FieldProtectionError('COLUMN_KEYS_INVALID', `${label} is a JSON object of key reference to "<key id>:<base64 key>" lists.`) }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new FieldProtectionError('COLUMN_KEYS_INVALID', `${label} is a JSON object of key reference to key lists.`)
  const out = new Map()
  for (const [ref, list] of Object.entries(parsed)) {
    if (!/^vault:\/\//.test(ref)) throw new FieldProtectionError('COLUMN_KEYS_INVALID', `${label} is keyed by the dictionary's key references (vault://...).`)
    const keys = String(list).split(',').map((item) => parseRecordKey(item, `${label} ${ref}`))
    if (new Set(keys.map((key) => key.id)).size !== keys.length) throw new FieldProtectionError('COLUMN_KEYS_INVALID', `${label} ${ref} lists a key id twice.`)
    out.set(ref, keys)
  }
  return out
}

/** The keys from the environment: { columnKeys: Map<ref, keys>, peppers: Map<ref, keys> }. */
export const protectionKeysFromEnvironment = (env = {}) => ({ columnKeys: parseKeyMap(env[COLUMN_KEYS_ENV], COLUMN_KEYS_ENV), peppers: parseKeyMap(env[HASH_PEPPERS_ENV], HASH_PEPPERS_ENV) })

/** Every keyRef the dictionary's protections use, by kind. */
export const keyRefsOf = (dictionary) => {
  const columns = new Set()
  const peppers = new Set()
  for (const entity of dictionary?.entities ?? []) {
    for (const attribute of entity.attributes ?? []) {
      const protection = attribute.protection
      if (protection?.kind === 'encrypt' && protection.keyRef) columns.add(protection.keyRef)
      if (protection?.kind === 'hash' && protection.keyRef) peppers.add(protection.keyRef)
    }
  }
  return { columns: [...columns].sort(), peppers: [...peppers].sort() }
}

/**
 * The protector for a dictionary: which attribute of which entity is sealed or hashed, and the keys to do it.
 * `entityFor(collection)` maps a dataset to its dictionary entity id (the same name for the onboarding datasets).
 */
export const createFieldProtector = ({ dictionary, columnKeys = new Map(), peppers = new Map() } = {}) => {
  const plans = new Map()
  const missing = { columns: new Set(), peppers: new Set() }
  for (const entity of dictionary?.entities ?? []) {
    const resolved = resolveEntity(dictionary, entity.id)
    if (!resolved.ok) continue
    const fields = new Map()
    for (const attribute of resolved.entity.attributes) {
      const protection = attribute.protection
      if (!storesBytes(protection)) continue
      const keys = (protection.kind === 'hash' ? peppers : columnKeys).get(protection.keyRef)
      if (!keys?.length) { (protection.kind === 'hash' ? missing.peppers : missing.columns).add(protection.keyRef); continue }
      fields.set(attribute.name, { kind: protection.kind, deterministic: protection.deterministic === true, keys: new Map(keys.map((key) => [key.id, key.key])), active: keys[0].id })
    }
    if (fields.size) plans.set(entity.id, { fields, resolved: resolved.entity })
  }

  const seal = (entity, name, plan, value) => {
    if (value === null || value === undefined || value === '') return value
    const text = typeof value === 'string' ? value : JSON.stringify(value)
    const context = contextOf(entity, name)
    if (plan.kind === 'hash') return `${HASH_PREFIX}${plan.active}:${b64url(createHmac('sha256', plan.keys.get(plan.active)).update(`${context}\u0000${text}`).digest())}`
    const key = plan.keys.get(plan.active)
    const nonce = plan.deterministic ? createHmac('sha256', key).update(`nonce\u0000${context}\u0000${text}`).digest().subarray(0, NONCE_BYTES) : randomBytes(NONCE_BYTES)
    const cipher = createCipheriv('aes-256-gcm', key, nonce)
    cipher.setAAD(Buffer.from(context, 'utf8'))
    const sealed = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
    return `${COLUMN_PREFIX}${plan.active}:${b64url(nonce)}:${b64url(cipher.getAuthTag())}:${b64url(sealed)}`
  }
  const open = (entity, name, plan, value) => {
    if (typeof value !== 'string' || !value.startsWith(COLUMN_PREFIX)) return value
    const [id, nonce, tag, sealed] = value.slice(COLUMN_PREFIX.length).split(':')
    const key = plan.keys.get(id)
    if (!key) throw new FieldProtectionError('COLUMN_KEY_UNKNOWN', `A ${entity}.${name} value is sealed under column key ${id}, which is not configured.`)
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, fromB64url(nonce))
      decipher.setAAD(Buffer.from(contextOf(entity, name), 'utf8'))
      decipher.setAuthTag(fromB64url(tag))
      return JSON.parse(Buffer.concat([decipher.update(fromB64url(sealed)), decipher.final()]).toString('utf8'))
    } catch {
      throw new FieldProtectionError('COLUMN_SEAL_BROKEN', `A ${entity}.${name} value does not open: it was changed or moved.`)
    }
  }
  const isProtectedForm = (value) => typeof value === 'string' && (value.startsWith(COLUMN_PREFIX) || value.startsWith(HASH_PREFIX))
  const sealedUnder = (value) => (isProtectedForm(value) ? value.slice(value.indexOf(':') + 1).split(':')[0] : null)

  const mapRow = (entity, row, fn) => {
    const plan = plans.get(entity)
    if (!plan || !row || typeof row !== 'object') return row
    const out = { ...row }
    for (const [name, field] of plan.fields) if (Object.hasOwn(out, name)) out[name] = fn(name, field, out[name])
    return out
  }

  return Object.freeze({
    entities: () => [...plans.keys()],
    missing: () => ({ columns: [...missing.columns].sort(), peppers: [...missing.peppers].sort() }),
    /** A row as it is stored: sealed and hashed columns. An already protected value is kept as it is. */
    protectRow: (entity, row) => mapRow(entity, row, (name, field, value) => (isProtectedForm(value) ? value : seal(entity, name, field, value))),
    /** A row as server-side readers use it: sealed columns opened; hashes stay hashes. */
    openRow: (entity, row) => mapRow(entity, row, (name, field, value) => (field.kind === 'hash' ? value : open(entity, name, field, value))),
    /** A row with every protected column in its current form under the active key (for rotation and migration). */
    reprotectRow: (entity, row) => mapRow(entity, row, (name, field, value) => {
      if (field.kind === 'hash') return isProtectedForm(value) ? value : seal(entity, name, field, value)
      const plain = open(entity, name, field, value)
      return isProtectedForm(value) && sealedUnder(value) === field.active ? value : seal(entity, name, field, plain)
    }),
    /** The stored hash a value would have, under each pepper, for an equality match. */
    hashesFor(entity, name, value) {
      const field = plans.get(entity)?.fields.get(name)
      if (field?.kind !== 'hash') throw new FieldProtectionError('NOT_HASHED', `${entity}.${name} is not a hashed attribute.`)
      return [...field.keys.keys()].map((id) => seal(entity, name, { ...field, active: id }, value))
    },
    /** Whether the stored value of a hashed attribute equals `value`. */
    matches(entity, name, stored, value) { return this.hashesFor(entity, name, value).includes(stored) },
    isProtectedForm,
    sealedUnder,
    fieldsOf: (entity) => [...(plans.get(entity)?.fields.entries() ?? [])].map(([name, field]) => ({ name, kind: field.kind, deterministic: field.deterministic, activeKeyId: field.active })),
  })
}

const DATASET_KEY = /^dataset-([a-z0-9-]+)-v1$/
const entityOfKey = (key) => (DATASET_KEY.exec(key)?.[1] ?? null)?.replaceAll('-', '_') ?? null

const eachRow = (doc, fn) => {
  if (!doc || typeof doc !== 'object') return doc
  const out = { ...doc }
  if (doc.rows && typeof doc.rows === 'object') out.rows = Object.fromEntries(Object.entries(doc.rows).map(([key, row]) => [key, fn(row)]))
  const history = doc.envelope?.history
  if (history && typeof history === 'object') {
    out.envelope = {
      ...doc.envelope,
      history: Object.fromEntries(Object.entries(history).map(([key, versions]) => [key, Array.isArray(versions) ? versions.map((version) => (version && typeof version === 'object' && version.values ? { ...version, values: fn(version.values) } : version)) : versions])),
    }
  }
  return out
}

/**
 * The records store with dictionary protections applied to published datasets: on write each dataset document's rows
 * and history are protected, on read they are opened. Other keys pass through. The envelope store above it keeps
 * comparing plaintext, so sending the same values again is still not a change.
 */
export const createProtectedDatasetStorage = (inner, protector) => {
  const transform = (key, raw, direction) => {
    const entity = entityOfKey(key)
    if (!entity || raw === null || raw === undefined || !protector.entities().includes(entity)) return raw
    let doc
    try { doc = JSON.parse(raw) } catch { return raw }
    return JSON.stringify(eachRow(doc, (row) => (direction === 'write' ? protector.protectRow(entity, row) : protector.openRow(entity, row))))
  }
  return {
    get failed() { return inner.failed },
    set failed(value) { inner.failed = value },
    withLock: (key, fn) => inner.withLock(key, fn),
    getItem: (key) => transform(key, inner.getItem(key), 'read'),
    setItem: (key, value) => inner.setItem(key, transform(key, String(value), 'write')),
    removeItem: (key) => inner.removeItem(key),
    recover: () => inner.recover(),
    keys: () => inner.keys(),
    ...(inner.sealing ? { sealing: inner.sealing } : {}),
    protection: Object.freeze({ entities: protector.entities() }),
  }
}

/**
 * Bring every published dataset to its protected form under the active keys: values in clear are sealed or hashed,
 * values under a retired column key are re-sealed. One dataset at a time, under its lock. `dryRun` writes nothing.
 * `reverse` is the way back: it writes every sealed column in clear again (hashes cannot be reversed and are counted).
 * @returns {{ datasets: number, protected: number, resealed: number, unchanged: number, irreversible: number, dryRun: boolean, reverse: boolean }}
 */
export const migrateDatasetProtection = (inner, protector, { dryRun = true, reverse = false } = {}) => {
  const out = { datasets: 0, protected: 0, resealed: 0, unchanged: 0, irreversible: 0, dryRun, reverse }
  for (const key of inner.keys()) {
    const entity = entityOfKey(key)
    if (!entity || !protector.entities().includes(entity)) continue
    const step = () => {
      const raw = inner.getItem(key)
      if (raw === null || raw === undefined) return
      const doc = JSON.parse(raw)
      out.datasets += 1
      const next = eachRow(doc, (row) => {
        const after = reverse ? protector.openRow(entity, row) : protector.reprotectRow(entity, row)
        for (const { name, kind, activeKeyId } of protector.fieldsOf(entity)) {
          if (!Object.hasOwn(row, name) || row[name] === '' || row[name] === null) continue
          if (reverse) { if (kind === 'hash') out.irreversible += 1; else if (after[name] !== row[name]) out.protected += 1; else out.unchanged += 1; continue }
          if (!protector.isProtectedForm(row[name])) out.protected += 1
          else if (kind !== 'hash' && protector.sealedUnder(row[name]) !== activeKeyId) out.resealed += 1
          else out.unchanged += 1
        }
        return after
      })
      if (!dryRun) inner.setItem(key, JSON.stringify(next))
    }
    if (dryRun || !inner.withLock) step()
    else inner.withLock(key, step)
  }
  return out
}

/**
 * Whether the start may go ahead with these keys, like the record key policy: outside local mode every key reference
 * the dictionary uses needs its key; local mode warns.
 */
export const fieldProtectionPolicy = ({ dictionary, env = {}, host = '127.0.0.1' } = {}) => {
  const local = isLocalMode({ env, host })
  const keys = protectionKeysFromEnvironment(env)
  const needed = keyRefsOf(dictionary)
  const missing = [...needed.columns.filter((ref) => !keys.columnKeys.has(ref)), ...needed.peppers.filter((ref) => !keys.peppers.has(ref))]
  if (!missing.length) return { local, keys, missing, problems: [], warning: null }
  const names = missing.join(', ')
  if (local) return { local, keys, missing, problems: [], warning: `No column key or pepper is set for ${names}: those dictionary columns are stored in clear inside the sealed records store, which is acceptable only on a developer's machine.` }
  return { local, keys, missing, problems: [`${COLUMN_KEYS_ENV} and ${HASH_PEPPERS_ENV} must hold a key for every key reference the data dictionary uses; missing: ${names}. Set them from your secret store; setup records their references.`] }
}

/**
 * Applies the dictionary's protections to an opened platform store at start: refuses a start the policy refuses,
 * brings every published dataset to its protected form under the active keys (sealing values still in clear and
 * re-sealing values under a retired column key, one dataset at a time under its lock), and replaces `storage.records`
 * with the protected view. Without any key in local mode nothing changes, unless sealed columns already exist.
 */
export const applyFieldProtection = (storage, { dictionary, env = {}, host = env.PLATFORM_HOST || '127.0.0.1' } = {}) => {
  const policy = fieldProtectionPolicy({ dictionary, env, host })
  if (policy.problems.length) throw new FieldProtectionError('COLUMN_KEYS_REQUIRED', policy.problems[0])
  const protector = createFieldProtector({ dictionary, ...policy.keys })
  const unprotected = new Set((dictionary?.entities ?? []).map((entity) => entity.id))
  for (const entity of protector.entities()) unprotected.delete(entity)
  for (const key of storage.records.keys()) {
    const entity = entityOfKey(key)
    if (!entity || !unprotected.has(entity)) continue
    const raw = storage.records.getItem(key)
    if (typeof raw === 'string' && raw.includes(`"${COLUMN_PREFIX}`)) throw new FieldProtectionError('COLUMN_KEYS_REQUIRED', `The published ${entity} records hold sealed columns, so their column keys (${COLUMN_KEYS_ENV}) are needed to read them.`)
  }
  if (!protector.entities().length) return { protected: false, entities: [], warning: policy.warning, migration: null }
  const migration = migrateDatasetProtection(storage.records, protector, { dryRun: false })
  storage.records = createProtectedDatasetStorage(storage.records, protector)
  return { protected: true, entities: protector.entities(), warning: policy.warning, migration }
}

/**
 * What a reader with `roles` is shown of a row, by the dictionary's masks, and an audit of the attributes shown
 * unmasked because of an unmask role (names only, never values). For 3.10.18's read paths.
 */
export const revealRow = (resolved, row, { roles = [], actor = null, audit = null, now = () => new Date().toISOString() } = {}) => {
  const shown = {}
  const unmasked = []
  for (const [name, value] of Object.entries(row ?? {})) {
    const attribute = resolved.attributes.find((item) => item.name === name)
    if (!attribute?.protection || attribute.protection.kind === 'none') { shown[name] = value; continue }
    const display = displayValue(attribute, value, roles)
    shown[name] = display
    if (display === value && value !== null && value !== undefined && attribute.protection.kind !== 'hash') unmasked.push(name)
  }
  if (unmasked.length && audit && actor) {
    audit.append({ event: createEvent({ type: 'dictionary.unmasked_read', actor, at: now(), entityRefs: [{ type: 'dictionary-entity', id: resolved.id }], payload: { entity: resolved.id, attributes: unmasked.sort(), roles: [...roles].sort() } }) })
  }
  return { row: shown, unmasked }
}

export { applyMask, MASKED }
