import { createPolicy, validatePolicy } from '../../../src/contracts/policy.js'
import { isPolicyActive, resolvePolicy } from './evaluate.js'

/**
 * What an LMS launch may see, keep and send, as policy data (G-004, G-006).
 *
 * A launch signs a person in as someone an LMS vouched for; it grants nothing by itself. Every action a launched session
 * takes is put to this decision point with facts the platform worked out (the session's role in the launching course, whether
 * the request names that same course at the same registration, the consent the person holds on the server, the data
 * classification of a claim), never facts the request supplied. The decision fails closed: with no policy that allows the
 * action, the answer is deny, and a policy that denies beats one that allows.
 *
 * Actions:
 *   self            read or change your own session and consent (every launched person)
 *   view-course     the launching course's identity and what you may do in it
 *   read-course     an instructor reads course data for the launching course (roster and the like, 3.7.6)
 *   read-own        a learner reads their own course data (needs consent)
 *   deep-link       an instructor or content developer places HigherEd content in the launching course (3.7.8)
 *   store-claim     keep a claim of the launch token
 *   send-score      return a score to the LMS (3.7.7), only as the last step of an approved proposal
 *   send-to-model   put a field in a model context
 */
const EFFECTIVE_FROM = '2026-01-01'
export const LMS_CONSENT_SCOPE = 'lms:course-data'
export const LMS_ACTIONS = Object.freeze(['self', 'view-course', 'read-course', 'read-own', 'deep-link', 'store-claim', 'send-score', 'send-to-model'])
/** Actions that name a course: the request must be for the launching course at the launching registration. */
export const LMS_COURSE_SCOPED_ACTIONS = Object.freeze(['view-course', 'read-course', 'read-own', 'deep-link', 'send-score'])

const action = (...names) => ({ source: { path: 'lms.action' }, operator: 'in', value: names })
const fact = (path, value) => ({ source: { path }, operator: 'equals', value })
const policy = (fields) => createPolicy({ effectiveFrom: EFFECTIVE_FROM, authority: 'institution', kind: 'eligibility', ...fields })

export const LMS_POLICIES = Object.freeze([
  policy({
    id: 'lms.course.same-course-only', title: 'A launch reaches only the course it came from', effect: 'deny',
    conditions: [action(...LMS_COURSE_SCOPED_ACTIONS), fact('lms.sameCourse', false)],
    objective: 'Stop a person launched from one course, or one LMS, from reaching another course.',
    explanation: 'A launch from an LMS gives access to that course at that LMS only; naming another course, or the same course name at another LMS, is refused.',
  }),
  policy({
    id: 'lms.course.needs-a-course', title: 'Course authority needs a course', effect: 'deny',
    conditions: [action(...LMS_COURSE_SCOPED_ACTIONS), fact('lms.hasCourse', false)],
    objective: 'Give no course authority to a launch that named no course.',
    explanation: 'A launch that does not say which course it is for carries no course authority.',
  }),
  policy({
    id: 'lms.self.allow', title: 'Everyone launched manages their own session', effect: 'allow',
    conditions: [action('self')],
    objective: 'Let a launched person see their session and manage their own consent.',
    explanation: 'Every launched person can see their own session and read or change their own consent.',
  }),
  policy({
    id: 'lms.course.view', title: 'Anyone in the course sees the course and what they may do', effect: 'allow',
    conditions: [action('view-course'), fact('lms.inCourse', true)],
    objective: 'Show a launched person the launching course and the actions open to them.',
    explanation: 'Anyone the LMS placed in the course may see the course name and which actions are open to them.',
  }),
  policy({
    id: 'lms.instructor.read-course', title: 'An instructor reads their own course', effect: 'allow',
    conditions: [action('read-course'), fact('lms.instructor', true)],
    objective: 'Let an instructor or teaching assistant read data for the course they launched from, and no other.',
    explanation: 'An instructor or teaching assistant may read course data for the course they launched from. Nothing outside that course.',
  }),
  policy({
    id: 'lms.learner.read-own', title: 'A learner reads their own course data', effect: 'allow',
    conditions: [action('read-own'), fact('lms.learner', true), fact('lms.ownRecord', true)],
    objective: 'Let a learner read their own course data in the course they launched from.',
    explanation: 'A learner may read their own data for the course they launched from, once they have said yes.',
  }),
  policy({
    id: 'lms.learner.consent', title: 'A learner says yes before course data is shown', kind: 'consent', effect: 'require_consent', consentScope: LMS_CONSENT_SCOPE,
    conditions: [action('read-own'), fact('lms.learner', true)],
    objective: 'Show a learner their course data only after they consent.',
    explanation: 'A learner’s course data is shown only after the learner consents; until then they see the course name and nothing more.',
  }),
  policy({
    id: 'lms.content.deep-link', title: 'Instructors and content developers place content', effect: 'allow',
    conditions: [action('deep-link'), fact('lms.contentRole', true)],
    objective: 'Let the people who build a course choose HigherEd content for it.',
    explanation: 'An instructor, teaching assistant or content developer may place HigherEd links in the course they launched from.',
  }),
  policy({
    id: 'lms.data.store-minimum', title: 'Keep only classified-safe claims', effect: 'allow',
    conditions: [action('store-claim'), fact('lms.claim.classification', 'none'), fact('lms.claim.use', 'store')],
    objective: 'Keep from a launch only what carries no personal data and is meant to be kept.',
    explanation: 'The platform keeps launch claims that identify no one and are meant to be kept (roles, course, service addresses).',
  }),
  policy({
    id: 'lms.data.store-subject', title: 'Keep the LMS user id only as a hash', effect: 'allow',
    conditions: [action('store-claim'), fact('lms.claim.name', 'sub'), fact('lms.claim.use', 'store')],
    objective: 'Name the person without keeping the LMS’s own identifier.',
    explanation: 'The LMS user id is kept only as a hash of the issuer and the id together, never as the LMS wrote it.',
  }),
  policy({
    id: 'lms.data.never-restricted', title: 'Restricted claims are never kept', effect: 'deny',
    conditions: [action('store-claim'), fact('lms.claim.classification', 'restricted')],
    objective: 'Stop restricted fields entering storage.',
    explanation: 'Restricted launch fields are dropped on arrival and never stored.',
  }),
  policy({
    id: 'lms.data.model-safe', title: 'Fields that identify no one may reach a model', effect: 'allow',
    conditions: [action('send-to-model'), fact('lms.claim.classification', 'none')],
    objective: 'Let a model see a launch field only when the field identifies no one.',
    explanation: 'Only launch fields that identify no one may be put in a model context.',
  }),
  policy({
    id: 'lms.data.never-to-model', title: 'Identity and restricted fields never reach a model', effect: 'deny',
    conditions: [action('send-to-model'), { source: { path: 'lms.claim.classification' }, operator: 'in', value: ['identity', 'restricted'] }],
    objective: 'Keep identity and restricted fields out of every model context (G-006).',
    explanation: 'Identity and restricted fields of a launch never reach a model.',
  }),
  policy({
    id: 'lms.data.score-after-approval', title: 'A score is returned only after approval', effect: 'allow',
    conditions: [action('send-score'), fact('lms.instructor', true), fact('lms.proposalApproved', true)],
    objective: 'Never change an LMS grade book on the platform’s own authority.',
    explanation: 'A score goes back to the LMS only as the last step of a proposal a person approved, for the course the instructor launched from.',
  }),
])

