import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

// Step 8.81.10: a college can supply grades and assignments from its learning management system (Blackboard first) in
// two ways, and either or both can be configured: a file export the college uploads, or the LMS REST API with an
// application key. Either way the instructor reviews and confirms each row; nothing is written without that, and
// setup holds only vault references to the key and secret, never their values.
export const LMS_GRADES_ENV = Object.freeze(['HIGHERED_LMS_URL', 'HIGHERED_LMS_APP_KEY', 'HIGHERED_LMS_APP_SECRET'])
export const LMS_GRADES_ROTATION = 'Create a replacement application key and secret in the learning management system (Blackboard: the developer portal application), record their new vault references here, restart the platform so it reads the new values, run one instructor-reviewed import to confirm it works, then revoke the old key and secret at the LMS and answer the revoked prompts. Until the old key is confirmed revoked this connection is not ready.'

const CREDENTIALS = [
  { id: 'lms_api_app_key_reference', envKey: 'HIGHERED_LMS_APP_KEY', label: 'learning management system application key' },
  { id: 'lms_api_app_secret_reference', envKey: 'HIGHERED_LMS_APP_SECRET', label: 'learning management system application secret' },
]
const credentials = (run) => (run.answers?.lms_api_enabled === 'yes' ? CREDENTIALS : [])
const YES_NO = [{ value: 'no', label: 'Not this way' }, { value: 'yes', label: 'Use this' }]
/** An HTTPS address with no credentials, query or fragment: the LMS host, never a secret. */
export const isLmsEndpoint = (value) => {
  try {
    const url = new URL(String(value))
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && url.hostname.includes('.')
  } catch { return false }
}

export const lmsGradesSetupAdapter = {
  id: 'lms-grades', title: 'Grades and assignments from the learning management system',
  detect({ env = {} } = {}) {
    return { detections: { lmsKeysPresent: LMS_GRADES_ENV.filter((key) => Boolean(env[key])) }, suggestions: [] }
  },
  getPrompts(run) {
    const a = run.answers || {}
    const prompts = []
    if (!a.lms_file_enabled) prompts.push({ id: 'lms_file_enabled', label: 'Will instructors upload a file exported from the learning management system (class_assignments and class_grades)?', kind: 'choice', required: true, options: YES_NO })
    if (a.lms_file_enabled === 'yes' && !a.lms_file_authorized) prompts.push({ id: 'lms_file_authorized', label: 'Has the college authorized grade files from its learning management system, with the instructor reviewing and confirming every row?', kind: 'choice', required: true, options: [{ value: 'no', label: 'Not yet' }, { value: 'yes', label: 'Yes, authorized' }] })
    if (!a.lms_api_enabled) prompts.push({ id: 'lms_api_enabled', label: 'Will the platform read grades from the learning management system REST API (Blackboard) with an application key?', kind: 'choice', required: true, options: YES_NO })
    if (a.lms_api_enabled === 'yes') {
      if (!a.lms_api_url) prompts.push({ id: 'lms_api_url', label: 'What is the HTTPS address of the learning management system?', placeholder: 'https://blackboard.college.edu', kind: 'text', required: true })
      if (!a.lms_api_app_key_reference) prompts.push({ id: 'lms_api_app_key_reference', label: 'Which vault reference holds the application key?', placeholder: 'vault://college/lms/app-key', kind: 'text', required: true })
      if (!a.lms_api_app_secret_reference) prompts.push({ id: 'lms_api_app_secret_reference', label: 'Which vault reference holds the application secret?', placeholder: 'vault://college/lms/app-secret', kind: 'text', required: true })
      if (!a.lms_api_authorized) prompts.push({ id: 'lms_api_authorized', label: 'Has the college authorized this connection and its data scope (grades and assignments for its own classes only)?', kind: 'choice', required: true, options: [{ value: 'no', label: 'Not yet' }, { value: 'yes', label: 'Yes, authorized' }] })
    }
    return [...prompts, ...revocationPrompts(run, credentials(run))]
  },
  buildConfig(run) {
    const a = run.answers || {}
    return {
      file: { enabled: a.lms_file_enabled === 'yes', authorized: a.lms_file_authorized === 'yes' },
      api: { enabled: a.lms_api_enabled === 'yes', endpoint: a.lms_api_url || '', appKeyReference: a.lms_api_app_key_reference || '', appSecretReference: a.lms_api_app_secret_reference || '', authorized: a.lms_api_authorized === 'yes' },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
    const findings = []
    if (config.file?.enabled && config.file.authorized !== true) findings.push('Grade file import: the college authorization must be confirmed')
    if (config.api?.enabled) {
      if (!isLmsEndpoint(config.api.endpoint)) findings.push('Learning management system: an HTTPS address without credentials, query or fragment is required')
      if (checkCredentialReference(config.api.appKeyReference)) findings.push('Learning management system: a vault reference for the application key is required')
      if (checkCredentialReference(config.api.appSecretReference)) findings.push('Learning management system: a vault reference for the application secret is required')
      if (config.api.authorized !== true) findings.push('Learning management system: the college authorization must be confirmed')
    }
    return [...findings, ...revocationFindings(run, credentials(run))]
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
    return { resources: {
      connectionState: 'configured_not_activated',
      file: config.file?.enabled ? { entities: ['class_assignments', 'class_grades'], note: 'The instructor uploads the file, reviews each row against the roster and confirms it before it becomes a record.' } : null,
      api: config.api?.enabled ? { endpoint: config.api.endpoint, direction: 'read' } : null,
      credentialReferences: config.api?.enabled ? { HIGHERED_LMS_APP_KEY: config.api.appKeyReference, HIGHERED_LMS_APP_SECRET: config.api.appSecretReference } : {},
      // Step 8.81.12: each secret by its reference and the name the platform launcher reads it under (never a value), and how it is rotated.
      secrets: config.api?.enabled ? CREDENTIALS.map(({ envKey, label }) => ({ name: envKey, label, reference: envKey === 'HIGHERED_LMS_APP_KEY' ? config.api.appKeyReference : config.api.appSecretReference, rotation: LMS_GRADES_ROTATION })) : [],
      launcher: { reads: [...LMS_GRADES_ENV], when: 'at start; restart the platform after any change', absent: 'The Educator is told no learning management system is connected, and nothing fails. Some but not all set is reported by name in the launcher log and to the Educator.', logsValues: false },
      rotation: rotationSummary(run, credentials(run)), rotationGuide: LMS_GRADES_ROTATION,
      failureMode: 'With neither path configured the platform reads nothing from the learning management system. A failed or stale read stages no rows. An import never overwrites a class that is waiting for the registrar or final, and every row needs the instructor\'s confirmation.',
    } }
  },
}
