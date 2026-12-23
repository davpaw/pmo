import { definePart, defineModule, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { decisionInboxRoute, decisionQueueIntent, requestsPart } from '@highered/ui-requests'
import { DEFAULT_HOUSING_RULE, DEFAULT_ROOMMATE_RULE, applyHousingRuleChange, applyRoommateRuleChange } from '@highered/dorms'
import { DEFAULT_DINING_RULE, applyDiningRuleChange } from '@highered/food-plans'
import { DEFAULT_FINE_RULE, DEFAULT_PARKING_RULE, applyFineRuleChange, applyParkingRuleChange } from '@highered/parking'
import { DEFAULT_DISCLOSURE_RULE, DEFAULT_SAFETY_RULE, applyDisclosureRuleChange, applySafetyRuleChange } from '@highered/safety'
import { DEFAULT_MODERATION_RULE, applyModerationRuleChange, validateAnnouncement } from '@highered/campus-life'
import {
  ANNOUNCE_ERRORS, DINING_ERRORS, DISCLOSURE_ERRORS, FINE_ERRORS, HOUSING_ERRORS, MODERATION_ERRORS, PARKING_ERRORS, ROOMMATE_ERRORS, SAFETY_ERRORS,
  announcementProposal, campusLifeData, screenAnnouncement,
} from './data.js'
import { renderStudentAffairsDecisions, renderAnnouncements, renderDining, renderEvents, renderHousing, renderModeration, renderParking, renderSafety } from './views.js'
import { campusApi, campusResources } from './api.js'
import { diningExtrasPart } from './dining-part.js'
import { announcementDraftPart, announcementReviewPart } from './announcements-part.js'
import { decisionsReviewPart } from './decisions-part.js'
import { eventsPart } from './events-part.js'
import { moderationReviewPart, moderationSightPart } from './moderation-part.js'
import { housingReviewPart } from './housing-part.js'
import { parkingReviewPart } from './parking-part.js'
import { safetyReviewPart } from './safety-part.js'
import { housingHomeRoute, renderHousingHome } from './housing-home.js'
import { housingMobile, housingMobileText } from './housing-mobile.js'

export * from './data.js'
export { renderAnnouncements, renderDining, renderEvents, renderHousing, renderModeration, renderParking, renderSafety } from './views.js'

/**
 * One numeric setting, owned by one office. The value is checked against the
 * service's limits, a change is recorded in the ledger, and a save that changes
 * nothing says so. Each campus office gets its own part, so a setting, its
 * errors and its ledger event never collide with another office's.
 */
const rulePart = ({ id, errors, key, field, defaults, apply, grant, action, form, code, event, describe }) => definePart({
  id,
  errors,

  state: () => ({ [key]: defaults, [`${key}Errors`]: [] }),
  onRoleChange: () => ({ [`${key}Errors`]: [] }),

  actions: (ctx) => ({
    [action](patch) {
      if (!ctx.can(grant)) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const result = apply(state[key], patch)
      if (!result.ok) return ctx.fail(code, { [`${key}Errors`]: result.errors, ...ctx.flash(result.errors[0], 'warn') })
      if (result.rule[field] === state[key][field]) {
        ctx.set({ [`${key}Errors`]: [], ...ctx.flash('Nothing changed') })
        return { ok: true, changed: false }
      }
      ctx.set({
        [key]: result.rule, [`${key}Errors`]: [],
        ...ctx.record(event, key, describe(state[key][field], result.rule[field])),
        ...ctx.flash('Setting saved'),
      })
      return { ok: true, changed: true }
    },
  }),

  bindings: {
    submit: {
      [form]: (store, formElement) => {
        const raw = String(new FormData(formElement).get(field) ?? '').trim()
        return store[action]({ [field]: raw === '' ? Number.NaN : Number(raw) })
      },
    },
  },
})

/** Housing: the coordinator sets how many accessible beds are held back from general assignment. */
export const housingPart = rulePart({
  id: 'campus-housing', errors: HOUSING_ERRORS, key: 'housingRule', field: 'accessibleReserveBeds', defaults: DEFAULT_HOUSING_RULE,
  apply: applyHousingRuleChange, grant: 'rules.housing', action: 'setHousingRule', form: 'housing-rule', code: 'HOUSING_RULE_REJECTED',
  event: 'policy.housing_reserve_changed', describe: (from, to) => `Accessible reserve changed from ${from} to ${to} beds`,
})

/** Dining: the manager sets how far an account may drift from the term's pace before it is flagged. */
export const diningPart = rulePart({
  id: 'campus-dining', errors: DINING_ERRORS, key: 'diningRule', field: 'paceTolerancePct', defaults: DEFAULT_DINING_RULE,
  apply: applyDiningRuleChange, grant: 'rules.dining', action: 'setDiningRule', form: 'dining-rule', code: 'DINING_RULE_REJECTED',
  event: 'policy.dining_pace_changed', describe: (from, to) => `Pace tolerance changed from ${from}% to ${to}%`,
})

/** Parking: the manager sets how full a lot must be to count as crowded. */
export const parkingPart = rulePart({
  id: 'campus-parking', errors: PARKING_ERRORS, key: 'parkingRule', field: 'crowdedPct', defaults: DEFAULT_PARKING_RULE,
  apply: applyParkingRuleChange, grant: 'rules.parking', action: 'setParkingRule', form: 'parking-rule', code: 'PARKING_RULE_REJECTED',
  event: 'policy.parking_crowded_changed', describe: (from, to) => `Crowded threshold changed from ${from}% to ${to}% full`,
})

/** Safety: the responder sets how long an overdue follow-up waits before it is escalated. */
export const safetyPart = rulePart({
  id: 'campus-safety', errors: SAFETY_ERRORS, key: 'safetyRule', field: 'escalateAfterHours', defaults: DEFAULT_SAFETY_RULE,
  apply: applySafetyRuleChange, grant: 'rules.safety', action: 'setSafetyRule', form: 'safety-rule', code: 'SAFETY_RULE_REJECTED',
  event: 'policy.safety_escalation_changed', describe: (from, to) => `Escalation window changed from ${from} to ${to} hours`,
})

/** Housing: the coordinator sets the lowest roommate score that counts as a match. */
export const roommatePart = rulePart({
  id: 'campus-roommate', errors: ROOMMATE_ERRORS, key: 'roommateRule', field: 'minScore', defaults: DEFAULT_ROOMMATE_RULE,
  apply: applyRoommateRuleChange, grant: 'rules.roommate', action: 'setRoommateRule', form: 'roommate-rule', code: 'ROOMMATE_RULE_REJECTED',
  event: 'policy.roommate_minimum_changed', describe: (from, to) => `Roommate match minimum changed from ${from} to ${to}`,
})

/** Parking: the manager sets how many days pass before an unpaid fine is late. */
export const finePart = rulePart({
  id: 'campus-fines', errors: FINE_ERRORS, key: 'fineRule', field: 'lateAfterDays', defaults: DEFAULT_FINE_RULE,
  apply: applyFineRuleChange, grant: 'rules.fine', action: 'setFineRule', form: 'fine-rule', code: 'FINE_RULE_REJECTED',
  event: 'policy.fine_late_changed', describe: (from, to) => `Fine late after changed from ${from} to ${to} days`,
})

/** Safety: the responder sets how long a granted disclosure stays open. */
export const disclosurePart = rulePart({
  id: 'campus-disclosure', errors: DISCLOSURE_ERRORS, key: 'disclosureRule', field: 'validHours', defaults: DEFAULT_DISCLOSURE_RULE,
  apply: applyDisclosureRuleChange, grant: 'rules.disclosure', action: 'setDisclosureRule', form: 'disclosure-rule', code: 'DISCLOSURE_RULE_REJECTED',
  event: 'policy.disclosure_window_changed', describe: (from, to) => `Disclosure window changed from ${from} to ${to} hours`,
})

/** Campus life: the moderator sets how many reports send a post to review. */
export const moderationPart = rulePart({
  id: 'campus-moderation', errors: MODERATION_ERRORS, key: 'moderationRule', field: 'reviewAfterReports', defaults: DEFAULT_MODERATION_RULE,
  apply: applyModerationRuleChange, grant: 'rules.moderation', action: 'setModerationRule', form: 'moderation-rule', code: 'MODERATION_RULE_REJECTED',
  event: 'policy.moderation_threshold_changed', describe: (from, to) => `Review threshold changed from ${from} to ${to} reports`,
})

/**
 * Campus life: an events moderator drafts an announcement. It is checked, sized
 * (how many people it reaches) and screened, then waits for student affairs.
 * The author never approves their own message, and a screening hit raises
 * attention without publishing or blocking by itself.
 */
export const announcementPart = definePart({
  id: 'campus-announcements',
  requires: [requestsPart, announcementDraftPart],
  errors: ANNOUNCE_ERRORS,

  state: () => ({ announcements: [], announceErrors: [] }),
  onRoleChange: () => ({ announceErrors: [] }),

  actions: (ctx) => ({
    draftAnnouncement({ title, body, audience } = {}) {
      if (!ctx.can('announce.draft')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const clean = { title: String(title ?? '').trim(), body: String(body ?? '').trim(), audience: String(audience ?? '') }
      const errors = validateAnnouncement(clean)
      if (errors.length > 0) return ctx.fail('ANNOUNCEMENT_REJECTED', { announceErrors: errors, ...ctx.flash(errors[0], 'warn') })
      const waiting = state.announcements.some((item) => item.title === clean.title && item.audience === clean.audience
        && state.proposals.find((proposal) => proposal.id === item.proposalId)?.status === 'pending')
      if (waiting) return ctx.refuse('ANNOUNCEMENT_REQUESTED')
      const reach = campusLifeData().reach(clean.audience)
      const announcement = { id: ctx.newId('ann'), ...clean, reach, proposalId: null }
      const proposal = announcementProposal({ id: ctx.newId('prop'), announcement, reach, screen: screenAnnouncement(clean), now: ctx.nowIso() })
      announcement.proposalId = proposal.id
      ctx.set({ announcements: [announcement, ...state.announcements], announceErrors: [], annDraft: { title: '', body: '', audience: 'all-students', sentence: '', proposedFor: null }, annAssist: null, ...ctx.services.requests.propose(proposal), ...ctx.flash('Sent to student affairs') })
      return { ok: true, announcementId: announcement.id, proposalId: proposal.id }
    },
  }),

  bindings: {
    submit: {
      announcement: (store, formElement) => {
        const data = new FormData(formElement)
        return store.draftAnnouncement({ title: String(data.get('title') ?? ''), body: String(data.get('body') ?? ''), audience: String(data.get('audience') ?? '') })
      },
    },
  },
})

const DECISIONS_ROUTE = Object.freeze({ ...decisionInboxRoute, label: routeLabel('campus.route.inbox', { 'en-US': 'Decisions', 'es-US': 'Decisiones' }) })

export const CAMPUS_ROUTES = Object.freeze({
  housingHome: housingHomeRoute,
  housing: Object.freeze({ id: 'housing', label: routeLabel('campus.route.housing', { 'en-US': 'Housing', 'es-US': 'Vivienda' }), icon: '⌂' }),
  dining: Object.freeze({ id: 'dining', label: routeLabel('campus.route.dining', { 'en-US': 'Dining', 'es-US': 'Comedor' }), icon: '◔' }),
  parking: Object.freeze({ id: 'parking', label: routeLabel('campus.route.parking', { 'en-US': 'Parking', 'es-US': 'Estacionamiento' }), icon: '▤' }),
  safety: Object.freeze({ id: 'safety', label: routeLabel('campus.route.safety', { 'en-US': 'Safety', 'es-US': 'Seguridad' }), icon: '◈' }),
  events: Object.freeze({ id: 'events', label: routeLabel('campus.route.events', { 'en-US': 'Events', 'es-US': 'Eventos' }), icon: '✦' }),
  announcements: Object.freeze({ id: 'announcements', label: routeLabel('campus.route.announcements', { 'en-US': 'Announcements', 'es-US': 'Anuncios' }), icon: '✉' }),
  moderation: Object.freeze({ id: 'moderation', label: routeLabel('campus.route.moderation', { 'en-US': 'Reported posts', 'es-US': 'Publicaciones reportadas' }), icon: '⚑' }),
})

/** Housing coordinator: open beds, arrivals, and the accessible reserve. */
export const housingCoordinatorModule = defineModule({
  headerLayout: 'rail',
  id: 'housing-coordinator',
  platform: { roles: ['housing-coordinator'], routes: campusResources['housing-coordinator'], domain: campusApi, sections: { 'housing-home': { render: renderHousingHome } } },
  requires: [housingPart, roommatePart, housingReviewPart],
  role: roleOf('housing-coordinator', 'housing-home'),
  routes: [CAMPUS_ROUTES.housingHome, CAMPUS_ROUTES.housing],
  views: { 'housing-home': renderHousingHome, housing: renderHousing },
  grants: ['rules.housing', 'rules.roommate'],
  mobile: housingMobile,
  assistant: routeAssistant({
    hint: 'For example: show open beds, or change the accessible reserve.',
    intents: [{
      id: 'housing',
      match: /bed|room|housing|accessible|reserve|arrival|roommate|repair|maintenance|crew|setting|alojamiento|cama|habitaci[oó]n|pareja|compañer|solicitudes/,
      route: 'housing',
      describe: (ctx, item) => {
        const state = ctx.get?.() || {}
        return { title: housingMobileText(state, 'answer.title'), lines: [housingMobileText(state, 'answer.detail')], action: { label: housingMobileText(state, 'answer.title'), route: item.id } }
      },
    }],
  }),
  tour: [
    'See open beds, how many are accessible, and whether the reserve is short. Counts only, no names.',
    'Set how many accessible beds are held back from general assignment, and the lowest roommate score that counts as a match. Each change is recorded.',
  ],
})

/** Dining manager: how plans are pacing against the term, and the tolerance. */
export const diningManagerModule = defineModule({
  headerLayout: 'rail',
  id: 'dining-manager',
  platform: { roles: ['dining-manager'], routes: campusResources['dining-manager'], domain: campusApi },
  requires: [diningPart, diningExtrasPart],
  role: roleOf('dining-manager', 'dining'),
  routes: [CAMPUS_ROUTES.dining],
  views: { dining: renderDining },
  grants: ['rules.dining'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “How many accounts are running low?”',
    hint: 'For example: show plan pace, or change the pace tolerance.',
    intents: [{ id: 'dining', match: /dining|plan|swipe|pace|balance|meal|setting/, route: 'dining' }],
  }),
  tour: [
    'See how many accounts are running low or barely used against the share of the term gone. Counts only.',
    'Set how far an account may drift from the term’s pace before it is flagged.',
  ],
})

/** Parking manager: which lots are crowded, and what crowded means. */
export const parkingManagerModule = defineModule({
  headerLayout: 'rail',
  id: 'parking-manager',
  platform: { roles: ['parking-manager'], routes: campusResources['parking-manager'], domain: campusApi },
  requires: [parkingPart, finePart, parkingReviewPart],
  role: roleOf('parking-manager', 'parking'),
  routes: [CAMPUS_ROUTES.parking],
  views: { parking: renderParking },
  grants: ['rules.parking', 'rules.fine'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Which lots are crowded?”',
    hint: 'For example: show the lots, or change when a lot counts as crowded.',
    intents: [{ id: 'parking', match: /park|lot|garage|crowd|permit|full|fine|gate|citation|setting/, route: 'parking' }],
  }),
  tour: [
    'See each lot, how full it is, and which are crowded. Occupancy is a sample reading.',
    'Set how full a lot must be to count as crowded, and how many days pass before an unpaid fine is late.',
  ],
})

