import { evaluateAcademicPlanProgress } from '@highered/catalog'
import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool, stepTool } from '../runtime.js'
import { projectGraduation } from '@highered/simulation'
import { DEFAULT_REVIEW_RULES } from '@highered/programs'
import { catalogCitation, recordCitation, sum, twinCitation, unique } from './evidence.js'

const DEGREE_PROGRESS = 'highered.academics.degree-progress'
const COURSE_FIT = 'highered.academics.course-fit'
const ACADEMIC_PLAN = 'highered.academics.academic-plan'
const PROGRAM_DETAILS = 'highered.programs.program-details'
const CURRICULUM_MAP = 'highered.programs.curriculum-map'
const REQUIREMENT_CHANGE = 'highered.programs.requirement-change'

const COURSE_CREDITS_FALLBACK = 4

/** Advising and curriculum: what a program requires, and what a student still owes it. */
export const advisingAgent = defineAgent({
  id: 'advising-agent',
  tools: [
    readTool(PROGRAM_DETAILS, ({ programId }, ctx) => {
      const program = ctx.services.twin.getEntity({ type: 'program', id: programId })
      if (!program) throw new AgentRuntimeError('PROGRAM_UNKNOWN', `No program ${programId}.`)
      return {
        data: { id: program.id, title: program.attributes.title, type: program.attributes.type },
        citations: [twinCitation(`program:${programId}`, `${program.attributes.title} (institution twin)`)],
      }
    }),

    readTool(COURSE_FIT, ({ courseId, programId = null } = {}, ctx) => {
      const course = ctx.services.catalog.course(courseId)
      return {
        data: { courseId, title: course?.title ?? null, credits: course?.credits ?? null, counts: null, prerequisite: null },
        citations: [catalogCitation(`course:${courseId}`, `${courseId} course fit (catalog)`)],
      }
    }),

    readTool(DEGREE_PROGRESS, ({ studentId, programId }, ctx) => {
      const plan = ctx.services.catalog.academicPlan(programId)
      if (!plan) throw new AgentRuntimeError('PROGRAM_UNKNOWN', `No academic plan for ${programId}.`)
      const attempts = ctx.services.records.attempts(studentId)
      const progress = evaluateAcademicPlanProgress({ academicPlan: plan, attempts })
      if (progress.errors.length) throw new AgentRuntimeError('PLAN_INVALID', progress.errors.join('; '))
      const remainingCourseIds = unique(progress.requirements
        .filter((requirement) => requirement.type !== 'credit_minimum' && !requirement.satisfied)
        .flatMap((requirement) => requirement.eligibleCourseIds.slice(0, requirement.remainingCourses)))
      const courseCredits = sum(remainingCourseIds.map((id) => ctx.services.catalog.course(id)?.credits ?? COURSE_CREDITS_FALLBACK))
      const creditRequirement = progress.requirements.find((requirement) => requirement.type === 'credit_minimum')
      const earnedCredits = sum(attempts.filter((attempt) => attempt.status === 'completed').map((attempt) => attempt.credits))
      return {
        data: {
          programId,
          title: plan.title,
          complete: progress.complete,
          remainingCourseIds,
          earnedCredits,
          programCredits: creditRequirement?.minimumCredits ?? earnedCredits + courseCredits,
          // the required courses are part of the overall total, so the larger of the two governs
          remainingCredits: Math.max(courseCredits, creditRequirement?.remainingCredits ?? 0),
          requirements: progress.requirements.map(({ requirementId, label, satisfied, remainingCourses, remainingCredits }) => ({ requirementId, label, satisfied, remainingCourses, remainingCredits })),
        },
        citations: [
          catalogCitation(`academic-plan:${programId}`, `${plan.title} requirements, catalog release ${plan.catalogReleaseId}`),
          recordCitation(`attempts:${studentId}`, 'Completed coursework on the student record'),
        ],
      }
    }),

    readTool(CURRICULUM_MAP, ({ revisionId, rules = DEFAULT_REVIEW_RULES }, ctx) => {
      const report = ctx.services.programs.impactReport(revisionId, rules)
      if (!report) throw new AgentRuntimeError('REVISION_UNKNOWN', `No curriculum revision ${revisionId}.`)
      return {
        data: report,
        citations: [catalogCitation(`revision:${revisionId}`, `${report.majorName} change, catalog release ${report.catalogReleaseId}, modeled impact as counts only`)],
      }
    }),

    stepTool(REQUIREMENT_CHANGE, (payload) => [
      ...(payload.revisionId ? [] : ['revisionId is required']),
      ...(payload.approverRole ? [] : ['approverRole is required']),
    ]),

    stepTool(ACADEMIC_PLAN, (payload) => [
      ...(payload.studentId ? [] : ['studentId is required']),
      ...(payload.toProgramId ? [] : ['toProgramId is required']),
    ]),
  ],

  capabilities: {
    /**
     * What a curriculum revision would newly require, and who reviews it under
     * the rule given (the dean's escalation point is a setting, so the caller
     * passes the one in force). Prepares the change for review; never approves it.
     */
    'revision-impact': async (ctx, { revisionId, rules = DEFAULT_REVIEW_RULES }) => {
      const report = await ctx.read(CURRICULUM_MAP, { revisionId, rules })
      if (report.status === 'approved') throw new AgentRuntimeError('REVISION_CLOSED', `${revisionId} is already approved.`)
      ctx.step(REQUIREMENT_CHANGE, {
        revisionId, majorName: report.majorName, courseId: report.courseId, catalogReleaseId: report.catalogReleaseId,
        newlyRequired: report.counts.newlyRequired, approverRole: report.approval.approverRole, escalated: report.approval.escalated,
      }, { summary: `Send ${report.majorName} change for review by the ${report.approval.escalated ? 'dean' : 'curriculum committee'}` })
      return {
        findings: { ...report, modeled: true },
        rationale: `${report.approval.reason} The count is modeled against catalog release ${report.catalogReleaseId} and shows no students by name.`,
      }
    },

    /**
     * Can the student move to `toProgramId` and still finish on time? Reads the
     * program, audits the student against it, and prepares the plan change.
     */
    'program-fit': async (ctx, { studentId, toProgramId, deadline = null, creditsPerTerm = 15 }) => {
      const student = ctx.services.twin.getEntity({ type: 'student', id: studentId })
      if (!student) throw new AgentRuntimeError('STUDENT_UNKNOWN', `No student ${studentId}.`)
      const fromProgramId = student.derived.program?.programId ?? null
      if (fromProgramId === toProgramId) throw new AgentRuntimeError('NO_CHANGE', `${studentId} already pursues ${toProgramId}.`)

      const target = await ctx.read(PROGRAM_DETAILS, { programId: toProgramId })
      const progress = await ctx.read(DEGREE_PROGRESS, { studentId, programId: toProgramId })
      const projection = projectGraduation({ now: ctx.now(), remainingCredits: progress.remainingCredits, creditsPerTerm, deadline })

      // the first term's load, taken in requirement order
      const firstTermCourseIds = []
      let load = 0
      for (const id of progress.remainingCourseIds) {
        const credits = ctx.services.catalog.course(id)?.credits ?? COURSE_CREDITS_FALLBACK
        if (load + credits > projection.creditsPerTerm) break
        firstTermCourseIds.push(id)
        load += credits
      }

      ctx.step(ACADEMIC_PLAN, {
        studentId,
        fromProgramId,
        toProgramId,
        plannedCourseIds: progress.remainingCourseIds,
        remainingCredits: progress.remainingCredits,
        termsNeeded: projection.termsNeeded,
        deadline,
        projectedGraduationTerm: projection.graduationTerm?.label ?? null,
        creditsPerTerm: projection.creditsPerTerm,
      }, { summary: `Move ${studentId} from ${fromProgramId ?? 'no program'} to ${target.title}` })

      const verdict = !deadline ? '' : projection.meetsDeadline
        ? ` That is on or before the ${deadline} deadline${projection.slackTerms === 0 ? ' with no spare term' : ''}.`
        : ` That is after the ${deadline} deadline.`
      return {
        findings: {
          studentId,
          fromProgramId,
          toProgramId,
          targetTitle: target.title,
          deadline,
          remainingCourseIds: progress.remainingCourseIds,
          remainingCredits: progress.remainingCredits,
          earnedCredits: progress.earnedCredits,
          programCredits: progress.programCredits,
          firstTermCourseIds,
          nextTerm: projection.terms[0]?.label ?? null,
          projection: {
            creditsPerTerm: projection.creditsPerTerm,
            termsNeeded: projection.termsNeeded,
            graduationTerm: projection.graduationTerm?.label ?? null,
            graduationEndsOn: projection.graduationTerm?.endsOn ?? null,
            meetsDeadline: projection.meetsDeadline,
            slackTerms: projection.slackTerms,
          },
        },
        rationale: `Switching to ${target.title} leaves ${progress.remainingCourseIds.length} required courses and ${progress.remainingCredits} credits; at ${projection.creditsPerTerm} credits a term that is ${projection.termsNeeded} terms, finishing ${projection.graduationTerm?.label ?? 'now'}.${verdict}`,
        citations: [twinCitation(`student:${studentId}`, 'Current program (institution twin)')],
      }
    },
  },
})
