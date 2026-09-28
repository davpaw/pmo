/**
 * Shared interview contract for student schedule construction.
 *
 * It produces planning drafts only. Registration remains the downstream
 * owner of prerequisites, inventory, enrollment, and payment decisions.
 */
import { buildRequirementDrivenCourseOptions, evaluateAcademicPlanProgress } from './program-requirements.js'
import { applyNextTermPlanModification, buildNextTermPlans, validateSelectedScheduleSections } from './next-term-plans.js'

export const SCHEDULE_CONSTRUCTION_MODES = Object.freeze(['auto', 'guided', 'nlp'])

const clone = (value) => JSON.parse(JSON.stringify(value))
const attemptsFor = (student = {}) => [...(student.academicHistory?.attempts || []), ...(student.attempts || [])]
const openSectionsFor = (course = {}) => (course.sections || []).filter((section) => String(section.availability || 'open').toLowerCase() !== 'closed' && Number(section.openSeats ?? 1) > 0)
const plannedAttempts = (selections = []) => selections.map((selection) => ({ courseId: selection.course.id, credits: selection.course.credits, status: 'planned' }))

const buildGuidedStep = ({ academicPlan, student, courseOptions, selections }) => {
  const progress = evaluateAcademicPlanProgress({ academicPlan, attempts: [...attemptsFor(student), ...plannedAttempts(selections)] })
  const current = progress.requirements.find((requirement) => !requirement.satisfied) || null
  const suggestions = current
    ? courseOptions.filter((course) => course.requirementIds.includes(current.requirementId))
      .map((course) => ({ ...course, sections: openSectionsFor(course) }))
      .filter((course) => course.sections.length)
    : []
  return { progress, current, suggestions }
}

/** Start an auto, guided, or NLP-driven schedule-construction interview. */
export const createScheduleConstructionInterview = ({
  mode = 'auto', student = {}, academicPlan, catalogRelease, constraints = {}, targetCredits = 12, selected = [],
} = {}) => {
  if (!SCHEDULE_CONSTRUCTION_MODES.includes(mode)) return { interview: null, errors: ['mode is invalid'] }
  const options = buildRequirementDrivenCourseOptions({ catalogRelease, academicPlans: [academicPlan], attempts: attemptsFor(student) })
  if (options.errors.length) return { interview: null, errors: options.errors }
  const selectionErrors = validateSelectedScheduleSections({ selections: selected, student, constraints })
  if (selectionErrors.length) return { interview: null, errors: selectionErrors }
  const guided = buildGuidedStep({ academicPlan, student, courseOptions: options.courseOptions, selections: selected })
  const auto = mode === 'auto'
    ? buildNextTermPlans({ courseOptions: options.courseOptions, student, constraints, targetCredits, minimumCredits: Math.min(targetCredits, 3), planCount: 3 })
    : null
  return {
    interview: {
      mode,
      state: guided.current ? 'in_progress' : 'complete',
      academicPlan: { id: academicPlan.id, title: academicPlan.title, programId: academicPlan.programId },
      targetCredits,
      constraints: clone(constraints),
      selected: clone(selected),
      requirementProgress: guided.progress.requirements,
      currentRequirement: guided.current,
      suggestions: guided.suggestions,
      autoPlans: auto?.plans || [],
      autoMessage: auto?.message || null,
      policy: 'Planning draft only. Registration validates the selected sections before enrollment.',
      _context: { student: clone(student), academicPlan: clone(academicPlan), catalogRelease: clone(catalogRelease), courseOptions: clone(options.courseOptions) },
    },
    errors: [],
  }
}

/** Select one viable section for the currently presented requirement, then advance the interview. */
export const selectGuidedScheduleOption = ({ interview, courseId, sectionId } = {}) => {
  if (interview?.mode !== 'guided') return { interview: null, errors: ['guided mode is required to select an option'] }
  const course = (interview.suggestions || []).find((item) => item.id === courseId)
  const section = course?.sections.find((item) => item.id === sectionId)
  if (!course || !section) return { interview: null, errors: ['selected section is not a suggestion for the current requirement'] }
  return createScheduleConstructionInterview({
    mode: 'guided', student: interview._context.student, academicPlan: interview._context.academicPlan, catalogRelease: interview._context.catalogRelease,
    constraints: interview.constraints, targetCredits: interview.targetCredits, selected: [...interview.selected, { course, section }],
  })
}

/** Apply a bounded NLP preference turn; unresolved language becomes one explicit question. */
export const advanceScheduleConstructionNlp = ({ interview, message = '' } = {}) => {
  if (interview?.mode !== 'nlp') return { interview: null, response: null, errors: ['nlp mode is required for a language turn'] }
  const modification = applyNextTermPlanModification({ constraints: interview.constraints, message })
  const next = createScheduleConstructionInterview({
    mode: 'nlp', student: interview._context.student, academicPlan: interview._context.academicPlan, catalogRelease: interview._context.catalogRelease,
    constraints: modification.constraints, targetCredits: interview.targetCredits, selected: interview.selected,
  })
  return next.errors.length ? { interview: null, response: null, errors: next.errors } : {
    interview: next.interview,
    response: {
      changes: modification.changes,
      question: modification.unresolved[0] || null,
      message: modification.changes.length ? `Updated: ${modification.changes.join('; ')}.` : modification.unresolved[0] || 'What schedule constraint should I change?',
    },
    errors: [],
  }
}
