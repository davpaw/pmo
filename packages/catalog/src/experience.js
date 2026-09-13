/**
 * UI and AI interaction contract for catalog discovery.
 *
 * A catalog is primarily a decision-support surface: help a learner understand
 * an academic path, narrow viable choices, and compare consequences. It is not
 * a checkout or registration funnel. Consumers render the returned question as
 * one compact prompt, preserving room for the answer and the current decision.
 */

export const CATALOG_UI_PRINCIPLES = Object.freeze([
  'Show the current decision, its plain-language reason, and one next action; hide all other detail until requested.',
  'Use progressive disclosure for prerequisites, fees, meeting patterns, restrictions, and policy evidence.',
  'Keep search, filters, and comparison available, but do not pre-open filter panels or show dense tables by default.',
  'Use cost as transparent planning information, never as a checkout prompt.',
  'A student can hand an informed selection to registration, but catalog discovery does not reserve a seat or submit enrollment.',
])

export const CATALOG_AI_GUARDRAILS = Object.freeze([
  'Ask only one narrowing question per turn unless the learner explicitly asks to provide several preferences.',
  'Base suggestions on the published catalog release and state the requirement or preference that made each result relevant.',
  'Do not infer protected or financial facts. Ask for consent or direct the learner to an authorized workflow when they are needed.',
  'Present estimates as estimates, with included fees and exclusions; do not represent them as a bill, aid award, or payment request.',
  'Never claim registration, seat availability, eligibility approval, or final degree-audit satisfaction. Refer those outcomes to their owning service.',
])

export const CATALOG_DISCOVERY_INTENTS = Object.freeze([
  'understand_requirement',
  'find_course',
  'compare_options',
  'estimate_cost',
])

const question = (id, prompt, options, reason) => ({ id, prompt, options, reason })

/**
 * Choose the single highest-value follow-up for a catalog conversation.
 * This is deliberately deterministic: an AI provider may phrase the question,
 * but it must not decide to interrogate the learner with an unfocused form.
 */
export const getNextCatalogQuestion = ({
  intent,
  academicContext = {},
  selectedCourse,
  selectedSection,
} = {}) => {
  if (!intent || !CATALOG_DISCOVERY_INTENTS.includes(intent)) {
    return question(
      'catalog_intent',
      'What would you like to figure out?',
      [
        { id: 'understand_requirement', label: 'What counts toward my path?' },
        { id: 'find_course', label: 'Find a course to take next' },
        { id: 'compare_options', label: 'Compare course options' },
        { id: 'estimate_cost', label: 'Estimate a course cost' },
      ],
      'The catalog should first learn the learner’s decision, not collect every preference.',
    )
  }

  const plans = academicContext.academicPlans || []
  if (!plans.length && intent !== 'find_course') {
    return question(
      'academic_path',
      'Which program, major, minor, or credential should I use?',
      [],
      'Requirement and program-level fees cannot be explained without an academic path.',
    )
  }

  if ((intent === 'find_course' || intent === 'compare_options') && !academicContext.targetTerm) {
    return question(
      'target_term',
      'Which term are you planning for?',
      [],
      'Offering availability and meeting patterns are term-specific.',
    )
  }

  if (intent === 'estimate_cost' && !selectedCourse) {
    return question(
      'cost_course',
      'Which course would you like an estimate for?',
      [],
      'Course, section, and program relations can all affect an estimate.',
    )
  }

  if (intent === 'estimate_cost' && selectedCourse && !selectedSection) {
    return question(
      'cost_section',
      'Would you like to use a specific section, or see the course-level estimate?',
      [
        { id: 'specific_section', label: 'Choose a section' },
        { id: 'course_only', label: 'Use course-level estimate' },
      ],
      'A section can add lab, clinical, materials, or modality fees.',
    )
  }

  return null
}

/** A compact UI state—no registration, billing, or payment action is offered. */
export const buildCatalogDiscoveryView = (input = {}) => ({
  nextQuestion: getNextCatalogQuestion(input),
  visibleSections: input.selectedCourse
    ? ['course_summary', 'fit_reason', 'cost_estimate']
    : ['discovery_prompt'],
  downstreamActions: input.selectedCourse
    ? ['save_for_plan', 'share_with_advisor', 'open_registration_when_ready']
    : [],
  excludedActions: ['reserve_seat', 'submit_registration', 'pay_now'],
})
