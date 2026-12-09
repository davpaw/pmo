const PAGE_RUNTIME_KEY = '__higheredUatRuntimePageId__'

const freshRuntimeId = () => {
  if (typeof globalThis?.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  const now = Date.now().toString(36)
  const seed = Math.random().toString(36).slice(2, 10)
  return `uat-${now}-${seed}`
}

/**
 * One UAT runtime id per browser page/process.
 * It is generated once and reused for all host instances and re-renders.
 */
export const pageRuntimeId = () => {
  const root = globalThis
  if (root && typeof root === 'object') {
    if (!root[PAGE_RUNTIME_KEY]) root[PAGE_RUNTIME_KEY] = freshRuntimeId()
    return root[PAGE_RUNTIME_KEY]
  }
  return freshRuntimeId()
}
