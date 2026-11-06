import {
  buildAIRouterCurlExample,
  buildAIRouterContext,
  buildAIRouterRequest,
  buildAIRouterResponse,
  getAIRouterOperationContract,
  normalizeAIRouterResponse,
} from '../contracts/ai-router.js'
import { minimizeAIRouterRequest } from '../contracts/ai-context.js'

const ROLE_VISIBLE_MODULES = {
  guest: ['Admissions', 'Support'],
  recruit: ['Admissions', 'Finances', 'Support'],
  enrollee: ['Enrollment', 'Finances', 'Student ID', 'Dorms', 'Support'],
  'student-full': ['Registration', 'Academics', 'Records', 'Finances', 'Support', 'Student Health'],
  'student-part': ['Registration', 'Academics', 'Records', 'Finances', 'Support', 'Student Health'],
  staff: ['Support'],
}

const dedupe = (items) => [...new Set(items)]

export const getVisibleModulesForUser = (user = {}) => {
  const roleModules = (user.roles || []).flatMap((role) => ROLE_VISIBLE_MODULES[role] || [])
  return dedupe(roleModules)
}

export const deriveAIRouterTaskForStudent = (user = {}) => {
  if ((user.status?.waitlistOffers || 0) > 0) {
    return 'waitlist_offer_review'
  }

  if ((user.status?.activeHolds || 0) > 0 || ['Pending', 'In review'].includes(user.status?.financialAid)) {
    return 'billing_help'
  }

  if ((user.roles || []).some((role) => ['student-full', 'student-part'].includes(role))) {
    return 'registration_guidance'
  }

  if ((user.roles || []).includes('enrollee')) {
    return 'advising_intake'
  }

  return 'general_guidance'
}

export const deriveStudentQuestion = (user = {}, task = 'general_guidance') => {
  if (task === 'waitlist_offer_review') {
    return 'Do I have a seat offer waiting, and will it still fit my work schedule?'
  }

  if (task === 'billing_help') {
    return 'What is blocking me right now, and what do I need to do next?'
  }

  if (task === 'registration_guidance') {
    const earliestClassTime = user.schedulePreferences?.earliestClassTime
    const latestClassTime = user.schedulePreferences?.latestClassTime
    const noFridayClasses = user.schedulePreferences?.excludedDays?.includes('Friday')

    if (earliestClassTime || latestClassTime || noFridayClasses) {
      const restrictions = [
        earliestClassTime ? `no classes before ${earliestClassTime}` : null,
        latestClassTime ? `no classes after ${latestClassTime}` : null,
        noFridayClasses ? 'no Friday classes' : null,
      ].filter(Boolean)

      return `What classes should I take next, and which schedule fits ${restrictions.join(', ')}?`
    }

    return 'What classes should I take next, and which schedule fits best?'
  }

  if (task === 'advising_intake') {
    return 'What should I finish before classes start, and who should I talk to?'
  }

  return 'What should I do next?'
}

export const deriveAllowedActions = (task = 'general_guidance', user = {}) => {
  if (task === 'waitlist_offer_review') {
    return ['waitlist_review', 'schedule_fit_check', 'advisor_handoff']
  }

  if (task === 'billing_help') {
    return (user.status?.activeHolds || 0) > 0
      ? ['hold_review', 'payment_followup', 'support_handoff']
      : ['aid_checklist_review', 'payment_followup', 'support_handoff']
  }

  if (task === 'registration_guidance') {
    return ['eligibility_check', 'schedule_build', 'advisor_handoff']
  }

  if (task === 'advising_intake') {
    return ['matriculation_checklist', 'advisor_booking', 'support_handoff']
  }

  return ['general_answer', 'support_handoff']
}

export const deriveWorkflowHints = (task = 'general_guidance', user = {}) => {
  if (task === 'waitlist_offer_review') {
    return [
      'Use waitlist offer timing and fallback schedule context',
      'Respect work-related schedule restrictions before recommending acceptance',
      typeof user.status?.waitlistExpiryHours === 'number'
        ? `Mention offer expiry in ${user.status.waitlistExpiryHours} hours`
        : 'Mention any active offer deadline if present',
    ]
  }

  if (task === 'billing_help') {
    return [
      'Explain active holds or pending aid in plain language',
      'Recommend the next unblock action before suggesting other tasks',
    ]
  }

  if (task === 'registration_guidance') {
    return [
      'Use registration rules trace and program-fit signals',
      'Suggest A, B, and C schedule options when appropriate',
      'Treat declared time windows, no-class days, and work blocks as hard constraints unless the student edits them',
      user.scheduleEdits?.scheduleB ? 'Re-check edited Schedule B before allowing submission or fallback' : null,
    ]
      .filter(Boolean)
  }

  if (task === 'advising_intake') {
    return [
      'Connect onboarding needs to advising and readiness workflows',
      'Offer advisor booking if self-service does not fully resolve the question',
    ]
  }

  return ['Answer clearly and route to the right next step when needed']
}

export const deriveAIRouterOperation = (task = 'general_guidance') => {
  if (['registration_guidance', 'waitlist_offer_review'].includes(task)) {
    return 'student_schedule_support'
  }

  if (['billing_help', 'advising_intake'].includes(task)) {
    return 'student_case_triage'
  }

  return 'student_guidance_complete'
}

