import { reviewPart, reviewPlatform } from '@highered/ui-review'
import { defineModule, renderApiRecord, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { lifecyclePart, createLifecyclePart, createLifecycleApi, lifecycleResources } from '@highered/ui-lifecycle'
import { html } from '@highered/shared-ui'
import { renderApplications } from './views.js'
export { renderCommitteeReview } from './committee-review.js'
import { admissionsCohortAnalytics, runAdmissionsEvaluationWorkflow } from './evaluation.js'

export const ADMISSIONS_ROUTE = Object.freeze({ id: 'applications', label: routeLabel('admissions.route.applications', { 'en-US': 'Applications', 'es-US': 'Solicitudes' }), icon: '☰' })
const lifecycleApi = createLifecycleApi({ actions: ['decideApplication', 'createOffer'], send: (store, action, values) => admissionsApi.submit(store, action, values) })
const submittedByActor = new WeakMap()
const admissionsApi = {
  ...lifecycleApi,
  async submit(store, action, values) {
    const actor = store.getState().actor
    const response = await lifecycleApi.submitObserved(store, action, values)
    if (actor && store.getState().actor === actor && response?.body?.proposal && response.status >= 200 && response.status < 300) {
      submittedByActor.set(actor, response.body.proposal)
      await store.load()
    }
    return response
  },
  render(id, data, state) {
    const proposal = state.actor && submittedByActor.get(state.actor)
    return html`${lifecycleApi.render(id, data, state)}${id === 'admissions.queue' && proposal ? html`<section role="status"><h3>Request recorded by the server</h3>${renderApiRecord({ id: proposal.id, status: proposal.status })}<p>This is a proposal. The admissions decision awaits its required review and server execution.</p></section>` : ''}`
  },
  bindings: {
    click: lifecycleApi.bindings.click,
    submit: {
      ...lifecycleApi.bindings.submit,
      'lifecycle-proposal': (store, form) => admissionsApi.submit(store, form.dataset.operation, Object.fromEntries([...form.elements].filter(el => el.name).map(el => [el.name, el.value]))),
    },
  },
}

/**
 * Admissions module: review applications and record a decision. Each decision
 * needs a reason, is recorded in the ledger, and tells the applicant through
 * their account rather than email or text.
 */
export const createAdmissionsModule = ({ criteria } = {}) => defineModule({
  headerLayout: 'rail',
  id: 'admissions',
  // The connected shell draws committee review under the applications list from the platform reads (4.8.19).
  platform: reviewPlatform({
    roles: ['admissions-reader', 'admissions-director'],
    routes: { applications: [lifecycleResources['admissions.queue'], lifecycleResources['enrollment.offer']] },
    domain: admissionsApi,
  }, 'applications'),
  requires: [criteria === undefined ? lifecyclePart : createLifecyclePart({ admissionsCriteria: criteria }), reviewPart],
  role: roleOf('admissions', 'applications'),
  routes: [ADMISSIONS_ROUTE],
  views: { applications: renderApplications },
  grants: ['application.open', 'admissions.review'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Show applications to review”',
    hint: 'For example: show applications to review.',
    intents: [{ id: 'applications', match: /applica|review|applicant|waitlist|admit|decision|queue|seat/, route: 'applications' }],
  }),
  bindings: {
    click: {
      'open-admissions-attachment': (store, el) => store.openAdmissionsAttachment(el.dataset.id, el.dataset.item),
      'print-composed-offer': (store, el) => store.printComposedOffer(el.dataset.id),
      'run-admissions-evaluation': (store) => store.runAdmissionsEvaluation(),
    },
    submit: { 'application-decision': (store, form, event) => store.decideApplication(form.dataset.id, event.submitter?.value, form.elements.reason.value) },
  },
  tour: [
    'Open an application. Read the file, the rule trace and the suggested decision.',
    'Decide with a reason. Admit is refused when no seat is left; use the waitlist.',
    'The applicant is told through their account. Nothing sensitive goes to email or text.',
  ],
  state: () => ({ selectedAttachment: null, admissionsEvaluation: null, composedOffer: null }),
  onRoleChange: () => ({ selectedAttachment: null, admissionsEvaluation: null, composedOffer: null }),
  actions: (ctx) => ({
    openAdmissionsAttachment(applicationId, itemId) {
      if (!ctx.can('application.open')) return ctx.denied()
      const app = ctx.get().applications.find((item) => item.id === applicationId)
      const labels = { transcript: 'Transcript', essay: 'Personal essay', recommendation: 'Recommendation letter' }
      if (!app || !app.file?.[itemId]) return { ok: false, code: 'NOT_FOUND' }
      ctx.set({ selectedAttachment: { applicationId, itemId, label: labels[itemId] || itemId } })
      return { ok: true }
    },
    runAdmissionsEvaluation() {
      if (!ctx.can('admissions.review')) return ctx.denied()
      const applications = ctx.get().applications.filter((app) => app.stage !== 'prospect')
      const runs = runAdmissionsEvaluationWorkflow({ applications, now: ctx.nowIso() })
      const ranked = runs.flatMap((run) => run.ranked).sort((a, b) => b.score - a.score || String(a.applicationId).localeCompare(String(b.applicationId)))
      const analytics = admissionsCohortAnalytics({ applications, minimumVisibleCount: 10 })
      ctx.set({ admissionsEvaluation: { runs, ranked, analytics } })
      return { ok: true }
    },
    printComposedOffer(applicationId) {
      if (!ctx.can('application.open')) return ctx.denied()
      const app = ctx.get().applications.find((item) => item.id === applicationId)
      if (!app) return { ok: false, code: 'NOT_FOUND' }
      ctx.set({ composedOffer: { applicationId, printRequested: true } })
      return { ok: true }
    },
  }),
})

export const admissionsModule = createAdmissionsModule()