const problems = LMS_POLICIES.flatMap((item) => validatePolicy(item).map((message) => `${item.id}: ${message}`))
if (problems.length) throw new Error(`LMS policies are invalid: ${problems.join('; ')}`)

/**
 * Put one LMS action to the policies in force.
 * @param {object} input
 * @param {string} input.action one of LMS_ACTIONS
 * @param {object} input.facts `lms.*` facts the platform computed, plus optional `consent.scopes`
 * @returns {{ decision: 'allow' | 'deny' | 'require_consent', reasons: string[], requiredConsents: string[], trace: object[], policyVersions: object }}
 */
export const evaluateLmsAccess = ({ action: name, facts = {}, policies = LMS_POLICIES, now = new Date().toISOString() } = {}) => {
  const trace = []
  const policyVersions = {}
  const denials = []
  const consentNeeded = new Set()
  let allowed = false
  if (policies.some((item) => validatePolicy(item).length)) return { decision: 'deny', reasons: ['A policy is invalid, so nothing is allowed.'], requiredConsents: [], trace, policyVersions }
  if (!LMS_ACTIONS.includes(name)) return { decision: 'deny', reasons: ['That action is not one an LMS launch can take.'], requiredConsents: [], trace, policyVersions }
  const held = new Set(facts.consent?.scopes || [])
  // The action is set here, last, so a fact cannot name a different one.
  const context = { ...facts, lms: { ...(facts.lms || {}), action: name } }
  for (const item of policies.filter((p) => isPolicyActive(p, now))) {
    const resolved = resolvePolicy(item, context)
    const applied = resolved.applied && !resolved.indeterminate
    trace.push({ policyId: item.id, version: item.version, effect: item.effect, applied, indeterminate: resolved.indeterminate, explanation: item.explanation })
    if (!applied) continue
    policyVersions[item.id] = item.version
    if (item.effect === 'deny') denials.push(item.explanation)
    else if (item.effect === 'require_consent') { if (!held.has(item.consentScope)) consentNeeded.add(item.consentScope) }
    else if (item.effect === 'allow') allowed = true
  }
  if (denials.length) return { decision: 'deny', reasons: denials, requiredConsents: [], trace, policyVersions }
  if (consentNeeded.size) return { decision: 'require_consent', reasons: ['Needs the person’s consent first.'], requiredConsents: [...consentNeeded], trace, policyVersions }
  if (!allowed) return { decision: 'deny', reasons: ['No policy allows this.'], requiredConsents: [], trace, policyVersions }
  return { decision: 'allow', reasons: [], requiredConsents: [], trace, policyVersions }
}
