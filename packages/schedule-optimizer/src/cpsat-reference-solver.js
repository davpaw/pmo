/**
 * In-process reference solver for the `schedule-cpsat/1` wire format.
 *
 * It stands in for the OR-Tools CP-SAT service so the adapter, its budgets and the engine contract can be proven
 * without that service. It is an exact branch-and-bound search with a node budget, not a CP-SAT replacement:
 * it is meant for small models and tests, and it reports `feasible` (best incumbent) when the budget runs out.
 */
import { CPSAT_PROTOCOL } from './cpsat-model.js'

export const DEFAULT_REFERENCE_NODES = 50_000

const seededRandom = (seed) => {
  let state = Number(seed) >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const createReferenceSolverTransport = ({ defaultNodes = DEFAULT_REFERENCE_NODES } = {}) => ({
  runtime: 'reference-stub',
  async solve(request = {}) {
    if (request.protocol !== CPSAT_PROTOCOL) throw new Error(`unsupported protocol ${request.protocol}`)
    const maxNodes = Number.isInteger(request.budget?.maxNodes) && request.budget.maxNodes > 0 ? request.budget.maxNodes : defaultNodes
    const random = seededRandom(request.seed ?? 0)
    const optionById = new Map(request.options.map((option) => [option.id, { ...option, tie: random() }]))
    const limits = new Map(request.groups.map((group) => [group.id, group.limit]))
    const groupsOfOption = new Map()
    for (const group of request.groups) for (const id of group.optionIds) groupsOfOption.set(id, [...(groupsOfOption.get(id) ?? []), group.id])

    const perOffering = new Map()
    for (const option of optionById.values()) perOffering.set(option.offeringId, [...(perOffering.get(option.offeringId) ?? []), option])
    const order = [...perOffering.entries()]
      .map(([offeringId, options]) => ({ offeringId, options: options.sort((a, b) => b.value - a.value || a.tie - b.tie || a.id.localeCompare(b.id)) }))
      .sort((a, b) => b.options[0].value - a.options[0].value || a.offeringId.localeCompare(b.offeringId))
    const suffix = new Array(order.length + 1).fill(0)
    for (let index = order.length - 1; index >= 0; index -= 1) suffix[index] = suffix[index + 1] + Math.max(0, order[index].options[0].value)

    const used = new Map()
    const fits = (option) => (groupsOfOption.get(option.id) ?? []).every((id) => (used.get(id) ?? 0) < limits.get(id))
    const move = (option, delta) => { for (const id of groupsOfOption.get(option.id) ?? []) used.set(id, (used.get(id) ?? 0) + delta) }

    let best = []
    let bestValue = 0
    const hint = (request.hint ?? []).map((id) => optionById.get(id))
    if (hint.every(Boolean)) {
      const taken = []
      let valid = true
      for (const option of hint) { if (!fits(option)) { valid = false; break } move(option, 1); taken.push(option) }
      if (valid) { best = taken.map((option) => option.id); bestValue = taken.reduce((sum, option) => sum + option.value, 0) }
      for (const option of taken) move(option, -1)
    }

    let nodes = 0
    let exhausted = false
    const chosen = []
    const search = (index, value) => {
      if (exhausted) return
      nodes += 1
      if (nodes > maxNodes) { exhausted = true; return }
      if (value > bestValue) { bestValue = value; best = chosen.map((option) => option.id) }
      if (index === order.length || value + suffix[index] <= bestValue) return
      for (const option of order[index].options) {
        if (!fits(option)) continue
        move(option, 1); chosen.push(option)
        search(index + 1, value + option.value)
        chosen.pop(); move(option, -1)
        if (exhausted) return
      }
      search(index + 1, value)
    }
    search(0, 0)

    return {
      status: exhausted ? 'feasible' : 'optimal',
      chosenOptionIds: [...best],
      objective: bestValue,
      bound: exhausted ? suffix[0] : bestValue,
      wallSeconds: 0,
      nodes,
    }
  },
})
