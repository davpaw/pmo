import { createGraph } from './graph.js'
import { DEFAULT_PROJECTIONS } from './projections.js'

const clone = (value) => JSON.parse(JSON.stringify(value))

/** Load a seed (`{ entities, relations }`) into a fresh graph. */
const buildGraph = (seed) => {
  const graph = createGraph()
  for (const entity of seed.entities || []) graph.upsertEntity(entity)
  for (const { from, relation, to } of seed.relations || []) graph.link(from, relation, to)
  return graph
}

/**
 * The institution twin: a seeded entity graph plus projections folded from
 * events.
 *
 * It never writes to the systems it observes. A workspace that changes
 * something emits an event; the twin folds it in; any other workspace reads the
 * result through the query API. They share no code path and no state, which is
 * the point. Because state is a pure fold of seed + events, `rebuild()` and
 * `asOf(time)` are just replays.
 *
 * @param {{ seed?: { entities?: object[], relations?: object[] }, projections?: readonly object[], events?: object[] }} [options]
 */
export const createInstitutionTwin = ({ seed = {}, projections = DEFAULT_PROJECTIONS, events = [] } = {}) => {
  const graph = buildGraph(seed)
  const applied = []
  const ids = new Set()
  const states = {}
  const ctx = { graph, get: (name) => states[name] }
  for (const projection of projections) states[projection.name] = projection.initial(ctx)

  const derivedFor = (ref) => {
    const derived = {}
    for (const projection of projections) {
      const value = projection.view?.(states[projection.name], ref, ctx)
      if (value !== undefined) derived[projection.name] = value
    }
    return derived
  }
  const present = (entity) => (entity ? { ...entity, derived: derivedFor(entity) } : null)

  const twin = {
    /** Fold one event in. Returns false when the event was already applied. */
    apply(event) {
      if (!event?.id || ids.has(event.id)) return false
      ids.add(event.id)
      applied.push(event)
      for (const projection of projections) {
        states[projection.name] = projection.reduce(states[projection.name], event, ctx) ?? states[projection.name]
      }
      return true
    },
    applyAll(list = []) {
      return list.reduce((count, event) => count + (twin.apply(event) ? 1 : 0), 0)
    },
    /** An entity with the values projections derive for it, or null. */
    getEntity: (ref) => present(graph.get(ref)),
    /** Entities joined to `ref` by `relation`; pass `{ direction: 'in' }` to follow the relation backward. */
    related: (ref, relation, options) => graph.related(ref, relation, options).map(present),
    entities: (type) => graph.entities(type).map(present),
    /** A copy of one projection's state. */
    projection(name) {
      const projection = projections.find((item) => item.name === name)
      if (!projection) throw new Error(`Unknown projection "${name}"`)
      return projection.present ? projection.present(states[name]) : clone(states[name])
    },
    /** The twin as it was at `time`: the same seed and projections, replaying only events up to then. */
    asOf(time) {
      const bound = Date.parse(time)
      if (Number.isNaN(bound)) throw new Error('asOf needs an ISO timestamp')
      return createInstitutionTwin({ seed, projections, events: applied.filter((event) => Date.parse(event.at) <= bound) })
    },
    /** A fresh twin built only from the seed and the events applied so far. */
    rebuild: () => createInstitutionTwin({ seed, projections, events: applied }),
    events: () => [...applied],
    info: () => ({
      eventCount: applied.length,
      lastEventAt: applied.length ? applied[applied.length - 1].at : null,
      projections: projections.map((projection) => projection.name),
    }),
  }

  twin.applyAll(events)
  return twin
}
