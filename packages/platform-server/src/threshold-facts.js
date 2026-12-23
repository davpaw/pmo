import { evaluatePolicies } from '@highered/policy-engine'
import { createServerFactsProvider } from './server-facts.js'
import { resolveSapThresholds } from '../../../src/contracts/money-policies.js'

const finite = (value) => typeof value === 'number' && Number.isFinite(value) ? value : undefined
const sourceOf = (services, name) => typeof services[name] === 'function' ? services[name]() : services[name]
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

/** Domain readers are server-owned; request payloads supply references or proposed terms, never measured facts. */
export const createThresholdFactsProvider = ({ readHandlers = {}, services = {}, eligibilityRule = () => undefined, reportVersion = () => null, catalogPublication = () => null, onError = () => {} } = {}) => {
  const base = createServerFactsProvider({ readHandlers, onError })
  return async (context) => {
    const { unit, subject, actor, requester, payload = {}, data } = context
    const facts = await base(context)
    const server = facts.server || {}
    const read = async (id, query) => {
      const entry = readHandlers[id]
      if (entry?.loaded && !entry.loaded()) return null
      const run = typeof entry === 'function' ? entry : entry?.run
      if (!run) return null
      const value = await run({ subject, actor, query, unit: { id } })
      return value?.found === false || value?.notLoaded ? null : value
    }
    try {
      if (['highered.recruiting.campaign', 'highered.recruiting.outreach'].includes(unit.id)) {
        if (typeof payload.targetKind === 'string') {
          const value = await read('highered.recruiting.cohort', { targetKind: payload.targetKind, channel: payload.channel })
          if (value) server.recruiting = { pool: value.pool, audienceSize: finite(value.size), autoSendBelow: finite(value.approval?.threshold) }
        }
      }
      if (unit.id === 'highered.programs.requirement-change') {
        const value = typeof payload.revisionId === 'string' ? await read('highered.programs.curriculum-map', { revisionId: payload.revisionId }) : null
        if (value) server.programs = { newlyRequired: finite(value.counts?.newlyRequired) }
      }
      if (unit.id === 'highered.catalog.release-publication') {
        const service = sourceOf(services, 'catalog')
        const release = service?.releases().find((item) => item.id === payload.releaseId)
        if (release) {
          const current = service.releases().find((item) => item.status === 'published')
          const gate = service.publicationGate(release.id)
          server.catalog = { isDraft: release.status === 'draft', openConflicts: finite(gate.openConflicts), courseDropPct: current?.courseCount > 0 ? Math.max(0, (current.courseCount - release.courseCount) / current.courseCount * 100) : 0 }
        } else if (!service && typeof payload.releaseId === 'string' && payload.releaseId) {
          // Published data has no release table. The registrar's limits are measured on what the platform holds: catalog batches still
          // staged (unreviewed) count as open conflicts, and the drop is against the catalog the approved binding was made for (8.83.2).
          const live = catalogPublication()
          if (live) server.catalog = { isDraft: true, openConflicts: finite(live.openConflicts), courseDropPct: finite(live.courseDropPct) }
        }
      }
      if (['highered.schedule-optimizer.scenario-approval', 'highered.schedule-optimizer.scheduler-handoff'].includes(unit.id)) {
        const value = await read('highered.schedule-optimizer.simulation', { term: payload.term, demandPct: payload.demandPct, roomOutage: payload.roomOutage })
        if (value && value.sections > 0) server.schedule = { hardViolations: finite(value.hardViolations), unassignedPct: finite(value.unassignedPct), sections: finite(value.sections), term: value.term, demandPct: value.demandPct ?? payload.demandPct ?? 100, roomOutage: value.roomOutage ?? payload.roomOutage ?? null }
      }
      if (unit.id === 'highered.finances.payment-plan') {
        server.account = { ...server.account, installmentsValid: Number.isInteger(payload.installments) }
      }
      if (unit.id === 'highered.aid-eligibility.rule-simulation') {
        const service = sourceOf(services, 'eligibility')
        const proposed = resolveSapThresholds(payload.rule || payload)
        const value = service?.simulate(resolveSapThresholds(eligibilityRule()), proposed)
        if (value && value.considered > 0) server.eligibility = { newlyAtRiskPct: finite(value.newlyAtRiskShare * 100) }
      }
      if (['highered.reports.report-build', 'highered.reports.report-export'].includes(unit.id)) {
        const version = await reportVersion(payload.reportId, payload.version)
        // A new definition is authored by the authenticated requester. Existing versions need a server lookup.
        const authorId = version?.author || (!payload.reportId && object(payload.definition) ? (requester?.id || actor.id) : undefined)
        if (typeof authorId === 'string' && authorId) server.report = { authorId }
      }
      if (unit.id === 'highered.housing.available-rooms' && data && !data.notLoaded) {
        const value = sourceOf(services, 'housing')?.availability()
        if (value) server.housing = { openAccessible: finite(value.openAccessible) }
      }
      if (unit.id === 'highered.safety.incident-status' && data?.found !== false && !data?.notLoaded) {
        const service = sourceOf(services, 'safety')
        if (service) {
          const asOf = Date.parse(service.asOf)
          const late = service.overdueFollowUps().map((row) => (asOf - Date.parse(row.followUpDueAt)) / 3_600_000)
          if (Number.isFinite(asOf) && late.every(Number.isFinite)) server.safety = { hoursLate: late.length ? Math.max(...late) : 0, lateHours: late }
        }
      }
      if (unit.id === 'highered.dining.meal-plan-balance' && data?.found !== false && !data?.notLoaded) {
        const service = sourceOf(services, 'dining')
        if (service && data.swipesInPlan > 0 && typeof data.swipesRemaining === 'number') server.dining = { paceGapPct: (1 - data.swipesRemaining / data.swipesInPlan - service.termProgress) * 100, absolutePaceGapPct: Math.abs((1 - data.swipesRemaining / data.swipesInPlan - service.termProgress) * 100) }
      }
    } catch (error) {
      // A failed source contributes no fact. Gates fail closed; read classifications report unavailable.
      onError(error, { source: unit.moduleId || unit.id })
    }
    return Object.keys(server).length ? { server } : {}
  }
}

