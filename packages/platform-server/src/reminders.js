import { sha256Hex } from '@highered/demo-state'
import { DEFAULT_QUIET_HOURS, quietWindow } from './notifications.js'
import { idFor, isDestination } from './reminder-channels.js'

/**
 * Due-date reminders for an admitted student's offer and onboarding tasks (step 8.27.5).
 *
 * A reminder is a governed outbound message. It says only that an item is due and to sign in; it carries no amount, task
 * name or date. It is sent at most once per due date and window (a week ahead, and the day itself), by text only to a student
 * whose recorded opt-in is active and who has not replied STOP, outside quiet hours, and by email through the email adapter
 * (a simulated outbox until SMTP is set up). The consent it reads is the one captured when the offer was accepted (8.46.2);
 * this adds no other opt-in. Every send, simulation, refusal and failure is written to the ledger by a reference to the
 * student and the message, never a number or an address.
 */
export const REMINDER_STORE = 'reminders-v1'
export const WINDOWS = Object.freeze([{ id: 'soon', withinMs: 7 * 86_400_000 }, { id: 'today', withinMs: 86_400_000 }])
export const MAX_ATTEMPTS = 4
export const RETRY_AFTER_MS = 15 * 60_000
export const SMS_TEXT = 'HigherEd: an item is due. Sign in to see it. Reply STOP to end texts.'
export const EMAIL_SUBJECT = 'An item is due'
export const EMAIL_TEXT = 'An item is due. Sign in to HigherEd to see it.'
const who = (subject) => sha256Hex(String(subject)).slice(0, 16)

