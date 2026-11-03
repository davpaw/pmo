import { isEdFiBaseUrl } from './edfi-adapter.js'
import { checkCredentialReference, isCredentialPromptId, looksLikeKnownSecret } from './credential-references.js'

/** Durable, versioned state for an institution's self-guided setup. */
export const SETUP_RUN_VERSION = '2026-09-13.setup-run.v1'
export const SETUP_RUN_STATES = Object.freeze([
  'draft', 'detecting', 'collecting_config', 'validating', 'needs_attention', 'ready_to_install', 'installing', 'ready_to_activate', 'active',
])

const clone = (value) => JSON.parse(JSON.stringify(value))
const nextEventId = (run) => `setup-event-${(run.events || []).length + 1}`
const event = (run, type, actor, detail, at) => ({ id: nextEventId(run), type, actor: actor || 'system', detail, at })
const update = (run, changes, activity) => ({
  ...run,
  ...changes,
  updatedAt: activity.at,
  events: [...(run.events || []), event(run, activity.type, activity.actor, activity.detail, activity.at)],
})

export const createSetupRun = ({
  id = 'setup-run-default',
  institution = {},
  selectedModules = ['catalog'],
  createdBy = 'Institution administrator',
  createdAt = new Date().toISOString(),
} = {}) => ({
  id,
  schemaVersion: SETUP_RUN_VERSION,
  state: 'draft',
  institution: { name: institution.name || '', locale: institution.locale || '', timeZone: institution.timeZone || '' },
  selectedModules: [...new Set(selectedModules)],
  answers: {},
  moduleConfig: {},
  secretReferences: {},
  credentialRotations: {},
  detections: {},
  suggestions: [],
  moduleReadiness: {},
  moduleInstallations: {},
  createdBy,
  createdAt,
  updatedAt: createdAt,
  events: [{ id: 'setup-event-1', type: 'setup_run_created', actor: createdBy, detail: 'Setup run created.', at: createdAt }],
})

export const validateSetupRun = (run = {}) => {
  const errors = []
  if (!run.id) errors.push('id is required')
  if (run.schemaVersion !== SETUP_RUN_VERSION) errors.push('unsupported setup run version')
  if (!SETUP_RUN_STATES.includes(run.state)) errors.push('state is invalid')
  if (!Array.isArray(run.selectedModules) || !run.selectedModules.length) errors.push('at least one selected module is required')
  if (!Array.isArray(run.events)) errors.push('events must be an array')
  return errors
}

export const beginDetection = (run, { detections = {}, suggestions = [], actor = 'system', at = new Date().toISOString() } = {}) =>
  update(run, {
    state: 'collecting_config',
    detections: clone(detections),
    suggestions: clone(suggestions),
  }, { type: 'detection_completed', actor, detail: 'Environment and source capabilities were detected.', at })

/**
 * Record the vault reference for a credential. A different reference for the same credential is a
 * rotation: it is dated, and the answer confirming the old credential was revoked is cleared.
 * A value that is not a vault reference is refused and is not stored or echoed.
 */
export const rotateCredentialReference = (run, { promptId, reference, actor = 'Institution administrator', at = new Date().toISOString() } = {}) => {
  if (!promptId) return { run: null, errors: ['promptId is required'] }
  const problem = checkCredentialReference(reference)
  if (problem) return { run: null, errors: [`${promptId}: ${problem}`] }
  const previous = run.secretReferences?.[promptId]
  if (previous === reference) return { run, errors: [] }
  const prior = run.credentialRotations?.[promptId]
  const rotated = Boolean(previous)
  const record = rotated
    ? { firstRecordedAt: prior?.firstRecordedAt || at, lastRotatedAt: at, rotations: (prior?.rotations || 0) + 1, previousReference: previous }
    : { firstRecordedAt: at, lastRotatedAt: null, rotations: 0, previousReference: null }
  const answers = { ...(run.answers || {}), [promptId]: reference }
  delete answers[`${promptId}_revoked`]
  return {
    run: update(run, {
      state: 'collecting_config',
      answers,
      secretReferences: { ...(run.secretReferences || {}), [promptId]: reference },
      credentialRotations: { ...(run.credentialRotations || {}), [promptId]: record },
    }, {
      type: rotated ? 'credential_rotated' : 'secret_reference_recorded',
      actor,
      detail: rotated ? `Rotated credential reference ${promptId}; the previous credential must be revoked.` : `Recorded credential reference ${promptId}.`,
      at,
    }),
    errors: [],
  }
}

