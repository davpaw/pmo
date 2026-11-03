import { SCHEDULE_STRATEGIES, assembleScheduleScenario, buildOptimizedSchedules, buildScheduleSection, validateSchedulePlanningInput } from './schedule-optimizer.js'
import { CPSAT_PROTOCOL, SOLVER_STATUSES, buildSolverModel, checkSolverSolution, explainUnassigned, optionIdsForSections } from './cpsat-model.js'

export const CPSAT_ENGINE_ID = 'highered-cp-sat'
export const CPSAT_ADAPTER_VERSION = '1.0.0'
export const DEFAULT_SOLVER_BUDGET = Object.freeze({ maxSeconds: 10 })

const slug = (value = '') => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const isLoopback = (host) => ['localhost', '127.0.0.1', '[::1]'].includes(host)

/**
 * Transport to a solver service over HTTP. Its address and credential are passed in by the caller (the setup
 * orchestrator owns where they come from); this file reads no environment and stores nothing.
 */
export const createHttpSolverTransport = ({ url, token = '', fetch: fetchImpl = globalThis.fetch, graceSeconds = 5 } = {}) => {
  let endpoint
  try { endpoint = new URL('/solve', url) } catch { throw new TypeError('a solver service url is required') }
  if (!(endpoint.protocol === 'https:' || (endpoint.protocol === 'http:' && isLoopback(endpoint.hostname)))) {
    throw new TypeError('the solver service must use https, or http on the local machine')
  }
  if (typeof fetchImpl !== 'function') throw new TypeError('a fetch function is required')
  return {
    runtime: 'http-service',
    async solve(request) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), (Number(request.budget?.maxSeconds ?? DEFAULT_SOLVER_BUDGET.maxSeconds) + graceSeconds) * 1000)
      try {
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          redirect: 'error',
          headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify(request),
          signal: controller.signal,
        })
        if (!response.ok) throw new Error(`the solver service answered ${response.status}`)
        return await response.json()
      } catch (error) {
        throw new Error(error?.name === 'AbortError' ? 'the solver service did not answer within its time budget' : String(error?.message ?? error))
      } finally {
        clearTimeout(timer)
      }
    },
  }
}

/**
 * Schedule engine adapter backed by a CP-SAT solver reached through `transport.solve(request)`.
 * The host builds and checks the model; the solver only optimizes it. A returned assignment is re-checked against every
 * hard constraint before it becomes a scenario, so a faulty service cannot produce an infeasible schedule.
 */
