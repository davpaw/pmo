import { buildAIRouterContext, buildAIRouterRequest } from '../contracts/ai-router.js'

export const IM_INTERVIEW_FIELDS = [
  'dependency_status',
  'household_income',
  'household_size',
  'residency',
  'enrollment_load',
  'program_cost',
  'estimated_family_contribution',
  'special_circumstances',
  'verification_status',
  'documents_needed',
  'aid_tracking_notes',
]

const IM_INTERVIEW_PROMPTS = {
  dependency_status: {
    field: 'dependency_status',
    prompt: 'To start, are you considered a dependent or independent student for financial aid purposes?',
    followUp: 'That helps us understand which household information belongs in the Institutional Methodology baseline.',
  },
  household_income: {
    field: 'household_income',
    prompt: 'What is your household income range or the best estimate you can provide for the current aid year?',
    followUp: 'Thanks. I’ll use that as part of the household contribution picture and keep it in the IM baseline.',
  },
  household_size: {
    field: 'household_size',
    prompt: 'How many people are in your household, including anyone you support financially?',
    followUp: 'That supports the household size factor in the Institutional Methodology assessment.',
  },
  residency: {
    field: 'residency',
    prompt: 'Which residency classification applies to you for tuition and aid purposes?',
    followUp: 'That will help us separate resident, commuter, and nonresident considerations from the need assessment.',
  },
  enrollment_load: {
    field: 'enrollment_load',
    prompt: 'Are you attending full-time, three-quarter time, half-time, or another enrollment load?',
    followUp: 'That helps us align the aid profile with the expected attendance and budget assumptions.',
  },
  program_cost: {
    field: 'program_cost',
    prompt: 'What is the current estimated cost of attendance for your program or enrollment plan?',
    followUp: 'I’ll use that with the expected family contribution and need estimate to shape the review.',
  },
  estimated_family_contribution: {
    field: 'estimated_family_contribution',
    prompt: 'If you have a rough estimate, what is your expected family contribution for this aid year?',
    followUp: 'That gives us a baseline check against the IM need calculation and any required follow-up.',
  },
  special_circumstances: {
    field: 'special_circumstances',
    prompt: 'Are there any special circumstances we should know about, like job loss, medical expenses, caregiving, or unusual household changes?',
    followUp: 'I’ll note those carefully because they may affect the Institutional Methodology review and next-step routing.',
  },
  verification_status: {
    field: 'verification_status',
    prompt: 'Are you already selected for verification, or do we need to check whether your file has a verification flag?',
    followUp: 'That determines whether we route to document follow-up or continue with the standard aid review.',
  },
  documents_needed: {
    field: 'documents_needed',
    prompt: 'Which documents are ready, and which ones still need to be submitted for the aid file?',
    followUp: 'I’ll use that to create a clear checklist and keep the review moving without missing required items.',
  },
  aid_tracking_notes: {
    field: 'aid_tracking_notes',
    prompt: 'Is there anything else the aid office should know about your situation before we proceed with the review?',
    followUp: 'Thanks. I’ll record that in the interview notes and route any critical follow-up to the right campus team.',
  },
}

export const createIMBaselineInterview = ({
  studentId = 'student-unknown',
  studentName = 'student',
  aidYear = '2026-27',
  status = 'in_progress',
  steps = IM_INTERVIEW_FIELDS,
  currentStepIndex = 0,
  answers = {},
  skippedFields = [],
  notes = [],
} = {}) => {
  const orderedSteps = steps.map((field, index) => ({
    id: `im-step-${index + 1}`,
    field,
    ...IM_INTERVIEW_PROMPTS[field],
    order: index + 1,
  }))

  const interview = {
    id: 'im-baseline-interview',
    studentId,
    studentName,
    aidYear,
    status,
    title: 'Institutional Methodology baseline interview',
    summary: `A conversational aid interview for ${studentName} to collect the baseline facts needed for the campus Institutional Methodology review.`,
    steps: orderedSteps,
    currentStepIndex: Math.min(Math.max(currentStepIndex, 0), Math.max(orderedSteps.length - 1, 0)),
    answers: { ...answers },
    skippedFields: [...new Set(skippedFields)],
    notes: [
      'Use conversational, supportive language and ask one question at a time.',
      'If the student is unsure, allow them to say “prefer not to answer” or “I need more time.”',
      'Use AIRouter to retrieve missing facts and escalate to support when a document or review dependency is blocking.',
      ...notes,
    ],
    recordAnswer(field, value, { addNote = true, advance = true } = {}) {
      const step = orderedSteps.find((item) => item.field === field)
      if (!step) {
        throw new Error(`Unknown IM interview field: ${field}`)
      }

      this.answers[field] = value
      if (this.skippedFields.includes(field)) {
        this.skippedFields = this.skippedFields.filter((item) => item !== field)
      }

      if (addNote) {
        this.notes.push(`Recorded ${field}: ${String(value)}`)
      }

      if (advance) {
        const nextIndex = this.currentStepIndex + 1
        this.currentStepIndex = Math.min(nextIndex, Math.max(orderedSteps.length - 1, 0))
      }

      this.completion = {
        collected: Object.keys(this.answers).length,
        total: orderedSteps.length,
        percent: Math.round((Object.keys(this.answers).length / orderedSteps.length) * 100),
      }

      return this
    },
    goBack(steps = 1) {
      const amount = Math.max(0, Number(steps) || 0)
      this.currentStepIndex = Math.max(0, this.currentStepIndex - amount)
      this.notes.push(`Returned ${amount} step(s) in the IM interview.`)
      return this
    },
    skipCurrentStep(note = 'Skipped by student request.') {
      const currentStep = orderedSteps[this.currentStepIndex]
      if (!currentStep) {
        return this
      }

      this.skippedFields = [...new Set([...this.skippedFields, currentStep.field])]
      this.notes.push(`Skipped ${currentStep.field}: ${note}`)
      this.currentStepIndex = Math.min(this.currentStepIndex + 1, Math.max(orderedSteps.length - 1, 0))
      this.completion = {
        collected: Object.keys(this.answers).length,
        total: orderedSteps.length,
        percent: Math.round((Object.keys(this.answers).length / orderedSteps.length) * 100),
      }
      return this
    },
    saveState() {
      return {
        id: this.id,
        studentId: this.studentId,
        studentName: this.studentName,
        aidYear: this.aidYear,
        status: this.status,
        title: this.title,
        summary: this.summary,
        currentStepIndex: this.currentStepIndex,
        answers: { ...this.answers },
        skippedFields: [...this.skippedFields],
        notes: [...this.notes],
        steps: orderedSteps.map((step) => ({ ...step })),
        completion: { ...this.completion },
        savedAt: new Date().toISOString(),
      }
    },
    resume() {
      return resumeIMBaselineInterview(this.saveState())
    },
  }

  interview.completion = {
    collected: Object.keys(interview.answers).length,
    total: orderedSteps.length,
    percent: Math.round((Object.keys(interview.answers).length / orderedSteps.length) * 100),
  }

  return interview
}

