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

export const AI_ROUTER_REQUEST_SCHEMA = [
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
    type: 'string',
    required: 'Recommended',
    description: 'Student persona or role blend such as `student-full`, `enrollee`, or `student-part-staff`.',
  },
  {
    field: 'preferredModel',
    type: 'string',
    required: 'Optional',
    description: 'Modality or latency hint for AIRouter when HigherEd wants a voice-optimized or low-latency response profile.',
  },
  {
    field: 'budgetRemaining',
    type: 'number',
    required: 'Optional',
    description: 'Budget pressure signal to help AIRouter choose a cheaper or richer model path for the turn.',
  },
  {
    field: 'context',
    type: 'object',
    required: 'Required',
    description: 'Governed HigherEd payload containing status, visible modules, allowed actions, workflow hints, declared schedule restrictions, and any draft schedule edits for the turn.',
  },
]

export const AI_ROUTER_RESPONSE_SCHEMA = [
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
]

export const AI_ROUTER_EXAMPLE_REQUEST_BODY = {
  systemPrompt: 'You are the HigherEd student assistant. Stay within student-visible context, explain clearly, and do not directly commit institutional changes.',
  history: [
    { role: 'user', content: 'Can I get into BIO-220 and what happens if the seat is full?' },
  ],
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
}

export const AI_ROUTER_EXAMPLE_RESPONSE_BODY = {
  text: 'You can request BIO-220, but a current hold may block final submission. If the section is full, I can show your waitlist options or connect you to an advisor for an exception path.',
  provider: 'OpenAI',
  selected_provider: 'openai:gpt-5.6-terra',
  route: {
    reason: 'Low-latency registration guidance with strong instruction following',
    task: 'registration_guidance',
    fallback_used: false,
  },
  fallback_used: false,
  intent: {
    type: 'workflow_recommendation',
    action: 'waitlist_review',
    confidence: 'high',
    needs_clarification: false,
  },
}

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
  systemPrompt,
  history = [],
  task = 'general_guidance',
  preferredModel,
  clientProfile,
  budgetRemaining,
  dailySpend,
  dailyBudget,
  context = {},
} = {}) => ({
  systemPrompt,
  history,
  task,
  preferredModel,
  clientProfile,
  budgetRemaining,
  dailySpend,
  dailyBudget,
  context,
})

export const normalizeAIRouterResponse = (response = {}) => ({
  text: response.text || '',
  provider: response.provider || '',
  selectedProvider: response.selected_provider || '',
  route: response.route || {},
  fallbackUsed: Boolean(response.fallback_used),
  intent: {
    type: response.intent?.type || 'answer_only',
    action: response.intent?.action || null,
    confidence: response.intent?.confidence || null,
    needsClarification: Boolean(response.intent?.needs_clarification),
  },
})