const mapStudentTaskToRouterTask = (task = 'general_guidance') => {
  if (task === 'billing_help') {
    return 'nlp'
  }
  if (task === 'waitlist_offer_review') {
    return 'general'
  }
  return 'text_analysis'
}

export const AI_COMPLETE_PATH = '/v1/platform/ai/complete'

/**
 * The browser never talks to AIRouter and never holds its token. A model call goes to the platform's completion route, which
 * applies the egress allowlist and the person's consent, adds the token, and refuses a restricted field. The platform address
 * and the person's session come from the same hook the other platform calls use.
 */
export const getAIRouterRuntimeConfig = () => {
  const hook = globalThis.HIGHERED_PLATFORM || {}
  const env = import.meta.env || {}
  const apiBaseUrl = String(hook.baseUrl || env.VITE_PLATFORM_API_URL || '').trim().replace(/\/$/, '')
  const enabled = env.VITE_AIROUTER_ENABLED === 'true'
  return {
    enabled,
    apiBaseUrl,
    endpointPath: AI_COMPLETE_PATH,
    endpoint: `${apiBaseUrl}${AI_COMPLETE_PATH}`,
    getToken: typeof hook.getToken === 'function' ? hook.getToken : () => (env.DEV ? env.VITE_PLATFORM_DEV_TOKEN : null),
    mode: enabled && apiBaseUrl ? 'live' : 'mock',
  }
}

const buildAIRouterArtifactState = (requestedArtifacts = [], availableArtifacts = {}) => {
  return requestedArtifacts.reduce((result, artifactKey) => ({
    ...result,
    [artifactKey]: availableArtifacts[artifactKey] ? 'included' : 'pending',
  }), {})
}

export const buildSampleStudentAIRouterPayload = (user = {}, options = {}) => {
  const task = options.task || deriveAIRouterTaskForStudent(user)
  const routerTask = mapStudentTaskToRouterTask(task)
  const operation = options.operation || deriveAIRouterOperation(task)
  const operationContract = getAIRouterOperationContract(operation)
  const visibleModules = options.visibleModules || getVisibleModulesForUser(user)
  const allowedActions = options.allowedActions || deriveAllowedActions(task, user)
  const workflowHints = options.workflowHints || deriveWorkflowHints(task, user)
  const question = options.question || deriveStudentQuestion(user, task)

  const context = buildAIRouterContext({
    persona: user.persona,
    roles: user.roles || [],
    visibleModules,
    liveStatus: user.status || {},
    schedulePreferences: user.schedulePreferences || {},
    draftScheduleEdits: user.scheduleEdits || {},
    allowedActions,
    workflowHints,
  })

  return buildAIRouterRequest({
    operation,
    systemPrompt: 'You are the HigherEd student-management assistant. Stay inside student lifecycle, enrollment, registration, hold resolution, billing, aid, records, support routing, and approved institutional workflows only. Keep responses concise, clear, and reassuring. Prefer SMS or secure internal messaging patterns for student communication. Never answer unrelated questions or take actions outside student-management scope. If a request is outside scope, redirect to the correct campus service or ask the student for the missing student-management detail instead of improvising.',
    history: [{ role: 'user', content: question }],
    task: routerTask,
    preferredModel: options.preferredModel || 'gpt-4o-mini',
    clientProfile: {
      id: user.id || 'unknown-student',
      persona: user.persona || 'student',
      roles: Array.isArray(user.roles) ? user.roles : [],
    },
    budgetRemaining: options.budgetRemaining ?? 0.74,
    dailySpend: options.dailySpend ?? 18.2,
    dailyBudget: options.dailyBudget ?? 40,
    context: {
      ...context,
      higherEdTask: task,
    },
    requestedArtifacts: options.requestedArtifacts || operationContract.requestedArtifacts,
  })
}

const describeSchedulePreferences = (schedulePreferences = {}) => {
  const details = []

  if (schedulePreferences.earliestClassTime) {
    details.push(`no classes before ${schedulePreferences.earliestClassTime}`)
  }

  if (schedulePreferences.latestClassTime) {
    details.push(`no classes after ${schedulePreferences.latestClassTime}`)
  }

  if (schedulePreferences.excludedDays?.length) {
    details.push(`avoid ${schedulePreferences.excludedDays.join(', ')}`)
  }

  if (schedulePreferences.workBlocks?.length) {
    details.push(`protect work blocks like ${schedulePreferences.workBlocks.join(', ')}`)
  }

  if (schedulePreferences.preferredModalities?.length) {
    details.push(`prefer ${schedulePreferences.preferredModalities.join(' or ')}`)
  }

  if (schedulePreferences.commutePolicy === 'single_campus_per_day') {
    details.push('keep travel to one campus per day')
  }

  return details
}