export const resumeIMBaselineInterview = (savedState = {}) => {
  const state = savedState && typeof savedState === 'object' ? savedState : {}
  const restored = createIMBaselineInterview({
    studentId: state.studentId || 'student-unknown',
    studentName: state.studentName || 'student',
    aidYear: state.aidYear || '2026-27',
    status: state.status || 'in_progress',
    steps: Array.isArray(state.steps) && state.steps.length > 0
      ? state.steps.map((step) => step.field || step.id)
      : IM_INTERVIEW_FIELDS,
    currentStepIndex: Number.isInteger(state.currentStepIndex) ? state.currentStepIndex : 0,
    answers: state.answers || {},
    skippedFields: Array.isArray(state.skippedFields) ? state.skippedFields : [],
    notes: Array.isArray(state.notes) ? state.notes : [],
  })

  restored.status = state.status || restored.status
  restored.id = state.id || restored.id
  restored.title = state.title || restored.title
  restored.summary = state.summary || restored.summary
  restored.completion = {
    collected: Object.keys(restored.answers).length,
    total: restored.steps.length,
    percent: Math.round((Object.keys(restored.answers).length / restored.steps.length) * 100),
  }

  return restored
}

export const buildIMInterviewAIRouterRequest = ({
  field = 'dependency_status',
  student = {},
  answers = {},
  questionOverride,
} = {}) => {
  const promptConfig = IM_INTERVIEW_PROMPTS[field] || IM_INTERVIEW_PROMPTS.dependency_status
  const question = questionOverride || promptConfig.prompt
  const task = ['billing_help', 'advising_intake', 'registration_guidance'].includes(field) ? 'billing_help' : 'billing_help'

  const request = buildAIRouterRequest({
    operation: 'student_case_triage',
    task,
    reason: 'Collect missing Institutional Methodology baseline data during the aid interview and identify the next student-safe follow-up.',
    systemPrompt: `You are the HigherEd Institutional Methodology interview assistant. Use conversational, supportive language. Collect the missing baseline data for financial aid review without asking for unrelated information. The Institutional Methodology model should be treated as the internal needs assessment baseline, while FAFSA or other provider data remains an external input. Ask for one missing fact at a time, confirm the answer, and then suggest the next approved action or document follow-up.`,
    history: [
      {
        role: 'user',
        content: question,
      },
      {
        role: 'assistant',
        content: `I’m collecting the Institutional Methodology baseline and will summarize the relevant answer steps for the aid review as we go.`,
      },
      // Raw answers (including special circumstances and free-text notes) stay in the local interview.
      ...IM_INTERVIEW_FIELDS.filter((key) => Object.hasOwn(answers, key)).map((key) => ({
        role: 'assistant',
        content: `The ${key} question has been answered locally. Ask for the next missing item without repeating the answer.`,
      })),
    ],
    clientProfile: {
      id: student.id || 'student-unknown',
      persona: student.persona || 'student-full',
      roles: student.roles || ['student-full'],
    },
    context: buildAIRouterContext({
      persona: 'Institutional Methodology interview',
      roles: student.roles || ['student-full'],
      visibleModules: ['Finances', 'Support'],
      liveStatus: {
        financialAid: 'in_review',
        activeHolds: 0,
      },
      schedulePreferences: {},
      draftScheduleEdits: {},
      allowedActions: ['aid_checklist_review', 'document_followup', 'support_handoff'],
      workflowHints: [
        'Ask only one missing IM question at a time',
        'Keep the wording conversational and low-stress',
        'Surface document or verification blockers clearly',
        'Use provider data as supplemental information, not the institutional decision engine',
      ],
    }),
    requestedArtifacts: ['student_answer', 'intent', 'handoff_recommendation'],
  })

  return request
}

export default createIMBaselineInterview
