/**
 * What a service may put in the payload of an event it reports (step 3.5.4).
 *
 * The event feed is read by auditors and administrators and kept for years, so a payload carries identifiers, codes, counts,
 * hashes and times, not prose. Free text can name a person or describe their health, money or discipline, and an event cannot
 * be corrected once written. The rule is on the shape, so it holds for every event type and needs no list of them:
 *
 *   - a field name must be an identifier-like name (ending Id, Ids, Code, Codes, Hash, Ref, Count, At, Version, Kind, Status,
 *     Term) or one of a short list of plain names (term, status, code, count, kind, version), never a name for prose;
 *   - a value is a number, a boolean, null, or a short token without spaces; or a flat list of them. No nested objects.
 *
 * A refusal names the fields, never their values.
 */

export const EVENT_PAYLOAD_MAX_FIELDS = 20
export const EVENT_PAYLOAD_MAX_LIST = 50
export const EVENT_PAYLOAD_MAX_TOKEN = 120
export const EVENT_ENTITY_REFS_MAX = 20

const PLAIN_NAMES = new Set(['term', 'status', 'code', 'count', 'kind', 'version'])
const NAME = /^[a-z][A-Za-z0-9]{0,39}$/
const NAME_ENDINGS = /(Id|Ids|Code|Codes|Hash|Ref|Refs|Count|At|Version|Kind|Status|Term)$/
const TOKEN = new RegExp(`^[A-Za-z0-9][A-Za-z0-9._:/#@+-]{0,${EVENT_PAYLOAD_MAX_TOKEN - 1}}$`)

const nameAllowed = (name) => NAME.test(name) && (PLAIN_NAMES.has(name) || (NAME_ENDINGS.test(name) && name.length > 3))
const scalarAllowed = (value) => value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && TOKEN.test(value))
const valueAllowed = (value) => scalarAllowed(value) || (Array.isArray(value) && value.length <= EVENT_PAYLOAD_MAX_LIST && value.every(scalarAllowed))

/**
 * @param {unknown} payload
 * @returns {{ ok: true } | { ok: false, fields: string[] }} the names of the fields that are not allowed
 */
export const checkEventPayload = (payload) => {
  if (payload === undefined) return { ok: true }
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return { ok: false, fields: ['payload'] }
  const names = Object.keys(payload)
  const rejected = names.filter((name) => !nameAllowed(name) || !valueAllowed(payload[name]))
  if (names.length > EVENT_PAYLOAD_MAX_FIELDS) rejected.push(`(more than ${EVENT_PAYLOAD_MAX_FIELDS} fields)`)
  return rejected.length ? { ok: false, fields: rejected.map((name) => name.slice(0, 60)) } : { ok: true }
}

/** Entity refs are `{ type, id }` and nothing else; anything beyond that is dropped rather than carried into the ledger. */
export const cleanEntityRefs = (refs) => {
  if (refs === undefined) return { ok: true, refs: [] }
  if (!Array.isArray(refs) || refs.length > EVENT_ENTITY_REFS_MAX) return { ok: false }
  const cleaned = []
  for (const ref of refs) {
    if (typeof ref?.type !== 'string' || typeof ref?.id !== 'string' || !/^[a-z][a-z0-9_-]{0,39}$/.test(ref.type) || !/^[A-Za-z0-9][A-Za-z0-9_.:|@+-]{0,199}$/.test(ref.id)) return { ok: false }
    cleaned.push({ type: ref.type, id: ref.id })
  }
  return { ok: true, refs: cleaned }
}
