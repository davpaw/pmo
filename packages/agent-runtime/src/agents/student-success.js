import { createFlowDesignerWorkspace } from '@highered/flow-designer'
import { AgentRuntimeError } from '../errors.js'
import { defineAgent } from '../runtime.js'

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
export const studentSuccessAgent = defineAgent({
  id: 'student-success-agent',
  capabilities: {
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
