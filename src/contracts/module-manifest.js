/**
 * Module manifest contract.
 *
 * Every package under /packages exports a manifest describing what it owns,
 * when it is active in the student lifecycle, and the policies it holds itself
 * to. The manifests had drifted into three different shapes — some named their
 * export `*Module` and some `*Model`, some used `policies` and some
 * `principles`, and two carried no lifecycle binding at all. This contract is
 * the single description of that shape so the drift is detectable.
 */

import { STUDENT_LIFECYCLE_STATES } from './student-lifecycle.js'

export const MODULE_SCOPES = Object.freeze(['student', 'institution', 'shared'])

export const LIFECYCLE_STAGE_IDS = Object.freeze(STUDENT_LIFECYCLE_STATES.map((state) => state.id))

export const MODULE_MANIFEST_CONTRACT = Object.freeze({
  version: '1.0.0',
  required: Object.freeze(['name', 'scope', 'title', 'summary']),
  optional: Object.freeze([
    'lifecycleModel',
    'lifecycleContract',
    'activeWhen',
    'focusAreas',
    'workflow',
    'policies',
    'integration',
    'navigation',
    'approach',
    'ingestionLimits',
    'themeTokens',
    'accessibilityDefaults',
    'personalization',
    'supportedFormats',
    'directoryProfiles',
    'processingModes',
    'lifecycle',
    'supportedIntegrations',
    'needsAssessmentModel',
    'externalProviders',
    'aidTracks',
    'ruleGroups',
    'composedModules',
    'screening',
  ]),
  workflowRequired: Object.freeze(['label', 'stages', 'owner']),
})

/**
 * Validate one manifest against the contract.
 *
 * @param {Record<string, unknown>} manifest
 * @param {{ expectedName?: string }} [options]
 * @returns {string[]} problems, empty when the manifest is valid
 */
export const validateModuleManifest = (manifest, { expectedName } = {}) => {
  const problems = []
  if (!manifest || typeof manifest !== 'object') {
    return ['manifest is not an object']
  }

  for (const key of MODULE_MANIFEST_CONTRACT.required) {
    if (!manifest[key]) {
      problems.push(`missing required field "${key}"`)
    }
  }

  if (expectedName && manifest.name !== expectedName) {
    problems.push(`name is "${manifest.name}" but the package is "${expectedName}"`)
  }

  if (manifest.scope && !MODULE_SCOPES.includes(manifest.scope)) {
    problems.push(`scope "${manifest.scope}" is not one of ${MODULE_SCOPES.join(', ')}`)
  }

  if (manifest.summary && String(manifest.summary).length < 20) {
    problems.push('summary is too short to describe the module')
  }

  // `principles` was an alias for `policies` in one package; keep one name.
  if ('principles' in manifest) {
    problems.push('uses "principles"; the contract field is "policies"')
  }

  if (manifest.activeWhen) {
    if (!Array.isArray(manifest.activeWhen)) {
      problems.push('activeWhen must be an array of lifecycle stage ids')
    } else {
      for (const stage of manifest.activeWhen) {
        if (!LIFECYCLE_STAGE_IDS.includes(stage)) {
          problems.push(`activeWhen contains "${stage}", which is not a lifecycle stage`)
        }
      }
    }
  }

  if (manifest.policies && (!Array.isArray(manifest.policies) || manifest.policies.some((p) => typeof p !== 'string'))) {
    problems.push('policies must be an array of strings')
  }

  if (manifest.workflow) {
    for (const key of MODULE_MANIFEST_CONTRACT.workflowRequired) {
      if (!manifest.workflow[key]) {
        problems.push(`workflow is missing "${key}"`)
      }
    }
    if (manifest.workflow.stages && !Array.isArray(manifest.workflow.stages)) {
      problems.push('workflow.stages must be an array')
    }
  }

  const known = new Set([...MODULE_MANIFEST_CONTRACT.required, ...MODULE_MANIFEST_CONTRACT.optional])
  for (const key of Object.keys(manifest)) {
    if (!known.has(key)) {
      problems.push(`unknown field "${key}" — add it to the contract or remove it`)
    }
  }

  return problems
}
