import { definePart } from '@highered/ui-kernel'
import { ANNOUNCEMENT_AUDIENCES, ANNOUNCEMENT_LIMITS } from '@highered/campus-life'
import { campusLifeData } from './data.js'

const EMPTY = Object.freeze({ title: '', body: '', audience: 'all-students', sentence: '', proposedFor: null })
const RESIDENT = /\b(resident|residents|dorm|dorms|hall|halls|housing|residente|residentes|alojamiento|residencia)\b/i
const COMMUTER = /\b(commuter|commuters|commute|commuting|parking|lot|lots|viajan|estacionamiento)\b/i

/** The narrowest audience the sentence names. A rule of words, not a model: the moderator can change it. */
export const proposeAudience = (sentence) => (RESIDENT.test(sentence) ? 'residents' : COMMUTER.test(sentence) ? 'commuters' : 'all-students')

/**
 * What the moderator is writing, kept so the screening result and the preview follow it, and an assistant proposal from one
 * sentence. A proposal only fills the draft fields: it sends nothing, and sending to student affairs stays the moderator's
 * own confirmed action through the existing announcement flow.
 */
export const announcementDraftPart = definePart({
  id: 'campus-announcement-draft',
  state: () => ({ annDraft: EMPTY, annAssist: null }),
  onRoleChange: () => ({ annDraft: EMPTY, annAssist: null }),
  actions: (ctx) => ({
    keepAnnouncementDraft({ title, body, audience } = {}) {
      if (!ctx.can('announce.draft')) return ctx.denied()
      const current = ctx.get().annDraft
      ctx.set({ annDraft: { ...current, title: String(title ?? '').slice(0, ANNOUNCEMENT_LIMITS.titleMax), body: String(body ?? '').slice(0, ANNOUNCEMENT_LIMITS.bodyMax), audience: ANNOUNCEMENT_AUDIENCES.includes(audience) ? audience : current.audience } })
      return { ok: true }
    },
    proposeAnnouncementDraft(sentence) {
      if (!ctx.can('announce.draft')) return ctx.denied()
      const text = String(sentence ?? '').replace(/\s+/g, ' ').trim()
      if (text === '') { ctx.set({ annAssist: { empty: true } }); return { ok: false, code: 'SENTENCE_REQUIRED' } }
      const first = text.split(/(?<=[.!?¡¿])\s/)[0].replace(/[.!?]+$/, '')
      const title = (first.length <= ANNOUNCEMENT_LIMITS.titleMax ? first : `${first.slice(0, ANNOUNCEMENT_LIMITS.titleMax - 1).trimEnd()}…`)
      const audience = proposeAudience(text)
      ctx.set({ annDraft: { title, body: text.slice(0, ANNOUNCEMENT_LIMITS.bodyMax), audience, sentence: text, proposedFor: audience }, annAssist: { audience, count: campusLifeData().reach(audience), total: campusLifeData().reach('all-students') } })
      return { ok: true, audience }
    },
  }),
  bindings: {
    change: { 'announcement-draft': (store, el) => { const data = new FormData(el.form); return store.keepAnnouncementDraft({ title: data.get('title'), body: data.get('body'), audience: data.get('audience') }) } },
    submit: { 'announcement-assist': (store, form) => store.proposeAnnouncementDraft(new FormData(form).get('sentence')) },
  },
})
