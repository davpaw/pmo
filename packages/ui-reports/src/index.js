import { wizardActionType } from '@highered/shared-ui'
import { reportPlatform } from './api.js'
import { definePart, defineModule, roleOf, routeAssistant } from '@highered/ui-kernel'
import { decisionInboxRoute, decisionQueueIntent, requestsPart } from '@highered/ui-requests'
import { designReportOffline } from '@highered/reports'
import { AGENT_STEP_HOURS, AUTHOR, OUTBOX_LIMIT, REPORT_ERRORS, catalogFor, libraryFor, metricProposalFromForm, metricRequest, registryFor, reportProposal, reportsFor } from './data.js'
import { renderDesigner, renderLibrary, renderMetrics } from './views.js'
import { renderStewardInbox } from './steward-inbox.js'
import { metricLocaleOf } from './metric-copy.js'
import { METRIC_START, METRIC_NAMESPACE, METRIC_WIZARD_ID, METRIC_WIZARD_ACTIONS, nextMetricWizard, submitMetricWizard } from './metric-wizard.js'

export * from './data.js'
export { renderDesigner, renderLibrary, renderMetrics } from './views.js'
export { renderStewardInbox } from './steward-inbox.js'
export { METRIC_WIZARD_ID, METRIC_DEFAULTS, METRIC_START, buildMetricWizard, metricSteps, nextMetricWizard, proposalFromAnswers, submitMetricWizard } from './metric-wizard.js'

const HOUR = 3600000
const keyOf = (id, version) => `${id}:${version}`

/**
 * Reports. An analyst describes a report; the designer drafts it from the
 * governed catalog and shows a preview; the analyst sends the saved definition
 * to a data steward. Once the steward publishes it, agents re-run it from the
 * definition alone, on a schedule or when a condition is met, and queue the
 * delivery. The part holds plain data (a library snapshot and a map from
 * versions to requests), so a reset or a restore loses nothing it should keep.
 */
const FOCUS_AFTER = ['next', 'back', 'skip', 'edit']
const metricWizardClick = (store, el, ui) => {
  const state = store.getState(), root = el.closest?.('[data-metric-wizard]')
  const type = wizardActionType(el.dataset.action, METRIC_NAMESPACE)
  const input = root?.querySelector?.('[data-wizard-input]')
  const text = input ? { id: input.dataset.wizardInput, value: input.value } : undefined
  if (type === 'submit') {
    const submitted = submitMetricWizard(metricLocaleOf(state), state.metricWizard)
    if (!submitted.ok) return store.metricWizard({ type: 'invalid' })
    ui?.focusMain?.()
    const sent = store.proposeMetric(submitted.proposal)
    if (sent.ok) store.metricWizard({ type: 'clear' })
    return sent
  }
  if (FOCUS_AFTER.includes(type)) ui?.focusAfter?.(`#${METRIC_WIZARD_ID}-title`)
  return store.metricWizard({ type, value: el.dataset.value, id: el.dataset.id, text })
}

