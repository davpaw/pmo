/**
 * Consent and data minimization for AIRouter requests.
 *
 * AIRouter is a separate service. Nothing about a person goes to it unless a
 * rule here classifies the field AND the consent the class needs is held. The
 * rules are an allowlist: a field nobody classified is withheld, so adding a
 * field to the context builder cannot leak it by accident. Withheld fields
 * whose names look like protected records (health, disability, counselling,
 * government ids, contact details) are reported as `protected_record` so a
 * reviewer sees them called out. Free text in `history` is not inspected here.
 */
export const AI_CONTEXT_CONTRACT_VERSION = '2026-10-18.ai-context.v1'

export const AI_CONTEXT_CLASSES = Object.freeze({
  // Task, allowed actions, hints, and the question are derived from holds, aid, waitlist and schedule data,
  // so they reveal that data; they need their own consent.
  task_guidance: { consentScope: 'ai-context:guidance', summary: 'Guidance tailored to your situation: the task, suggested actions, hints, and your question.' },
  operational: { consentScope: null, summary: 'Role, visible modules, allowed actions and hints; no person-specific record.' },
  registration_status: { consentScope: 'ai-context:registration', summary: 'Study load, holds, waitlist offers, open tasks, and today’s schedule.' },
  financial: { consentScope: 'ai-context:financial', summary: 'Financial aid status and work-study participation.' },
  schedule: { consentScope: 'ai-context:schedule', summary: 'Schedule preferences and draft edits; work blocks reveal employment.' },
  identity: { consentScope: 'ai-context:identity', summary: 'A stable identifier that lets AIRouter link requests to a person.' },
})

/** Every path that may ever be sent. Anything else is withheld. */
export const AI_CONTEXT_FIELD_RULES = Object.freeze({
  persona: 'operational',
  roles: 'operational',
  visibleModules: 'operational',
  allowedActions: 'task_guidance',
  workflowHints: 'task_guidance',
  higherEdTask: 'task_guidance',
  'liveStatus.studyLoad': 'registration_status',
  'liveStatus.activeHolds': 'registration_status',
  'liveStatus.holdSeverity': 'registration_status',
  'liveStatus.waitlistOffers': 'registration_status',
  'liveStatus.waitlistExpiryHours': 'registration_status',
  'liveStatus.openTasks': 'registration_status',
  'liveStatus.todaySchedule': 'registration_status',
  'liveStatus.nextEventMinutes': 'registration_status',
  'liveStatus.financialAid': 'financial',
  'liveStatus.workStudy': 'financial',
  'schedulePreferences.earliestClassTime': 'schedule',
  'schedulePreferences.latestClassTime': 'schedule',
  'schedulePreferences.excludedDays': 'schedule',
  'schedulePreferences.workBlocks': 'schedule',
  'schedulePreferences.preferredModalities': 'schedule',
  'schedulePreferences.commutePolicy': 'schedule',
  'draftScheduleEdits.scheduleA': 'schedule',
  'draftScheduleEdits.scheduleB': 'schedule',
  'draftScheduleEdits.scheduleC': 'schedule',
})

/** Fields of the request itself (not the context) that carry no person-specific data. */
const TOP_LEVEL_FIELDS = new Set([
  'operation', 'reason', 'systemPrompt', 'task', 'preferredModel', 'budgetRemaining',
  'dailySpend', 'dailyBudget', 'requestedArtifacts', 'route',
])
/** Stands in for the question when guidance consent is not held. */
export const GENERIC_QUESTION = 'What should I do next?'

const PROTECTED_NAME = /ssn|social.?security|birth|dob|health|medical|diagnos|disab|accommodat|counsel|therap|immigra|visa|address|phone|email|passport|license|biometric|race|ethnic|religio/i
const NESTED_OBJECTS = new Set(['liveStatus', 'schedulePreferences', 'draftScheduleEdits'])

const reasonFor = (path) => (PROTECTED_NAME.test(path) ? 'protected_record' : 'unclassified')

/**
 * Minimize the model-facing parts of an AIRouter request.
 *
 * @param {object} request an AIRouter request body (see buildAIRouterRequest)
 * @param {{ consentScopes?: string[] }} options scopes the subject has granted
 * @returns {{ request: object, withheld: object[], consentApplied: string[] }}
 */
export const minimizeAIRouterRequest = (request = {}, { consentScopes = [] } = {}) => {
  const granted = new Set(Array.isArray(consentScopes) ? consentScopes : [])
  const withheld = []
  const consentApplied = new Set()

  const decide = (path) => {
    const rule = AI_CONTEXT_FIELD_RULES[path]
    if (!rule) {
      withheld.push({ path, class: null, reason: reasonFor(path), consentScope: null })
      return false
    }
    const { consentScope } = AI_CONTEXT_CLASSES[rule]
    if (consentScope && !granted.has(consentScope)) {
      withheld.push({ path, class: rule, reason: 'consent_required', consentScope })
      return false
    }
    if (consentScope) consentApplied.add(consentScope)
    return true
  }

  const context = {}
  for (const [key, value] of Object.entries(request.context || {})) {
    if (NESTED_OBJECTS.has(key) && value && typeof value === 'object') {
      const kept = Object.fromEntries(Object.entries(value).filter(([child]) => decide(`${key}.${child}`)))
      if (Object.keys(kept).length) context[key] = JSON.parse(JSON.stringify(kept))
    } else if (decide(key)) {
      context[key] = JSON.parse(JSON.stringify(value))
    }
  }

  const profile = request.clientProfile || null
  let clientProfile = profile
  if (profile) {
    const mayIdentify = granted.has(AI_CONTEXT_CLASSES.identity.consentScope)
    if (mayIdentify) consentApplied.add(AI_CONTEXT_CLASSES.identity.consentScope)
    else withheld.push({ path: 'clientProfile.id', class: 'identity', reason: 'consent_required', consentScope: AI_CONTEXT_CLASSES.identity.consentScope })
    clientProfile = {
      id: mayIdentify ? profile.id : 'withheld',
      persona: profile.persona,
      roles: Array.isArray(profile.roles) ? [...profile.roles] : [],
    }
  }

  const outbound = {}
  for (const [key, value] of Object.entries(request)) {
    if (TOP_LEVEL_FIELDS.has(key)) outbound[key] = JSON.parse(JSON.stringify(value ?? null))
    else if (!['context', 'clientProfile', 'history'].includes(key)) withheld.push({ path: key, class: null, reason: reasonFor(key), consentScope: null })
  }

  // The question is derived from the same sensitive data as the guidance, so it needs the same consent.
  const guidance = AI_CONTEXT_CLASSES.task_guidance.consentScope
  if (Array.isArray(request.history) && request.history.length) {
    if (granted.has(guidance)) {
      consentApplied.add(guidance)
      outbound.history = JSON.parse(JSON.stringify(request.history))
    } else {
      withheld.push({ path: 'history', class: 'task_guidance', reason: 'consent_required', consentScope: guidance })
      outbound.history = [{ role: 'user', content: GENERIC_QUESTION }]
    }
  } else {
    outbound.history = []
  }

  return { request: { ...outbound, context, clientProfile }, withheld, consentApplied: [...consentApplied] }
}