export const createReminderService = ({
  storage,
  /** () => the offer rows the enrollment owner holds. Rows carry the consent number; it is used to send and never logged. */
  offers,
  sms, email,
  /** (studentId) => the address on the student's record, or null. */
  emailFor = () => null,
  /** (studentId) => the notification choices the student kept on their account ({ email, text, inApp } booleans), or null when they kept none (8.27.49). */
  choicesFor = () => null,
  /** (type, payload) => void: the ledger. */
  log = () => {},
  now = () => Date.now(),
  quietHours = DEFAULT_QUIET_HOURS,
  utcOffsetMinutes = 0,
}) => {
  const load = () => { try { const state = JSON.parse(storage?.getItem(REMINDER_STORE) || 'null'); return state && typeof state === 'object' ? { done: {}, refused: {}, failed: {}, stopped: {}, ...state } : { done: {}, refused: {}, failed: {}, stopped: {} } } catch { return { done: {}, refused: {}, failed: {}, stopped: {} } } }
  const save = (state) => storage?.setItem(REMINDER_STORE, JSON.stringify(state))

  /** The items still due for one offer: the answer to the offer, then each open task, with their dates. */
  const dueDates = (offer) => {
    if (offer.status === 'open') return [Date.parse(offer.deadline)]
    if (offer.status === 'accepted') return Object.values(offer.tasks || {}).filter((task) => task?.status === 'open').map((task) => Date.parse(task.dueAt ?? offer.deadline))
    return []
  }
  /** The window a student is in, with the earliest due date in it, or null when nothing falls in one. */
  const windowFor = (offer, at) => {
    const ahead = dueDates(offer).filter((due) => Number.isFinite(due) && due > at).sort((a, b) => a - b)
    if (!ahead.length) return []
    return WINDOWS.filter((window) => ahead[0] - at <= window.withinMs).map((window) => ({ window: window.id, due: new Date(ahead[0]).toISOString().slice(0, 10) }))
  }

  const attempt = async (state, key, channel, deliver, summary, subject, window) => {
    const slot = `${key}|${channel}`
    const failure = state.failed[slot]
    if (failure && (failure.count >= MAX_ATTEMPTS || now() - failure.at < RETRY_AFTER_MS)) return
    const result = await deliver()
    const base = { channel, window, student: who(subject), message: key }
    if (result.ok) {
      state.done[slot] = { at: new Date(now()).toISOString(), simulated: result.simulated === true }
      delete state.failed[slot]
      summary[result.simulated ? 'simulated' : 'sent']++
      log(result.simulated ? 'reminder.simulated' : 'reminder.sent', { ...base, choice: choicesFor(subject) ? 'chosen' : 'default' })
    } else {
      const count = (failure?.count || 0) + 1
      state.failed[slot] = { count, at: now(), code: result.code }
      summary.failed++
      log(count >= MAX_ATTEMPTS ? 'reminder.failed' : 'reminder.retry', { ...base, code: result.code, attempts: count })
    }
  }
  const refuse = (state, slot, reason, summary, base) => {
    summary.refused[reason] = (summary.refused[reason] || 0) + 1
    if (state.refused[slot] === reason) return
    state.refused[slot] = reason
    log('reminder.refused', { ...base, reason })
  }

  /** One pass over every offer. Safe to run as often as wanted: a reminder already sent is never sent again. */
  const run = async () => {
    const state = load(), at = now(), summary = { sent: 0, simulated: 0, failed: 0, deferred: 0, refused: {} }
    const quiet = quietWindow({ quietHours, utcOffsetMinutes }, at)
    for (const offer of offers()) {
      const subject = offer?.studentId
      if (!subject) continue
      for (const { window, due } of windowFor(offer, at)) {
        const key = idFor('reminder', subject, due, window)
        const base = { window, student: who(subject), message: key }
        // A student who kept channel choices on their account is reminded only through the channels they chose; with none kept, the
        // defaults below apply. A text still needs the Home opt-in as well: choosing it here never turns texts on.
        const chosen = choicesFor(subject)
        const wants = (channel) => chosen === null || chosen === undefined || chosen[channel] === true
        // Text.
        const slot = `${key}|sms`
        if (!state.done[slot] && !(state.failed[slot]?.count >= MAX_ATTEMPTS)) {
          const consent = offer.smsConsent
          if (!wants('text')) refuse(state, slot, 'not_chosen', summary, { ...base, channel: 'sms' })
          else if (!sms?.configured) refuse(state, slot, 'sms_not_configured', summary, { ...base, channel: 'sms' })
          else if (state.stopped[subject] || consent?.active === false) refuse(state, slot, 'opted_out', summary, { ...base, channel: 'sms' })
          else if (!consent?.active) refuse(state, slot, 'no_opt_in', summary, { ...base, channel: 'sms' })
          else if (!isDestination('sms', consent.number)) refuse(state, slot, 'no_valid_number', summary, { ...base, channel: 'sms' })
          else if (quiet.quiet) summary.deferred++
          else await attempt(state, key, 'sms', () => sms.send({ to: consent.number, text: SMS_TEXT }), summary, subject, window)
        }
        // Email: not covered by the text opt-in; sent to the address on the student's record, or simulated.
        const emailSlot = `${key}|email`
        if (!state.done[emailSlot] && !(state.failed[emailSlot]?.count >= MAX_ATTEMPTS)) {
          const address = wants('email') ? emailFor(subject) : null
          if (!wants('email')) refuse(state, emailSlot, 'not_chosen', summary, { ...base, channel: 'email' })
          else if (!email) refuse(state, emailSlot, 'email_not_available', summary, { ...base, channel: 'email' })
          else if (!isDestination('email', address)) refuse(state, emailSlot, 'no_address', summary, { ...base, channel: 'email' })
          else if (quiet.quiet) summary.deferred++
          else await attempt(state, key, 'email', () => email.deliver({ id: key, to: address, subject: EMAIL_SUBJECT, text: EMAIL_TEXT }), summary, subject, window)
        }
      }
    }
    save(state)
    return summary
  }

  /** A student replied STOP: no text is sent to them again, whatever their stored consent says. */
  const stop = (subject) => {
    if (!subject) return { ok: false }
    const state = load()
    state.stopped[subject] = new Date(now()).toISOString()
    save(state)
    log('reminder.opted_out', { student: who(subject), channel: 'sms' })
    return { ok: true }
  }
  return Object.freeze({ run, stop, isStopped: (subject) => Boolean(load().stopped[subject]) })
}
