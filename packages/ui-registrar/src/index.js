import { defineModule, readGate, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { html, raw, toHtml } from '@highered/shared-ui'
import { decisionInboxRoute, requestResources, requestsPart } from '@highered/ui-requests'
import { POLICY_STUDIO_ROLES, governancePart, governanceResources, studioIntent, studioRoute } from '@highered/ui-governance'
import { lifecyclePart } from '@highered/ui-lifecycle'
import { CATALOG_ROUTES, catalogPart, renderPublicationRules } from '@highered/ui-catalog'
import { SCHEDULER_ROUTES, renderScheduleGate, schedulerPart } from '@highered/ui-scheduler'
import { createRegistrarApi, registrarResources } from './api.js'
import { renderEnrollment } from './views-enrollment.js'
import { enrollmentBindings } from './enrollment-actions.js'
import { emptyEnrollmentUi, holdsOf, ownedElsewhere } from './enrollment-model.js'
import { sayPlain } from './enrollment-copy.js'
import { sayCenter } from './command-center-copy.js'
import { renderRecordCorrections } from './correction-view.js'
import { renderCommandCenter } from './command-center-view.js'
import { REGISTRAR_ASKS, REGISTRAR_INTENT_WORDS, REGISTRAR_QUESTION_WORDS, decisionIntent } from './asks.js'
import { renderRegistrarStudio } from './studio-view.js'

/** The one list of roles Policy studio is shown to lives with the shared route in ui-governance; the registrar holds none, so it is not shown the studio (8.23.36, 8.19.9). */
export { POLICY_STUDIO_ROLES }
import { renderRegistrarQueue } from './inbox-view.js'
import { renderQuestions } from './questions-view.js'
import { QUESTION_IDS, answerFor } from './questions-model.js'
import { sayQuestionPlain } from './questions-copy.js'
import { SAMPLE_POLICY_LIST, SAMPLE_POLICY_REQUEST, renderPolicyRequests } from './policy-requests.js'

/** The platform reads the registrar screens show. */
export const REGISTRAR_READS = Object.freeze({ queue: 'platform.proposals', pipeline: 'highered.enrollment.matriculation' })

export const ENROLLMENT_ROUTE = Object.freeze({ id: 'enrollment', label: routeLabel('registrar.route.enrollment', { 'en-US': 'Enrollment', 'es-US': 'Inscripción' }), icon: '☷' })
export const QUESTIONS_ROUTE = Object.freeze({ id: 'questions', label: routeLabel('registrar.route.questions', { 'en-US': 'Ten questions', 'es-US': 'Diez preguntas' }), icon: '?' })
export const CORRECTIONS_ROUTE = Object.freeze({ id: 'record-corrections', label: routeLabel('registrar.route.record-corrections', { 'en-US': 'Corrections', 'es-US': 'Correcciones' }), icon: '✎' })

const registrarApi = createRegistrarApi()

/** G-037: the assistant answers which students a hold blocks and why. It only reads; the registrar clears a hold on the screen. */
const describeBlocked = (ctx, item) => {
  const state = ctx.get(), say = sayPlain(state)
  const blocked = holdsOf(state.applications ?? [])
  return {
    title: say('assistant.title'),
    lines: [
      ...(blocked.length ? blocked.map(({ app, hold }) => say(ownedElsewhere(hold) ? 'assistant.lineOther' : 'assistant.line', { name: app.name, label: hold.label, owner: hold.owner || say('hold.ownerNone') })) : [say('assistant.none')]),
      say('assistant.note'),
    ],
    action: { label: say('assistant.open'), route: item.id },
  }
}

/** G-037: the assistant answers one of the ten questions in words, from the same read the screen uses; it only reads. */
const describeQuestion = (id) => (ctx, item) => {
  const state = ctx.get(), tell = sayQuestionPlain(state), answer = answerFor(state, id)
  const line = answer.outcome === 'answered' ? tell(`a.${id}`, { count: answer.count }) : answer.outcome === 'unavailable' ? `${tell('unavailable')}. ${tell('step', { step: answer.step })}` : tell(`out.${answer.outcome}`)
  return { title: tell(`q.${id}`), lines: [line, ...(answer.outcome === 'answered' ? [tell(`src.${id}`)] : [])], action: { label: tell('title'), route: item.id } }
}

const gatedInbox = readGate(REGISTRAR_READS.queue, renderRegistrarQueue)
/** The registrar's home (8.23.17): the command center first, then the decision list it points into, whose own page heading steps down. */
const homeView = (state, meta) => html`<div class="stack">${renderCommandCenter(state)}${renderPolicyRequests(state, { requests: [SAMPLE_POLICY_REQUEST], lists: state.policyLists ?? {}, prototype: true, live: false })}<section class="stack" aria-labelledby="queue-title" data-registrar-decisions>${raw(toHtml(gatedInbox(state, meta)).replace(/<h1(?=[\s>])/g, '<h2').replace(/<\/h1>/g, '</h2>'))}</section></div>`

const PUBLICATION_GATE_ROUTE = Object.freeze({ ...CATALOG_ROUTES.rules, label: routeLabel('registrar.route.publication-gate', { 'en-US': 'Publication gate', 'es-US': 'Puerta de publicación' }) })
const SCENARIO_GATE_ROUTE = Object.freeze({ ...SCHEDULER_ROUTES.gate, label: routeLabel('registrar.route.scenario-gate', { 'en-US': 'Scenario gate', 'es-US': 'Puerta de escenarios' }) })

/**
 * Registrar module: decisions that change capacity or records, review of
 * policy changes, and the enrollment pipeline with its holds. The registrar
 * clears a hold only with a reason, and only the holds this office owns.
 */
export const registrarModule = defineModule({
  headerLayout: 'rail',
  platform: {
    roles: ['registrar'],
    domain: registrarApi,
    // The Ten questions screen draws its own answers from these reads (8.23.21); they load for it and are not listed as cards.
    screens: { questions: { reads: [{ ...requestResources.inbox, quiet: true }, registrarResources.capacity, { ...registrarResources.pipeline, quiet: true }] } },
    routes: {
      inbox: [requestResources.inbox, registrarResources.capacity, registrarResources.attention],
      studio: [governanceResources.policies, governanceResources.drafts],
      enrollment: [registrarResources.pipeline],
      'record-corrections': [registrarResources.corrections, registrarResources.gradeRequests],
      'publication-gate': [registrarResources.publicationGate],
      'scenario-gate': [registrarResources.scenarioGate],
    },
  },
  id: 'registrar',
  requires: [requestsPart, governancePart, lifecyclePart, catalogPart, schedulerPart],
  role: roleOf('registrar', 'inbox'),
  routes: [{ ...decisionInboxRoute, label: routeLabel('registrar.route.inbox', { 'en-US': 'Command center', 'es-US': 'Centro de mando' }), icon: '◎' }, studioRoute, ENROLLMENT_ROUTE, QUESTIONS_ROUTE, CORRECTIONS_ROUTE, PUBLICATION_GATE_ROUTE, SCENARIO_GATE_ROUTE],
  views: { inbox: homeView, studio: renderRegistrarStudio, enrollment: readGate(REGISTRAR_READS.pipeline, renderEnrollment), questions: renderQuestions, 'record-corrections': renderRecordCorrections, 'publication-gate': renderPublicationRules, 'scenario-gate': renderScheduleGate },
  reads: {
    [REGISTRAR_READS.queue]: {
      label: 'the decision inbox',
      notLoaded: 'The requests waiting on the registrar have not been read, so an empty inbox here would mean nothing. It does not mean no decision is due.',
      noResult: 'Nothing is waiting on the registrar. Every request assigned to this office has been decided.',
      partial: 'Some requests assigned to the registrar could not be read. Check again before you treat the inbox as complete.',
    },
    [REGISTRAR_READS.pipeline]: {
      label: 'the enrollment pipeline',
      notLoaded: 'The college has not published the enrollment data, so holds and seats have not been read. Do not clear or assume a hold from this screen until they are.',
      noResult: 'No student is in the enrollment pipeline for this term.',
      partial: 'Some enrollment data is not loaded, so seat counts and holds may be short. Do not read a short count as the real one.',
    },
  },
  asks: REGISTRAR_ASKS,
  grants: ['policy.review', 'enrollment.clear-hold', 'rules.catalog', 'rules.schedule', 'handoff.prepare'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?” or “Show policy drafts”',
    hint: 'For example: what needs my decision, show policy drafts, or show enrollment.',
    intents: [
      ...QUESTION_IDS.map((id) => ({ id: `question-${id}`, match: REGISTRAR_QUESTION_WORDS[id], route: 'questions', describe: describeQuestion(id) })),
      { id: 'blocked', match: REGISTRAR_INTENT_WORDS.blocked, route: 'enrollment', describe: describeBlocked },
      { id: 'enrollment', match: REGISTRAR_INTENT_WORDS.enrollment, route: 'enrollment' },
      { id: 'record-corrections', match: REGISTRAR_INTENT_WORDS.corrections, route: 'record-corrections' },
      { id: 'publication-gate', match: REGISTRAR_INTENT_WORDS.publication, route: 'publication-gate' },
      { id: 'scenario-gate', match: REGISTRAR_INTENT_WORDS.scenario, route: 'scenario-gate' },
      { ...studioIntent, match: REGISTRAR_INTENT_WORDS.studio },
      decisionIntent,
    ],
  }),
  // The Enrollment screen's own view state: program and term, the holds filter, drafted reasons and the pending confirmation.
  state: () => ({ enrollmentUi: emptyEnrollmentUi(), policyLists: {}, questionId: null }),
  actions: (ctx) => ({
    /** The prototype's sample list; the connected screen reads the server's list instead. */
    openPolicyList(id) { if (ctx.get().role !== 'registrar' || id !== SAMPLE_POLICY_REQUEST.id) return { ok: false }; ctx.set({ policyLists: { ...ctx.get().policyLists, [id]: SAMPLE_POLICY_LIST } }); return { ok: true } },
    askQuestion(id) { if (ctx.get().role !== 'registrar' || !QUESTION_IDS.includes(id)) return { ok: false }; ctx.set({ questionId: id }); return { ok: true } },
    setEnrollmentUi(ui) { if (ctx.get().role !== 'registrar') return { ok: false }; ctx.set({ enrollmentUi: ui }); return { ok: true } },
  }),
  bindings: { ...enrollmentBindings, click: { ...(enrollmentBindings.click ?? {}), 'policy-list-open': (store, el) => store.openPolicyList(el.dataset.id), 'question-ask': (store, el) => store.askQuestion(el.dataset.id) } },
  tour: [
    'Open the request the executive sent and approve it with a reason.',
    'Review a policy draft from the studio. You cannot review a draft you wrote.',
    'In Enrollment, clear a registration hold with a reason. The student can then register.',
    'Set how many open source conflicts a catalog release may carry and how many sections a schedule scenario may leave unassigned, then prepare the review-only handoff. Neither the catalog manager nor the scheduler can change these.',
  ],
})