export const createCpSatEngineAdapter = ({ id = CPSAT_ENGINE_ID, title = 'CP-SAT global optimizer', transport, seed = 1, budget = {}, runtime, warmStart = true } = {}) => {
  if (!transport || typeof transport.solve !== 'function') throw new TypeError('a solver transport with solve(request) is required')
  const limits = { ...DEFAULT_SOLVER_BUDGET, ...budget }

  return Object.freeze({
    id, title,
    async generate(input = {}) {
      const errors = validateSchedulePlanningInput(input)
      if (errors.length) return { scenarios: [], errors }
      const preflight = buildOptimizedSchedules(input)
      if (preflight.errors.length) return preflight
      const warm = warmStart ? preflight.scenarios : []
      const scenarios = []

      for (const strategy of SCHEDULE_STRATEGIES) {
        const model = buildSolverModel(input, strategy)
        const hint = optionIdsForSections(model, warm.find((item) => item.strategy === strategy.id)?.sections ?? [])
        const fixed = new Set(model.pinnedOptionIds)
        // Reserve pins on the host. The service solves only the residual capacities.
        const request = { ...model.wire, seed, budget: { ...limits }, hint: hint.filter((id) => !fixed.has(id)),
          options: model.wire.options.filter((option) => !fixed.has(option.id)),
          groups: model.wire.groups.map((group) => ({ ...group, limit: group.limit - group.optionIds.filter((id) => fixed.has(id)).length, optionIds: group.optionIds.filter((id) => !fixed.has(id)) })),
        }
        const warnings = []
        let response = null
        try {
          response = await transport.solve(request)
        } catch (error) {
          warnings.push(`solver unavailable: ${String(error?.message ?? error)}`)
        }
        if (response && (!SOLVER_STATUSES.includes(response.status) || !Array.isArray(response.chosenOptionIds))) {
          return { scenarios: [], errors: [`${strategy.id}: the solver response is not valid for protocol ${CPSAT_PROTOCOL}`] }
        }

        // No answer, or no incumbent after the budget: show the warm-start incumbent, labelled as such.
        const usable = response && response.status !== 'unknown'
        const chosen = usable ? [...response.chosenOptionIds, ...fixed] : [...new Set([...hint, ...fixed])]
        const status = usable ? response.status : (response ? 'unknown' : 'unavailable')
        if (!usable && response) warnings.push('the solver found no incumbent within its budget')
        if (!usable) warnings.push(hint.length ? 'the warm-start incumbent is shown instead' : 'no incumbent is available')

        const problems = checkSolverSolution(model, chosen)
        if (problems.length) return { scenarios: [], errors: [`${strategy.id}: the solver returned an assignment that breaks hard constraints: ${problems.join('; ')}`] }

        const fixedValue = [...fixed].reduce((sum, optionId) => sum + model.byId.get(optionId).value, 0)
        const chosenSet = new Set(chosen)
        const sections = input.offerings.flatMap((offering) => (model.byOffering.get(offering.id) ?? [])
          .filter((option) => chosenSet.has(option.id))
          .map((option) => buildScheduleSection(offering, option)))
        const details = explainUnassigned(model, chosen, input.offerings)
        const scenario = assembleScheduleScenario({
          input, strategy, weights: model.weights, sections, id: `scenario-${slug(input.id)}-${slug(id)}-${strategy.id}`,
          solver: {
            id, version: CPSAT_ADAPTER_VERSION, type: 'cp_sat', runtime: runtime ?? transport.runtime ?? 'unspecified', protocol: CPSAT_PROTOCOL,
            status, seed, budget: { ...limits }, objective: Number.isFinite(response?.objective) ? response.objective + fixedValue : null, bound: Number.isFinite(response?.bound) ? response.bound + fixedValue : null,
          },
          unassigned: details.map(({ offeringId, courseId, reason }) => ({ offeringId, courseId, reason })),
          auditDetail: `${sections.length} section(s) generated with solver status ${status}.`,
          extra: { diagnostics: { unassigned: details, warnings } },
        })
        if (Number.isFinite(response?.wallSeconds)) scenario.audit.push({ type: 'solver_run', at: new Date().toISOString(), detail: `Solver finished in ${response.wallSeconds}s.` })
        scenarios.push(scenario)
      }
      return { scenarios, errors: [] }
    },
  })
}

/** Server-side factory. Settings contain references only; the resolved token stays in the transport closure. */
export const createConfiguredSolverTransport = async ({ settings = {}, resolveSecret, ...options } = {}) => {
  const url = settings.SCHEDULE_SOLVER_URL
  const reference = settings.SCHEDULE_SOLVER_TOKEN_REFERENCE
  if (!/^vault:\/\/[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)+$/i.test(reference || '')) throw new TypeError('a solver token vault reference is required')
  const endpoint = new URL(url)
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new TypeError('solver URL must not contain credentials, query or fragment')
  if (!(endpoint.protocol === 'https:' || (endpoint.protocol === 'http:' && isLoopback(endpoint.hostname)))) throw new TypeError('the solver service must use https, or http on the local machine')
  const token = await resolveSecret(reference)
  if (typeof token !== 'string' || !token) throw new TypeError('the solver token reference could not be resolved')
  return createHttpSolverTransport({ ...options, url, token })
}
