import atlasData from '../../../src/contracts/module-atlas.generated.json' with { type: 'json' }
import { ATLAS_CELL_STATES } from '../../../src/contracts/module-atlas.js'

/**
 * Buyer-readable state labels (step 7.10.20). The state of every cell comes from the generated module atlas contract
 * (plan.states, built by scripts/build-module-atlas.mjs); this file only words it. A state the contract adds without a
 * label here throws on import, so a label cannot silently drift from the code.
 *
 * Wording gap (G-036): ui-suite has no message catalogue of its own and ui-kernel's is outside this step's scope, so
 * these strings are literals in one place, ready to move into a catalogue.
 */
const BUYER_LABELS = Object.freeze({
  'live-api': 'Live on the platform API',
  'pilot-fixture': 'Sample data',
  'demo-only': 'Demo only',
  'contextual-journey': 'No screen, answered by asking',
  'excluded': 'No screen, deliberately not offered',
  'no-screen-open-work': 'No screen yet, work planned',
  gap: 'No screen yet, no work planned',
})

/** The seven contract states with a glyph (from the contract) and a buyer label, best first. */
export const STATE_INFO = Object.freeze(ATLAS_CELL_STATES.map((state) => {
  if (!BUYER_LABELS[state.id]) throw new Error(`module atlas state "${state.id}" has no buyer label in state-labels.js`)
  return Object.freeze({ id: state.id, glyph: state.glyph, label: BUYER_LABELS[state.id] })
}))

/** The states a screen can have: it exists, so it is live, sample data or demo only. */
export const SCREEN_STATE_IDS = Object.freeze(['live-api', 'pilot-fixture', 'demo-only'])

/** A recorded decision is delivery evidence, not plan detail, so it shows in every mode. */
export const COVERED_STATE_IDS = Object.freeze(['contextual-journey', 'excluded'])

/** With a platform URL the two plan-detail no-screen states collapse into one; a recorded journey or exclusion keeps its own. */
export const NO_SCREEN = Object.freeze({ id: 'no-screen', glyph: '○', label: 'No screen yet' })
export const PLATFORM_STATE_INFO = Object.freeze([...STATE_INFO.filter((state) => SCREEN_STATE_IDS.includes(state.id) || COVERED_STATE_IDS.includes(state.id)), NO_SCREEN])

/** The contract's state for a `module|role` cell key, or null when the cell is unknown. */
export const contractState = (key) => atlasData.plan.states[key] || null

/** The state of one suite screen, by its href, or null when the contract does not know the screen. */
export const screenState = (href) => {
  const cell = atlasData.cells.find((item) => item.pilotPages.some((page) => page.href === href))
  if (cell) return contractState(`${cell.module}|${cell.role}`)
  const shared = atlasData.crossModuleRoutes.find((route) => route.href === href)
  if (!shared) return null
  // A screen shared by several modules is as live as its role's platform API step.
  return atlasData.plan.platformApi[shared.role]?.status === 'complete' ? 'live-api' : 'pilot-fixture'
}

/** Every screen the contract knows, with its role, label, href and state. */
/** A screen's label as the registry records it: text for a plain label, or the message key (`{ messageKey }`, step 8.27.39) when the module supplies a translated message. */
export const screenLabelOf = (label) => (typeof label === 'string' ? label : label?.messageKey ?? '')

export const contractScreens = () => [
  ...atlasData.cells.flatMap((cell) => cell.pilotPages.map((page) => ({ role: cell.role, id: page.id, label: screenLabelOf(page.label), href: page.href, state: contractState(`${cell.module}|${cell.role}`) }))),
  ...atlasData.crossModuleRoutes.map((route) => ({ role: route.role, id: route.id, label: screenLabelOf(route.label), href: route.href, state: screenState(route.href) })),
]

export const labelOf = (id) => [...STATE_INFO, NO_SCREEN].find((state) => state.id === id)?.label
