export const AI_ROUTER_CONTRACT_VERSION = '2026-08-26.ai-router.v2'

export const AI_ROUTER_TASKS = [
  'general_guidance',
  'registration_guidance',
  'waitlist_offer_review',
  'billing_help',
  'advising_intake',
]

export const AI_ROUTER_INTENT_TYPES = [
  'answer_only',
  'clarifying_question',
  'workflow_recommendation',
  'workflow_launch_request',
]

export const AI_ROUTER_OPERATIONS = [
  'student_guidance_complete',
  'student_schedule_support',
  'student_case_triage',
]

const cloneValue = (value) => JSON.parse(JSON.stringify(value))

const buildAIRouterReason = (operation) => {
  switch (operation) {
    case 'student_schedule_support':
      return 'Complete a student conversational turn that depends on schedule fit, rules traces, and fallback-safe guidance.'
    case 'student_case_triage':
      return 'Complete a student turn that may require financial, advising, or support-team handoff.'
    case 'student_guidance_complete':
    default:
      return 'Complete a governed student conversational turn through AIRouter with HigherEd-owned context and action limits.'
  }
}

const COMMON_REQUEST_SCHEMA = [
  {
    field: 'operation',
    type: 'string',
    required: 'Required',
    description: 'AIRouter conversation operation selected by HigherEd for the turn.',
  },
  {
    field: 'reason',
    type: 'string',
    required: 'Recommended',
    description: 'Human-readable explanation for why this AIRouter call is being made.',
  },
  {
    field: 'systemPrompt',
    type: 'string',
    required: 'Required',
    description: 'Role-aware guardrails, allowed surfaces, privacy limits, and answer style for the current student turn.',
  },
  {
    field: 'history',
    type: 'array',
    required: 'Required',
    description: 'Conversation turns passed in `{ role, content }` format so AIRouter can preserve continuity across the session.',
  },
  {
    field: 'task',
    type: 'string',
    required: 'Recommended',
    description: 'Routing hint such as `registration_guidance`, `billing_help`, `advising_intake`, or `waitlist_offer_review`.',
  },
  {
    field: 'clientProfile',
    type: 'object',
    required: 'Recommended',
    description: 'Student identity/profile context, for example `{ id, persona, roles }`.',
  },
  {
    field: 'preferredModel',
    type: 'string',
    required: 'Optional',
    description: 'Latency, modality, or provider hint for AIRouter model selection.',
  },
  {
    field: 'budgetRemaining',
    type: 'number',
    required: 'Optional',
    description: 'Budget pressure signal to help AIRouter choose a cheaper or richer model path for the turn.',
  },
  {
    field: 'dailySpend',
    type: 'number',
    required: 'Optional',
    description: 'Observed spend for the current day so AIRouter can honor budget strategy.',
  },
  {
    field: 'dailyBudget',
    type: 'number',
    required: 'Optional',
    description: 'Daily spending cap or target used to influence route choice.',
  },
  {
    field: 'context',
    type: 'object',
    required: 'Required',
    description: 'Governed HigherEd payload containing status, visible modules, allowed actions, workflow hints, and draft edits.',
  },
  {
    field: 'requestedArtifacts',
    type: 'array',
    required: 'Optional',
    description: 'Requested structured outputs such as `student_answer`, `intent`, `schedule_guidance`, or `handoff_recommendation`.',
  },
  {
    field: 'route',
    type: 'object',
    required: 'Recommended',
    description: 'Routing metadata describing source, surface, interaction mode, and contract version.',
  },
]