export const answerSetupPrompt = (run, { promptId, value, actor = 'Institution administrator', at = new Date().toISOString() } = {}) => {
  if (!promptId) return { run: null, errors: ['promptId is required'] }
  if (['sign_in_idle_seconds', 'sign_in_max_seconds'].includes(promptId) && !/^\d{1,6}$/.test(String(value))) return { run: null, errors: ['Session limits must be whole seconds.'] }
  if (promptId === 'edfi_base_url' && !isEdFiBaseUrl(value)) return { run: null, errors: ['Ed-Fi URL must use HTTPS (or loopback HTTP) without credentials, query or fragment'] }
  if (isCredentialPromptId(promptId)) return rotateCredentialReference(run, { promptId, reference: value, actor, at })
  if (looksLikeKnownSecret(value)) return { run: null, errors: [`${promptId}: this looks like a credential; setup records vault references only`] }
  return {
    run: update(run, {
      state: 'collecting_config',
      answers: { ...(run.answers || {}), [promptId]: value },
    }, { type: 'prompt_answered', actor, detail: `Answered ${promptId}.`, at }),
    errors: [],
  }
}

export const setModuleConfiguration = (run, { moduleId, config, actor = 'Institution administrator', at = new Date().toISOString() } = {}) => {
  if (!moduleId || !run.selectedModules?.includes(moduleId)) return { run: null, errors: ['moduleId must be selected for this setup run'] }
  return {
    run: update(run, {
      moduleConfig: { ...(run.moduleConfig || {}), [moduleId]: clone(config || {}) },
    }, { type: 'module_configured', actor, detail: `Configured ${moduleId}.`, at }),
    errors: [],
  }
}

/** Add an optional module only after an administrator chooses the capability. */
export const selectSetupModule = (run, { moduleId, actor = 'Institution administrator', at = new Date().toISOString() } = {}) => {
  if (!moduleId) return { run: null, errors: ['moduleId is required'] }
  if (run.selectedModules?.includes(moduleId)) return { run, errors: [] }
  return {
    run: update(run, { selectedModules: [...(run.selectedModules || []), moduleId] }, {
      type: 'module_selected', actor, detail: `Selected optional module ${moduleId}.`, at,
    }),
    errors: [],
  }
}

export const approveSetupSuggestion = (run, { suggestionId, actor = 'Institution administrator', at = new Date().toISOString() } = {}) => {
  const suggestion = (run.suggestions || []).find((item) => item.id === suggestionId)
  if (!suggestion) return { run: null, errors: ['suggestion not found'] }
  return {
    run: update(run, {
      suggestions: run.suggestions.map((item) => item.id === suggestionId ? { ...item, status: 'approved', approvedBy: actor, approvedAt: at } : item),
    }, { type: 'suggestion_approved', actor, detail: `Approved ${suggestionId}.`, at }),
    errors: [],
  }
}

export const recordSecretReference = (run, { key, reference, actor = 'Institution administrator', at = new Date().toISOString() } = {}) => {
  if (!key || !reference) return { run: null, errors: ['key and reference are required'] }
  const problem = checkCredentialReference(reference)
  if (problem) return { run: null, errors: [`${key}: ${problem}`] }
  return {
    run: update(run, { secretReferences: { ...(run.secretReferences || {}), [key]: reference } }, {
      type: 'secret_reference_recorded', actor, detail: `Recorded secret reference ${key}.`, at,
    }),
    errors: [],
  }
}

