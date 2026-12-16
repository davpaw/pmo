import { definePart } from '@highered/ui-kernel'
import { aidData } from './data.js'

export const DISBURSEMENT_ERRORS = Object.freeze({
  REMINDER_NOT_CONFIRMED: { title: 'Reminder not confirmed', message: 'A reminder is recorded only after a person reads it and confirms it.', action: 'Read the reminder, then tick the confirmation.' },
  REMINDER_EMPTY: { title: 'Nothing to send', message: 'There is no reminder text, or nobody is waiting in that group.', action: 'Draft a reminder first.' },
})

export const AUDIENCES = Object.freeze({ student: 'not-accepted', documents: 'delayed' })

/** How many awards are in each reminder group, from the overview counts. */
export const audienceCounts = () => { const { byState } = aidData().disbursementOverview(); return { student: byState['not-accepted'] ?? 0, documents: byState.delayed ?? 0 } }

/**
 * A reminder about awards that wait on a student or on documents. The assistant or the screen may draft the words, but
 * recording the reminder takes the reviewer's own confirmation of the text they read; the demonstration delivers nothing (G-037).
 */
export const disbursementPart = definePart({
  id: 'money-disbursement',
  errors: DISBURSEMENT_ERRORS,
  state: () => ({ reminderDraft: null, reminders: [], reminderError: null }),
  onRoleChange: () => ({ reminderDraft: null, reminderError: null }),
  actions: (ctx) => ({
    draftReminder(audience) {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      if (!Object.hasOwn(AUDIENCES, audience)) return ctx.fail('REMINDER_EMPTY', { reminderError: 'empty' })
      const count = audienceCounts()[audience]
      if (count === 0) return ctx.fail('REMINDER_EMPTY', { reminderDraft: null, reminderError: 'nothing' })
      ctx.set({ reminderDraft: { audience, count, text: null }, reminderError: null })
      return { ok: true }
    },
    editReminder(text) {
      const draft = ctx.get().reminderDraft
      if (!ctx.can('eligibility.propose') || !draft) return ctx.denied()
      ctx.set({ reminderDraft: { ...draft, text: String(text ?? '').slice(0, 1000) } })
      return { ok: true }
    },
    /** Records the reminder only for a draft the person has read and confirmed. Nothing is delivered. */
    sendReminder({ text, confirmed }) {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const draft = ctx.get().reminderDraft
      const words = String(text ?? '').trim().slice(0, 1000)
      if (!draft || !words) return ctx.fail('REMINDER_EMPTY', { reminderError: 'empty' })
      if (confirmed !== true) return ctx.fail('REMINDER_NOT_CONFIRMED', { reminderError: 'unconfirmed' })
      const entry = { id: ctx.newId('reminder'), audience: draft.audience, count: draft.count, text: words, by: ctx.actor(), at: ctx.nowIso() }
      ctx.set({ reminders: [entry, ...ctx.get().reminders], reminderDraft: null, reminderError: null, ...ctx.record('aid.reminder_recorded', entry.id, `Reminder recorded for ${draft.count} awards waiting on ${draft.audience === 'student' ? 'the student' : 'documents'}`), ...ctx.flash('Reminder recorded') })
      return { ok: true, id: entry.id }
    },
  }),
  bindings: {
    change: { 'reminder-text': (store, element) => store.editReminder(element.value) },
    submit: {
      'disbursement-reminder': (store, form, event) => {
        const data = new FormData(form)
        if (event?.submitter?.value === 'send') return store.sendReminder({ text: data.get('text'), confirmed: data.get('confirm') === 'yes' })
        return store.draftReminder(String(data.get('audience') ?? ''))
      },
    },
  },
})