const COMMON_RESPONSE_SCHEMA = [
  {
    field: 'text',
    type: 'string',
    required: 'Required',
    description: 'Plain-language answer shown to the student.',
  },
  {
    field: 'provider',
    type: 'string',
    required: 'Required',
    description: 'Provider family selected by AIRouter for the turn.',
  },
  {
    field: 'selected_provider',
    type: 'string',
    required: 'Required',
    description: 'Concrete route target or provider identifier used by AIRouter.',
  },
  {
    field: 'reason',
    type: 'string',
    required: 'Recommended',
    description: 'Service-friendly explanation of the answer or handoff result.',
  },
  {
    field: 'route',
    type: 'object',
    required: 'Required',
    description: 'Routing metadata describing why the model was chosen and any budget or fallback factors.',
  },
  {
    field: 'fallback_used',
    type: 'boolean',
    required: 'Required',
    description: 'Indicates whether AIRouter had to fall back from the preferred route.',
  },
  {
    field: 'intent',
    type: 'object',
    required: 'Recommended',
    description: 'Structured HigherEd-facing intent describing whether to answer only, ask a clarifying question, or launch a governed workflow.',
  },
  {
    field: 'artifacts',
    type: 'object',
    required: 'Optional',
    description: 'Operation-specific structured artifacts grouped for downstream consumers.',
  },
]

