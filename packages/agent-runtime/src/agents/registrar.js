import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool, stepTool } from '../runtime.js'
import { recordCitation, twinCitation } from './evidence.js'

const COURSE_SEARCH = 'highered.registration.course-search'
const SCHEDULE = 'highered.registration.schedule'
const SCHEDULE_PLAN = 'highered.registration.schedule-plan'
const TRANSCRIPT = 'highered.records.transcript'
const ATTENDANCE = 'highered.records.attendance'

/** Registrar: which sections exist for the courses a student needs, and the plan for their next term. */
export const registrarAgent = defineAgent({
  id: 'registrar-agent',
  tools: [
    readTool(SCHEDULE, ({ studentId = null } = {}, ctx) => {
      const sections = ctx.services.twin.related ? [] : []
      return { data: { studentId, sections }, citations: [twinCitation(`schedule:${studentId ?? 'unknown'}`, 'Student schedule (institution twin)')] }
    }),
    readTool(COURSE_SEARCH, ({ courseIds = [] }, ctx) => ({
      data: courseIds.map((courseId) => {
        const sections = ctx.services.twin.related({ type: 'course', id: courseId }, 'offered_as')
        return { courseId, sectionIds: sections.map((section) => section.id), offered: sections.length > 0 }
      }),
      citations: [twinCitation(`sections:${courseIds.join(',')}`, 'Sections offered (institution twin)')],
    })),
    readTool(TRANSCRIPT, ({ studentId = null } = {}, ctx) => ({
      data: { studentId, attempts: ctx.services.records.attempts(studentId) },
      citations: [recordCitation(`transcript:${studentId ?? 'unknown'}`, 'Student transcript (records)')],
    })),
    readTool(ATTENDANCE, ({ studentId = null, courseId = null } = {}, ctx) => ({
      data: { studentId, courseId, records: [] },
      citations: [recordCitation(`attendance:${studentId ?? 'unknown'}`, 'Attendance history (records)')],
    })),
    stepTool(SCHEDULE_PLAN, (payload) => (Array.isArray(payload.courseIds) && payload.courseIds.length ? [] : ['courseIds are required'])),
  ],

  capabilities: {
    /**
     * The next term's plan for a program change: the courses that have sections,
     * which of them are full, and which cannot be taken yet. Capacity comes from
     * the scheduling agent.
     */
    'term-schedule': {
      handoffs: [{ agentId: 'scheduling-agent', capability: 'section-capacity' }],
      run: async (ctx, args) => {
        const fit = ctx.upstream.fit?.findings
        const studentId = args.studentId
        const courseIds = args.courseIds ?? fit?.firstTermCourseIds
        const term = args.term ?? fit?.nextTerm ?? null
        if (!courseIds) throw new AgentRuntimeError('UPSTREAM_REQUIRED', 'term-schedule needs courseIds or the degree-fit result.')

        const search = await ctx.read(COURSE_SEARCH, { courseIds })
        const offered = search.filter((item) => item.offered).map((item) => item.courseId)
        const notOffered = search.filter((item) => !item.offered).map((item) => item.courseId)
        const capacity = offered.length ? await ctx.handoff('scheduling-agent', 'section-capacity', { courseIds: offered }) : null
        const waitlist = capacity?.findings.fullCourseIds ?? []

        if (offered.length) {
          ctx.step(SCHEDULE_PLAN, { studentId, term, courseIds: offered, waitlistCourseIds: waitlist }, {
            summary: `Plan ${offered.join(', ')} for ${term ?? 'the next term'}`,
          })
        }
        return {
          findings: { term, requestedCourseIds: courseIds, offeredCourseIds: offered, notOfferedCourseIds: notOffered, waitlistCourseIds: waitlist },
          rationale: `For ${term ?? 'the next term'}, ${offered.length} of ${courseIds.length} courses have sections${notOffered.length ? `; ${notOffered.join(', ')} ${notOffered.length === 1 ? 'is' : 'are'} not offered yet` : ''}${waitlist.length ? `; ${waitlist.join(', ')} would start on a waitlist` : ''}.`,
        }
      },
    },
  },
})
