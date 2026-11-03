import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool, stepTool } from '../runtime.js'
import { catalogCitation, twinCitation } from './evidence.js'

const COURSE_DETAIL = 'highered.catalog.course-detail'
const CATALOG_COURSE_SEARCH = 'highered.catalog.course-search'
const CATALOG_PROGRAM_CATALOG = 'highered.catalog.program-catalog'
const SCENARIO = 'highered.schedule-optimizer.scenario'
const SIMULATION = 'highered.schedule-optimizer.simulation'
const PLANNING_INPUT = 'highered.schedule-optimizer.planning-input'

const PRESSURED = ['tight', 'full', 'over']
const FULL = ['full', 'over']

/** Scheduling and catalog: what is offered, and how much room there is. */
export const schedulingAgent = defineAgent({
  id: 'scheduling-agent',
  tools: [
    readTool(CATALOG_COURSE_SEARCH, ({ query = '' } = {}, ctx) => ({
      data: { courses: ctx.services.twin.entities('course').map((course) => ({ id: course.id, title: course.attributes?.title ?? null })) },
      citations: [catalogCitation('catalog:course-search', 'Catalog courses (institution twin)')],
    })),
    readTool(CATALOG_PROGRAM_CATALOG, ({ query = '' } = {}, ctx) => ({
      data: { programs: ctx.services.twin.entities('program').map((program) => ({ id: program.id, title: program.attributes?.title ?? null })) },
      citations: [catalogCitation('catalog:program-catalog', 'Catalog programs (institution twin)')],
    })),
    readTool(SCENARIO, ({ scenarioId = null } = {}, ctx) => ({
      data: { scenarioId, scenario: null },
      citations: [twinCitation('schedule-optimizer:scenario', 'Schedule scenario (schedule optimizer)')],
    })),
    readTool(SIMULATION, ({ scenarioId = null } = {}, ctx) => ({
      data: { scenarioId, result: null },
      citations: [twinCitation('schedule-optimizer:simulation', 'Schedule simulation (schedule optimizer)')],
    })),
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

    /**
     * Ask for more sections of one course in one term. The request goes to the
     * optimizer's planning input and the registrar; nothing is opened here.
     */
    'open-sections': async (ctx, { courseId, termId, sectionsToOpen, seatsPerSection = null, studentsBlocked = null }) => {
      if (!courseId || !termId) throw new AgentRuntimeError('ARGS_INVALID', 'courseId and termId are required.')
      if (!Number.isInteger(sectionsToOpen) || sectionsToOpen < 1) throw new AgentRuntimeError('ARGS_INVALID', 'sectionsToOpen must be a positive whole number.')
      const course = await ctx.read(COURSE_DETAIL, { courseId })
      if (!course.known) throw new AgentRuntimeError('COURSE_UNKNOWN', `No course ${courseId}.`)
      if (course.seats === null) throw new AgentRuntimeError('NOT_SCHEDULED', `${courseId} has no section to open another of.`)
      ctx.step(PLANNING_INPUT, {
        courseIds: [courseId],
        termId,
        sectionsToOpen,
        seatsPerSection,
        studentsBlocked,
        reason: 'students need this course to finish on time and the seats run out',
        observed: { seats: course.seats, demand: course.demand, status: course.status },
      }, { summary: `Open ${sectionsToOpen} more section${sectionsToOpen === 1 ? '' : 's'} of ${courseId} for ${termId}` })
      return {
        findings: { courseId, termId, sectionsToOpen, seatsPerSection, studentsBlocked },
        rationale: `Open ${sectionsToOpen} more section${sectionsToOpen === 1 ? '' : 's'} of ${courseId} for ${termId}${studentsBlocked ? ` to seat ${studentsBlocked} students who would otherwise be turned away` : ''}.`,
        citations: [twinCitation(`course:${courseId}`, `${courseId} seats and demand (institution twin)`)],
      }
    },
  },
})
