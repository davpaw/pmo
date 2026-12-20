import * as atlasAccess from '../src/atlas-access-adapter.js'
import * as accessPolicy from '../src/access-policy-adapter.js'
import * as institution from '../src/institution-adapter.js'
import * as workflow from '../src/workflow-adapter.js'
import * as adapter0 from '../src/ai-router-adapter.js'
import * as adapter1 from '../src/audit-adapter.js'
import * as adapter2 from '../src/audit-checkpoint-adapter.js'
import * as adapter3 from '../src/campus-connections-adapter.js'
import * as adapter4 from '../src/catalog-adapter.js'
import * as adapter5 from '../src/certificate-adapter.js'
import * as adapter6 from '../src/database-adapter.js'
import * as adapter7 from '../src/edfi-adapter.js'
import * as adapter8 from '../src/feedback-adapter.js'
import * as adapter9 from '../src/lti-adapter.js'
import * as adapter10 from '../src/notifications-adapter.js'
import * as adapter11 from '../src/outbox-adapter.js'
import * as adapter12 from '../src/pmo-agent-adapter.js'
import * as adapter13 from '../src/pmo-upstream-adapter.js'
import * as adapter14 from '../src/policy-data-adapter.js'
import * as adapter15 from '../src/reports-adapter.js'
import * as adapter16 from '../src/retention-adapter.js'
import * as adapter17 from '../src/scheduler-adapter.js'
import * as adapter18 from '../src/sign-in-adapter.js'
import * as adapter19 from '../src/solver-adapter.js'
import * as adapter20 from '../src/step-up-adapter.js'
import * as adapter21 from '../src/query-retrieval-adapter.js'
import * as adapter22 from '../src/record-encryption-adapter.js'
import * as adapter23 from '../src/column-protection-adapter.js'
import * as adapter24 from '../src/policy-catalog-adapter.js'
import * as adapter25 from '../src/model-agreements-adapter.js'
import * as adapter26 from '../src/reminders-adapter.js'
import * as adapter27 from '../src/lms-grades-adapter.js'
import * as adapterSignOut from '../src/signout-adapter.js'
import * as adapter28 from '../src/campus-time-zone-adapter.js'
import * as adapter29 from '../src/registration-calendar-adapter.js'
import * as adapter30 from '../src/passkey-adapter.js'
import * as adapterRequestTypes from '../src/request-types-adapter.js'
import { readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const ADAPTER_MODULES = {
  'atlas-access-adapter.js': atlasAccess,
  'access-policy-adapter.js':accessPolicy,
  'institution-adapter.js': institution,
  'workflow-adapter.js': workflow,
  'ai-router-adapter.js': adapter0,
  'audit-adapter.js': adapter1,
  'audit-checkpoint-adapter.js': adapter2,
  'campus-connections-adapter.js': adapter3,
  'catalog-adapter.js': adapter4,
  'certificate-adapter.js': adapter5,
  'database-adapter.js': adapter6,
  'edfi-adapter.js': adapter7,
  'feedback-adapter.js': adapter8,
  'lti-adapter.js': adapter9,
  'notifications-adapter.js': adapter10,
  'reminders-adapter.js': adapter26,
  'campus-time-zone-adapter.js': adapter28,
  'signout-adapter.js': adapterSignOut,
  'outbox-adapter.js': adapter11,
  'pmo-agent-adapter.js': adapter12,
  'pmo-upstream-adapter.js': adapter13,
  'policy-data-adapter.js': adapter14,
  'reports-adapter.js': adapter15,
  'retention-adapter.js': adapter16,
  'scheduler-adapter.js': adapter17,
  'sign-in-adapter.js': adapter18,
  'solver-adapter.js': adapter19,
  'step-up-adapter.js': adapter20,
  'query-retrieval-adapter.js': adapter21,
  'record-encryption-adapter.js': adapter22,
  'column-protection-adapter.js': adapter23,
  'policy-catalog-adapter.js': adapter24,
  'model-agreements-adapter.js': adapter25,
  'lms-grades-adapter.js': adapter27,
  'registration-calendar-adapter.js': adapter29,
  'request-types-adapter.js': adapterRequestTypes,
  'passkey-adapter.js': adapter30,
}

// Execute local adapters only. No installs, validation, network calls or secret values.
export function inspectSetupAdapter(adapter, exports = {}) {
  const prompts = new Map(), environment = new Set()
  for (const [name, value] of Object.entries(exports)) {
    if (!/(?:ENV|ENV_PROMPTS|MODEL_TIER_KEYS)$/.test(name)) continue
    const strings = Array.isArray(value) ? value : [...Object.keys(value), ...Object.values(value)]
    for (const key of strings) if (typeof key === 'string' && /^[A-Z][A-Z0-9]+(?:_[A-Z0-9]+)+$/.test(key)) environment.add(key)
  }
  const runs = [{}], visited = new Set()
  // Explore each offered choice, including choices discovered behind another choice.
  for (let cursor = 0; cursor < runs.length; cursor++) {
    if (cursor > 2000) throw Error(`${adapter.id}: prompt exploration exceeded its bound`)
    const answers = { ...runs[cursor] }
    for (let pass = 0; pass < 100; pass++) {
      const run = { answers, moduleConfig: {}, secretReferences: {}, detections: {}, selectedModules: [adapter.id], credentialRotations: new Proxy({}, { get: () => ({ rotations: 1 }) }) }
      const next = adapter.getPrompts(run)
      let changed = false
      for (const prompt of next) {
        prompts.set(prompt.id, { id: prompt.id, label: prompt.label })
        for (const option of prompt.options || []) {
          const key = `${prompt.id}:${option.value}`
          if (!visited.has(key)) { visited.add(key); runs.push({ ...answers, [prompt.id]: option.value }) }
        }
        if (!answers[prompt.id]) {
          answers[prompt.id] = prompt.options?.find(option => option.value === 'yes')?.value || prompt.options?.at(-1)?.value || 'inventory-placeholder'
          changed = true
        }
      }
      if (!changed) break
      if (pass === 99) throw Error(`${adapter.id}: prompts did not converge`)
    }
  }
  adapter.detect?.({ env: new Proxy({}, { get: (_, key) => { if (typeof key === 'string') environment.add(key); return '' } }) })
  return { prompts: [...prompts.keys()].sort(), environment: [...environment].sort() }
}

export async function setupInventory() {
  const inventory = {}
  for (const file of readdirSync(new URL('../src/', import.meta.url)).filter(name => name.endsWith('-adapter.js')).sort()) {
    const exports = ADAPTER_MODULES[file]
    if (!exports) throw Error(`${file}: add the adapter to the reviewed inventory mapping`)
    for (const adapter of Object.values(exports).filter(value => value?.getPrompts && value?.id)) {
      inventory[adapter.id] = inspectSetupAdapter(adapter, exports)
    }
  }
  return inventory
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(await setupInventory(), null, 2))
