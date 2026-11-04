import { CAMPUS_CONNECTIONS, connectionEnvKeys, isConnectionEndpoint } from '../../../src/contracts/campus-connections.js'
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'
const prefix = (id) => `campus_${id}`
const credentials = (run) => Object.keys(CAMPUS_CONNECTIONS).filter((id) => run.answers?.[`${prefix(id)}_enabled`] === 'yes').map((id) => ({ id: `${prefix(id)}_token_reference`, envKey: connectionEnvKeys(id)[1], label: `${CAMPUS_CONNECTIONS[id].title} token` }))
export const CAMPUS_CONNECTION_ROTATION = 'Create a replacement token at the college provider or GW MCP, record its new vault reference, restart the platform with the new value, verify a consented test succeeds, then revoke the old token. A failed or unconfigured connection sends nothing and never falls back to demonstration data.'
export const campusConnectionsSetupAdapter = {
  id: 'campus-connections', title: 'Campus feeds and approved delivery',
  detect({ env = {} } = {}) {
    return { detections: { campusConnectionKeysPresent: Object.keys(CAMPUS_CONNECTIONS).flatMap(connectionEnvKeys).filter((key) => Boolean(env[key])) }, suggestions: [] }
  },
  getPrompts(run) {
    const a = run.answers || {}
    const prompts = []
    for (const [id, spec] of Object.entries(CAMPUS_CONNECTIONS)) {
      const p = prefix(id)
      if (!a[`${p}_enabled`]) prompts.push({ id: `${p}_enabled`, label: `Connect ${spec.title}?`, kind: 'choice', required: true, options: [{ value: 'no', label: 'Leave disconnected' }, { value: 'yes', label: 'Connect' }] })
      if (a[`${p}_enabled`] !== 'yes') continue
      for (const [suffix, label, placeholder] of [['url', `What is the HTTPS endpoint for ${spec.title}?`, spec.direction === 'write' ? 'https://gateway.college.edu/v1/registry/workflows/campus.message/invoke' : 'https://college.example.edu/feed'], ['token_reference', 'What vault reference holds its token?', `vault://college/${id}/token`]]) {
        if (!a[`${p}_${suffix}`]) prompts.push({ id: `${p}_${suffix}`, label, placeholder, kind: 'text', required: true })
      }
      if (!a[`${p}_consent`]) prompts.push({ id: `${p}_consent`, label: 'Has the college authorized this connection, its data scope, and recipient consent checks for any delivery?', kind: 'choice', required: true, options: [{ value: 'no', label: 'Not yet' }, { value: 'yes', label: 'Yes, authorized' }] })
    }
    return [...prompts, ...revocationPrompts(run, credentials(run))]
  },
  buildConfig(run) {
    return Object.fromEntries(Object.keys(CAMPUS_CONNECTIONS).map((id) => {
      const p = prefix(id); const a = run.answers || {}
      return [id, { enabled: a[`${p}_enabled`] === 'yes', endpoint: a[`${p}_url`] || '', tokenReference: a[`${p}_token_reference`] || '', consent: a[`${p}_consent`] === 'yes' }]
    }))
  },
  validate(run) {
    const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
    const findings = []
    for (const [id, spec] of Object.entries(CAMPUS_CONNECTIONS)) {
      const c = config[id]
      if (!c?.enabled) continue
      if (!isConnectionEndpoint(id, c.endpoint)) findings.push(`${spec.title}: HTTPS endpoint without credentials, query or fragment is required; writes use /v1/registry/workflows/<id>/invoke`)
      if (checkCredentialReference(c.tokenReference)) findings.push(`${spec.title}: a vault reference is required`)
      if (c.consent !== true) findings.push(`${spec.title}: college authorization and consent checks must be confirmed`)
    }
    return [...findings, ...revocationFindings(run, credentials(run))]
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
    return { resources: {
      connectionState: 'configured_not_activated',
      connections: Object.fromEntries(Object.entries(config).filter(([, c]) => c.enabled).map(([id, c]) => [id, { endpoint: c.endpoint, schema: CAMPUS_CONNECTIONS[id].schema, direction: CAMPUS_CONNECTIONS[id].direction, consent: true, envKeys: connectionEnvKeys(id) }])),
      credentialReferences: Object.fromEntries(Object.entries(config).filter(([, c]) => c.enabled).map(([id, c]) => [connectionEnvKeys(id)[1], c.tokenReference])),
      rotation: rotationSummary(run, credentials(run)), rotationGuide: CAMPUS_CONNECTION_ROTATION,
      deliveryContract: 'Use GW MCP /v1/registry/workflows/<id>/invoke with an approved POST workflow, an installed DMZ endpoint binding, and ROLE_SERVICE authorization for the HigherEd service credential. The gateway receives requestId, parameters and body; the downstream adapter reads input.idempotencyKey and must deduplicate it and return { accepted: true, idempotencyKey: <the same key> } in the gateway data envelope. This confirms gateway acceptance, not channel delivery. MarketCircle uses campaign_draft_initialize; it prepares a draft and does not send outreach. The gateway resolves audiences and enforces recipient consent.',
      failureMode: 'Disconnected, stale, malformed, unapproved or unconsented requests contact nobody; a failed feed answers not loaded. Retrying delivery uses the same idempotency key.',
    } }
  },
}