const describeDraftScheduleEdits = (draftScheduleEdits = {}) => {
  const scheduleB = draftScheduleEdits.scheduleB || {}
  const details = []

  if (scheduleB.bioTime) {
    details.push(`BIO-220 moved to ${scheduleB.bioTime}`)
  }

  if (scheduleB.statsMode === 'friday_live') {
    details.push('STAT-210 changed to Friday live section')
  }

  if (scheduleB.statsMode === 'online_async') {
    details.push('STAT-210 kept online async')
  }

  if (scheduleB.addEveningLab) {
    details.push('evening lab added at 7:00 PM')
  }

  return details
}

const parseTimeToMinutes = (value = '') => {
  const match = value.match(/^(\d{1,2}):(\d{2})\s(AM|PM)$/)

  if (!match) {
    return null
  }

  const [, hourText, minuteText, meridiem] = match
  const hour = Number(hourText)
  const minute = Number(minuteText)
  const normalizedHour = meridiem === 'PM' && hour !== 12
    ? hour + 12
    : meridiem === 'AM' && hour === 12
      ? 0
      : hour

  return normalizedHour * 60 + minute
}

const getScheduleBlueprints = (user = {}) => {
  const partTimeLearner = (user.roles || []).includes('student-part')

  return [
    {
      id: 'plan-a',
      label: 'Schedule A',
      fit: 'Best-fit plan',
      classes: [
        partTimeLearner ? 'BIO-220 Tue/Thu 11:00 AM' : 'BIO-220 Tue/Thu 9:00 AM',
        partTimeLearner ? 'CHEM-201 Mon/Wed 3:30 PM' : 'CHEM-201 Mon/Wed 1:00 PM',
        'STAT-210 Fri 4:00 PM',
      ],
      earliestMeeting: partTimeLearner ? '11:00 AM' : '9:00 AM',
      latestMeeting: '4:00 PM',
      usesExcludedDay: true,
      overlapsProtectedWork: partTimeLearner,
      preferenceStrength: 'Strongest major sequencing and preferred instructor match',
    },
    {
      id: 'plan-b',
      label: 'Schedule B',
      fit: 'Balanced fit',
      classes: [
        partTimeLearner ? 'BIO-220 Tue/Thu 2:00 PM' : 'BIO-220 Tue/Thu 11:00 AM',
        partTimeLearner ? 'CHEM-201 Mon/Wed 3:30 PM' : 'CHEM-201 Mon/Wed 1:00 PM',
        'STAT-210 Online async',
      ],
      earliestMeeting: partTimeLearner ? '2:00 PM' : '11:00 AM',
      latestMeeting: partTimeLearner ? '3:30 PM' : '1:00 PM',
      usesExcludedDay: false,
      overlapsProtectedWork: false,
      preferenceStrength: 'Covers the same academic progress target as Schedule A',
    },
    {
      id: 'plan-c',
      label: 'Schedule C',
      fit: 'Safety fit',
      classes: [
        partTimeLearner ? 'BIO-220 Tue/Thu 4:00 PM' : 'BIO-220 Tue/Thu 2:00 PM',
        'SCI-205 Mon/Wed 5:00 PM',
        'STAT-210 Online async',
      ],
      earliestMeeting: partTimeLearner ? '4:00 PM' : '2:00 PM',
      latestMeeting: '5:00 PM',
      usesExcludedDay: false,
      overlapsProtectedWork: false,
      preferenceStrength: 'Preserves progress with more open sections',
    },
  ]
}

const applyDraftScheduleEdits = (blueprint = {}, user = {}, request = {}) => {
  if (blueprint.label !== 'Schedule B') {
    return blueprint
  }

  const scheduleEdits = request.context?.draftScheduleEdits || user.scheduleEdits || {}
  const scheduleBEdits = scheduleEdits.scheduleB || {}

  if (!Object.keys(scheduleBEdits).length) {
    return blueprint
  }

  const nextBlueprint = {
    ...blueprint,
    classes: [...blueprint.classes],
    editSummary: describeDraftScheduleEdits({ scheduleB: scheduleBEdits }),
  }

  if (scheduleBEdits.bioTime) {
    nextBlueprint.classes[0] = nextBlueprint.classes[0].replace(/\d{1,2}:\d{2}\s(?:AM|PM)/, scheduleBEdits.bioTime)
    nextBlueprint.earliestMeeting = scheduleBEdits.bioTime
  }

  if (scheduleBEdits.statsMode === 'friday_live') {
    nextBlueprint.classes[2] = 'STAT-210 Fri 4:00 PM'
    nextBlueprint.usesExcludedDay = true
    nextBlueprint.latestMeeting = '4:00 PM'
  }

  if (scheduleBEdits.statsMode === 'online_async') {
    nextBlueprint.classes[2] = 'STAT-210 Online async'
    nextBlueprint.usesExcludedDay = false
  }

  if (scheduleBEdits.addEveningLab) {
    nextBlueprint.classes = [...nextBlueprint.classes, 'BIO-L220 Wed 7:00 PM']
    nextBlueprint.latestMeeting = '7:00 PM'
  }

  return nextBlueprint
}

