/**
 * Synthetic, read-only service stubs for solution demos.
 *
 * These services never reach production systems and never mutate data. They
 * exercise the same registry and authorization boundary a real provider uses,
 * so a sales demo cannot accidentally imply access to institutional records.
 */

import { createServices, defaultDataset } from '@highered/synthetic-data'
import { authorizeGatewayMcpRequest, getGatewayMcpService, GW_MCP_WORKSPACE_SERVICE_REGISTRY } from '../contracts/gw-mcp.js'

export const SHOWCASE_SYNTHETIC_DATASET = 'highered-showcase-synthetic-2026-09-23'

export const SYNTHETIC_SHOWCASE_FIXTURES = Object.freeze({
  'review-workspace': { answer: 'A synthetic committee docket is ready for an authorized panel to review.', nextAction: 'Open the authorized review workspace to inspect cases under its panel and reveal rules.', records: ['Synthetic docket · panel review pending'], citations: ['committee review rules', 'panel authorization policy'] },
  admissions: { answer: '18 applications are decision-ready; two need a required-document review.', nextAction: 'Route the missing-document cases to admissions review.', records: ['APP-2041 · Complete · Reader 2 assigned', 'APP-2048 · Missing transcript · Follow-up due'], citations: ['application completeness rules v4', 'document freshness policy'] },
  recruiting: { answer: 'The engineering inquiry cohort is fresh, consented, and ready for a campaign review.', nextAction: 'Inspect the 14 duplicate-resolution exceptions before publishing.', records: ['1,248 prospects · 96% source provenance', '14 duplicate candidates · review required'], citations: ['prospect source policy', 'communication consent policy'] },
  enrollment: { answer: 'The modeled offer set projects 312 matriculants with current aid and capacity assumptions.', nextAction: 'Compare the aid-sensitive scenario before releasing a revised offer cohort.', records: ['Scenario A · 312 projected matriculants', 'Scenario B · 326 with targeted aid'], citations: ['yield simulation model v3', 'aid approval policy'] },
  registration: { answer: 'Three complete schedules satisfy the learner’s stated time and modality constraints.', nextAction: 'Compare the two seat-request fallback paths before submitting.', records: ['Schedule A · 15 credits · 0 conflicts', 'Schedule B · 15 credits · 1 seat request'], citations: ['registration eligibility rules', 'seat request fairness policy'] },
  academics: { answer: 'The current program path has one prerequisite decision and two support options.', nextAction: 'Prepare the prerequisite conversation for the advisor.', records: ['84 credits applied', '1 prerequisite review · Calculus II'], citations: ['degree requirements 2026', 'academic advising policy'] },
  people: { answer: 'Two role changes await an access-owner review; no separation-of-duties conflict is confirmed.', nextAction: 'Verify the temporary advisor relationship expiry date.', records: ['Advisor relationship · expires Dec. 20', 'Facilities operator · pending approval'], citations: ['role assignment standard', 'least privilege policy'] },
  programs: { answer: 'The proposed curriculum revision affects three requirements and one course offering dependency.', nextAction: 'Run the downstream degree-audit comparison before approval.', records: ['3 requirement mappings affected', '1 catalog dependency · pending'], citations: ['curriculum governance policy', 'catalog revision rules'] },
  records: { answer: 'The requested transcript release is eligible for processing after identity confirmation.', nextAction: 'Confirm the permitted recipient and release purpose.', records: ['Transcript request · identity check pending', 'Grade review · closed record lock'], citations: ['record release policy', 'identity verification standard'] },
  finances: { answer: 'The synthetic account has a payment arrangement option and one aid verification exception.', nextAction: 'Explain the due-date effect before any payment commitment.', records: ['$1,240 balance after aid estimate', '1 verification document pending'], citations: ['student accounts policy', 'aid verification process'] },
  'student-aid': { answer: 'The synthetic aid package has one accepted grant and one action awaiting student review.', nextAction: 'Review the award terms before proposing a loan decision.', records: ['Grant · accepted', 'Loan offer · review pending'], citations: ['aid packaging policy', 'student aid communication standard'] },
  'aid-eligibility': { answer: 'The synthetic eligibility result is explainable and has one policy-based renewal check.', nextAction: 'Review the evidence before requesting an exception.', records: ['Eligibility · current', 'Renewal condition · progress check'], citations: ['aid eligibility rules', 'SAP review policy'] },
  support: { answer: 'Two support channels can respond today without exposing private intake detail.', nextAction: 'Offer a coaching appointment or an authorized warm handoff.', records: ['Coaching · next slot 2:30 PM', 'Case management · consent check required'], citations: ['support intake policy', 'minimum necessary disclosure'] },
  'student-health': { answer: 'An authorized care team can review the protected intake; this service exposes no clinical detail.', nextAction: 'Route the request to the approved care channel.', records: ['Protected intake · authorized triage', 'Appointment options · private'], citations: ['protected information policy', 'care authorization protocol'] },
  dorms: { answer: 'One compatible room option and one move-in exception need housing review.', nextAction: 'Confirm the accessible unloading route before sending arrival directions.', records: ['Linden Hall double · available', 'Move-in support · facilities confirmation pending'], citations: ['housing assignment rules', 'arrival services policy'] },
  'food-plans': { answer: 'The selected dining plan is available; the balance pace is within the synthetic term target.', nextAction: 'Offer a private support route only if an accommodation is requested.', records: ['Block 120 · eligible', '$182 flex balance · on pace'], citations: ['dining plan policy', 'accommodation privacy boundary'] },
  'student-id': { answer: 'The credential is ready for issue after the final identity proofing check.', nextAction: 'Resolve the downstream library-access sync exception.', records: ['Credential photo · accepted', 'Library access · sync pending'], citations: ['credential issuance standard', 'identity proofing policy'] },
  parking: { answer: 'A temporary unloading permit can be considered if the alternate zone is accepted.', nextAction: 'Present the time-bounded zone alternative before approval.', records: ['North garage · capacity alert', 'Accessible route · available'], citations: ['parking permit rules', 'event restriction policy'] },
  safety: { answer: 'The synthetic incident has an accountable responder and a follow-up due within the service target.', nextAction: 'Confirm the response boundary before sharing any sensitive detail.', records: ['Incident SIM-42 · responder assigned', 'Follow-up · due in 18 minutes'], citations: ['incident response protocol', 'controlled disclosure policy'] },
  operations: { answer: 'Three dependencies need owners before they affect the published service window.', nextAction: 'Assign the facilities dependency and notify the affected workflow owner.', records: ['Room turnover · owner missing', 'Teaching assignment · awaiting confirmation'], citations: ['operational handoff standard', 'service-level policy'] },
  catalog: { answer: 'The synthetic catalog release is versioned and one source conflict is held for review.', nextAction: 'Resolve the conflicting course definition before release approval.', records: ['Published release · immutable', 'Source conflict · review required'], citations: ['catalog publication policy', 'source import provenance'] },
  'schedule-optimizer': { answer: 'The synthetic balanced scenario is feasible but has one room-capacity pressure.', nextAction: 'Review the high-demand simulation before Scheduler handoff.', records: ['Balanced scenario · proposed', 'High demand · capacity pressure'], citations: ['schedule optimization policy', 'Registrar approval boundary'] },
  'campus-life': { answer: 'The synthetic event catalog has two eligible events and one moderated message awaiting approval.', nextAction: 'RSVP or route the message through the moderator.', records: ['Welcome event · open', 'Campus message · approval pending'], citations: ['campus-life publishing policy', 'event participation rules'] },
  compliance: { answer: 'Two obligations have current evidence; one attestation is overdue.', nextAction: 'Escalate the overdue attestation to the policy owner.', records: ['FERPA training · current', 'Accessibility attestation · overdue'], citations: ['compliance evidence policy', 'attestation schedule'] },
  reports: { answer: 'The enrollment trend is directionally useful but has one freshness caveat.', nextAction: 'Open the cohort definition and freshness note before exporting a brief.', records: ['Enrollment trend · +4.2%', 'Freshness alert · one source 36 hours old'], citations: ['reporting methodology', 'data freshness standard'] },
})