export const reportsPart = definePart({
  id: 'reports',
  requires: [requestsPart],
  errors: REPORT_ERRORS,

  state: () => ({ library: null, design: null, reportProposals: {}, metricRegistry: null, metricProposals: {}, metricWizard: null, reportErrors: [], agentNow: null, agentLog: [], outbox: [] }),
  onRoleChange: () => ({ reportErrors: [], metricWizard: null }),

  actions: (ctx) => ({
    designReport({ question } = {}) {
      if (!ctx.can('reports.design')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const asked = String(question ?? '').trim()
      const outcome = designReportOffline({ question: asked, catalog: catalogFor(ctx.get(), ctx.nowIso()) })
      if (outcome.status === 'ok') {
        ctx.set({ design: { question: asked, outcome }, reportErrors: [], ...ctx.record('report.designed', 'report', `Drafted a ${outcome.kind} report from a sentence`), ...ctx.flash('Report drafted') })
        return { ok: true, kind: outcome.kind }
      }
      const reasons = outcome.status === 'refused' ? outcome.refusals.map((item) => item.reason) : outcome.problems
      return ctx.fail(outcome.status === 'refused' ? 'REPORT_REFUSED' : 'REPORT_NOT_VALID', { design: { question: asked, outcome }, reportErrors: reasons, ...ctx.flash(reasons[0], 'warn') })
    },

    sendReport() {
      if (!ctx.can('reports.design')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const outcome = state.design?.outcome
      if (outcome?.status !== 'ok') return ctx.fail('NOTHING_TO_SEND')
      const library = libraryFor(state, ctx.nowIso())
      const saved = library.saveDraft({ definition: outcome.definition, author: AUTHOR, designer: { source: outcome.source, preferredModel: outcome.preferredModel } })
      if (!saved.ok) return ctx.fail('REPORT_NOT_VALID', { reportErrors: saved.errors, ...ctx.flash(saved.errors[0], 'warn') })
      const waiting = library.list().some((item) => item.id !== saved.report.id && item.fingerprint === saved.report.fingerprint && item.state === 'pending_approval')
      if (waiting) return ctx.refuse('REPORT_REQUESTED')
      library.requestPublish({ id: saved.report.id, version: saved.report.version, requester: AUTHOR })
      const proposal = reportProposal({ id: ctx.newId('prop'), report: saved.report, now: ctx.nowIso(), catalog: catalogFor(state, ctx.nowIso()) })
      ctx.set({
        library: library.snapshot(),
        design: null,
        reportErrors: [],
        reportProposals: { ...state.reportProposals, [keyOf(saved.report.id, saved.report.version)]: proposal.id },
        ...ctx.services.requests.propose(proposal),
        ...ctx.record('report.sent_for_approval', saved.report.id, `Sent ${saved.report.id} version ${saved.report.version} for publication`),
        ...ctx.flash('Sent to the data steward'),
      })
      return { ok: true, reportId: saved.report.id, proposalId: proposal.id }
    },

    /** An analyst proposes a metric as plain data; a data steward decides it in the inbox. */
    proposeMetric(input = {}) {
      if (!ctx.can('reports.propose-metric')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const registry = registryFor(state, ctx.nowIso())
      const made = registry.propose({ proposer: AUTHOR, proposal: input })
      if (!made.ok) return ctx.fail('METRIC_NOT_VALID', { reportErrors: made.errors, ...ctx.flash(made.errors[0], 'warn') })
      const request = metricRequest({ id: ctx.newId('prop'), record: made.proposal, now: ctx.nowIso() })
      ctx.set({
        metricRegistry: registry.snapshot(),
        reportErrors: [],
        metricProposals: { ...state.metricProposals, [made.proposal.id]: request.id },
        ...ctx.services.requests.propose(request),
        ...ctx.record('metric.proposed', made.proposal.id, `Proposed metric ${made.proposal.proposal.id}`),
        ...ctx.flash('Sent to the data steward'),
      })
      return { ok: true, metricProposalId: made.proposal.id, proposalId: request.id }
    },

    /** A wizard button on the metric proposal: it changes only the wizard's own state in memory; nothing is proposed until Submit on Review. */
    metricWizard(event = {}) {
      if (!ctx.can('reports.propose-metric')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get(), locale = metricLocaleOf(state)
      if (event.type === 'clear') { ctx.set({ metricWizard: null }); return { ok: true } }
      if (event.type === 'start') {
        const kept = state.metricWizard?.answers ? state.metricWizard : { step: 'id', answers: { ...METRIC_START } }
        ctx.set({ metricWizard: { ...kept, open: true, error: null, help: false } })
        return { ok: true }
      }
      if (event.type === 'invalid') { const done = submitMetricWizard(locale, state.metricWizard); ctx.set({ metricWizard: done.ok ? state.metricWizard : done.wizard }); return { ok: false } }
      ctx.set({ metricWizard: nextMetricWizard(locale, state.metricWizard, event) })
      return { ok: true }
    },

    subscribeToReport(id) {
      if (!ctx.can('reports.subscribe')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const library = libraryFor(state, ctx.nowIso())
      const done = library.subscribe({ id, subscriber: state.role, channel: 'inbox' })
      if (!done.ok) return ctx.fail('NOTHING_TO_SEND', { reportErrors: done.errors, ...ctx.flash(done.errors[0], 'warn') })
      ctx.set({ library: library.snapshot(), ...ctx.record('report.subscribed', id, `Subscribed to ${id}`), ...ctx.flash('You will get this report') })
      return { ok: true }
    },

    /** One pass for the agents: run whatever is due, queue what should be delivered. */
    runAgents({ hours = 0 } = {}) {
      if (!ctx.can('reports.run')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const step = Math.max(0, Math.min(Number(hours) || 0, AGENT_STEP_HOURS * 7))
      const base = new Date(state.agentNow || ctx.nowIso()).getTime()
      const now = new Date(base + step * HOUR).toISOString()
      const library = libraryFor(state, ctx.nowIso())
      const queued = []
      const outcomes = reportsFor(catalogFor(state, ctx.nowIso())).runner(library, (intent) => queued.push(intent)).tick(now)
      const lines = outcomes.length === 0 ? ['Nothing was due.'] : outcomes.map((item) => `${item.reportId}: ${item.trigger} run, ${item.status.replace(/_/g, ' ')}`)
      const outbox = [...queued.map((intent) => ({
        title: intent.summary.title, to: intent.to.id, channel: intent.channel, reason: intent.reason.replace('-', ' '), alerts: intent.summary.alerts,
      })), ...state.outbox].slice(0, OUTBOX_LIMIT)
      ctx.set({
        library: library.snapshot(), agentNow: now, agentLog: lines, outbox,
        ...ctx.record('report.agents_ran', 'reports', `Agents ran ${outcomes.length} report${outcomes.length === 1 ? '' : 's'} and queued ${queued.length} deliver${queued.length === 1 ? 'y' : 'ies'}`),
        ...ctx.flash(queued.length ? `${queued.length} queued for delivery` : 'Agents ran'),
      })
      return { ok: true, ran: outcomes.length, queued: queued.length }
    },
  }),

  bindings: {
    submit: {
      'report-design': (store, formElement) => store.designReport({ question: String(new FormData(formElement).get('question') ?? '') }),
    },
    click: {
      'metric-wizard-start': (store, el, ui) => { ui?.focusAfter?.(`#${METRIC_WIZARD_ID}-title`); return store.metricWizard({ type: 'start' }) },
      ...Object.fromEntries(METRIC_WIZARD_ACTIONS.map((action) => [action, metricWizardClick])),
      'report-send': (store) => store.sendReport(),
      'report-subscribe': (store, el) => store.subscribeToReport(el.dataset.id),
      'report-agents-run': (store, el) => store.runAgents({ hours: Number(el.dataset.hours) }),
    },
  },
})

export const REPORT_ROUTES = Object.freeze({
  designer: Object.freeze({ id: 'designer', label: 'Design', icon: '✎' }),
  library: Object.freeze({ id: 'library', label: 'Reports', icon: '▦' }),
  metrics: Object.freeze({ id: 'metrics', label: 'Metrics', icon: '∑' }),
})

/** Institutional research: describes a report, previews it, and sends it for publication. */
export const institutionalResearchModule = defineModule({
  headerLayout: 'rail',
  id: 'institutional-research',
  platform: reportPlatform('institutional-research'),
  requires: [reportsPart],
  role: roleOf('institutional-research', 'designer'),
  routes: [REPORT_ROUTES.designer, REPORT_ROUTES.library, REPORT_ROUTES.metrics],
  views: { designer: renderDesigner, library: renderLibrary, metrics: renderMetrics },
  grants: ['reports.design', 'reports.run', 'reports.subscribe', 'reports.propose-metric'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Alert me when occupancy changes”',
    hint: 'For example: design a report, or show my reports.',
    intents: [{ id: 'metrics', match: /new metric|propose a metric|metrics/, route: 'metrics' }, { id: 'library', match: /my reports|library|published|agents|queued|subscribe/, route: 'library' }, { id: 'designer', match: /report|design|alert|metric|dashboard|weekly|daily|occupancy|enrollment/, route: 'designer' }],
  }),
  tour: [
    'Describe a report in a sentence. The designer drafts it from the governed metric list and shows today’s numbers. It cannot list or describe a person.',
    'Save sends the definition to a data steward. Once published, agents re-run it on its schedule or when its condition is met.',
    'Run the agents here to see what is due and what they queue. Nothing is sent from this screen.',
    'If the list lacks a number you need, propose a metric. A data steward decides it; you cannot approve your own.',
  ],
})

/** Data steward: publishes reports that agents will run on their own. */
export const dataStewardModule = defineModule({
  headerLayout: 'rail',
  id: 'data-steward',
  platform: reportPlatform('data-steward'),
  requires: [reportsPart],
  role: roleOf('data-steward', 'inbox'),
  routes: [decisionInboxRoute, REPORT_ROUTES.library, REPORT_ROUTES.metrics],
  views: { inbox: renderStewardInbox, library: renderLibrary, metrics: renderMetrics },
  grants: ['reports.run', 'reports.subscribe'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision, or show the published reports.',
    intents: [decisionQueueIntent, { id: 'library', match: /report|publish|agents|queued|library/, route: 'library' }],
  }),
  tour: [
    'Read the plain-language definition: what it shows, when it runs, who is told and whether any figure is modeled.',
    'Approve or decline with a reason. The author cannot approve their own report, and agents run only published versions.',
    'A proposed metric is decided the same way. It reads one table and cannot reach a name or an id; approving it adds it to the catalog.',
  ],
})