const evaluateScheduleOption = (blueprint = {}, schedulePreferences = {}) => {
  const excludedDays = schedulePreferences.excludedDays || []
  const workBlocks = schedulePreferences.workBlocks || []
  const preferredModalities = schedulePreferences.preferredModalities || []
  const earliestAllowed = parseTimeToMinutes(schedulePreferences.earliestClassTime || '10:00 AM')
  const latestAllowed = parseTimeToMinutes(schedulePreferences.latestClassTime || '6:00 PM')
  const earliestMeeting = parseTimeToMinutes(blueprint.earliestMeeting)
  const latestMeeting = parseTimeToMinutes(blueprint.latestMeeting)
  const violations = []

  if (earliestAllowed !== null && earliestMeeting !== null && earliestMeeting < earliestAllowed) {
    violations.push(`Starts before ${schedulePreferences.earliestClassTime}`)
  }

  if (latestAllowed !== null && latestMeeting !== null && latestMeeting > latestAllowed) {
    violations.push(`Ends after ${schedulePreferences.latestClassTime}`)
  }

  if (blueprint.usesExcludedDay && excludedDays.includes('Friday')) {
    violations.push('Uses Friday despite a no-Friday rule')
  }

  if (blueprint.overlapsProtectedWork && workBlocks.length) {
    violations.push(`Overlaps protected work availability: ${workBlocks.join(', ')}`)
  }

  const passed = violations.length === 0
  const notes = [
    blueprint.preferenceStrength,
    passed
      ? `Stays within the allowed ${schedulePreferences.earliestClassTime || '10:00 AM'} to ${schedulePreferences.latestClassTime || '6:00 PM'} time window`
      : violations[0],
    preferredModalities.length
      ? `Uses preferred modalities where possible: ${preferredModalities.join(', ')}`
      : 'Minimizes inventory and waitlist pressure',
  ]

  if (!passed && violations[1]) {
    notes.push(violations[1])
  }

  return {
    ...blueprint,
    passed,
    notes,
    fallbackOrder: blueprint.label === 'Schedule A' ? '1st preference' : blueprint.label === 'Schedule B' ? '2nd preference' : '3rd preference',
    restrictionOutcome: passed
      ? blueprint.label === 'Schedule A'
        ? 'Now satisfies the active hard restrictions'
        : blueprint.label === 'Schedule B'
          ? 'Satisfies current time, day, and work-block constraints'
          : 'Satisfies all hard restrictions with weaker preference fit'
      : `Blocked by ${violations.join(' and ').toLowerCase()}`,
  }
}

export const buildMockStudentScheduleOptions = (user = {}, request = {}) => {
  if (!['registration_guidance', 'waitlist_offer_review'].includes(request.task)) {
    return []
  }

  const schedulePreferences = request.context?.schedulePreferences || user.schedulePreferences || {}
  const evaluatedOptions = getScheduleBlueprints(user)
    .map((blueprint) => applyDraftScheduleEdits(blueprint, user, request))
    .map((blueprint) => evaluateScheduleOption(blueprint, schedulePreferences))
  const firstValidIndex = evaluatedOptions.findIndex((option) => option.passed)

  return evaluatedOptions.map((option, index) => ({
    ...option,
    risk: option.passed
      ? option.label === 'Schedule A'
        ? 'Best academic fit'
        : option.label === 'Schedule B'
          ? 'Low rule risk'
          : 'Lowest inventory risk'
      : 'Fails hard constraints',
    status: option.passed
      ? index === firstValidIndex
        ? 'Ready for submission'
        : 'Standby fallback'
      : 'Failed validation',
    downstreamAction: option.passed
      ? index === firstValidIndex
        ? 'Submit after final rules check and student confirmation'
        : 'Hold as governed fallback if the higher-ranked option fails'
      : option.label === 'Schedule A'
        ? 'Do not submit; explain failure and try Schedule B'
        : option.label === 'Schedule B'
          ? 'Do not submit; keep editing or evaluate Schedule C'
          : 'Route to advisor or registrar if no valid option remains',
  }))
}

export const buildMockScheduleDecision = (scheduleOptions = []) => {
  const preferredOption = scheduleOptions.find((option) => option.label === 'Schedule A') || null
  const selectedOption = scheduleOptions.find((option) => option.status === 'Ready for submission') || null

  if (!preferredOption || !selectedOption) {
    const backupOption = scheduleOptions.find((option) => option.label === 'Schedule C') || null

    return preferredOption && backupOption
      ? {
          preferredLabel: preferredOption.label,
          submittedLabel: 'No valid schedule yet',
          fallbackTriggered: false,
          explanation: [
            `${preferredOption.label} no longer passes the active constraints.`,
            'No candidate schedule is currently ready for governed submission.',
            `Keep ${backupOption.label} visible as a reference path, then route the student to edits, advising, or override review.`,
          ],
        }
      : null
  }

  return {
    preferredLabel: preferredOption.label,
    submittedLabel: selectedOption.label,
    fallbackTriggered: preferredOption.status === 'Failed validation' && selectedOption.label !== preferredOption.label,
    explanation: [
      preferredOption.status === 'Ready for submission'
        ? `${preferredOption.label} now passes the active hard constraints, so no fallback is needed.`
        : `${preferredOption.label} stays first for academic fit but fails against the student’s current hard constraints.`,
      selectedOption.label === preferredOption.label
        ? `${selectedOption.label} remains the primary submission target because it preserves progress and still passes the rules.`
        : `${selectedOption.label} becomes the governed fallback because it preserves program progress and passes time, day, and work checks.`,
      'If the selected option fails during final submission, HigherEd should retry the next validated option and notify the student over SMS.',
    ],
  }
}