const clone = (value) => JSON.parse(JSON.stringify(value))

let liveServices = null

/** Student-level detail is returned only to that student or to the demo presenter. Anyone else gets the aggregate view. */
const liveParams = (session, params) => {
  const studentId = String(params.studentId || '')
  const presenter = (session.roles || []).includes('demo-presenter')
  return {
    studentId: studentId && (presenter || session.subjectId === studentId) ? studentId : undefined,
    applicationId: presenter ? String(params.applicationId || '') || undefined : undefined,
  }
}

const liveAnswer = (workspaceId, session, params) => {
  liveServices ||= createServices(defaultDataset())
  const reply = liveServices.query(workspaceId, liveParams(session, params))
  return reply && { dataset: liveServices.dataset.meta.id, ...clone(reply) }
}
const statusFor = (code) => code === 'AUTHENTICATION_REQUIRED' ? 401 : code === 'WORKSPACE_UNKNOWN' ? 404 : 403

export const listShowcaseServices = () => GW_MCP_WORKSPACE_SERVICE_REGISTRY.map((service) => ({
  ...service,
  dataMode: 'synthetic',
  dataset: SHOWCASE_SYNTHETIC_DATASET,
}))

export const invokeShowcaseService = ({ serviceId = '', session = {}, channel = 'web', question = '', mode = 'answer', params = {} } = {}) => {
  const service = getGatewayMcpService(serviceId)
  if (!service) {
    return { status: 404, body: { code: 'SERVICE_NOT_REGISTERED', message: 'This service is not published in the GW MCP registry.' } }
  }
  const authorization = authorizeGatewayMcpRequest({ session, workspaceId: service.workspaceId, channel, mode, question })
  if (!authorization.allowed) {
    // A stub holds no proposals, so a record-changing call can never carry an approved one.
    if (authorization.code === 'PROPOSAL_REQUIRED') {
      return { status: 405, body: { code: 'STUB_READ_ONLY', message: 'Showcase service stubs support authorized answers only; they never create a real record.', serviceId: service.id } }
    }
    return { status: statusFor(authorization.code), body: { ...authorization, serviceId: service.id } }
  }
  if (authorization.operation !== service.operation) {
    return { status: 405, body: { code: 'STUB_READ_ONLY', message: 'Showcase service stubs support authorized answers only; they never create a real record.', serviceId: service.id } }
  }
  const fixture = SYNTHETIC_SHOWCASE_FIXTURES[service.workspaceId]
  return {
    status: 200,
    body: {
      service: { ...service, dataMode: 'synthetic', dataset: SHOWCASE_SYNTHETIC_DATASET },
      answer: fixture.answer,
      nextAction: fixture.nextAction,
      records: clone(fixture.records),
      citations: clone(fixture.citations),
      live: liveAnswer(service.workspaceId, session, params),
      authorizationTrace: { allowed: true, operation: authorization.operation, scope: authorization.scope, channel },
      disclaimer: 'Synthetic demonstration data only. This response is not an institutional record, decision, or action.',
    },
  }
}

/** Minimal HTTP adapter for the local demo server; production owns routing separately. */
export const handleShowcaseServiceRequest = ({ method = 'GET', pathname = '', query = {}, context = {} } = {}) => {
  const registryPath = '/v1/showcase/services'
  if (pathname === registryPath) {
    if (method !== 'GET') return { status: 405, body: { code: 'METHOD_NOT_ALLOWED', message: 'The showcase registry is read-only.' } }
    return { status: 200, body: { dataset: SHOWCASE_SYNTHETIC_DATASET, services: listShowcaseServices() } }
  }

  const service = GW_MCP_WORKSPACE_SERVICE_REGISTRY.find((entry) => entry.path === pathname)
    || (pathname.startsWith(`${registryPath}/`) ? getGatewayMcpService(decodeURIComponent(pathname.slice(registryPath.length + 1))) : null)
  if (!service) return null
  if (method !== 'GET') return { status: 405, body: { code: 'METHOD_NOT_ALLOWED', message: 'Showcase service stubs are read-only.' } }
  return invokeShowcaseService({
    serviceId: service.id,
    session: context,
    channel: String(query.channel || 'web'),
    question: String(query.question || ''),
    params: { studentId: query.studentId, applicationId: query.applicationId },
  })
}
