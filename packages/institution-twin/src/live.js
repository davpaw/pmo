import { getEventBackbone } from '@highered/demo-state'
import { createInstitutionTwin } from './twin.js'
import { buildDemoTwinSeed } from './seed.js'

/**
 * Keep a twin current from an event backbone: replay what is already in the
 * log, then fold in each event as it is published (including those from other
 * tabs). The twin ignores an event it has already applied, so the hand-over
 * from replay to live cannot double count.
 *
 * @param {{ twin: ReturnType<typeof createInstitutionTwin>, backbone: { events(): object[], subscribe(pattern: string, listener: (event: object) => void): () => void } }} options
 * @returns {{ twin: ReturnType<typeof createInstitutionTwin>, disconnect: () => void }}
 */
export const connectTwin = ({ twin, backbone }) => {
  const disconnect = backbone.subscribe('*', (event) => { twin.apply(event) })
  twin.applyAll(backbone.events())
  return { twin, disconnect }
}

let shared = null
/** The demo institution's twin, kept current from the shared event backbone. */
export const getDemoTwin = () => {
  shared ||= connectTwin({ twin: createInstitutionTwin({ seed: buildDemoTwinSeed() }), backbone: getEventBackbone() }).twin
  return shared
}
