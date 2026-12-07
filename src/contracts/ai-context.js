/**
 * Consent and data minimization for AIRouter requests.
 *
 * AIRouter is a separate service. Nothing about a person goes to it unless a
 * rule here classifies the field AND the consent the class needs is held. The
 * rules are an allowlist: a field nobody classified is withheld, so adding a
 * field to the context builder cannot leak it by accident. Withheld fields
 * whose names look like protected records (health, disability, counselling,
 * government ids, contact details) are reported as `protected_record` so a
 * reviewer sees them called out. Free text in `history` goes through the free-text rules below: an entry that
 * mentions a restricted matter is withheld, and the rest is minimized.
 */
import { RESTRICTED_TOPICS, deliveredMaskingRules } from './dictionary-types.js'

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

/** Shapes are deliberately closed: consent releases a value, never arbitrary records nested inside it. */
const string = (value) => typeof value === 'string'
const number = (value) => typeof value === 'number' && Number.isFinite(value)
const boolean = (value) => typeof value === 'boolean'
const strings = (value) => Array.isArray(value) && value.every(string)
const editFields = { bioTime: string, statsMode: string, addEveningLab: boolean }
export const AI_CONTEXT_VALUE_RULES = Object.freeze({
  persona: string, roles: strings, visibleModules: strings, allowedActions: strings, workflowHints: strings, higherEdTask: string,
  'liveStatus.studyLoad': string, 'liveStatus.activeHolds': number, 'liveStatus.holdSeverity': string,
  'liveStatus.waitlistOffers': number, 'liveStatus.waitlistExpiryHours': number, 'liveStatus.openTasks': number,
  'liveStatus.todaySchedule': string, 'liveStatus.nextEventMinutes': number, 'liveStatus.financialAid': string, 'liveStatus.workStudy': boolean,
  'schedulePreferences.earliestClassTime': string, 'schedulePreferences.latestClassTime': string,
  'schedulePreferences.excludedDays': strings, 'schedulePreferences.workBlocks': strings,
  'schedulePreferences.preferredModalities': strings, 'schedulePreferences.commutePolicy': string,
  'draftScheduleEdits.scheduleA': 'edit', 'draftScheduleEdits.scheduleB': 'edit', 'draftScheduleEdits.scheduleC': 'edit',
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

// ---- Free text a person typed or said (step 3.5.8) ----------------------------------------------------------------
//
// Patterns cannot recognise every name, diagnosis or aid detail, so free text is handled two ways. Text that mentions a
// restricted matter (health, disability, mental health, sexual conduct, immigration and the like) is never sent to a
// model: the caller answers it locally. Other text is minimized before it leaves: identifiers, contact details, money
// amounts and probable personal names are masked. A name typed in lower case, or as the first word of a sentence, is
// not recognised; the restricted-matter gate does not depend on recognising names.

// The rules themselves are owned by the data dictionary (dictionary-types.js: MASKING_RULES, RESTRICTED_TOPICS, and the
// rules derived from personal-data pattern attributes). A college's own dictionary adds to them: pass
// maskingRulesFromDictionary(dictionary).rules as `rules`.

/** Word stems that mark free text as restricted, from the dictionary's restricted topics. Each matches at a word start. */
export const RESTRICTED_FREE_TEXT_STEMS = Object.freeze(Object.values(RESTRICTED_TOPICS).flat())
const stemPattern = (stems) => new RegExp(`(?:^|[^a-z0-9])(?:${stems.map((stem) => stem.replace(/[-\s]/g, '[-\\s]?')).join('|')})`, 'i')
const RESTRICTED_FREE_TEXT = stemPattern(RESTRICTED_FREE_TEXT_STEMS)

/** 'restricted' when free text mentions a restricted matter and must not reach a model; otherwise 'ordinary'. */
export const freeTextSensitivity = (text, { topics = null } = {}) => {
  const expression = topics ? stemPattern(Object.values(topics).flat()) : RESTRICTED_FREE_TEXT
  return expression.test(String(text ?? '')) ? 'restricted' : 'ordinary'
}

const compiled = new Map()
const expressionFor = (rule) => {
  const source = rule.bounded ? `(?<![A-Za-z0-9])(?:${rule.source})(?![A-Za-z0-9])` : rule.source
  const key = `${rule.flags}/${source}`
  if (!compiled.has(key)) compiled.set(key, new RegExp(source, rule.flags.includes('g') ? rule.flags : `${rule.flags}g`))
  return compiled.get(key)
}
const DELIVERED_RULES = deliveredMaskingRules()
/** The kinds that identify a person, as opposed to amounts and titled names; used where only identifiers are masked. */
export const IDENTIFIER_RULE_IDS = Object.freeze(['email', 'national_id', 'student_id', 'phone', 'long_number'])
/** At most this many rules from a college's dictionary are applied, so a dictionary cannot slow every request without bound. */
export const MAX_CUSTOM_MASKING_RULES = 50

/** Applies rules in order; each replaces what it finds with its placeholder. */
export const applyMaskingRules = (text, rules = DELIVERED_RULES) => rules.reduce((out, rule) => out.replace(expressionFor(rule), rule.placeholder), String(text ?? ''))

/**
 * Free text with identifiers, contact details, money amounts and probable names masked. A capitalised word that is not
 * the first word of a sentence is taken for a name unless it is "I", an acronym, or a word in `keep` (for example the
 * words of the services the request is matched against). With `names: false` only titled names ("Dr. Raman") are
 * masked, for structured text whose capitalised words are labels rather than people. `rules` adds a college's own
 * personal-data patterns (see maskingRulesFromDictionary); they run before the delivered rules.
 */
/** Identifiers only (no amounts, no names): the delivered identifier kinds and the rules derived from personal-data attributes. */
export const maskIdentifiers = (text, rules = []) => applyMaskingRules(text, [
  ...rules.slice(0, MAX_CUSTOM_MASKING_RULES),
  ...DELIVERED_RULES.filter((rule) => IDENTIFIER_RULE_IDS.includes(rule.id) || rule.id.startsWith('attribute:')),
])

export const minimizeFreeText = (text, { keep = [], names = true, rules = [] } = {}) => {
  const known = new Set([...keep].map((word) => String(word).toLowerCase()))
  const masked = applyMaskingRules(text, [...rules.slice(0, MAX_CUSTOM_MASKING_RULES), ...DELIVERED_RULES])
  if (!names) return masked
  return masked.replace(/([^.!?\n]+)/g, (sentence) => {
    let first = true
    return sentence.replace(/\[[a-z]+\]|[A-Za-z][\w'’-]*/g, (word) => {
      if (word.startsWith('[')) { first = false; return word }
      const isFirst = first
      first = false
      if (isFirst || !/^[A-Z]/.test(word) || word === 'I' || /^[A-Z0-9]{2,}$/.test(word) || known.has(word.toLowerCase())) return word
      return '[name]'
    }).replace(/\[name\](?:\s+\[name\])+/g, '[name]')
  })
}

/**
 * Minimize the model-facing parts of an AIRouter request.
 *
 * @param {object} request an AIRouter request body (see buildAIRouterRequest)
 * @param {{ consentScopes?: string[] }} options scopes the subject has granted
 * @returns {{ request: object, withheld: object[], consentApplied: string[] }}
 */
export const minimizeAIRouterRequest = (request = {}, { consentScopes = [], rules = [] } = {}) => {
  const granted = new Set(Array.isArray(consentScopes) ? consentScopes : [])
  const withheld = []
  const consentApplied = new Set()

  const decide = (path) => {
    const rule = Object.hasOwn(AI_CONTEXT_FIELD_RULES, path) ? AI_CONTEXT_FIELD_RULES[path] : null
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

  const keepValue = (path, value) => {
    const shape = AI_CONTEXT_VALUE_RULES[path]
    if (shape === 'edit' && value && typeof value === 'object' && !Array.isArray(value)) {
      const kept = {}
      for (const [field, child] of Object.entries(value)) {
        if (Object.hasOwn(editFields, field) && editFields[field](child)) kept[field] = child
        else withheld.push({ path: `${path}.${field}`, class: null, reason: reasonFor(`${path}.${field}`), consentScope: null })
      }
      return kept
    }
    if (typeof shape === 'function' && shape(value)) return JSON.parse(JSON.stringify(value))
    withheld.push({ path, class: AI_CONTEXT_FIELD_RULES[path] || null, reason: 'invalid_shape', consentScope: null })
    return undefined
  }

  const context = {}
  for (const [key, value] of Object.entries(request.context || {})) {
    if (NESTED_OBJECTS.has(key) && value && typeof value === 'object') {
      const kept = Object.fromEntries(Object.entries(value).filter(([child]) => decide(`${key}.${child}`)).map(([child, entry]) => [child, keepValue(`${key}.${child}`, entry)]).filter(([, entry]) => entry !== undefined))
      if (Object.keys(kept).length) context[key] = JSON.parse(JSON.stringify(kept))
    } else if (decide(key)) {
      const kept = keepValue(key, value)
      if (kept !== undefined) context[key] = kept
    }
  }

  const profile = request.clientProfile || null
  let clientProfile = profile
  if (profile) {
    const mayIdentify = granted.has(AI_CONTEXT_CLASSES.identity.consentScope)
    if (mayIdentify) consentApplied.add(AI_CONTEXT_CLASSES.identity.consentScope)
    else withheld.push({ path: 'clientProfile.id', class: 'identity', reason: 'consent_required', consentScope: AI_CONTEXT_CLASSES.identity.consentScope })
    clientProfile = {
      id: mayIdentify && string(profile.id) ? profile.id : 'withheld',
      persona: string(profile.persona) ? profile.persona : undefined,
      roles: strings(profile.roles) ? [...profile.roles] : [],
    }
  }

  const outbound = {}
  for (const [key, value] of Object.entries(request)) {
    if (TOP_LEVEL_FIELDS.has(key)) {
      if (key === 'route' && value && typeof value === 'object') {
        const allowed = new Set(['system', 'domain', 'source', 'surface', 'interaction', 'operation', 'task', 'reason', 'contract_version'])
        outbound.route = Object.fromEntries(Object.entries(value).filter(([field, child]) => allowed.has(field) && (string(child) || child === null)))
      } else if (key === 'requestedArtifacts' ? strings(value) : ['budgetRemaining', 'dailySpend', 'dailyBudget'].includes(key) ? number(value) : string(value)) {
        outbound[key] = JSON.parse(JSON.stringify(value))
      } else if (value !== undefined) withheld.push({ path: key, class: null, reason: 'invalid_shape', consentScope: null })
    }
    else if (!['context', 'clientProfile', 'history'].includes(key)) withheld.push({ path: key, class: null, reason: reasonFor(key), consentScope: null })
  }

  // The question is derived from the same sensitive data as the guidance, so it needs the same consent.
  const guidance = AI_CONTEXT_CLASSES.task_guidance.consentScope
  if (Array.isArray(request.history) && request.history.length) {
    if (granted.has(guidance)) {
      consentApplied.add(guidance)
      const kept = []
      request.history.forEach((entry, index) => {
        if (!entry || !['user', 'assistant', 'system'].includes(entry.role) || !string(entry.content)) return
        if (freeTextSensitivity(entry.content) === 'restricted') {
          withheld.push({ path: `history[${index}]`, class: 'task_guidance', reason: 'sensitive_free_text', consentScope: guidance })
          return
        }
        kept.push({ role: entry.role, content: minimizeFreeText(entry.content, { rules }) })
      })
      outbound.history = kept.some((entry) => entry.role === 'user') ? kept : [...kept, { role: 'user', content: GENERIC_QUESTION }]
    } else {
      withheld.push({ path: 'history', class: 'task_guidance', reason: 'consent_required', consentScope: guidance })
      outbound.history = [{ role: 'user', content: GENERIC_QUESTION }]
    }
  } else {
    outbound.history = []
  }

  return { request: { ...outbound, context, clientProfile }, withheld, consentApplied: [...consentApplied] }
}
