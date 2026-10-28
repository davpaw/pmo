import { createFlowDesignerWorkspace } from '@highered/flow-designer'
import { forecastCohort, recommendInterventions, twinSectionSeats, twinSupply } from '@highered/simulation'
import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool } from '../runtime.js'
import { recordCitation, twinCitation } from './evidence.js'

/**
 * The program-change flow: check degree fit first, then plan the next term and
 * assess aid and tuition from it. Each node is an agent capability.
 */
const { workspace: PROGRAM_CHANGE_WORKFLOW, errors } = createFlowDesignerWorkspace({
  id: 'program-change',
  title: 'Change of program',
  nodes: [
    { id: 'fit', label: 'Check degree fit', agentId: 'advising-agent', capability: 'program-fit' },
    { id: 'schedule', label: 'Plan the next term', agentId: 'registrar-agent', capability: 'term-schedule', retry: { attempts: 2, backoffMs: 0 } },
    { id: 'aid', label: 'Assess aid and tuition', agentId: 'financial-aid-agent', capability: 'aid-impact', retry: { attempts: 2, backoffMs: 0 } },
  ],
  edges: [
    { id: 'fit-schedule', source: 'fit', target: 'schedule' },
    { id: 'fit-aid', source: 'fit', target: 'aid' },
  ],
})
if (errors.length) throw new Error(`Program-change workflow is invalid: ${errors.join('; ')}`)
export { PROGRAM_CHANGE_WORKFLOW }

/**
 * Student success: the coordinator. It owns no academic or financial record
 * work; it runs the flow, asks the owning agents, and summarizes what they
 * found for the person who will decide.
 */
const CASE_STATUS = 'highered.support.case-status'
const EVENT_SEARCH = 'highered.campus-life.event-search'
const CLUB_DIRECTORY = 'highered.campus-life.club-directory'

export const studentSuccessAgent = defineAgent({
  id: 'student-success-agent',
  tools: [
    readTool(CASE_STATUS, ({ caseId = null } = {}, ctx) => ({
      data: { caseId, status: null },
      citations: [recordCitation(`case:${caseId ?? 'unknown'}`, 'Support case status (student support)')],
    })),
    readTool(EVENT_SEARCH, ({ query = '' } = {}, ctx) => ({
      data: { events: [] },
      citations: [recordCitation('campus-life:event-search', 'Campus events (campus life)')],
    })),
    readTool(CLUB_DIRECTORY, ({ query = '' } = {}, ctx) => ({
      data: { clubs: [] },
      citations: [recordCitation('campus-life:club-directory', 'Campus clubs (campus life)')],
    })),
  ],
  capabilities: {
    /**
     * Is the cohort on track to graduate on time? Forecasts it against the seats
     * that exist, ranks the sections that would help, and asks scheduling for
     * each. Only the forecast and the request are made here.
     */
    'capacity-watch': {
      handoffs: [{ agentId: 'scheduling-agent', capability: 'open-sections' }],
      run: async (ctx, { limit = 5 } = {}) => {
        const { twin, cohort: readCohort, calibration, catalog } = ctx.services
        const cohort = readCohort()
        const courseCredits = (courseId) => catalog.course(courseId)?.credits ?? 4
        const supply = twinSupply(twin)
        const forecast = forecastCohort({ cohort, supply, now: ctx.now(), courseCredits })
        const cohortFindings = { students: forecast.summary.students, onTrack: forecast.summary.onTrack, atRisk: forecast.summary.atRisk, supplyLimited: forecast.summary.supplyLimited }
        if (!forecast.summary.atRisk) {
          return { findings: { ...cohortFindings, interventions: [], requested: [] }, rationale: 'Every student in the cohort is on track with the seats that exist.' }
        }

        const plan = recommendInterventions({ forecast, cohort, supply, sectionSeats: twinSectionSeats(twin), calibration, courseCredits })
        const chosen = plan.interventions.slice(0, limit)
        const requested = []
        for (const item of chosen) {
          const outcome = await ctx.handoff('scheduling-agent', 'open-sections', {
            courseId: item.courseId, termId: item.termId, sectionsToOpen: item.sectionsToOpen, seatsPerSection: item.seatsPerSection, studentsBlocked: item.studentsBlocked,
          })
          requested.push(outcome.findings)
        }
        return {
          findings: {
            ...cohortFindings,
            interventions: chosen,
            cumulative: plan.cumulative,
            resolved: plan.resolved,
            calibrationFactor: plan.calibrationFactor,
            assumptions: forecast.assumptions,
            requested,
          },
          rationale: `${forecast.summary.atRisk} of ${forecast.summary.students} students would miss their deadline with the seats that exist. Opening ${chosen.map((item) => `${item.sectionsToOpen} ${item.courseId}`).join(', ')} brings that to ${plan.resolved.atRiskAfter}.`,
          citations: chosen.map((item) => twinCitation(`course:${item.courseId}`, `${item.courseId} seats and demand (institution twin)`)),
        }
      },
    },

    'program-change': {
      workflows: [PROGRAM_CHANGE_WORKFLOW],
      run: async (ctx, args) => {
        const result = await ctx.runWorkflow(PROGRAM_CHANGE_WORKFLOW, { args })
        if (result.status !== 'completed') {
          throw new AgentRuntimeError('WORKFLOW_FAILED', `Program-change flow ${result.status}${result.failed ? ` at ${result.failed.nodeId}: ${result.failed.message}` : ''}.`, { result })
        }
        const fit = result.outcomes.fit.fragment.findings
        const schedule = result.outcomes.schedule.fragment.findings
        const aid = result.outcomes.aid.fragment.findings
        const risks = [
          ...(fit.projection.meetsDeadline ? [] : ['graduation falls after the deadline']),
          ...(fit.projection.slackTerms === 0 ? ['no spare term before the deadline'] : []),
          ...(schedule.notOfferedCourseIds.length ? [`${schedule.notOfferedCourseIds.join(', ')} not offered next term`] : []),
          ...(schedule.waitlistCourseIds.length ? [`${schedule.waitlistCourseIds.join(', ')} would start on a waitlist`] : []),
          ...(aid.needsReview ? ['aid needs review'] : []),
          ...(aid.tuitionDeltaMinor > 0 ? ['remaining cost rises'] : []),
        ]
        return {
          findings: {
            studentId: args.studentId,
            fromProgramId: fit.fromProgramId,
            toProgramId: fit.toProgramId,
            graduationTerm: fit.projection.graduationTerm,
            meetsDeadline: fit.projection.meetsDeadline,
            risks,
            workflow: { status: result.status, completed: result.completed },
          },
          rationale: `Request to move ${args.studentId} from ${fit.fromProgramId} to ${fit.targetTitle}${args.deadline ? ` and finish by ${args.deadline}` : ''}.`,
        }
      },
    },
  },
})