/** Run selected module validators and gate readiness on unresolved required suggestions. */
export const assessSetupReadiness = (run, { adapters = [], actor = 'system', at = new Date().toISOString() } = {}) => {
  const adapterById = new Map(adapters.map((adapter) => [adapter.id, adapter]))
  const moduleReadiness = {}
  const errors = []
  for (const moduleId of run.selectedModules || []) {
    const adapter = adapterById.get(moduleId)
    if (!adapter) {
      moduleReadiness[moduleId] = { ready: false, findings: ['No setup adapter is installed.'] }
      errors.push(`${moduleId}: no setup adapter is installed`)
      continue
    }
    const findings = adapter.validate(run) || []
    moduleReadiness[moduleId] = { ready: !findings.length, findings }
    errors.push(...findings.map((finding) => `${moduleId}: ${finding}`))
  }
  const unresolvedRequired = (run.suggestions || []).filter((item) => item.required && item.status !== 'approved')
  errors.push(...unresolvedRequired.map((item) => `suggestion: ${item.label} requires approval`))
  const state = errors.length ? 'needs_attention' : 'ready_to_install'
  return {
    run: update(run, { state, moduleReadiness }, {
      type: 'readiness_assessed', actor, detail: errors.length ? `${errors.length} item(s) need attention.` : 'All selected modules are ready to install.', at,
    }),
    errors,
  }
}

/**
 * Persist each selected module's local installation result. An adapter must be
 * idempotent: repeating this action preserves the existing installed record.
 * External services are only registered here; they are not remotely activated.
 */
export const installSetupModules = (run, { adapters = [], actor = 'system', at = new Date().toISOString() } = {}) => {
  if (run.state !== 'ready_to_install') return { run: null, errors: ['setup run must be ready_to_install before installation'] }
  const adapterById = new Map(adapters.map((adapter) => [adapter.id, adapter]))
  const moduleInstallations = { ...(run.moduleInstallations || {}) }
  const errors = []
  for (const moduleId of run.selectedModules || []) {
    if (moduleInstallations[moduleId]?.state === 'installed') continue
    const adapter = adapterById.get(moduleId)
    if (!adapter?.install) {
      errors.push(`${moduleId}: no installer is available`)
      continue
    }
    const result = adapter.install(run) || {}
    if (result.errors?.length) {
      errors.push(...result.errors.map((error) => `${moduleId}: ${error}`))
      continue
    }
    moduleInstallations[moduleId] = {
      state: 'installed',
      installedAt: at,
      installedBy: actor,
      resources: clone(result.resources || {}),
    }
  }
  return {
    run: update(run, { state: errors.length ? 'needs_attention' : 'ready_to_activate', moduleInstallations }, {
      type: 'module_installation_completed', actor, detail: errors.length ? `${errors.length} module installation item(s) need attention.` : 'Selected modules installed and ready to activate.', at,
    }),
    errors,
  }
}

export const activateSetupRun = (run, { actor = 'Institution administrator', at = new Date().toISOString() } = {}) => {
  if (run.state !== 'ready_to_activate') return { run: null, errors: ['setup run must be ready_to_activate before activation'] }
  const notInstalled = (run.selectedModules || []).filter((moduleId) => run.moduleInstallations?.[moduleId]?.state !== 'installed')
  if (notInstalled.length) return { run: null, errors: [`selected modules are not installed: ${notInstalled.join(', ')}`] }
  return {
    run: update(run, { state: 'active', activatedBy: actor, activatedAt: at }, {
      type: 'setup_activated', actor, detail: 'Selected modules activated after readiness approval.', at,
    }),
    errors: [],
  }
}

export const SETUP_RUN_STORAGE_KEY = 'highered-setup-runs-v1'

/** Browser prototype storage. Replace with a server-side repository in production. */
export const createBrowserSetupRunStore = (storage = globalThis.localStorage, key = SETUP_RUN_STORAGE_KEY) => ({
  loadAll() {
    try {
      const parsed = JSON.parse(storage?.getItem(key) || '[]')
      return Array.isArray(parsed) ? parsed.filter((run) => !validateSetupRun(run).length) : []
    } catch { return [] }
  },
  save(run) {
    const errors = validateSetupRun(run)
    if (errors.length) return { run: null, errors }
    const existing = this.loadAll().filter((item) => item.id !== run.id)
    storage?.setItem(key, JSON.stringify([...existing, clone(run)]))
    return { run, errors: [] }
  },
})