export const AI_ROUTER_OPERATION_CONTRACTS = {
  student_guidance_complete: {
    operation: 'student_guidance_complete',
    label: 'Student guidance',
    requestedArtifacts: ['student_answer', 'intent'],
    requestSchema: cloneValue(COMMON_REQUEST_SCHEMA),
    responseSchema: cloneValue(COMMON_RESPONSE_SCHEMA),
    exampleRequest: {
      operation: 'student_guidance_complete',
      reason: buildAIRouterReason('student_guidance_complete'),
      systemPrompt: 'You are the HigherEd student-management assistant. Your job is limited to student status, registration, holds, financial aid, billing, records, advising, and approved support workflows. Keep replies concise, reassuring, and message-friendly. Prefer SMS or secure institutional chat. Never answer unrelated questions or perform unauthorized institutional actions; if a request is outside scope, redirect to the correct campus service or ask for the missing student-management detail.',
      history: [{ role: 'user', content: 'What should I do next?' }],
      task: 'general_guidance',
      preferredModel: 'low-latency-conversational',
      clientProfile: 'guest',
      budgetRemaining: 0.74,
      dailySpend: 18.2,
      dailyBudget: 40,
      context: {
        persona: 'Guest learner',
        roles: ['guest'],
        visibleModules: ['Admissions', 'Support'],
        liveStatus: {},
        schedulePreferences: {},
        draftScheduleEdits: {},
        allowedActions: ['general_answer', 'support_handoff'],
        workflowHints: ['Answer clearly and route to the right next step when needed'],
      },
      requestedArtifacts: ['student_answer', 'intent'],
      route: {
        system: 'AIRouter',
        domain: 'student_experience',
        source: 'HigherEd UI shell',
        surface: 'student_portal',
        interaction: 'guided_turn',
        operation: 'student_guidance_complete',
        contract_version: AI_ROUTER_CONTRACT_VERSION,
      },
    },
    exampleResponse: {
      text: 'I can answer the question in student-safe language and route you to the next approved action when your request needs a governed follow-up.',
      provider: 'OpenAI',
      selected_provider: 'openai:gpt-5.6-terra',
      reason: 'General student guidance completed through the default low-latency route.',
      route: {
        reason: 'Low-latency general guidance',
        task: 'general_guidance',
        fallback_used: false,
        system: 'AIRouter',
        domain: 'student_experience',
        source: 'HigherEd UI shell',
        surface: 'student_portal',
        interaction: 'service_response',
        operation: 'student_guidance_complete',
        contract_version: AI_ROUTER_CONTRACT_VERSION,
      },
      fallback_used: false,
      intent: {
        type: 'answer_only',
        action: null,
        confidence: 'high',
        needs_clarification: false,
      },
      artifacts: {
        student_answer: 'included',
        intent: 'included',
      },
    },
  },
  student_schedule_support: {
    operation: 'student_schedule_support',
    label: 'Schedule support',
    requestedArtifacts: ['student_answer', 'intent', 'schedule_guidance'],
    requestSchema: cloneValue(COMMON_REQUEST_SCHEMA),
    responseSchema: cloneValue(COMMON_RESPONSE_SCHEMA),
    exampleRequest: {
      operation: 'student_schedule_support',
      reason: buildAIRouterReason('student_schedule_support'),
      systemPrompt: 'You are the HigherEd student-management assistant. Stay within registration, scheduling, eligibility, waitlist, academic support, and approved student-service workflows only. Keep responses concise and reassuring. Prefer SMS or secure institutional messaging for student communication. Redirect off-scope requests to the correct campus service and never improvise non-student-management advice.',
      history: [{ role: 'user', content: 'Can I get into BIO-220 and what happens if the seat is full?' }],
      task: 'registration_guidance',
      preferredModel: 'low-latency-conversational',
      clientProfile: 'student-full',
      budgetRemaining: 0.74,
      dailySpend: 18.2,
      dailyBudget: 40,
      context: {
        persona: 'Full-time student',
        roles: ['student-full'],
        visibleModules: ['Registration', 'Academics', 'Finances', 'Support'],
        liveStatus: {
          activeHolds: 1,
          holdSeverity: 'high',
          waitlistOffers: 1,
          waitlistExpiryHours: 3,
          todaySchedule: 'BIO-220 at 11:00 AM',
        },
        schedulePreferences: {
          earliestClassTime: '10:30 AM',
          latestClassTime: '6:30 PM',
          excludedDays: ['Friday'],
          workBlocks: ['Mon-Thu 8:00 AM-1:00 PM'],
          preferredModalities: ['Online', 'Hybrid'],
          commutePolicy: 'single_campus_per_day',
        },
        draftScheduleEdits: {
          scheduleB: {
            bioTime: '11:00 AM',
            statsMode: 'online_async',
            addEveningLab: false,
          },
        },
        allowedActions: ['eligibility_check', 'waitlist_review', 'advisor_handoff'],
        workflowHints: ['Use registration rules trace', 'Offer waitlist path if seat unavailable'],
      },
      requestedArtifacts: ['student_answer', 'intent', 'schedule_guidance'],
      route: {
        system: 'AIRouter',
        domain: 'student_experience',
        source: 'HigherEd UI shell',
        surface: 'registration_workspace',
        interaction: 'guided_turn',
        operation: 'student_schedule_support',
        contract_version: AI_ROUTER_CONTRACT_VERSION,
      },
    },
    exampleResponse: {
      text: 'You can request BIO-220, but a current hold may block final submission. If the section is full, I can show your waitlist options or connect you to an advisor for an exception path.',
      provider: 'OpenAI',
      selected_provider: 'openai:gpt-5.6-terra',
      reason: 'Schedule-oriented guidance completed with registration-safe context and fallback awareness.',
      route: {
        reason: 'Low-latency registration guidance with strong instruction following',
        task: 'registration_guidance',
        fallback_used: false,
        system: 'AIRouter',
        domain: 'student_experience',
        source: 'HigherEd UI shell',
        surface: 'registration_workspace',
        interaction: 'service_response',
        operation: 'student_schedule_support',
        contract_version: AI_ROUTER_CONTRACT_VERSION,
      },
      fallback_used: false,
      intent: {
        type: 'workflow_recommendation',
        action: 'waitlist_review',
        confidence: 'high',
        needs_clarification: false,
      },
      artifacts: {
        student_answer: 'included',
        intent: 'included',
        schedule_guidance: 'included',
      },
    },
  },
  student_case_triage: {
    operation: 'student_case_triage',
    label: 'Case triage',
    requestedArtifacts: ['student_answer', 'intent', 'handoff_recommendation'],
    requestSchema: cloneValue(COMMON_REQUEST_SCHEMA),
    responseSchema: cloneValue(COMMON_RESPONSE_SCHEMA),
    exampleRequest: {
      operation: 'student_case_triage',
      reason: buildAIRouterReason('student_case_triage'),
      systemPrompt: 'You are the HigherEd student-management assistant. Handle only holds, billing, aid, records, support routing, and approved institutional workflows. Prefer short, calm SMS or internal messaging replies. Explain the immediate issue and the fastest safe next step without guessing. If something is outside student management, redirect to the correct campus team and do not answer off-scope questions.',
      history: [{ role: 'user', content: 'What is blocking me right now, and what do I need to do next?' }],
      task: 'billing_help',
      preferredModel: 'low-latency-conversational',
      clientProfile: 'student-full',
      budgetRemaining: 0.74,
      dailySpend: 18.2,
      dailyBudget: 40,
      context: {
        persona: 'Full-time student',
        roles: ['student-full'],
        visibleModules: ['Finances', 'Support'],
        liveStatus: {
          activeHolds: 1,
          holdSeverity: 'high',
        },
        schedulePreferences: {},
        draftScheduleEdits: {},
        allowedActions: ['hold_review', 'payment_followup', 'support_handoff'],
        workflowHints: ['Explain active holds or pending aid in plain language'],
      },
      requestedArtifacts: ['student_answer', 'intent', 'handoff_recommendation'],
      route: {
        system: 'AIRouter',
        domain: 'student_experience',
        source: 'HigherEd UI shell',
        surface: 'student_support',
        interaction: 'guided_turn',
        operation: 'student_case_triage',
        contract_version: AI_ROUTER_CONTRACT_VERSION,
      },
    },
    exampleResponse: {
      text: 'You have 1 active hold blocking your next step. I can explain the hold in plain language and route you to the fastest payment, aid, or support action to clear it.',
      provider: 'OpenAI',
      selected_provider: 'openai:gpt-5.6-terra',
      reason: 'Case triage completed and the next governed handoff path is available.',
      route: {
        reason: 'Support-oriented triage with policy-safe guidance',
        task: 'billing_help',
        fallback_used: false,
        system: 'AIRouter',
        domain: 'student_experience',
        source: 'HigherEd UI shell',
        surface: 'student_support',
        interaction: 'service_response',
        operation: 'student_case_triage',
        contract_version: AI_ROUTER_CONTRACT_VERSION,
      },
      fallback_used: false,
      intent: {
        type: 'workflow_recommendation',
        action: 'hold_review',
        confidence: 'high',
        needs_clarification: false,
      },
      artifacts: {
        student_answer: 'included',
        intent: 'included',
        handoff_recommendation: 'included',
      },
    },
  },
}

