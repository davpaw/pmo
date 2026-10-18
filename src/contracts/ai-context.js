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
  allowedActions: 'operational',
  workflowHints: 'operational',
  higherEdTask: 'operational',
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
  schedulePreferences: 'schedule',
  draftScheduleEdits: 'schedule',
})

const PROTECTED_NAME = /ssn|social.?security|birth|dob|health|medical|diagnos|disab|accommodat|counsel|therap|immigra|visa|address|phone|email|passport|license|biometric|race|ethnic|religio/i
const NESTED_OBJECTS = new Set(['liveStatus'])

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

  return { request: { ...request, context, clientProfile }, withheld, consentApplied: [...consentApplied] }
}
