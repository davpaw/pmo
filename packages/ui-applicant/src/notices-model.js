import { NOTICE_EVENTS } from '@highered/ui-lifecycle'

const AID_EVENTS = new Set(['aid-offered', 'aid-accepted'])
const REGISTRAR_EVENTS = new Set(['enrolled', 'registered', 'hold-cleared'])

/** Which group a notice belongs to, from the event's own flags: a decision, something to do by a date, or an update. */
export const noticeKind = (notice) => {
  const spec = NOTICE_EVENTS[notice.event] || {}
  if (spec.sensitive) return 'decision'
  if (spec.urgent) return 'action'
  return 'update'
}

/** The office a notice comes from. */
export const noticeSource = (notice) => (AID_EVENTS.has(notice.event) ? 'aid' : REGISTRAR_EVENTS.has(notice.event) ? 'registrar' : 'admissions')

/** True when the notice text may carry a decision or an aid amount, so a summary must not repeat it. */
export const isWithheld = (notice) => noticeKind(notice) === 'decision' || AID_EVENTS.has(notice.event) || /\$\s?\d/.test(String(notice.body || ''))

/** When the applicant agreed to text, from the audit log; null when there is no consent on record. */
export const smsConsentAt = (state) => {
  if (!state.noticePrefs?.sms) return null
  const entry = [...(state.ledger || [])].reverse().find((item) => item.subject === 'notices:sms' && ['consent.granted', 'consent.withdrawn'].includes(item.action))
  return entry?.action === 'consent.granted' ? entry.at : null
}

/** Unread first, then earlier ones; newest first inside each group. */
export const groupNotices = (notices) => {
  const byNewest = (a, b) => Date.parse(b.at) - Date.parse(a.at)
  return { unread: notices.filter((notice) => !notice.read).sort(byNewest), earlier: notices.filter((notice) => notice.read).sort(byNewest) }
}