export const AI_ROUTER_REQUEST_SCHEMA = cloneValue(AI_ROUTER_OPERATION_CONTRACTS.student_guidance_complete.requestSchema)

export const AI_ROUTER_RESPONSE_SCHEMA = cloneValue(AI_ROUTER_OPERATION_CONTRACTS.student_guidance_complete.responseSchema)

export const AI_ROUTER_EXAMPLE_REQUEST_BODY = cloneValue(AI_ROUTER_OPERATION_CONTRACTS.student_schedule_support.exampleRequest)

export const AI_ROUTER_EXAMPLE_RESPONSE_BODY = cloneValue(AI_ROUTER_OPERATION_CONTRACTS.student_schedule_support.exampleResponse)

export const getAIRouterOperationContract = (operation = 'student_guidance_complete') => {
  const contract = AI_ROUTER_OPERATION_CONTRACTS[operation] || AI_ROUTER_OPERATION_CONTRACTS.student_guidance_complete
  return cloneValue(contract)
}

export const buildAIRouterOperationRoute = ({
  operation = 'student_guidance_complete',
  interaction = 'guided_turn',
  surface,
  reason,
  task,
} = {}) => ({
  system: 'AIRouter',
  domain: 'student_experience',
  source: 'HigherEd UI shell',
  surface: surface || (operation === 'student_schedule_support'
    ? 'registration_workspace'
    : operation === 'student_case_triage'
    ? 'student_support'
    : 'student_portal'),
  interaction,
  operation,
  task: task || null,
  reason: reason || buildAIRouterReason(operation),
  contract_version: AI_ROUTER_CONTRACT_VERSION,
})

