/**
 * A small, public installation index for browser prototypes.
 *
 * Setup runs retain the detailed audit trail and private references. This
 * registry contains only the active module descriptors a product surface needs
 * to decide whether it may present its configured experience. A server-side
 * installation repository can implement this same contract in production.
 */
export const INSTALLATION_REGISTRY_VERSION = 1
export const INSTALLATION_REGISTRY_STORAGE_KEY = 'highered-installations-v1'

const clone = (value) => JSON.parse(JSON.stringify(value))

export const emptyInstallationRegistry = () => ({
  version: INSTALLATION_REGISTRY_VERSION,
  installations: {},
})

export const normalizeInstallationRegistry = (raw) => {
  const base = emptyInstallationRegistry()
  if (!raw || typeof raw !== 'object' || raw.version !== INSTALLATION_REGISTRY_VERSION) return base
  return {
    ...base,
    installations: raw.installations && typeof raw.installations === 'object' ? raw.installations : {},
  }
}

/** Build the minimum safe descriptor other modules may read after activation. */
export const createInstallationRecord = (run) => {
  if (run?.state !== 'active') return { record: null, errors: ['an active setup run is required'] }
  const modules = {}
  for (const moduleId of run.selectedModules || []) {
    const installation = run.moduleInstallations?.[moduleId]
    if (installation?.state !== 'installed') return { record: null, errors: [`${moduleId} is not installed`] }
    modules[moduleId] = {
      state: 'active',
      activatedAt: run.activatedAt,
      installation: { state: installation.state, installedAt: installation.installedAt, resources: clone(installation.resources || {}) },
      // Config remains module-owned. A consuming surface should only treat it
      // as contextual display information, never as a secret source.
      configuration: clone(run.moduleConfig?.[moduleId] || {}),
    }
  }
  return {
    record: {
      installationId: `installation-${run.id}`,
      setupRunId: run.id,
      institution: clone(run.institution || {}),
      activatedAt: run.activatedAt,
      activatedBy: run.activatedBy,
      modules,
    },
    errors: [],
  }
}

export const createBrowserInstallationRegistry = (
  storage = globalThis.localStorage,
  key = INSTALLATION_REGISTRY_STORAGE_KEY,
) => ({
  load() {
    try {
      return normalizeInstallationRegistry(JSON.parse(storage?.getItem(key) || 'null'))
    } catch { return emptyInstallationRegistry() }
  },
  save(registry) {
    const next = normalizeInstallationRegistry(registry)
    try { storage?.setItem(key, JSON.stringify(next)) } catch { /* storage is optional in demos */ }
    return next
  },
  recordActivation(run) {
    const { record, errors } = createInstallationRecord(run)
    if (errors.length) return { record: null, errors }
    const current = this.load()
    this.save({ ...current, installations: { ...current.installations, [record.setupRunId]: record } })
    return { record, errors: [] }
  },
  /** Most recently activated record containing this module. */
  getActiveModule(moduleId) {
    return Object.values(this.load().installations)
      .filter((record) => record?.modules?.[moduleId]?.state === 'active')
      .sort((left, right) => String(right.activatedAt).localeCompare(String(left.activatedAt)))[0]?.modules?.[moduleId] || null
  },
})