export const buildMockScheduleSubmissionTrace = (user = {}, request = {}, scheduleOptions = []) => {
  if (!scheduleOptions.length) {
    return null
  }

  const preferredOption = scheduleOptions.find((option) => option.label === 'Schedule A') || null
  const submittedOption = scheduleOptions.find((option) => option.status === 'Ready for submission') || null
  const fallbackOption = scheduleOptions.find((option) => option.label === 'Schedule B') || null
  const backupOption = scheduleOptions.find((option) => option.label === 'Schedule C') || null
  const waitlistExpiryHours = user.status?.waitlistExpiryHours
  const fallbackTriggered = Boolean(
    preferredOption
    && submittedOption
    && preferredOption.status === 'Failed validation'
    && submittedOption.label !== preferredOption.label,
  )

  if (!submittedOption) {
    return {
      status: 'Escalation required',
      submittedLabel: null,
      fallbackTriggered: false,
      timeline: [
        {
          step: 'Step 1 · Generate candidate schedules',
          status: 'Complete',
          channel: 'AI planning',
          detail: 'Built Schedule A, B, and C from program fit, restrictions, and visible registration rules.',
        },
        {
          step: 'Step 2 · Run rules check',
          status: 'Failed',
          channel: 'Rules engine',
          detail: 'Every candidate failed hard constraints or downstream fit checks, so no governed submission is allowed.',
        },
        {
          step: 'Step 3 · Escalate',
          status: 'Queued',
          channel: 'Advisor workflow',
          detail: `Keep ${backupOption?.label || 'the safest fallback'} visible, preserve the rule trace, and route to advising or registrar review.`,
        },
      ],
      smsTimeline: [
        {
          status: 'Queued',
          audience: 'Student',
          message: 'We could not submit a valid schedule yet. Your case has been routed for review, and we will text you when the next step is ready.',
        },
      ],
    }
  }

  const draftEditApplied = Boolean(request.context?.draftScheduleEdits?.scheduleB && Object.keys(request.context.draftScheduleEdits.scheduleB).length)
  const smsTimeline = [
    {
      status: 'Sent',
      audience: 'Student',
      message: 'We are checking your schedule options against current program, timing, and inventory rules now.',
    },
  ]

  if (fallbackTriggered) {
    smsTimeline.push({
      status: 'Sent',
      audience: 'Student',
      message: `${preferredOption.label} failed validation, so we moved to ${submittedOption.label} and re-checked the next best option automatically.`,
    })
  }

  if (draftEditApplied) {
    smsTimeline.push({
      status: 'Sent',
      audience: 'Student',
      message: `${submittedOption.label} reflects your latest draft edits and has been re-validated before submission.`,
    })
  }

  smsTimeline.push({
    status: 'Ready',
    audience: 'Student',
    message: `If ${submittedOption.label} submits successfully, we will text the final class lineup${typeof waitlistExpiryHours === 'number' ? ` and any waitlist deadline within ${waitlistExpiryHours} hours` : ''}.`,
  })

  return {
    status: fallbackTriggered ? 'Fallback submitted' : 'Primary submitted',
    submittedLabel: submittedOption.label,
    fallbackTriggered,
    timeline: [
      {
        step: 'Step 1 · Generate candidate schedules',
        status: 'Complete',
        channel: 'AI planning',
        detail: 'Built Schedule A, B, and C from degree fit, student restrictions, and current supply signals.',
      },
      {
        step: 'Step 2 · Run rules check',
        status: preferredOption?.status === 'Failed validation' ? 'Fallback path' : 'Passed',
        channel: 'Rules engine',
        detail: preferredOption?.status === 'Failed validation'
          ? `${preferredOption.label} failed on ${preferredOption.restrictionOutcome.toLowerCase()}, so HigherEd preserved the trace and advanced to the next valid option.`
          : `${preferredOption?.label || submittedOption.label} passed the active hard constraints and remains the preferred submission path.`,
      },
      {
        step: 'Step 3 · Confirm submission target',
        status: 'Ready',
        channel: 'Student-safe orchestration',
        detail: draftEditApplied
          ? `${submittedOption.label} incorporates the student’s latest edits and is now the governed submission target.`
          : `${submittedOption.label} is the highest-ranked option still eligible for governed submission.`,
      },
      {
        step: 'Step 4 · Submit registration',
        status: 'Queued',
        channel: 'External API handoff',
        detail: `Submit ${submittedOption.label} only after the final re-check, then reserve downstream section and room inventory without creating seat assignments here.`,
      },
      {
        step: 'Step 5 · Notify by SMS',
        status: 'Queued',
        channel: 'SMS',
        detail: fallbackTriggered
          ? `Explain why ${preferredOption.label} failed, confirm that ${submittedOption.label} is being attempted, and keep the student informed if another fallback is needed.`
          : `Confirm that ${submittedOption.label} is being attempted and share the next milestone over SMS.`,
      },
      {
        step: 'Step 6 · Hold backup path',
        status: backupOption ? 'Protected' : 'N/A',
        channel: 'Inventory coordination',
        detail: backupOption
          ? `${backupOption.label} stays available as a governed backup while the submission and notification flow resolves.`
          : 'No additional governed backup remains after the selected schedule.',
      },
    ],
    smsTimeline,
  }
}

