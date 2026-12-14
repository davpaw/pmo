/**
 * The provost journeys: three scripted walks through the live demo, each made of steps a presenter can say, show and check.
 *
 * Every step names the person who acts (a simulated sign-in the demo server offers), what to say, the suite screen to show
 * (or the Ask question where no screen exists yet, per G-037), and the server request behind it with a check on what comes
 * back. The same data drives three things, so they cannot drift apart: `npm run provost:rehearse` (run before a meeting
 * against a running demo), the live test (starts a server and runs every step), and the generated presenter guide and
 * leave-behind (the figures in them are captured from a live server, see provost-pack.js).
 *
 * Honest limits, repeated in the guide: the scheduling agent that drafts a proposal is rule-based today (a model drives it
 * after step 7.10.8); the applicants in the demonstration data are a fixed handful (one at each stage) and the file
 * the provost opens is read-only, not a real person's; signing in as a person gives the dataset's record for that role.
 */

/** The simulated people the demo server signs in, with the role each acts in (checked against the live session). */
export const DEMO_LOGINS = Object.freeze({
  exec: { role: 'executive', label: 'Provost' },
  registrar: { role: 'registrar', label: 'Registrar' },
  advisor: { role: 'advisor', label: 'Advisor' },
  student: { role: 'student', label: 'Student' },
  admin: { role: 'institution-admin', label: 'Institution administrator' },
})

const TREND_PATH = '/v1/reports/dashboard?name=enrollment'
const SCENARIO_TERM = '2026-fall'
const WHAT_IF_DEMAND = 120
// The demonstration applicant walked from application to enrolled (packages/synthetic-data/src/demonstration-applicants.js).
const APPLICANT = 'S1000001'
const ACCESS_REASON = 'Provost walkthrough of one applicant file'

const body = (response) => response.body?.data ?? {}
const proposalOf = (response) => response.body?.proposal ?? {}
const is = (condition, message) => (condition ? [] : [message])

const trendChecks = (response) => {
  const data = body(response)
  const rows = data.rows || []
  return [
    ...is(response.status === 200, `the enrollment dashboard answered ${response.status}`),
    ...is(data.found === true, 'the enrollment dashboard was not found'),
    ...is(rows.length >= 8, `expected at least 8 terms, got ${rows.length}`),
    ...is(rows.every((row) => ['observed', 'modeled'].includes(row.basis?.headcount)), 'every term must say whether its headcount is observed or modeled'),
    ...is(rows.some((row) => row.basis?.headcount === 'observed'), 'at least one term should be observed'),
  ]
}
const trendFigure = (response) => {
  const data = body(response)
  return {
    title: data.title,
    asOf: data.asOf,
    dataset: data.dataset,
    terms: (data.rows || []).map((row) => ({ term: row.dims?.term, headcount: row.values?.headcount, basis: row.basis?.headcount })),
  }
}

/** @typedef {{ id: string, actor: keyof typeof DEMO_LOGINS, say: string, screen: string|null, ask: string|null, request: (context: object) => ({ method?: string, path: string, body?: object }), check: (response: object, context: object) => string[], figure?: (response: object, context: object) => object, remember?: (response: object, context: object) => void, recovery: string }} Step */