/** Safe per-row scalar projections of a read the API has already authorized. Never use query/body "facts". */
export const readThresholdContexts = ({ unit, data, facts }) => {
  const base = facts?.server || {}
  const contexts = (items, name, project) => items.map((item, index) => ({ index, server: { ...base, [name]: project(item) } }))
  if (!object(data) || data?.notLoaded || data?.found === false) return [{ server: {} }]
  if (unit.id === 'highered.support.case-status') return (data.cases || []).flatMap((item, index) => item.status === 'closed' ? [] : [{ index, server: { ...base, support: { daysOpen: finite(item.daysOpen) } } }])
  if (unit.id === 'highered.parking.availability') return contexts(data.lots || [], 'parking', (item) => ({ occupancyPct: finite(item.occupancyPct) }))
  if (unit.id === 'highered.identity.credential-status') {
    const synced = (system) => data.accessNotLoaded || !Array.isArray(data.access) ? undefined : data.access.find((item) => item.system === system)?.state === 'working'
    return [{ server: { ...base, identity: Object.fromEntries(['housing', 'dining', 'library', 'recreation'].map((system) => [`${system}Synced`, synced(system)])) } }]
  }
  return [{ server: base }]
}

/** Apply the shared engine's classifications to response labels; the domain remains the source of raw records. */
export const evaluateThresholdRead = ({ unit, data, facts, policies, actor, subject, now, workUnits }) => {
  const contexts = readThresholdContexts({ unit, data, facts })
  const evaluate = (server) => evaluatePolicies({ policies, proposal: { steps: [{ workUnitId: unit.id, payload: {} }] }, context: { server, policyScope: facts?.policyScope, actor, subject: { id: subject } }, now, workUnits })
  const decisions = contexts.map((context) => evaluate(context.server))
  const policy = decisions.map((decision, index) => ({ ...(contexts[index].index === undefined ? {} : { index: contexts[index].index }), signals: decision.signals, policyVersions: decision.policyVersions }))
  if (!object(data) || data.found === false || data.notLoaded) return { data, policy }
  const output = structuredClone(data)
  const state = (decision, id) => !decision.trace.some((item) => item.policyId === id) ? null : decision.signals.some((signal) => signal.policyId === id && signal.status === 'unavailable') ? null : decision.signals.some((signal) => signal.policyId === id && signal.status === 'flagged')
  const bound = (decision, id) => decision.trace.find((item) => item.policyId === id)?.conditions?.[0]?.expected
  if (unit.id === 'highered.support.case-status') {
    output.cases = (output.cases || []).map((item) => ({ ...item, stale: false }))
    contexts.forEach((context, index) => { output.cases[context.index].stale = state(decisions[index], 'support.wait-rule') })
  }
  if (unit.id === 'highered.identity.credential-status') output.issueReady = output.status === 'ready-for-issue' ? (state(decisions[0], 'student-id.issue-sync-rule') === null ? null : !state(decisions[0], 'student-id.issue-sync-rule')) : false
  if (unit.id === 'highered.housing.available-rooms') {
    const reserve = bound(decisions[0], 'housing.accessible-reserve')
    const accessible = facts?.server?.housing?.openAccessible
    output.generalOpen = Number.isFinite(reserve) && Number.isFinite(accessible) && Number.isFinite(data.open) ? Math.max(0, data.open - accessible) + Math.max(0, accessible - reserve) : null
  }
  if (unit.id === 'highered.dining.meal-plan-balance') {
    const flagged = state(decisions[0], 'dining.pace-tolerance')
    output.pace = flagged === null ? 'not-loaded' : flagged ? (facts.server.dining.paceGapPct > 0 ? 'running-low' : 'underused') : 'on-pace'
  }
  if (unit.id === 'highered.parking.availability') {
    output.lots = output.lots.map((item, index) => ({ ...item, crowded: state(decisions[index], 'parking.crowded-threshold') }))
    output.crowded = output.lots.some((item) => item.crowded === null) ? null : output.lots.filter((item) => item.crowded).length
    output.crowdedPct = decisions.length ? bound(decisions[0], 'parking.crowded-threshold') : undefined
  }
  if (unit.id === 'highered.safety.incident-status') {
    const hours = facts?.server?.safety?.lateHours
    if (!Array.isArray(hours)) output.escalated = null
    else {
      const count = hours.filter((hoursLate) => state(evaluate({ safety: { hoursLate } }), 'safety.escalation-window')).length
      output.escalated = count > 0 && count < 5 ? 'fewer than 5' : count
    }
    output.escalateAfterHours = bound(decisions[0], 'safety.escalation-window')
  }
  return { data: output, policy }
}
