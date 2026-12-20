import { createEvent } from '../../../src/contracts/event.js'

/**
 * A student's display and notification choices, kept on their account so they follow them across devices (step 8.27.48).
 *
 * Only a closed shape is accepted: the display choices the Preferences screen sends and yes/no notification choices. No colours, image,
 * name, phone number or record data is ever held, and nothing is held without the person's agreement: a save is the agreement and is
 * recorded as the `account-preferences` consent scope. A person reads, saves and removes only their own copy, resolved from the signed-in
 * actor. Removing it deletes the values (not a voided history): the audit keeps that it happened and which fields, never what they were.
 */
export const ACCOUNT_PREFERENCES_KEY = 'account-preferences-v1'
export const ACCOUNT_PREFERENCES_SCOPE = 'account-preferences'
const WORD = /^[A-Za-z0-9][A-Za-z0-9_.:/+-]{0,39}$/
const NOTIFY_KEY = /^[A-Za-z][A-Za-z0-9]{0,29}$/
const MAX_NOTIFICATIONS = 12
const DISPLAY = Object.freeze({
  theme: (value) => typeof value === 'string' && WORD.test(value),
  language: (value) => typeof value === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/.test(value),
  locale: (value) => typeof value === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/.test(value),
  timeZone: (value) => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){0,2}$/.test(value) && value.length <= 40,
  textSize: (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 0.5 && value <= 4) || (typeof value === 'string' && WORD.test(value)),
  reducedMotion: (value) => typeof value === 'boolean',
  density: (value) => typeof value === 'string' && WORD.test(value),
})

export class AccountPreferencesError extends Error {
  constructor(message, code = 'ACCOUNT_PREFERENCES_INVALID', status = 400) {
    super(message)
    this.name = 'AccountPreferencesError'
    this.code = code
    this.status = status
  }
}

/** The preferences as the store would keep them, or null when anything is outside the closed shape. */
export const closedPreferences = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const out = {}
  for (const [key, item] of Object.entries(value)) {
    if (key === 'notifications') {
      if (!item || typeof item !== 'object' || Array.isArray(item) || Object.keys(item).length > MAX_NOTIFICATIONS) return null
      const choices = {}
      for (const [name, on] of Object.entries(item)) {
        if (!NOTIFY_KEY.test(name) || typeof on !== 'boolean') return null
        choices[name] = on
      }
      out.notifications = choices
    } else if (Object.hasOwn(DISPLAY, key) && DISPLAY[key](item)) out[key] = item
    else return null
  }
  return Object.keys(out).length ? out : null
}

export const createAccountPreferencesStore = ({ storage, audit = null, now = () => new Date().toISOString(), key = ACCOUNT_PREFERENCES_KEY } = {}) => {
  if (!storage) throw new TypeError('createAccountPreferencesStore needs storage.')
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return {}
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new AccountPreferencesError('The account preferences store is unreadable. Restore it from backup before starting.', 'ACCOUNT_PREFERENCES_STORE_CORRUPT', 500) }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new AccountPreferencesError('The account preferences store is not in the expected shape.', 'ACCOUNT_PREFERENCES_STORE_CORRUPT', 500)
    return parsed
  }
  let state = load()
  const record = (type, personId, payload) => audit?.append({
    event: createEvent({ type, entityRefs: [{ type: 'person', id: personId }], actor: { kind: 'person', id: personId }, at: now(), payload }),
  })
  const persist = (next) => { storage.setItem(key, JSON.stringify(next)); state = next }

  return {
    /** The person's own copy, or null. */
    get(personId) {
      const held = state[personId]
      return held ? { preferences: structuredClone(held.preferences), updatedAt: held.updatedAt } : null
    },
    /** Keeps the person's copy, replacing the earlier one. Throws for anything outside the closed shape. */
    set(personId, preferences) {
      if (!personId) throw new AccountPreferencesError('Preferences belong to a signed-in person.', 'ACCOUNT_PREFERENCES_PERSON_REQUIRED', 403)
      const kept = closedPreferences(preferences)
      if (!kept) throw new AccountPreferencesError('Send only the display and yes/no notification choices the Preferences screen offers.')
      const at = now()
      persist({ ...state, [personId]: { preferences: kept, updatedAt: at } })
      record('account_preferences.saved', personId, { fields: Object.keys(kept).sort() })
      return { preferences: structuredClone(kept), updatedAt: at }
    },
    /** Deletes the person's copy. Returns whether there was one. */
    remove(personId) {
      if (!state[personId]) return false
      const { [personId]: gone, ...rest } = state
      persist(rest)
      record('account_preferences.removed', personId, { fields: Object.keys(gone.preferences).sort() })
      return true
    },
  }
}

/**
 * The reminder service's view of the account copy (8.27.49): the person's yes/no notification choices, or null when they kept none.
 * Only the three channel booleans leave this function; a missing channel counts as not chosen.
 */
export const channelChoicesFor = store => personId => {
  const notifications = store.get(personId)?.preferences?.notifications
  return notifications ? { email: notifications.email === true, text: notifications.text === true, inApp: notifications.inApp === true } : null
}
