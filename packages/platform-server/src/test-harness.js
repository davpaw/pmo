import {installFixtureAccess} from './access-policy.test-support.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createPolicy } from '../../../src/contracts/policy.js'
import { createPlatformApi } from './api.js'
import { createTokenAuthenticator, issueToken } from './auth.js'
import { createPlatformStorage } from './file-storage.js'

/** Shared setup for the platform tests: temp store, controllable clock, one token per actor. */
export const START = '2026-10-18T12:00:00.000Z'

const policy = (overrides) => createPolicy({ effectiveFrom: '2026-01-01', ...overrides })

export const TEST_POLICIES = Object.freeze([
  policy({ id: 't.ai-may-prepare', title: 'AI may prepare', kind: 'autonomy', effect: 'allow', appliesTo: { effects: ['propose', 'write'] }, explanation: 'AI may prepare; a person approves.' }),
  policy({
    id: 't.advisor', title: 'Advisor approves plan changes', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor',
    appliesTo: { workUnitIds: ['highered.academics.academic-plan'] }, explanation: 'Plan changes need an advisor.',
  }),
  policy({
    id: 't.disclosure-consent', title: 'Disclosure needs consent', kind: 'consent', effect: 'require_consent', consentScope: 'records-release',
    appliesTo: { workUnitIds: ['highered.records.disclosure'] }, explanation: 'Releasing records needs the student’s consent.',
  }),
])

export const ACTORS = [
  { id: 'student-1', roles: ['student'] },
  { id: 'student-2', roles: ['student'] },
  { id: 'proxy-1', roles: ['proxy'] },
  { id: 'proxy-2', roles: ['proxy'] },
  { id: 'advisor-1', roles: ['advisor'] },
  { id: 'registrar-1', roles: ['registrar'] },
  { id: 'admin-1', roles: ['institution-admin'] },
  { id: 'auditor-1', roles: ['auditor'] },
  { id: 'service-1', roles: ['service'] },
  { id: 'author-1', roles: ['policy-author'] },
  { id: 'reviewer-1', roles: ['policy-reviewer'] },
  { id: 'reviewer-2', roles: ['policy-reviewer'] },
  { id: 'health-1', roles: ['health-staff'] },
  { id: 'reader-1', roles: ['admissions-reader'] },
  { id: 'director-1', roles: ['admissions-director'] },
  { id: 'recruiter-1', roles: ['recruiter'] },
  { id: 'yield-1', roles: ['enrollment-manager'] },
  { id: 'curriculum-1', roles: ['curriculum-lead'] },
  { id: 'dean-1', roles: ['dean'] },
  { id: 'talent-1', roles: ['talent-lead'] },
  { id: 'catalog-1', roles: ['catalog-manager'] },
  { id: 'scheduler-1', roles: ['scheduler'] },
  { id: 'educator-1', roles: ['educator'] },
  { id: 'educator-2', roles: ['educator'] },
  { id: 'aid-1', roles: ['financial_aid_reviewer'] },
  { id: 'accounts-1', roles: ['student-accounts'] },
  { id: 'aid-director-1', roles: ['aid-director'] },
  { id: 'coach-1', roles: ['support-coach'] },
  { id: 'id-office-1', roles: ['id-office'] },
  { id: 'dept-admin-1', roles: ['department-admin'] },
  { id: 'housing-1', roles: ['housing-coordinator'] },
  { id: 'dining-1', roles: ['dining-manager'] },
  { id: 'parking-1', roles: ['parking-manager'] },
  { id: 'safety-1', roles: ['safety-responder'] },
  { id: 'moderator-1', roles: ['events-moderator'] },
  { id: 'affairs-1', roles: ['student-affairs'] },
  { id: 'research-1', roles: ['institutional-research'] },
  { id: 'steward-1', roles: ['data-steward'] },
  { id: 'exec-1', roles: ['executive'] },
]

/** The caseload roles work with these students unless a test says otherwise. */
export const DEFAULT_ASSIGNMENTS = Object.freeze(['advisor-1', 'coach-1', 'health-1'].map((staffId) => Object.freeze({ staffId, studentIds: ['student-1', 'student-2', 'S1000001'] })))

export const createHarness = ({
  accessPolicy = true, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-platform-')), seedPolicies = TEST_POLICIES, apiOptions = {}, fsImpl = fs,
  /** Who the caseload roles are assigned to: { staffId, studentIds }. Pass [] to start with none. */
  assignments = DEFAULT_ASSIGNMENTS,
} = {}) => {
  if (assignments.length) {
    fs.mkdirSync(path.join(dir, 'records'), { recursive: true })
    const seeded = assignments.flatMap(({ staffId, studentIds }) => studentIds.map((studentId) => ({
      staffId, kind: 'advisee', studentId, programCode: null, endsAt: null, assignedBy: 'registrar-seed', assignedAt: START, endedAt: null, endedBy: null,
    }))).map((item, index) => ({ id: `asg-${String(index + 1).padStart(6, '0')}`, ...item }))
    fs.writeFileSync(path.join(dir, 'records', 'assignments-v1.json'), JSON.stringify(seeded))
  }
  const clock = { time: Date.parse(START) }
  const now = () => new Date(clock.time).toISOString()
  const issued = ACTORS.map((actor) => ({ actor, ...issueToken({ ...actor, expiresAt: null, issuedAt: now() }) }))
  const tokens = Object.fromEntries(issued.map((item) => [item.actor.id, item.token]))
  const build = () => {const api=createPlatformApi({
    storage: createPlatformStorage({ root: dir, fsImpl }),
    authenticator: createTokenAuthenticator({ entries: issued.map((item) => item.entry), now }),
    seedPolicies,
    now,
    ...apiOptions,
  });if(accessPolicy)installFixtureAccess(api);return api}
  const harness = {
    dir,
    clock,
    tokens,
    api: build(),
    advance: (ms) => { clock.time += ms },
    /** A fresh developer sign-in after advancing the clock in tests of unrelated long-lived records. */
    renewTokens() {
      for (let index = 0; index < issued.length; index++) {
        const actor = issued[index].actor
        issued[index] = { actor, ...issueToken({ ...actor, expiresAt: null, issuedAt: now() }) }
        tokens[actor.id] = issued[index].token
      }
      harness.api = build()
    },
    /** Simulate a process restart on the same data directory. */
    restart() { harness.api = build(); return harness.api },
    call(actorId, method, requestPath, { body, query, headers = {}, ip = 'test' } = {}) {
      const auth = actorId ? { authorization: `Bearer ${tokens[actorId] || actorId}` } : {}
      return harness.api.handle({ method, path: requestPath, query, headers: { ...auth, ...headers }, body: body ?? null, ip })
    },
  }
  return harness
}
