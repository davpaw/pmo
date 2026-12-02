import { appendEntry } from './governance.js'
import {
  DECISIONS, DEFAULT_PREFS, buildNotice, matriculation, missingItems, nextStepFor, packageAid, registrationBlock,
} from './lifecycle.js'

const CHANNELS = Object.freeze(['email', 'sms'])
const aidText = (app) => {
  switch (app.aid.status) {
    case 'offered': return [`Your package is ready: $${app.aid.package.free.toLocaleString('en-US')} you do not repay, plus an optional loan.`, 'Open your journey to review it.']
    case 'accepted': return ['You accepted your aid offer.']
    case 'declined': return ['You declined your aid offer.']
    case 'on-hold': case 'needs-package': return ['The aid office is preparing your package.']
    default: return ['Aid is prepared after you are admitted.']
  }
}

/**
 * Workflow actions for applications, offers, aid, notices, enrollment and
 * registration. The store hands in its own helpers so these share one state,
 * one ledger and one set of pause rules.
 */
export const createLifecycleActions = (ctx) => {
  const { get, set, flash, fail, refuse, paused, degraded, denied, nowIso, newId, reasonOf, actor } = ctx

  const appById = (id) => get().applications.find((app) => app.id === id)
  const mine = () => get().applications.find((app) => app.isYou)
  const stamp = (app, label) => [...app.timeline, { at: nowIso(), label }]
  const ledgerFor = (entries) => entries.reduce((ledger, entry) => appendEntry(ledger, { at: nowIso(), actor: actor(), ...entry }), get().ledger)
  const needReason = (why) => (why.length < 3 ? fail('ACCESS_REASON_REQUIRED', { flash: flash('A reason is required.', 'warn').flash }) : null)

  /** One change to one application, with its notices and ledger entries. Enrolls the applicant once every item is done. */
  const commit = (id, change, { events = [], entries = [], text, tone, extra = {} } = {}) => {
    const before = appById(id)
    let next = { ...before, ...change(before) }
    const sent = [...events]
    const log = [...entries]
    if (next.stage === 'admitted' && next.offer.status !== 'declined' && matriculation(next).complete) {
      next = { ...next, stage: 'enrolled', timeline: stamp(next, 'Matriculation complete: enrolled') }
      sent.push('enrolled')
      log.push({ action: 'enrollment.completed', subject: id, summary: `${next.name} is enrolled for ${next.term}` })
    }
    const prefs = next.isYou ? get().noticePrefs : DEFAULT_PREFS
    const made = sent.map((event) => ({ id: newId('notice'), appId: id, at: nowIso(), read: false, ...buildNotice(next, event, prefs) }))
    set({
      applications: get().applications.map((app) => (app.id === id ? next : app)),
      notices: [...made.reverse(), ...get().notices],
      ledger: log.length ? ledgerFor(log) : get().ledger,
      ...extra,
      ...(text ? flash(text, tone) : {}),
    })
    return { ok: true }
  }

  const asApplicant = () => (get().role === 'applicant' ? mine() : null)

  return {
    /* ---------- Applicant ---------- */

    submitApplication() {
      const app = asApplicant()
      if (!app) return denied()
      if (app.stage !== 'prospect') return refuse('NOT_READY')
      if (degraded()) return paused()
      const missing = missingItems(app).length > 0
      return commit(app.id, (a) => ({ stage: missing ? 'more_info_needed' : 'applicant', timeline: stamp(a, 'Application submitted') }), {
        events: missing ? ['submitted', 'info-needed'] : ['submitted'],
        entries: [{ action: 'application.submitted', subject: app.id, summary: `${app.name} applied to ${app.program}, ${app.term}` }],
        text: missing ? 'Submitted. One item is still missing.' : 'Submitted. A reviewer will look at your file.',
        tone: missing ? 'warn' : 'ok',
      })
    },

    uploadItem(itemId) {
      const app = asApplicant()
      if (!app) return denied()
      const missing = missingItems(app)
      const item = missing.find((entry) => entry.id === itemId)
      if (!item) return { ok: false, code: 'NOT_FOUND' }
      if (!['prospect', 'more_info_needed'].includes(app.stage)) return refuse('NOT_READY')
      if (degraded()) return paused()
      const completes = app.stage === 'more_info_needed' && missing.length === 1
      return commit(app.id, (a) => ({
        file: itemId === 'requested' ? a.file : { ...a.file, [itemId]: true },
        request: itemId === 'requested' ? { ...a.request, done: true } : a.request,
        stage: completes ? 'applicant' : a.stage,
        timeline: stamp(a, `Added: ${item.label}`),
      }), {
        events: completes ? ['complete'] : [],
        entries: completes ? [{ action: 'application.completed', subject: app.id, summary: `${app.name}'s file is complete` }] : [],
        text: completes ? 'File complete. A reviewer will look at it.' : `${item.label} added.`,
      })
    },

    acceptOffer() {
      const app = asApplicant()
      if (!app) return denied()
      if (app.stage !== 'admitted' || app.offer.status !== 'open') return refuse('NOT_READY')
      if (degraded()) return paused()
      return commit(app.id, (a) => ({ offer: { ...a.offer, status: 'accepted' }, timeline: stamp(a, `Accepted the offer and paid the $${a.offer.deposit} deposit`) }), {
        events: ['offer-accepted'],
        entries: [{ action: 'offer.accepted', subject: app.id, summary: `${app.name} accepted the offer` }],
        text: 'Offer accepted. Your seat is held.',
      })
    },

    declineOffer() {
      const app = asApplicant()
      if (!app) return denied()
      if (app.stage !== 'admitted' || app.offer.status !== 'open') return refuse('NOT_READY')
      if (degraded()) return paused()
      return commit(app.id, (a) => ({ offer: { ...a.offer, status: 'declined' }, timeline: stamp(a, 'Declined the offer') }), {
        events: ['offer-declined'],
        entries: [{ action: 'offer.declined', subject: app.id, summary: `${app.name} declined the offer; the seat is released` }],
        extra: { seatsLeft: get().seatsLeft + 1 },
        text: 'Offer declined. Your seat was released.',
        tone: 'warn',
      })
    },

    respondAid(mode) {
      const app = asApplicant()
      if (!app) return denied()
      if (!['free', 'all', 'decline'].includes(mode)) return { ok: false, code: 'UNKNOWN_DECISION' }
      if (app.aid.status !== 'offered') return refuse('NOT_READY')
      if (degraded()) return paused()
      const accepted = mode !== 'decline'
      return commit(app.id, (a) => ({
        aid: { ...a.aid, status: accepted ? 'accepted' : 'declined', loanAccepted: mode === 'all' },
        timeline: stamp(a, accepted ? (mode === 'all' ? 'Accepted the aid offer including the loan' : 'Accepted the grant and scholarship, not the loan') : 'Declined the aid offer'),
      }), {
        events: ['aid-accepted'],
        entries: [{ action: 'aid.responded', subject: app.id, summary: `${app.name} ${accepted ? 'accepted' : 'declined'} the aid offer`, restricted: true }],
        text: accepted ? 'Aid decision recorded.' : 'Aid declined.',
        tone: accepted ? 'ok' : 'warn',
      })
    },

    completeStep(step) {
      const app = asApplicant()
      if (!app) return denied()
      if (!['health', 'orientation'].includes(step)) return { ok: false, code: 'NOT_FOUND' }
      if (app.stage !== 'admitted' || app.offer.status !== 'accepted' || app.matric[step]) return refuse('NOT_READY')
      if (degraded()) return paused()
      return commit(app.id, (a) => ({ matric: { ...a.matric, [step]: true }, timeline: stamp(a, step === 'health' ? 'Health form sent' : 'Signed up for orientation') }), {
        entries: step === 'health' ? [{ action: 'matriculation.health-received', subject: app.id, summary: 'Health form received (contents restricted)', restricted: true }] : [],
        text: step === 'health' ? 'Health form received. Staff can see that it arrived, not what it says.' : 'Orientation saved.',
      })
    },

    register(optionId) {
      const app = asApplicant()
      if (!app) return denied()
      const code = registrationBlock(app, optionId)
      if (code === 'NOT_FOUND') return { ok: false, code }
      if (code) return refuse(code)
      if (degraded()) return paused()
      return commit(app.id, (a) => ({ stage: 'registered', registration: { status: 'registered', option: optionId }, timeline: stamp(a, 'Registered for the first term') }), {
        events: ['registered'],
        entries: [{ action: 'registration.completed', subject: app.id, summary: `${app.name} registered for ${app.term}` }],
        text: 'Registered. Your schedule is saved.',
      })
    },

    setNoticePref(channel, on) {
      if (get().role !== 'applicant') return denied()
      if (!CHANNELS.includes(channel)) return { ok: false, code: 'NOT_FOUND' }
      const enabled = Boolean(on)
      if (enabled && degraded()) return paused()
      set({
        noticePrefs: { ...get().noticePrefs, [channel]: enabled },
        ...(degraded() ? {} : { ledger: ledgerFor([{ action: enabled ? 'consent.granted' : 'consent.withdrawn', subject: `notices:${channel}`, summary: `${channel === 'sms' ? 'Text' : 'Email'} notices turned ${enabled ? 'on' : 'off'}` }]) }),
        ...flash(`${channel === 'sms' ? 'Text' : 'Email'} notices ${enabled ? 'on' : 'off'}`, enabled ? 'ok' : 'warn'),
      })
      return { ok: true }
    },

    markNoticesRead() {
      if (get().role !== 'applicant') return denied()
      const own = mine().id
      set({ notices: get().notices.map((notice) => (notice.appId === own ? { ...notice, read: true } : notice)) })
      return { ok: true }
    },

    applicantAnswer(utterance) {
      const app = mine()
      const at = nowIso()
      const t = utterance.toLowerCase()
      const base = { kind: 'info', utterance, scopesUsed: [], at, action: { label: 'Open my journey', route: 'journey' } }
      if (/aid|grant|loan|scholarship|afford|cost|pay/.test(t)) return { ...base, title: 'Your aid', lines: aidText(app) }
      if (/notice|notif|text|email|message/.test(t)) {
        const unread = get().notices.filter((notice) => notice.appId === app.id && !notice.read).length
        return { ...base, title: `${unread} unread ${unread === 1 ? 'notice' : 'notices'}`, lines: ['Decisions and aid amounts appear only in your account.'], action: { label: 'Open notices', route: 'notices' } }
      }
      const step = nextStepFor(app)
      return { ...base, title: step.title, lines: [step.detail] }
    },

    /* ---------- Admissions ---------- */

    selectApplication(id) {
      if (!['admissions', 'aid'].includes(get().role)) return denied()
      const app = appById(id)
      if (!app || app.stage === 'prospect' || (get().role === 'aid' && app.aid.status === 'none')) return { ok: false, code: 'NOT_FOUND' }
      if (degraded()) return paused()
      set({ selectedApplicationId: id, ledger: ledgerFor([{ action: 'access.granted', subject: id, summary: `Opened application: ${app.name}` }]) })
      return { ok: true }
    },

    decideApplication(id, decision, reason) {
      if (get().role !== 'admissions') return denied()
      const app = appById(id)
      if (!app || app.stage === 'prospect') return { ok: false, code: 'NOT_FOUND' }
      if (!DECISIONS.includes(decision)) return { ok: false, code: 'UNKNOWN_DECISION' }
      const from = decision === 'admit' || decision === 'deny' ? ['applicant', 'waitlisted'] : ['applicant']
      if (!from.includes(app.stage)) return refuse('NOT_READY')
      if (degraded()) return paused()
      const why = reasonOf(reason)
      const blocked = needReason(why)
      if (blocked) return blocked
      if (decision === 'admit' && get().seatsLeft <= 0) return refuse('NO_SEATS')
      if (decision === 'admit' && missingItems(app).length > 0) return refuse('NOT_READY')
      const by = actor().split(' (')[0]
      const record = { by, outcome: decision, reason: why, at: nowIso() }
      const entry = (summary) => [{ action: 'application.decided', subject: id, summary: `${app.name}: ${summary}`, restricted: true }]

      if (decision === 'request-info') {
        return commit(id, (a) => ({ stage: 'more_info_needed', request: { label: why, done: false }, timeline: stamp(a, `More information requested: ${why}`) }), {
          events: ['info-needed'], entries: entry('more information requested'), text: 'Requested. The applicant is notified.',
        })
      }
      if (decision === 'waitlist') {
        return commit(id, (a) => ({ stage: 'waitlisted', decision: record, timeline: stamp(a, `Waitlisted: ${why}`) }), {
          events: ['waitlisted'], entries: entry('waitlisted'), text: 'Waitlisted. The applicant sees your reason.', tone: 'warn',
        })
      }
      if (decision === 'deny') {
        return commit(id, (a) => ({ stage: 'denied', decision: record, timeline: stamp(a, `Not admitted: ${why}`) }), {
          events: ['denied'], entries: entry('not admitted'), text: 'Recorded. The applicant sees your reason.', tone: 'warn',
        })
      }
      return commit(id, (a) => ({
        stage: 'admitted', decision: record, offer: { ...a.offer, status: 'open' }, aid: { ...a.aid, status: 'needs-package' },
        timeline: stamp(a, `Admitted: ${why}`),
      }), {
        events: ['admitted'], entries: entry('admitted'), extra: { seatsLeft: get().seatsLeft - 1 }, text: 'Admitted. The offer and aid review start now.',
      })
    },

    /* ---------- Aid ---------- */

    releaseAid(id, decision, note) {
      if (get().role !== 'aid') return denied()
      const app = appById(id)
      if (!app || app.aid.status === 'none') return { ok: false, code: 'NOT_FOUND' }
      if (!['release', 'hold'].includes(decision)) return { ok: false, code: 'UNKNOWN_DECISION' }
      if (!['needs-package', 'on-hold'].includes(app.aid.status) || app.offer.status === 'declined') return refuse('NOT_READY')
      if (degraded()) return paused()
      const why = reasonOf(note)
      const blocked = needReason(why)
      if (blocked) return blocked
      if (decision === 'hold') {
        return commit(id, (a) => ({ aid: { ...a.aid, status: 'on-hold', note: why }, timeline: stamp(a, 'Aid package held for review') }), {
          entries: [{ action: 'aid.held', subject: id, summary: `${app.name}: held for review`, restricted: true }], text: 'Held. Nothing is sent to the applicant.', tone: 'warn',
        })
      }
      return commit(id, (a) => ({ aid: { ...a.aid, status: 'offered', package: packageAid(a), note: why }, timeline: stamp(a, 'Aid offer released') }), {
        events: ['aid-offered'],
        entries: [{ action: 'aid.released', subject: id, summary: `Aid package released for ${app.name}`, restricted: true }],
        text: 'Released. Amounts appear in the applicant’s account only.',
      })
    },

    /* ---------- Registrar ---------- */

    clearHold(id, holdId, reason) {
      if (get().role !== 'registrar') return denied()
      const app = appById(id)
      const hold = app?.holds.find((item) => item.id === holdId)
      if (!hold) return { ok: false, code: 'NOT_FOUND' }
      if (degraded()) return paused()
      const why = reasonOf(reason)
      const blocked = needReason(why)
      if (blocked) return blocked
      return commit(id, (a) => ({ holds: a.holds.filter((item) => item.id !== holdId), timeline: stamp(a, `Hold cleared: ${hold.label}`) }), {
        events: ['hold-cleared'],
        entries: [{ action: 'registration.hold-cleared', subject: id, summary: `${hold.label}: ${why}` }],
        text: 'Hold cleared. The student is notified.',
      })
    },
  }
}