const getCalendarDestinationsForUser = (user = {}) => {
  if ((user.roles || []).includes('student-part')) {
    return ['Google Calendar', 'ICS download', 'Office 365']
  }

  if ((user.roles || []).includes('enrollee')) {
    return ['School calendar', 'Google Calendar', 'ICS download']
  }

  return ['School calendar', 'Office 365', 'ICS download']
}

const buildCalendarExportEvents = (submittedOption = null) => {
  if (!submittedOption) {
    return []
  }

  return submittedOption.classes
    .filter((course) => !course.toLowerCase().includes('online async'))
    .map((course) => ({
      label: course,
      eventType: 'Recurring class meeting',
    }))
}

const ICS_DAY_CODES = {
  Mon: 'MO',
  Tue: 'TU',
  Wed: 'WE',
  Thu: 'TH',
  Fri: 'FR',
  Sat: 'SA',
  Sun: 'SU',
}

const DAY_INDEX_BY_CODE = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
}

const padCalendarNumber = (value) => String(value).padStart(2, '0')

const formatIcsDateTime = (date) => {
  return `${date.getFullYear()}${padCalendarNumber(date.getMonth() + 1)}${padCalendarNumber(date.getDate())}T${padCalendarNumber(date.getHours())}${padCalendarNumber(date.getMinutes())}00`
}

