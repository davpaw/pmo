import { WORKFLOW_CONTRACT_VERSION, WORKFLOW_DICTIONARY, WORKFLOW_LIMITS, WORKFLOW_STORE_KEY } from '../../../src/contracts/workflow.js'
/** Service-owned control-plane data: never a student import feed or browser store. */
export const WORKFLOW_DATA = Object.freeze({
  version: WORKFLOW_CONTRACT_VERSION, dictionary: WORKFLOW_DICTIONARY,
  owner: WORKFLOW_DICTIONARY.owner, classification: WORKFLOW_DICTIONARY.classification,
  supply: 'Created through authenticated workflow APIs; no import template applies.',
  storage: { key: WORKFLOW_STORE_KEY, location: 'existing platform records store', encryption: 'existing record encryption adapter', audit: 'existing signed platform ledger' },
  entities: ['owned draft revision', 'immutable independent review snapshot', 'immutable activated configuration version'],
  limits: WORKFLOW_LIMITS,
  retention: 'Retained without automatic eviction. The workflow owner and operator review capacity and retention; this API provides no deletion or execution operation.',
  preferences: 'Shared host theme and inherited text styles apply. Dates use the page locale. English whole-message catalogs fall back for other languages; saved language, text-size and motion preferences are not yet wired by this standalone host. No animation is added.',
})
