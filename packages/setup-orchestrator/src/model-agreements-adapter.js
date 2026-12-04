/**
 * The agreements that let a model provider receive a person's free text (step 3.5.8). The model gateway sends what a
 * student or employee typed or said only to a connection whose agreement is recorded and not past its review date;
 * a connection without one still serves system text, and requests are read by the built-in rules. Setup records,
 * for each direct connection (primary and backup), whether such an agreement exists (a school-official arrangement
 * under FERPA, and a business associate agreement where HIPAA applies), the record that names it, and the date by
 * which it must be reviewed again. A reference names a contract record; it is never a credential, and setup refuses
 * one that looks like a key. AIRouter's agreement is recorded with the AIRouter connection (ai-router-adapter.js).
 */
import { looksLikeKnownSecret } from './credential-references.js'

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** A review date that is a real calendar day, YYYY-MM-DD. */
export const isReviewDate = (value) => typeof value === 'string' && DATE.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value)

/**
 * The prompts for one connection's agreement: whether one is signed, then its reference and review date.
 * `ids` is { agreed, reference, review }; `name` is the connection as a person would say it.
 */
export const agreementPrompts = (run, ids, name) => {
  const answers = run.answers || {}
  const agreed = answers[ids.agreed]
  return [
    ...(agreed ? [] : [{
      id: ids.agreed,
      label: `Has the institution signed an agreement with the ${name} provider that lets it receive student and employee free text?`,
      kind: 'choice',
      required: true,
      options: [
        { value: 'yes', label: 'Yes: a school-official arrangement, and a business associate agreement where HIPAA applies' },
        { value: 'no', label: 'No: send it no free text; the built-in rules read requests instead' },
      ],
    }]),
    ...(agreed === 'yes' && !answers[ids.reference] ? [{
      id: ids.reference,
      label: `What record names the ${name} agreement?`,
      kind: 'text',
      required: true,
      placeholder: 'agreement://institution/vendor/model-2026',
    }] : []),
    ...(agreed === 'yes' && !answers[ids.review] ? [{
      id: ids.review,
      label: `By what date (YYYY-MM-DD) must the ${name} agreement be reviewed again?`,
      kind: 'text',
      required: true,
      placeholder: '2027-06-30',
    }] : []),
  ]
}

export const agreementConfig = (run, ids) => {
  const answers = run.answers || {}
  return { agreed: answers[ids.agreed] || '', reference: String(answers[ids.reference] || '').trim(), reviewBy: String(answers[ids.review] || '').trim() }
}

/** Problems with one connection's recorded agreement, naming the connection and never repeating a value. */
export const agreementFindings = (config, name) => {
  if (config.agreed === 'no') return []
  if (config.agreed !== 'yes') return [`Say whether the ${name} provider has a signed agreement`]
  const findings = []
  if (!config.reference) findings.push(`${name} agreement reference is required`)
  else if (looksLikeKnownSecret(config.reference)) findings.push(`${name} agreement reference looks like a credential; enter the record that names the agreement`)
  if (!isReviewDate(config.reviewBy)) findings.push(`${name} agreement review date must be a YYYY-MM-DD date`)
  return findings
}

/** What the installation records: the agreement, or null and what that means for free text. */
export const agreementResource = (config) => (config.agreed === 'yes'
  ? { reference: config.reference, reviewBy: config.reviewBy, freeText: 'Sent while the review date has not passed. After it, free text stops until the agreement is reviewed and a new date recorded.' }
  : { reference: null, reviewBy: null, freeText: 'Never sent. Requests are read by the built-in rules; system text still uses this connection.' })

export const MODEL_AGREEMENT_ENV_PROMPTS = Object.freeze({
  HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'model_primary_agreement_reference',
  HIGHERED_AI_PRIMARY_AGREEMENT_REVIEW: 'model_primary_agreement_review',
  HIGHERED_AI_BACKUP_AGREEMENT_REFERENCE: 'model_backup_agreement_reference',
  HIGHERED_AI_BACKUP_AGREEMENT_REVIEW: 'model_backup_agreement_review',
})

const CONNECTIONS = Object.freeze([
  { role: 'primary', name: 'primary model', ids: { agreed: 'model_primary_agreement', reference: MODEL_AGREEMENT_ENV_PROMPTS.HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE, review: MODEL_AGREEMENT_ENV_PROMPTS.HIGHERED_AI_PRIMARY_AGREEMENT_REVIEW } },
  { role: 'backup', name: 'backup model', ids: { agreed: 'model_backup_agreement', reference: MODEL_AGREEMENT_ENV_PROMPTS.HIGHERED_AI_BACKUP_AGREEMENT_REFERENCE, review: MODEL_AGREEMENT_ENV_PROMPTS.HIGHERED_AI_BACKUP_AGREEMENT_REVIEW } },
])

/** How an agreement is renewed or replaced; stated with the installation so whoever runs it later knows. */
export const MODEL_AGREEMENT_REVIEW_GUIDE = 'Before the review date, confirm the agreement still covers the provider and the data sent, then record the new review date (or a new reference for a replacement agreement) in setup and in <ROLE>_AGREEMENT_REVIEW on the platform server, and restart it. If an agreement ends, remove its reference; free text stops going to that provider at once.'

export const modelAgreementsSetupAdapter = {
  id: 'model-agreements',
  title: 'Model provider agreements',
  /** Reports which keys are set, by name only. */
  detect({ env = {} } = {}) {
    return { detections: { modelAgreementEnvKeysPresent: Object.keys(MODEL_AGREEMENT_ENV_PROMPTS).filter((key) => String(env[key] ?? '').trim()) }, suggestions: [] }
  },
  getPrompts(run) {
    return CONNECTIONS.flatMap(({ ids, name }) => agreementPrompts(run, ids, name))
  },
  buildConfig(run) {
    return Object.fromEntries(CONNECTIONS.map(({ role, ids }) => [role, agreementConfig(run, ids)]))
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.['model-agreements'] || this.buildConfig(run)
    return {
      resources: {
        agreements: Object.fromEntries(CONNECTIONS.map(({ role }) => [role, agreementResource(config[role])])),
        reviewGuide: MODEL_AGREEMENT_REVIEW_GUIDE,
        envKeys: Object.keys(MODEL_AGREEMENT_ENV_PROMPTS),
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.['model-agreements'] || this.buildConfig(run)
    return CONNECTIONS.flatMap(({ role, name }) => agreementFindings(config[role] || {}, name))
  },
}
