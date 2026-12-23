/**
 * The demonstration institution access policy for the buyer demo (step 7.10.61).
 *
 * Access is deny-by-default until an institution access policy is published, so a demo stack with none shows "no access" on
 * every screen. This publishes one, through the same draft, second-reviewer and publish path a college uses, so the ledger
 * records who did each. It is demonstration data and says so in its title and in every change note.
 *
 * It runs only when every one of these is true, and publishes nothing otherwise: demonstration data is on (which the server
 * itself refuses in production and beside a database), the simulated identity provider is on, no database and no real
 * identity provider setting is present, the host is a loopback address, and the demo launcher asked for it. A real or
 * non-local start therefore never gets it. The three people below exist only for the ledger; they hold no session and no
 * secret, and nothing here reads or writes a credential.
 */
import fs from 'node:fs'
import { DEMO_SERVICE_GRANTS } from '../../../src/contracts/access-policy.js'

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])
const REAL_PROVIDER_SETTINGS = ['PLATFORM_OIDC_ISSUER', 'PLATFORM_OIDC_AUDIENCE', 'PLATFORM_OIDC_JWKS_URI', 'PLATFORM_OIDC_ROLE_MAP_FILE', 'PLATFORM_OIDC_ROLE_MAP_JSON']
const set = (value) => typeof value === 'string' && value.trim() !== ''

export const DEMO_ACCESS_POLICY_TITLE = 'Demonstration access policy (synthetic demo data, not an institutional grant)'
export const DEMO_ACCESS_POLICY_SETTING = 'PLATFORM_DEMO_PUBLISH_ACCESS_POLICY'
export const DEMO_ACCESS_ACTORS = Object.freeze({
  author: Object.freeze({ id: 'demo-access-author', kind: 'person', roles: Object.freeze(['institution-admin']) }),
  reviewer: Object.freeze({ id: 'demo-access-reviewer', kind: 'person', roles: Object.freeze(['policy-reviewer']) }),
  publisher: Object.freeze({ id: 'demo-access-publisher', kind: 'person', roles: Object.freeze(['institution-admin']) }),
})

/** Why a demonstration policy must not be published here. An empty list means it may be. */
export const demoAccessPolicyProblems = ({ env = process.env, demonstration } = {}) => {
  const problems = []
  if (!demonstration?.on) problems.push('Demonstration data is not on.')
  if (String(env[DEMO_ACCESS_POLICY_SETTING] ?? '').trim().toLowerCase() !== 'true') problems.push(`${DEMO_ACCESS_POLICY_SETTING} is not true.`)
  if (String(env.PLATFORM_OIDC_STUB ?? '').trim().toLowerCase() !== 'true') problems.push('The simulated identity provider is not on.')
  if (env.NODE_ENV === 'production') problems.push('NODE_ENV is production.')
  if (set(env.HIGHERED_DATABASE_URL)) problems.push('A database is configured.')
  if (set(env.PLATFORM_HOST) && !LOOPBACK_HOSTS.has(env.PLATFORM_HOST.trim())) problems.push('The host is not a loopback address.')
  const provider = REAL_PROVIDER_SETTINGS.filter((name) => set(env[name]))
  if (provider.length) problems.push('A real identity provider is configured.')
  return problems
}

/** The reviewed synthetic matrix, relabelled as demonstration data. */
export const demonstrationAccessPolicy = () => {
  const policy = JSON.parse(fs.readFileSync(new URL('./access-policy.test-fixture.json', import.meta.url), 'utf8'))
  return { ...policy, title: DEMO_ACCESS_POLICY_TITLE, rules: [...policy.rules, ...DEMO_SERVICE_GRANTS] }
}

/**
 * Draft, independently review and publish the demonstration policy. Idempotent: a stack that already has a published policy
 * (a restart on the same demo data) is left alone. Returns what it did so the caller can say so.
 */
export const seedDemonstrationAccessPolicy = ({ api, env = process.env, demonstration, log = () => {} } = {}) => {
  const problems = demoAccessPolicyProblems({ env, demonstration })
  if (problems.length) return { published: false, reason: problems.join(' ') }
  const { author, reviewer, publisher } = DEMO_ACCESS_ACTORS
  const existing = api.institutionAccess.list(author)
  if (existing.published.length) return { published: false, reason: 'A policy is already published; it was left as it is.' }
  const draft = api.institutionAccess.draft(author, { policy: demonstrationAccessPolicy(), changeNote: 'Demonstration data: synthetic access policy seeded by the local buyer demo, not an institutional grant.' })
  api.institutionAccess.review(reviewer, draft.id, { expectedRevision: draft.revision, rationale: 'Demonstration data: independent second review of the synthetic demo access matrix; not an institutional grant.' })
  api.institutionAccess.publish(publisher, draft.id, { expectedRevision: draft.revision })
  log('Demonstration access policy published (synthetic demo data; drafted, second-reviewed and published through the normal path).')
  return { published: true, draftId: draft.id }
}
