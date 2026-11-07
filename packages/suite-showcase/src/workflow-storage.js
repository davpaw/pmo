import { normalizeDecisionWorkflowState, WORKFLOW_STORAGE_KEY } from './decision-workflow.js'

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

/** Keep this page usable when browser storage is unavailable; never label a memory-only edit as saved. */
export const createWorkflowStorage = ({ getStorage = () => window.sessionStorage } = {}) => {
  const current = new Map()
  let temporary = false
  const load = () => {
    try {
      const stored = JSON.parse(getStorage().getItem(WORKFLOW_STORAGE_KEY) || '{}')
      return record(stored) ? stored : {}
    } catch {
      return {}
    }
  }
  return {
    read(roleId) {
      if (!current.has(roleId)) current.set(roleId, normalizeDecisionWorkflowState(roleId, load()[roleId]))
      return normalizeDecisionWorkflowState(roleId, current.get(roleId))
    },
    save(roleId, state) {
      current.set(roleId, normalizeDecisionWorkflowState(roleId, state))
      try {
        const store = { ...load(), ...Object.fromEntries(current) }
        getStorage().setItem(WORKFLOW_STORAGE_KEY, JSON.stringify(store))
        temporary = false
      } catch {
        temporary = true
      }
      return { persisted: !temporary }
    },
    isTemporary: () => temporary,
  }
}
