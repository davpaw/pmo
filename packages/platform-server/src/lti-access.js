import { LTI_LAUNCH_CLAIMS } from '../../../src/contracts/lti.js'
import { LMS_COURSE_SCOPED_ACTIONS, evaluateLmsAccess } from '@highered/policy-engine'

/**
 * What a session that came from an LMS launch may do (step 3.7.5).
 *
 * A launch signs a person in and leaves a marker on the session, `actor.lti`, set only by the server from a verified launch:
 * the registration and deployment the launch came from, the course it named, and the LTI roles it carried. The roles it
 * reaches come from the contract's role table. They never widen anything on their own: a session with this marker holds
 * NO workspace scopes, and a request reaches only the routes that declare an LMS action, each decided by the LMS policies
 * (policy-engine/src/lms-policies.js) from facts worked out here. A route with no declared action is closed to a launched
 * session however its roles read, so an Instructor given the staff role by the table still cannot reach a staff workspace.
 *
 * Course scope is the registration, the deployment and the course id together. The same course id at another LMS, or at
 * another deployment of the same LMS, is a different course.
 */
export const courseKey = ({ issuer, clientId, deploymentId }, contextId) => JSON.stringify([issuer, clientId, deploymentId, contextId])

const INSTRUCTOR = ['Instructor', 'Instructor#TeachingAssistant']
const CONTENT = [...INSTRUCTOR, 'ContentDeveloper']

/** The marker a launch leaves on its session. Plain data, so it survives the session store untouched. */
export const ltiSessionScope = (launch) => Object.freeze({
  registration: Object.freeze({ issuer: launch.registration.issuer, clientId: launch.registration.clientId, deploymentId: launch.registration.deploymentId }),
  contextId: launch.context?.id ?? null,
  contextLabel: launch.context?.label ?? null,
  ltiRoles: Object.freeze([...(launch.ltiRoles || [])]),
})

/** Facts for the decision point, all computed here from the session and the server's own stores, never from the request. */
export const lmsFacts = ({ scope, target = {}, consentScopes = [], claim = null, proposalApproved = false, ownRecord = false }) => {
  const has = (names) => scope.ltiRoles.some((role) => names.includes(role))
  const hasCourse = typeof scope.contextId === 'string' && scope.contextId.length > 0
  const targetRegistration = target.registration ?? scope.registration
  const sameCourse = hasCourse && target.contextId === scope.contextId
    && courseKey(targetRegistration, target.contextId) === courseKey(scope.registration, scope.contextId)
  return {
    consent: { scopes: [...consentScopes] },
    lms: {
      hasCourse, sameCourse, inCourse: hasCourse && scope.ltiRoles.length > 0,
      learner: has(['Learner']), instructor: has(INSTRUCTOR), contentRole: has(CONTENT),
      ownRecord, proposalApproved,
      ...(claim ? { claim: { name: claim.name, classification: claim.classification, use: claim.use } } : {}),
    },
  }
}

/**
 * @param {object} deps
 * @param {{ list: () => object[] }} deps.registrations the registrations in force; a session whose registration is gone is refused
 * @param {{ scopesFor: (personId: string) => string[] }} deps.consent
 * @param {() => string} deps.now
 */
export const createLtiAccess = ({ registrations, consent, now = () => new Date().toISOString() } = {}) => {
  const registered = (scope) => registrations.list().some((item) => item.issuer === scope.registration.issuer && item.clientId === scope.registration.clientId
    && (!Array.isArray(item.deploymentIds) || item.deploymentIds.includes(scope.registration.deploymentId)))

  /** One decision, with the policy trace. */
  const decide = ({ actor, action, target, claim, proposalApproved }) => {
    const scope = actor?.lti
    if (!scope) return { decision: 'deny', reasons: ['This session did not come from an LMS launch.'], requiredConsents: [], trace: [], policyVersions: {} }
    // The registration can be withdrawn after the launch; a stale session then reaches nothing.
    if (!registered(scope)) return { decision: 'deny', reasons: ['The LMS registration this session came from is no longer in force.'], requiredConsents: [], trace: [], policyVersions: {} }
    return evaluateLmsAccess({
      action,
      facts: lmsFacts({ scope, target, consentScopes: consent.scopesFor(actor.id), claim, proposalApproved, ownRecord: Boolean(target?.ownRecord) }),
      now: now(),
    })
  }

  return {
    decide,

    /**
     * The gate every request of a launched session passes before its route runs. `declared` is the route's `lti` option:
     * `{ action, course?: (request) => string }`. Returns null to go on, or the refusal to send.
     */
    gate({ actor, declared, request }) {
      if (!actor?.lti) return null
      if (!declared || typeof declared.action !== 'string') return { status: 403, code: 'LTI_SESSION_LIMITED', message: 'A session started from a learning management system reaches only what the college has allowed for it.' }
      // A route that acts on a course must say which course the request names. Without that the gate could only compare the session's
      // course with itself, so such a route is closed rather than trusted.
      const scoped = LMS_COURSE_SCOPED_ACTIONS.includes(declared.action)
      if (scoped && typeof declared.course !== 'function') return { status: 403, code: 'LTI_SESSION_LIMITED', message: 'A session started from a learning management system reaches only what the college has allowed for it.' }
      const named = scoped ? declared.course(request) : null
      const verdict = decide({ actor, action: declared.action, target: { contextId: scoped ? (typeof named === 'string' ? named : null) : null, ownRecord: Boolean(declared.ownRecord) } })
      if (verdict.decision === 'allow') return null
      if (verdict.decision === 'require_consent') return { status: 409, code: 'CONSENT_REQUIRED', message: 'This needs your consent first.', details: { requiredConsents: verdict.requiredConsents } }
      return { status: 403, code: 'LTI_COURSE_SCOPE', message: 'A session started from a learning management system reaches only its own course.' }
    },

    /** What the person in this session may do, each with the policy's own words; for the course page. */
    mayDo(actor, actions) {
      return actions.map((action) => {
        const verdict = decide({ actor, action, target: { contextId: actor.lti?.contextId ?? null, ownRecord: action === 'read-own' } })
        return { action, decision: verdict.decision, ...(verdict.requiredConsents.length ? { requiredConsents: verdict.requiredConsents } : {}), explanation: verdict.reasons[0] || explanationOf(verdict) }
      })
    },
  }
}

const explanationOf = (verdict) => verdict.trace.find((item) => item.applied && item.effect === 'allow')?.explanation || ''

/**
 * The launch claims the platform may keep, decided by the data policies and the contract's classification: a claim is kept only when
 * a policy allows it, restricted claims never, identity claims only the LMS user id (which the caller hashes). Everything else is dropped.
 */
export const storableClaims = ({ now = new Date().toISOString() } = {}) => LTI_LAUNCH_CLAIMS
  .filter((item) => evaluateLmsAccess({ action: 'store-claim', facts: { lms: { claim: { name: item.claim, classification: item.classification, use: item.use } } }, now }).decision === 'allow')
  .map((item) => item.claim)

/** Whether a field of the contract may be put in a model context, by the same policies. */
export const modelEligible = (item, { now = new Date().toISOString() } = {}) => evaluateLmsAccess({ action: 'send-to-model', facts: { lms: { claim: { name: item.name ?? item.claim, classification: item.classification, use: item.use ?? 'store' } } }, now }).decision === 'allow'