/** Safety responder: the counts that matter for follow-up, and when overdue work escalates. */
export const safetyResponderModule = defineModule({
  headerLayout: 'rail',
  id: 'safety-responder',
  platform: { roles: ['safety-responder'], routes: campusResources['safety-responder'], domain: campusApi },
  requires: [safetyPart, disclosurePart, safetyReviewPart],
  role: roleOf('safety-responder', 'safety'),
  routes: [CAMPUS_ROUTES.safety],
  views: { safety: renderSafety },
  grants: ['rules.safety', 'rules.disclosure'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “How many follow-ups are overdue?”',
    hint: 'For example: show the brief, or change when an overdue follow-up escalates.',
    intents: [{ id: 'safety', match: /incident|safety|follow|overdue|escalat|responder|disclos|setting/, route: 'safety' }],
  }),
  tour: [
    'See open incidents by severity and how many follow-ups are overdue. Counts only; no incident or person is shown.',
    'Set how long an overdue follow-up waits before it is escalated, and how long a granted disclosure stays open.',
  ],
})

/** Events moderator: what students can see, and drafting announcements for approval. */
export const eventsModeratorModule = defineModule({
  id: 'events-moderator',
  platform: { roles: ['events-moderator'], routes: campusResources['events-moderator'], domain: campusApi },
  requires: [announcementPart, moderationPart, moderationReviewPart, eventsPart],
  role: roleOf('events-moderator', 'announcements'),
  routes: [CAMPUS_ROUTES.announcements, CAMPUS_ROUTES.events, CAMPUS_ROUTES.moderation],
  views: { announcements: renderAnnouncements, events: renderEvents, moderation: renderModeration },
  grants: ['announce.draft', 'rules.moderation'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “How many events are in draft?”',
    hint: 'For example: draft an announcement, or show the events.',
    intents: [{ id: 'moderation', match: /report|moderat|flag|review/, route: 'moderation' }, { id: 'events', match: /event|draft|rsvp/, route: 'events' }, { id: 'announcements', match: /announce|message|post|audience/, route: 'announcements' }],
  }),
  tour: [
    'Draft an announcement for all students, residents or commuters. You see how many people it reaches.',
    'It goes to student affairs with the screening result. You cannot approve your own message.',
    'See reported posts as counts and set how many reports send a post to review. Reporters are never named.',
  ],
})

/** Student affairs: decides announcements after seeing the audience size and the screening. */
export const studentAffairsModule = defineModule({
  id: 'student-affairs',
  platform: { roles: ['student-affairs'], routes: campusResources['student-affairs'], domain: campusApi },
  requires: [announcementPart, announcementReviewPart, decisionsReviewPart, moderationPart, moderationSightPart],
  role: roleOf('student-affairs', 'inbox'),
  routes: [DECISIONS_ROUTE, CAMPUS_ROUTES.announcements, CAMPUS_ROUTES.moderation],
  views: { inbox: renderStudentAffairsDecisions, announcements: renderAnnouncements, moderation: renderModeration },
  grants: [],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision, or which announcements are waiting.',
    intents: [decisionQueueIntent, { id: 'moderation', match: /report|moderat|flag/, route: 'moderation' }, { id: 'announcements', match: /announce|message|audience|screen/, route: 'announcements' }],
  }),
  tour: [
    'Approve or decline an announcement with a reason. The audience size and the screening result are on the request.',
    'A screening hit raises attention; it never publishes or blocks by itself.',
  ],
})