const escapeIcsText = (value = '') => {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

const parseMeetingPattern = (course = '') => {
  const match = course.match(/^([^ ]+)\s+([A-Za-z/]+)\s+(\d{1,2}:\d{2}\s(?:AM|PM))$/)

  if (!match) {
    return null
  }

  const [, courseCode, dayText, timeText] = match

  return {
    courseCode,
    dayCodes: dayText.split('/').map((day) => ICS_DAY_CODES[day]).filter(Boolean),
    timeText,
  }
}

const parseTimeParts = (timeText = '') => {
  const match = timeText.match(/^(\d{1,2}):(\d{2})\s(AM|PM)$/)

  if (!match) {
    return null
  }

  const [, hourText, minuteText, meridiem] = match
  const hour = Number(hourText)
  const minute = Number(minuteText)
  const normalizedHour = meridiem === 'PM' && hour !== 12
    ? hour + 12
    : meridiem === 'AM' && hour === 12
      ? 0
      : hour

  return { hour: normalizedHour, minute }
}

const getNextDateForWeekday = (weekdayCode, hour, minute) => {
  const nextDate = new Date()
  nextDate.setSeconds(0, 0)
  nextDate.setHours(hour, minute, 0, 0)

  const targetDay = DAY_INDEX_BY_CODE[weekdayCode]
  const daysAhead = (targetDay - nextDate.getDay() + 7) % 7
  nextDate.setDate(nextDate.getDate() + daysAhead)

  if (daysAhead === 0 && nextDate < new Date()) {
    nextDate.setDate(nextDate.getDate() + 7)
  }

  return nextDate
}

const buildIcsEvent = ({ courseCode, dayCodes, timeText, summaryPrefix, sequence }) => {
  const timeParts = parseTimeParts(timeText)

  if (!timeParts || !dayCodes.length) {
    return null
  }

  const startDate = getNextDateForWeekday(dayCodes[0], timeParts.hour, timeParts.minute)
  const endDate = new Date(startDate.getTime() + 75 * 60 * 1000)
  const untilDate = new Date(startDate)
  untilDate.setMonth(untilDate.getMonth() + 4)
  const stamp = formatIcsDateTime(new Date())

  return [
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(`${courseCode}-${sequence}@highered.local`)}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${formatIcsDateTime(startDate)}`,
    `DTEND:${formatIcsDateTime(endDate)}`,
    `RRULE:FREQ=WEEKLY;BYDAY=${dayCodes.join(',')};UNTIL=${formatIcsDateTime(untilDate)}`,
    `SUMMARY:${escapeIcsText(`${summaryPrefix} ${courseCode}`)}`,
    `DESCRIPTION:${escapeIcsText(`Confirmed schedule meeting for ${courseCode}. Generated from the final HigherEd registration schedule.`)}`,
    'END:VEVENT',
  ].join('\r\n')
}

export const buildMockCalendarIcsDownload = (user = {}, scheduleOptions = [], scheduleSubmissionTrace = null) => {
  const submittedOption = scheduleOptions.find((option) => option.label === scheduleSubmissionTrace?.submittedLabel) || null

  if (!submittedOption) {
    return null
  }

  const events = submittedOption.classes
    .map((course, index) => {
      const pattern = parseMeetingPattern(course)

      if (!pattern) {
        return null
      }

      return buildIcsEvent({
        ...pattern,
        summaryPrefix: user.name || 'Student',
        sequence: index + 1,
      })
    })
    .filter(Boolean)

  const content = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HigherEd//Student Schedule//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:HigherEd Confirmed Schedule',
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n')

  const safeName = (user.name || 'student').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

  return {
    fileName: `${safeName || 'student'}-confirmed-schedule.ics`,
    content,
    eventCount: events.length,
    sourceSchedule: submittedOption.label,
    preview: content.split('\r\n').slice(0, 20).join('\n'),
  }
}

export const buildMockCalendarSyncOutcome = (user = {}, request = {}, scheduleOptions = [], scheduleSubmissionTrace = null) => {
  const submittedOption = scheduleOptions.find((option) => option.label === scheduleSubmissionTrace?.submittedLabel) || null
  const exportEvents = buildCalendarExportEvents(submittedOption)
  const destinations = getCalendarDestinationsForUser(user)
  const waitlistExpiryHours = user.status?.waitlistExpiryHours

  if (!submittedOption || !scheduleSubmissionTrace) {
    return {
      overallStatus: 'Blocked pending registration success',
      exportSummary: {
        format: 'ICS',
        status: 'Not ready',
        note: 'Calendar delivery starts only after one final schedule is successfully submitted.',
      },
      destinations: destinations.map((destination) => ({
        destination,
        status: 'Blocked',
        detail: 'Waiting for a confirmed schedule before creating or syncing events.',
      })),
      eventPayload: [],
    }
  }

  return {
    overallStatus: 'Ready after submission',
    exportSummary: {
      format: 'ICS',
      status: 'Ready',
      note: `Build a single confirmed calendar package from ${submittedOption.label} and avoid publishing any abandoned A/B draft plans.`,
    },
    destinations: destinations.map((destination, index) => ({
      destination,
      status: index === 0 ? 'Ready' : index === 1 ? 'Needs consent' : 'Fallback available',
      detail: destination === 'ICS download'
        ? 'Generate a one-time downloadable file for personal import or archive.'
        : destination === 'Google Calendar'
          ? 'Create or update events after OAuth consent and preserve sync state for later room or time changes.'
          : destination === 'Office 365'
            ? 'Sync the confirmed meetings into Outlook or Microsoft 365 once the connected account is authorized.'
            : 'Publish the confirmed schedule into the managed school calendar with institutional meeting metadata.',
    })),
    eventPayload: [
      {
        label: submittedOption.label,
        eventType: 'Confirmed schedule',
        detail: `Publish ${submittedOption.classes.length} scheduled learning items with the student’s active time-zone-aware meeting pattern.`,
      },
      ...exportEvents,
      {
        label: 'Change tracking',
        eventType: 'Sync trace',
        detail: `Preserve downstream update state so future room changes, holiday skips, or waitlist-driven swaps can patch the right events${typeof waitlistExpiryHours === 'number' ? ` while honoring ${waitlistExpiryHours}-hour waitlist timing` : ''}.`,
      },
    ],
  }
}

const pickIntentAction = (request = {}) => {
  const allowedActions = request.context?.allowedActions || []

  if (request.task === 'waitlist_offer_review') {
    return allowedActions.includes('schedule_fit_check') ? 'schedule_fit_check' : allowedActions[0] || 'waitlist_review'
  }

  if (request.task === 'billing_help') {
    return allowedActions.includes('hold_review') ? 'hold_review' : allowedActions[0] || 'payment_followup'
  }

  if (request.task === 'registration_guidance') {
    return allowedActions.includes('schedule_build') ? 'schedule_build' : allowedActions[0] || 'eligibility_check'
  }

  if (request.task === 'advising_intake') {
    return allowedActions.includes('advisor_booking') ? 'advisor_booking' : allowedActions[0] || 'matriculation_checklist'
  }

  return allowedActions[0] || 'general_answer'
}

const buildStudentAnswerText = (request = {}, user = {}) => {
  const liveStatus = request.context?.liveStatus || {}
  const schedulePreferences = describeSchedulePreferences(request.context?.schedulePreferences || {})
  const draftScheduleEdits = describeDraftScheduleEdits(request.context?.draftScheduleEdits || {})
  const schedulePreferenceText = schedulePreferences.length
    ? ` I will keep ${schedulePreferences.join(', ')} in the schedule options.`
    : ''
  const draftEditText = draftScheduleEdits.length
    ? ` I also re-checked your draft edits: ${draftScheduleEdits.join(', ')}.`
    : ''

  if (request.task === 'waitlist_offer_review') {
    return `Yes — you currently have ${liveStatus.waitlistOffers || 0} waitlist offer${liveStatus.waitlistOffers === 1 ? '' : 's'} to review. I can check whether the open section still fits around ${liveStatus.todaySchedule || 'your current commitments'} before recommending that you accept it.${schedulePreferenceText}${draftEditText}`
  }

  if (request.task === 'billing_help') {
    if ((liveStatus.activeHolds || 0) > 0) {
      return `You have ${liveStatus.activeHolds} active hold${liveStatus.activeHolds === 1 ? '' : 's'} blocking your next step. I can explain the hold in plain language and route you to the fastest payment, aid, or support action to clear it.`
    }

    return `Your current blocker looks financial rather than academic. I can walk through pending aid, payment options, and the next follow-up action without sending you into a full application flow.`
  }

  if (request.task === 'registration_guidance') {
    return `I can draft A, B, and C schedule options based on your program path, current status, and visible registration rules.${schedulePreferenceText}${draftEditText} After you make changes, I can re-check eligibility and submit the best still-valid option on your behalf.`
  }

  if (request.task === 'advising_intake') {
    return `You are still in onboarding, so the best next step is to finish readiness items and book advising only where self-service does not fully resolve the question. I can organize that checklist for you.`
  }

  return `I can answer the question in student-safe language and route you to the next approved action when your request needs a governed follow-up.`
}

export const buildSampleStudentAIRouterResponse = (request = {}, user = {}) => {
  const provider = request.preferredModel === 'voice-optimized' ? 'OpenAI Realtime' : 'OpenAI'
  const selectedProvider = request.preferredModel === 'voice-optimized'
    ? 'openai:gpt-realtime'
    : 'openai:gpt-5.6-terra'
  const operation = request.operation || deriveAIRouterOperation(request.task)
  const operationContract = getAIRouterOperationContract(operation)
  const action = pickIntentAction(request)
  const intentType = action === 'general_answer' ? 'answer_only' : 'workflow_recommendation'
  const answerText = buildStudentAnswerText(request, user)

  return buildAIRouterResponse({
    operation,
    text: answerText,
    provider,
    selectedProvider,
    reason: `Scenario-aware ${request.task || 'student'} support with governed HigherEd context and low-latency response behavior.`,
    route: {
      task: request.task || 'general_guidance',
      fallback_used: false,
    },
    fallbackUsed: false,
    requestedArtifacts: request.requestedArtifacts || operationContract.requestedArtifacts,
    artifacts: buildAIRouterArtifactState(request.requestedArtifacts || operationContract.requestedArtifacts, {
      student_answer: answerText,
      intent: true,
      schedule_guidance: operation === 'student_schedule_support' ? true : null,
      handoff_recommendation: operation === 'student_case_triage' ? action : null,
    }),
    intent: {
      type: intentType,
      action: intentType === 'answer_only' ? null : action,
      confidence: user.roles?.length ? 'high' : 'medium',
      needs_clarification: false,
    },
  })
}

export const buildAIRouterTurnModel = (user = {}, options = {}) => {
  const requestBody = buildSampleStudentAIRouterPayload(user, options)
  const responseBody = buildSampleStudentAIRouterResponse(requestBody, user)
  const operation = requestBody.operation || deriveAIRouterOperation(requestBody.task)
  const operationContract = getAIRouterOperationContract(operation)
  const clientConfig = getAIRouterRuntimeConfig()

  return {
    operation,
    operationContract,
    clientConfig,
    requestBody,
    responseBody,
    response: normalizeAIRouterResponse(responseBody),
    curlExample: buildAIRouterCurlExample({ body: requestBody }),
  }
}

export const invokeAIRouterTurn = async ({
  requestBody,
  user = {},
  signal,
  fetchImpl = globalThis.HIGHERED_PLATFORM?.fetchImpl || globalThis.fetch,
  fallbackToMock = true,
  consentScopes = [],
  config = null,
} = {}) => {
  const clientConfig = config || getAIRouterRuntimeConfig()
  const fallbackResponseBody = buildSampleStudentAIRouterResponse(requestBody, user)

  if (!clientConfig.enabled || !clientConfig.apiBaseUrl || typeof fetchImpl !== 'function') {
    return {
      mode: 'mock',
      endpoint: clientConfig.endpoint,
      requestBody,
      responseBody: fallbackResponseBody,
      response: normalizeAIRouterResponse(fallbackResponseBody),
    }
  }

  const headers = {
    'Content-Type': 'application/json',
  }

  // The only credential the browser sends is the person's own platform session, never a model token.
  const session = typeof clientConfig.getToken === 'function' ? clientConfig.getToken() : null
  if (session) {
    headers.Authorization = `Bearer ${session}`
  }

  try {
    // The local request keeps every field for the on-device mock. Only the
    // minimized copy, limited to what the subject consented to, leaves the browser.
    const { request: outbound, withheld } = minimizeAIRouterRequest(requestBody, { consentScopes })
    const transportResponse = await fetchImpl(clientConfig.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(outbound),
      signal,
    })

    const responseText = await transportResponse.text()
    const responseBody = responseText ? JSON.parse(responseText) : {}
    if (!transportResponse.ok) {
      const detail = responseBody?.detail ? JSON.stringify(responseBody.detail) : responseText
      throw new Error(`AIRouter HTTP ${transportResponse.status}${detail ? `: ${detail}` : ''}`)
    }

    return {
      mode: 'live',
      endpoint: clientConfig.endpoint,
      requestBody: outbound,
      withheld,
      responseBody,
      response: normalizeAIRouterResponse(responseBody),
    }
  } catch (error) {
    if (!fallbackToMock) {
      throw error
    }

    return {
      mode: 'mock-fallback',
      endpoint: clientConfig.endpoint,
      error: error instanceof Error ? error.message : String(error),
      requestBody,
      responseBody: fallbackResponseBody,
      response: normalizeAIRouterResponse(fallbackResponseBody),
    }
  }
}
