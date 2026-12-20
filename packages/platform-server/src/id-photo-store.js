import { randomBytes } from 'node:crypto'
import { createEvent } from '../../../src/contracts/event.js'

/**
 * A student's ID card photo (step 8.27.58).
 *
 * The student sends the still they confirmed; the platform keeps it and hands back a reference (`photos/<id>`), which is all the
 * student-id record ever holds: never the image, never a URL. Only a JPEG or PNG up to 5 MB is kept, checked by its first bytes and
 * not by what the sender says it is. A person reads and removes only their own photo, resolved from the signed-in actor. The audit
 * records that a photo was stored or removed and its size, never its content. The photo is personal data: it is not part of any
 * record a model reads (G-006) and no other role can read it.
 */
export const ID_PHOTO_KEY = 'id-photos-v1'
export const ID_PHOTO_MAX_BYTES = 5 * 1024 * 1024
export const ID_PHOTO_TYPES = Object.freeze({ 'image/jpeg': 'jpg', 'image/png': 'png' })
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

export class IdPhotoError extends Error {
  constructor(message, code = 'ID_PHOTO_INVALID', status = 400) {
    super(message)
    this.name = 'IdPhotoError'
    this.code = code
    this.status = status
  }
}

/** The type the bytes really are, or null. */
export const sniffImage = (bytes) => {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  return null
}

export const createIdPhotoStore = ({ storage, audit = null, now = () => new Date().toISOString(), key = ID_PHOTO_KEY } = {}) => {
  if (!storage) throw new TypeError('createIdPhotoStore needs storage.')
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return {}
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new IdPhotoError('The ID photo store is unreadable. Restore it from backup before starting.', 'ID_PHOTO_STORE_CORRUPT', 500) }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new IdPhotoError('The ID photo store is not in the expected shape.', 'ID_PHOTO_STORE_CORRUPT', 500)
    return parsed
  }
  let state = load()
  const record = (type, personId, payload) => audit?.append({
    event: createEvent({ type, entityRefs: [{ type: 'person', id: personId }], actor: { kind: 'person', id: personId }, at: now(), payload }),
  })
  const persist = (next) => { storage.setItem(key, JSON.stringify(next)); state = next }

  return {
    /** The person's own photo (with its bytes as base64), or null. */
    get(personId) {
      const held = state[personId]
      return held ? { ref: held.ref, contentType: held.contentType, size: held.size, storedAt: held.storedAt, locked: held.locked === true, data: held.data } : null
    },
    /** Keeps the person's photo, replacing an earlier one that is not locked. Throws for anything that is not a JPEG or PNG within the limit. */
    put(personId, { contentType, data } = {}) {
      if (!personId) throw new IdPhotoError('A photo belongs to a signed-in person.', 'ID_PHOTO_PERSON_REQUIRED', 403)
      if (!Object.hasOwn(ID_PHOTO_TYPES, contentType)) throw new IdPhotoError('Send a JPEG or PNG photo.', 'ID_PHOTO_TYPE', 415)
      if (typeof data !== 'string' || !data || !BASE64.test(data)) throw new IdPhotoError('Send the photo as base64.')
      if (Math.floor(data.length * 3 / 4) > ID_PHOTO_MAX_BYTES + 3) throw new IdPhotoError('The photo is larger than 5 MB.', 'ID_PHOTO_TOO_LARGE', 413)
      const bytes = Buffer.from(data, 'base64')
      if (bytes.length > ID_PHOTO_MAX_BYTES) throw new IdPhotoError('The photo is larger than 5 MB.', 'ID_PHOTO_TOO_LARGE', 413)
      if (sniffImage(bytes) !== contentType) throw new IdPhotoError('The file is not the kind of image it says it is.', 'ID_PHOTO_TYPE', 415)
      if (state[personId]?.locked) throw new IdPhotoError('The ID office already accepted this photo.', 'ID_PHOTO_LOCKED', 409)
      const ref = `photos/${randomBytes(12).toString('hex')}.${ID_PHOTO_TYPES[contentType]}`
      const storedAt = now()
      persist({ ...state, [personId]: { ref, contentType, size: bytes.length, storedAt, locked: false, data } })
      record('id_photo.stored', personId, { size: bytes.length, contentType })
      return { ref, contentType, size: bytes.length, storedAt }
    },
    /** The ID office accepted it: it can no longer be removed or replaced by the student. Returns whether there was a photo. */
    lock(personId) {
      if (!state[personId]) return false
      persist({ ...state, [personId]: { ...state[personId], locked: true } })
      record('id_photo.locked', personId, {})
      return true
    },
    /** Deletes the person's photo unless the office accepted it. Returns whether there was one. */
    remove(personId) {
      const held = state[personId]
      if (!held) return false
      if (held.locked) throw new IdPhotoError('The ID office already accepted this photo.', 'ID_PHOTO_LOCKED', 409)
      const { [personId]: gone, ...rest } = state
      persist(rest)
      record('id_photo.removed', personId, { size: gone.size })
      return true
    },
  }
}