export const JOURNEYS = Object.freeze([
  Object.freeze({
    id: 'program-health',
    title: 'Program health and degree progress',
    promise: 'One question, three views: how enrollment is trending, which curriculum changes are in flight, and what a student sees of their own path.',
    limits: Object.freeze([]),
    steps: Object.freeze([
      {
        id: 'enrollment-trend', actor: 'exec',
        say: 'Start where a provost starts: headcount by term. Each figure says whether it is observed or modeled, and how fresh the data is.',
        screen: '#/executive/forecast', ask: null,
        request: () => ({ path: TREND_PATH }), check: trendChecks, figure: trendFigure,
        recovery: 'If the figures do not load, check the demo is running (npm run demo:suite) and reload; the dashboard is read-only and safe to repeat.',
      },
      {
        id: 'curriculum-changes', actor: 'registrar',
        say: 'The registrar sees the curriculum changes in flight, who reviews each, and where each stands. Nothing changes until the committee decides.',
        screen: null, ask: 'Which curriculum changes are in review?',
        request: () => ({ path: '/v1/programs/curriculum-map' }),
        check: (response) => {
          const data = body(response)
          const revisions = data.revisions || []
          return [
            ...is(response.status === 200 && data.found === true, 'the curriculum map was not found'),
            ...is(revisions.length > 0, 'expected curriculum revisions in flight'),
            ...is(revisions.every((revision) => revision.status && revision.reviewer), 'every revision must show a status and a reviewer'),
          ]
        },
        figure: (response) => {
          const revisions = body(response).revisions || []
          const byStatus = {}
          for (const revision of revisions) byStatus[revision.status] = (byStatus[revision.status] || 0) + 1
          const first = revisions[0] || {}
          return { revisions: revisions.length, byStatus, example: { id: first.id, program: first.majorName, change: first.change, status: first.status, reviewer: first.reviewer } }
        },
        recovery: 'If the registrar view is empty, sign in again as the registrar (the sign-in list is printed when the demo starts).',
      },
      {
        id: 'degree-progress', actor: 'student',
        say: 'A student sees their own degree progress: credits earned, credits left, and the core courses still to take.',
        screen: '#/student/progress', ask: null,
        request: () => ({ path: '/v1/academics/degree-progress' }),
        check: (response) => {
          const data = body(response)
          return [
            ...is(response.status === 200 && data.found === true, 'no degree progress was found for the student'),
            ...is(Number.isFinite(data.creditsEarned) && Number.isFinite(data.creditsLeft), 'credits earned and left must be numbers'),
            ...is(Number.isFinite(data.coreRequired) && Number.isFinite(data.coreDone), 'core counts must be numbers'),
          ]
        },
        figure: (response) => {
          const data = body(response)
          return { major: data.major, cohortYear: data.cohortYear, creditsEarned: data.creditsEarned, creditsToGraduate: data.creditsToGraduate, creditsLeft: data.creditsLeft, coreRequired: data.coreRequired, coreDone: data.coreDone }
        },
        recovery: 'The student record is read-only. If it is missing, restart the demo with --reset to restore the demonstration data.',
      },
    ]),
  }),
  Object.freeze({
    id: 'enrollment-and-approval',
    title: 'Enrollment trend and a governed request',
    promise: 'The provost asks for a standing report; the request is a proposal that waits for a person, and nothing is saved until that person decides.',
    limits: Object.freeze([
      'The applicants are four fixed demonstration records, one at each stage (submitted, in review, admitted with an open offer, enrolled). The server reads them; nobody here is a real person, and the steps only read, they do not move an applicant on.',
    ]),
    steps: Object.freeze([
      {
        id: 'enrollment-trend', actor: 'exec',
        say: 'The same trend, now with a request: the provost wants it every week.',
        screen: '#/executive/forecast', ask: null,
        request: () => ({ path: TREND_PATH }), check: trendChecks, figure: trendFigure,
        recovery: 'If the figures do not load, reload; the dashboard is read-only and safe to repeat.',
      },
      {
        id: 'request-subscription', actor: 'exec',
        say: 'Ask for the weekly report. This does not subscribe anyone: it creates a proposal that needs approval.',
        screen: '#/executive/report-subscriptions', ask: null,
        request: () => ({ method: 'POST', path: '/v1/reports/report-subscription', body: { rationale: 'Weekly enrollment trend for the provost', payload: { reportId: 'enrollment', action: 'subscribe', channel: 'inbox' } } }),
        check: (response) => {
          const proposal = proposalOf(response)
          return [
            ...is(response.status === 202, `the request answered ${response.status}`),
            ...is(proposal.status === 'awaiting_approval', `expected awaiting_approval, got ${proposal.status}`),
            ...is(proposal.decision?.outcome === 'require_approval', 'the policy should require approval'),
          ]
        },
        figure: (response) => ({ status: proposalOf(response).status, outcome: proposalOf(response).decision?.outcome, approvalPolicy: proposalOf(response).decision?.requiredApprovals?.[0]?.policyId }),
        remember: (response, context) => { context.subscriptionId = proposalOf(response).id },
        recovery: 'If the request is refused, check the provost signed in (not a student) and try once more; each attempt makes a new proposal.',
      },
      {
        id: 'see-the-request', actor: 'admin',
        say: 'The institution administrator sees the request waiting, with what approving would do.',
        screen: null, ask: 'Show me what is waiting for my approval',
        request: (context) => ({ path: `/v1/platform/proposals/${context.subscriptionId}` }),
        check: (response) => [
          ...is(response.status === 200, `the proposal answered ${response.status}`),
          ...is(proposalOf(response).status === 'awaiting_approval', 'the proposal should still be waiting'),
          ...is(typeof proposalOf(response).revision === 'string', 'the proposal should carry a revision'),
        ],
        remember: (response, context) => { context.subscriptionRevision = proposalOf(response).revision },
        recovery: 'If the administrator cannot see it, the request step did not run; start this journey again from the request.',
      },
      {
        id: 'approve-the-request', actor: 'admin',
        say: 'Approve it, with a reason. The decision is recorded; the provost still has to confirm before anything runs.',
        screen: null, ask: null,
        request: (context) => ({ method: 'POST', path: `/v1/platform/proposals/${context.subscriptionId}/approve`, body: { baseRevision: context.subscriptionRevision, rationale: 'Approved for the provost: weekly enrollment trend' } }),
        check: (response) => [
          ...is(response.status === 200, `approval answered ${response.status}`),
          ...is(proposalOf(response).status === 'approved', `expected approved, got ${proposalOf(response).status}`),
        ],
        figure: (response) => ({ status: proposalOf(response).status }),
        recovery: 'If approval says the proposal changed, reopen it and approve the current version; if it says rationale is required, type a reason.',
      },
      {
        id: 'applicants-by-stage', actor: 'admin',
        say: 'Application to enrolled, from the server: the admissions queue shows every applicant by stage, with no names.',
        screen: null, ask: 'Where are our applicants in the funnel?',
        request: () => ({ path: '/v1/admissions/queue' }),
        check: (response) => {
          const rows = body(response).rows || []
          const stages = new Set(rows.map((row) => row.stage))
          return [
            ...is(response.status === 200, `the admissions queue answered ${response.status}`),
            ...is(rows.length === 4, `expected the four demonstration applicants, got ${rows.length}`),
            ...is(['in-review', 'admitted'].every((stage) => stages.has(stage)), 'expected applicants in review and admitted'),
            ...is(!/"(name|email|firstName|lastName)"/.test(JSON.stringify(body(response))), 'the queue must carry no names'),
          ]
        },
        figure: (response) => {
          const rows = body(response).rows || []
          const byStage = {}
          for (const row of rows) byStage[row.stage] = (byStage[row.stage] || 0) + 1
          return { total: rows.length, byStage }
        },
        recovery: 'If the queue is empty, the demo server is not on demonstration data; restart it with npm run demo:suite.',
      },
      {
        id: 'applicant-file', actor: 'admin',
        say: 'Open one applicant, with a stated reason: the status is admitted and the decision is an admit.',
        screen: null, ask: null,
        request: () => ({ path: `/v1/admissions/application-status?subject=${APPLICANT}&accessReason=${encodeURIComponent(ACCESS_REASON)}` }),
        check: (response) => [
          ...is(response.status === 200 && body(response).found === true, 'the applicant file was not found'),
          ...is(body(response).stage === 'admitted', `expected admitted, got ${body(response).stage}`),
          ...is(body(response).decision === 'admit', 'the decision should be admit'),
        ],
        figure: (response) => ({ term: body(response).term, stage: body(response).stage, documents: Array.isArray(body(response).documents) ? body(response).documents.length : null, decision: body(response).decision }),
        recovery: 'If the read asks for a reason, state one of at least a few words; the access is audited.',
      },
      {
        id: 'applicant-offer', actor: 'admin',
        say: 'The offer that followed the decision, with its deposit and deadline.',
        screen: null, ask: null,
        request: () => ({ path: `/v1/enrollment/offer?subject=${APPLICANT}&accessReason=${encodeURIComponent(ACCESS_REASON)}` }),
        check: (response) => [
          ...is(response.status === 200 && body(response).found === true, 'the offer was not found'),
          ...is(body(response).status === 'accepted', `expected an accepted offer, got ${body(response).status}`),
        ],
        figure: (response) => ({ status: body(response).status, depositCents: body(response).depositCents, deadline: body(response).deadline, deposit: body(response).deposit?.status }),
        recovery: 'The offer is read-only; repeat the read.',
      },
      {
        id: 'applicant-enrolled', actor: 'admin',
        say: 'Enrolled: the offer is accepted, the deposit is recorded and the onboarding tasks are done.',
        screen: null, ask: null,
        request: () => ({ path: `/v1/enrollment/matriculation?subject=${APPLICANT}&accessReason=${encodeURIComponent(ACCESS_REASON)}` }),
        check: (response) => {
          const tasks = Object.values(body(response).tasks || {})
          return [
            ...is(response.status === 200 && body(response).found === true, 'the matriculation record was not found'),
            ...is(body(response).status === 'accepted' && body(response).deposit?.status === 'prepared', 'expected an accepted offer with a deposit'),
            ...is(tasks.length > 0 && tasks.every((task) => task.status === 'completed'), 'every onboarding task should be completed'),
          ]
        },
        figure: (response) => ({ status: body(response).status, deposit: body(response).deposit?.status, onboardingTasks: Object.keys(body(response).tasks || {}).length, onboardingDone: Object.values(body(response).tasks || {}).filter((task) => task.status === 'completed').length }),
        recovery: 'The record is read-only; repeat the read.',
      },
    ]),
  }),
  Object.freeze({
    id: 'schedule-capacity',
    title: 'Schedule capacity, a proposal and an approver',
    promise: 'See capacity now, test it under pressure, and put a plan in front of the person who must approve it, who cannot be the person who drafted it.',
    limits: Object.freeze([
      'The scheduling agent that drafts the proposal is rule-based today; a model drives it after step 7.10.8. The approval rule is real.',
    ]),
    steps: Object.freeze([
      {
        id: 'capacity-now', actor: 'registrar',
        say: 'Where the fall schedule stands today: sections, conflicts and how full the seats are.',
        screen: '#/registrar/scenario-gate', ask: null,
        request: () => ({ path: `/v1/schedule-optimizer/scenario?term=${SCENARIO_TERM}` }),
        check: (response) => {
          const data = body(response)
          return [
            ...is(response.status === 200, `the schedule scenario answered ${response.status}`),
            ...is(data.basis === 'observed', `expected an observed baseline, got ${data.basis}`),
            ...is(data.sections > 0 && data.assigned === data.sections, 'every section should be assigned'),
            ...is(data.hardViolations === 0, 'the baseline should have no hard conflicts'),
          ]
        },
        figure: (response) => {
          const data = body(response)
          return { basis: data.basis, term: data.term, sections: data.sections, assigned: data.assigned, hardViolations: data.hardViolations, seatUtilisationPct: data.seatUtilisationPct, sectionsOverCapacity: data.sectionsOverCapacity, seatsShort: data.seatsShort }
        },
        recovery: 'If the scenario is empty, restart the demo with --reset; the baseline is computed from the demonstration schedule.',
      },
      {
        id: 'capacity-under-pressure', actor: 'registrar',
        say: `Now ask what happens if demand is ${WHAT_IF_DEMAND} percent. This is a model, and it says so.`,
        screen: '#/registrar/scenario-gate', ask: null,
        request: () => ({ path: `/v1/schedule-optimizer/simulation?term=${SCENARIO_TERM}&demandPct=${WHAT_IF_DEMAND}` }),
        check: (response) => {
          const data = body(response)
          return [
            ...is(response.status === 200, `the simulation answered ${response.status}`),
            ...is(data.basis === 'modeled', `a what-if must be labelled modeled, got ${data.basis}`),
            ...is(data.demandPct === WHAT_IF_DEMAND, `expected demand ${WHAT_IF_DEMAND}, got ${data.demandPct}`),
            ...is(data.sectionsOverCapacity > 0 && data.seatsShort > 0, 'raising demand should put sections over capacity'),
          ]
        },
        figure: (response) => {
          const data = body(response)
          return { basis: data.basis, demandPct: data.demandPct, seatUtilisationPct: data.seatUtilisationPct, sectionsOverCapacity: data.sectionsOverCapacity, seatsShort: data.seatsShort, hardViolations: data.hardViolations }
        },
        recovery: 'The simulation never changes the schedule; repeat it freely.',
      },
      {
        id: 'propose-the-plan', actor: 'advisor',
        say: 'The scheduling agent drafts a plan for that demand and sends it for approval. It cannot approve its own work.',
        screen: null, ask: 'Plan the fall schedule for 120 percent demand',
        request: () => ({ method: 'POST', path: '/v1/schedule-optimizer/scenario-approval', body: { rationale: `Plan fall for ${WHAT_IF_DEMAND} percent demand`, payload: { term: SCENARIO_TERM, demandPct: WHAT_IF_DEMAND, roomOutage: null } } }),
        check: (response) => {
          const proposal = proposalOf(response)
          return [
            ...is(response.status === 202, `the plan answered ${response.status}`),
            ...is(proposal.status === 'awaiting_approval', `expected awaiting_approval, got ${proposal.status}`),
            ...is(proposal.decision?.requiredApprovals?.[0]?.role === 'registrar', 'the registrar should be the required approver'),
          ]
        },
        figure: (response) => ({ status: proposalOf(response).status, approverRole: proposalOf(response).decision?.requiredApprovals?.[0]?.role }),
        remember: (response, context) => { context.planId = proposalOf(response).id },
        recovery: 'If the plan is refused, check the person signed in; each attempt makes a new proposal.',
      },
      {
        id: 'self-approval-refused', actor: 'advisor',
        say: 'Try to approve it as the same person: the platform refuses. Separation of duties is enforced by the server, not by the screen.',
        screen: null, ask: null,
        request: (context) => ({ method: 'POST', path: `/v1/platform/proposals/${context.planId}/approve`, body: { rationale: 'Trying to approve my own plan' } }),
        check: (response) => [
          ...is(response.status === 403, `expected 403, got ${response.status}`),
          ...is(response.body?.error?.code === 'NOT_AN_APPROVER', `expected NOT_AN_APPROVER, got ${response.body?.error?.code}`),
        ],
        figure: (response) => ({ status: response.status, code: response.body?.error?.code }),
        recovery: 'This step is meant to be refused. If it is approved instead, stop the demo and report it: that would be a defect.',
      },
      {
        id: 'registrar-reads-plan', actor: 'registrar',
        say: 'The registrar opens the plan and sees exactly what is being asked.',
        screen: '#/registrar/scenario-gate', ask: null,
        request: (context) => ({ path: `/v1/platform/proposals/${context.planId}` }),
        check: (response) => [
          ...is(response.status === 200, `the plan answered ${response.status}`),
          ...is(proposalOf(response).status === 'awaiting_approval', 'the plan should still be waiting'),
          ...is(typeof proposalOf(response).revision === 'string', 'the plan should carry a revision'),
        ],
        remember: (response, context) => { context.planRevision = proposalOf(response).revision },
        recovery: 'If the plan is not found, run the propose step again.',
      },
      {
        id: 'registrar-approves', actor: 'registrar',
        say: 'The registrar approves with a reason. The decision is recorded against their name.',
        screen: null, ask: null,
        request: (context) => ({ method: 'POST', path: `/v1/platform/proposals/${context.planId}/approve`, body: { baseRevision: context.planRevision, rationale: `Approved: capacity plan for ${WHAT_IF_DEMAND} percent demand` } }),
        check: (response) => [
          ...is(response.status === 200, `approval answered ${response.status}`),
          ...is(proposalOf(response).status === 'approved', `expected approved, got ${proposalOf(response).status}`),
        ],
        figure: (response) => ({ status: proposalOf(response).status }),
        recovery: 'If approval says the plan changed, reopen it and approve the current version.',
      },
    ]),
  }),
])
