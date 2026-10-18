import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool, stepTool } from '../runtime.js'
import { twinCitation } from './evidence.js'

const COURSE_DETAIL = 'highered.catalog.course-detail'
const PLANNING_INPUT = 'highered.schedule-optimizer.planning-input'

const PRESSURED = ['tight', 'full', 'over']
const FULL = ['full', 'over']

/** Scheduling and catalog: what is offered, and how much room there is. */
export const schedulingAgent = defineAgent({
  id: 'scheduling-agent',
  tools: [
    readTool(COURSE_DETAIL, ({ courseId }, ctx) => {
      const course = ctx.services.twin.getEntity({ type: 'course', id: courseId })
      const demand = course?.derived.sectionDemand
      return {
        data: {
          courseId,
          known: Boolean(course),
          title: course?.attributes.title ?? null,
          seats: demand?.seats ?? null,
          demand: demand?.demand ?? 0,
          remaining: demand?.remaining ?? null,
          status: demand?.status ?? 'unknown',
        },
        citations: [twinCitation(`course:${courseId}`, `${courseId} seats and demand (institution twin)`)],
      }
    }),
    stepTool(PLANNING_INPUT, (payload) => (Array.isArray(payload.courseIds) && payload.courseIds.length ? [] : ['courseIds are required'])),
  ],

  capabilities: {
    /** Seat pressure for a set of courses. Tight or full courses become an input to the optimizer. */
    'section-capacity': async (ctx, { courseIds = [] }) => {
      if (!Array.isArray(courseIds)) throw new AgentRuntimeError('ARGS_INVALID', 'courseIds must be an array.')
      const courses = []
      for (const courseId of courseIds) courses.push(await ctx.read(COURSE_DETAIL, { courseId }))
      const pressured = courses.filter((course) => PRESSURED.includes(course.status))
      const full = courses.filter((course) => FULL.includes(course.status))
      if (pressured.length) {
        ctx.step(PLANNING_INPUT, {
          courseIds: pressured.map((course) => course.courseId),
          reason: 'seat demand is at or near capacity',
          observed: pressured.map(({ courseId, seats, demand, status }) => ({ courseId, seats, demand, status })),
        }, { summary: `Add ${pressured.map((course) => course.courseId).join(', ')} to optimizer planning inputs` })
      }
      return {
        findings: { courses, pressuredCourseIds: pressured.map((course) => course.courseId), fullCourseIds: full.map((course) => course.courseId) },
        rationale: pressured.length ? `Seats are tight or full for ${pressured.map((course) => course.courseId).join(', ')}.` : '',
      }
    },
  },
})