export const buildAIRouterContext = ({
  persona,
  roles = [],
  visibleModules = [],
  liveStatus = {},
  schedulePreferences = {},
  draftScheduleEdits = {},
  allowedActions = [],
  workflowHints = [],
} = {}) => ({
  persona,
  roles,
  visibleModules,
  liveStatus,
  schedulePreferences,
  draftScheduleEdits,
  allowedActions,
  workflowHints,
})

export const buildAIRouterRequest = ({
  operation = 'student_guidance_complete',
  reason,
  systemPrompt,
  history = [],
  task = 'general_guidance',
  preferredModel,
  clientProfile,
  budgetRemaining,
  dailySpend,
  dailyBudget,
  context = {},
  requestedArtifacts,
  interaction,
} = {}) => {
  const contract = getAIRouterOperationContract(operation)

  return {
    operation,
    reason: reason || buildAIRouterReason(operation),
    systemPrompt,
    history,
    task,
    preferredModel,
    clientProfile,
    budgetRemaining,
    dailySpend,
    dailyBudget,
    context,
    requestedArtifacts: requestedArtifacts || contract.requestedArtifacts,
    route: buildAIRouterOperationRoute({
      operation,
      interaction: interaction || 'guided_turn',
      reason,
      task,
    }),
  }
}

export const buildAIRouterCurlExample = ({ body, operation = body?.operation || 'student_guidance_complete' } = {}) => {
  const requestBody = body || getAIRouterOperationContract(operation).exampleRequest
  const serializedBody = JSON.stringify(requestBody, null, 2).replace(/'/g, "'\\''")

  return [
    'curl -X POST https://airouter.example/ai/complete \\',
    "  -H 'Content-Type: application/json' \\",
    `  -d '${serializedBody}'`,
  ].join('\n')
}

export const normalizeAIRouterResponse = (response = {}) => {
  const contract = getAIRouterOperationContract(response.route?.operation || response.operation || 'student_guidance_complete')
  const operation = response.operation || response.route?.operation || contract.operation
  const reason = response.reason || buildAIRouterReason(operation)

  return {
    operation,
    text: response.text || '',
    provider: response.provider || '',
    selectedProvider: response.selected_provider || '',
    route: {
      ...buildAIRouterOperationRoute({
        operation,
        interaction: response.route?.interaction || 'service_response',
        reason,
        surface: response.route?.surface,
        task: response.route?.task || response.task,
      }),
      ...(response.route || {}),
    },
    reason,
    fallbackUsed: Boolean(response.fallback_used),
    requestedArtifacts: Array.isArray(response.requestedArtifacts) && response.requestedArtifacts.length
      ? response.requestedArtifacts
      : contract.requestedArtifacts,
    artifacts: response.artifacts || null,
    intent: {
      type: response.intent?.type || 'answer_only',
      action: response.intent?.action || null,
      confidence: response.intent?.confidence || null,
      needsClarification: Boolean(response.intent?.needs_clarification),
    },
  }
}

export const buildAIRouterResponse = ({
  operation = 'student_guidance_complete',
  text = '',
  provider = '',
  selectedProvider = '',
  reason,
  route = {},
  fallbackUsed = false,
  requestedArtifacts,
  artifacts,
  intent = {},
} = {}) => {
  const contract = getAIRouterOperationContract(operation)

  return {
    operation,
    text,
    provider,
    selected_provider: selectedProvider,
    reason: reason || `${contract.label} completed successfully.`,
    route: {
      ...buildAIRouterOperationRoute({
        operation,
        interaction: 'service_response',
        reason,
        task: route.task,
        surface: route.surface,
      }),
      ...route,
    },
    fallback_used: fallbackUsed,
    requestedArtifacts: requestedArtifacts || contract.requestedArtifacts,
    artifacts,
    intent,
  }
}
