/**
 * The platform's database: where the connection string is kept and whether the schema has been applied. Setup records a
 * vault reference, never the connection string; a deployment reads the value from its secret store into
 * HIGHERED_DATABASE_URL. With the key unset the platform uses its file store, which is the choice for local demos.
 *
 * The server never migrates on its own and refuses to start on a database that has not been migrated, so setup asks
 * for confirmation that `npm run platform:migrate` has been run before the connection is ready.
 */
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

export const DATABASE_ENV_PROMPTS = Object.freeze({
  HIGHERED_DATABASE_URL: 'database_credential_reference',
})
export const DATABASE_MIGRATED_PROMPT = 'database_migrated'
export const DATABASE_MIGRATE_COMMAND = 'npm run platform:migrate'

export const DEMONSTRATION_DATA = Object.freeze({
  env: 'PLATFORM_DEMONSTRATION_DATA',
  startCommand: 'npm run platform:serve:demo',
  swapAtDelivery: 'Unset PLATFORM_DEMONSTRATION_DATA in the environment and .env.local, then use npm run platform:serve at delivery. Publish the college data before using the platform.',
})

const demonstrationFindings = (run) => {
  if (run.detections?.demonstrationData !== 'on') return []
  const findings = []
  if (run.detections.databaseEnvKeyPresent || run.moduleConfig?.database?.connectionReference || run.answers?.database_credential_reference) findings.push('PLATFORM_DEMONSTRATION_DATA must be unset when a database is configured.')
  if (run.detections.demonstrationProduction) findings.push('PLATFORM_DEMONSTRATION_DATA must be unset in production.')
  return findings
}

const CREDENTIALS = [{ id: DATABASE_ENV_PROMPTS.HIGHERED_DATABASE_URL, envKey: 'HIGHERED_DATABASE_URL', label: 'database connection string' }]

/** How the credential is replaced; stated with the installation so whoever runs it later knows. */
export const DATABASE_ROTATION = Object.freeze({
  HIGHERED_DATABASE_URL: 'Create a new database user with its own password, record the new connection reference here, redeploy, then drop the old user. The server holds one connection, so it takes the new credentials on restart; if the connection fails in between, changes are paused and none is lost.',
})

export const databaseSetupAdapter = {
  id: 'database',
  title: 'Platform database (Postgres)',
  /** Reports whether the key is set, by name only; no value is read into the run. */
  detect({ env = {} } = {}) {
    const set = Boolean(String(env.HIGHERED_DATABASE_URL ?? '').trim())
    const demo = String(env.PLATFORM_DEMONSTRATION_DATA ?? '').trim().toLowerCase() === 'true'
    const production = env.NODE_ENV === 'production'
    return {
      detections: { databaseEnvKeyPresent: set, demonstrationData: demo ? 'on' : 'off', demonstrationProduction: production },
      suggestions: [
        ...(set ? [] : ['HIGHERED_DATABASE_URL is not set here, so the platform keeps its data in files. That is fine for a demo; a college needs Postgres.']),
        ...(demo ? [DEMONSTRATION_DATA.swapAtDelivery] : []),
        ...demonstrationFindings({ detections: { databaseEnvKeyPresent: set, demonstrationData: demo ? 'on' : 'off', demonstrationProduction: production } }),
      ],
    }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    return [
      ...(answers[DATABASE_ENV_PROMPTS.HIGHERED_DATABASE_URL] ? [] : [{
        id: DATABASE_ENV_PROMPTS.HIGHERED_DATABASE_URL,
        label: 'What vault reference holds the database connection string?',
        kind: 'text',
        required: true,
        placeholder: 'vault://institution/platform/database-url',
      }]),
      ...(answers[DATABASE_MIGRATED_PROMPT] ? [] : [{
        id: DATABASE_MIGRATED_PROMPT,
        label: `Has ${DATABASE_MIGRATE_COMMAND} been run against this database?`,
        kind: 'choice',
        required: true,
        options: [{ value: 'yes', label: 'Yes, the migrations are applied' }, { value: 'no', label: 'Not yet' }],
      }]),
      ...revocationPrompts(run, CREDENTIALS),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return {
      connectionReference: answers[DATABASE_ENV_PROMPTS.HIGHERED_DATABASE_URL] || '',
      migrated: answers[DATABASE_MIGRATED_PROMPT] === 'yes',
    }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.database || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        store: 'postgres',
        localOnlyEnvKeys: [DEMONSTRATION_DATA.env],
        demonstrationData: run.detections?.demonstrationData === 'on' ? 'on' : 'off',
        demonstration: { ...DEMONSTRATION_DATA },
        whenUnset: 'The platform uses its file store.',
        lifecycleRecords: { stores: ['owner-admissions-lifecycle-v1', 'owner-enrollment-lifecycle-v1', 'owner-aid-lifecycle-v1', 'owner-registration-lifecycle-v1', 'notifications-v1'], sources: ['Published terms', 'Approved application and offer evidence', 'Existing aid awards, aid verifications, student and hold imports'], privacy: 'Private owner records and receipt metadata; never credential values.', changes: 'Office decisions and self-service lifecycle actions require current record revisions and applicable policy approval. Owner versions and audit evidence persist; a deposit preparation is not a payment.' },
        startBehaviour: 'The server refuses to start on a database that has not been migrated, and never migrates by itself.',
        migrationCommand: DATABASE_MIGRATE_COMMAND,
        credentialReferences: { HIGHERED_DATABASE_URL: config.connectionReference },
        rotation: rotationSummary(run, CREDENTIALS),
        rotationGuide: { ...DATABASE_ROTATION },
        envKeys: Object.keys(DATABASE_ENV_PROMPTS),
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.database || this.buildConfig(run)
    const findings = []
    if (checkCredentialReference(config.connectionReference)) findings.push('Database connection string must be a vault reference')
    if (!config.migrated) findings.push(`Run ${DATABASE_MIGRATE_COMMAND} against the database before the platform is started on it`)
    return [...findings, ...demonstrationFindings(run), ...revocationFindings(run, CREDENTIALS)]
  },
}
