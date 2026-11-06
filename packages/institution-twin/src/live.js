import { getEventBackbone } from '@highered/demo-state'
import { createInstitutionTwin } from './twin.js'
import { buildDemoTwinSeed } from './seed.js'

/**
 * Keep a twin current from an event backbone: replay what is already in the
 * log, then fold in each event as it is published (including those from other
 * tabs). The twin ignores an event it has already applied, so the hand-over
 * from replay to live cannot double count.
 *
 * `actor` is who the twin is being built for. It is passed to the backbone on every read and subscription, so a store
 * that filters by reader (the platform's event store) returns only the events that actor may see. A backbone says it
 * does this with `filtersByActor: true`; given an actor, one that does not is refused, because it would silently
 * ignore the actor and hand over everything. (The twin's seed is the institution's own and is not filtered.) Without
 * an actor the backbone is called exactly as before.
 *
 * @param {{ twin: ReturnType<typeof createInstitutionTwin>, actor?: object, backbone: { filtersByActor?: boolean, events(options?: { actor: object }): object[], subscribe(pattern: string, listener: (event: object) => void, options?: { actor: object }): () => void } }} options
 * @returns {{ twin: ReturnType<typeof createInstitutionTwin>, disconnect: () => void }}
 */
export const connectTwin = ({ twin, backbone, actor }) => {
  if (actor !== undefined && backbone.filtersByActor !== true) throw new TypeError('This backbone does not filter events by actor, so a twin cannot be built for one.')
  const options = actor === undefined ? [] : [{ actor }]
  const disconnect = backbone.subscribe('*', (event) => { twin.apply(event) }, ...options)
  twin.applyAll(backbone.events(...options))
  return { twin, disconnect }
}

let shared = null
/** The demo institution's twin, kept current from the shared event backbone. */
export const getDemoTwin = () => {
  shared ||= connectTwin({ twin: createInstitutionTwin({ seed: buildDemoTwinSeed() }), backbone: getEventBackbone() }).twin
  return shared
}
