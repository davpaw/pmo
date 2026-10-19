/**
 * Recruiting targets: who a campaign is for, and the rules that go with them.
 *
 * A target kind is plain data (international students, medical and health
 * sciences, staff, professors, and any kind an office adds). Offices may change
 * what is safe to change: the audience filter, channels, the size below which a
 * recruiter may send without approval, and the notices. Some things cannot be
 * configured away, so each pool carries floors: consent is always required,
 * workforce outreach always needs approval and never uses text messages, and
 * guarantees of admission or employment are never allowed.
 */

export const CHANNELS = Object.freeze(['email', 'sms'])

export const ROLES = Object.freeze({ enrollmentManager: 'enrollment-manager', talentLead: 'talent-lead' })

/** The two populations the recruiting workspace can reach, and the floors for each. */
export const POOLS = Object.freeze({
  prospects: Object.freeze({
    label: 'Prospective students',
    table: 'prospects',
    filters: ['territory', 'excludeTerritory', 'majorAny', 'source'],
    stages: Object.freeze([{ id: 'inquiry', label: 'Inquiry' }, { id: 'engaged', label: 'Engaged' }, { id: 'applied', label: 'Applied' }]),
    maxChannels: Object.freeze(['email', 'sms']),
    autoSendCeiling: 500,
    approvers: Object.freeze([ROLES.enrollmentManager]),
    defaultPrivacy: Object.freeze({ regimes: ['FERPA'], note: 'Prospect rows hold no names. Application detail stays in admissions.' }),
    defaultNotices: Object.freeze(['Unsubscribe link']),
    floorRules: Object.freeze([
      { id: 'guaranteed-outcome', pattern: 'guarantee[ds]?\\s+(admission|acceptance|a\\s+scholarship|financial\\s+aid)', why: 'Admission and aid are never promised in outreach.' },
    ]),
  }),
  candidates: Object.freeze({
    label: 'Employment candidates',
    table: 'candidates',
    filters: ['track', 'roleFamily', 'source'],
    stages: Object.freeze([{ id: 'sourced', label: 'Sourced' }, { id: 'screened', label: 'Screened' }, { id: 'interview', label: 'Interview' }, { id: 'offer', label: 'Offer' }, { id: 'hired', label: 'Hired' }]),
    maxChannels: Object.freeze(['email']),
    autoSendCeiling: 0,
    approvers: Object.freeze([ROLES.talentLead]),
    defaultPrivacy: Object.freeze({ regimes: ['EEO'], note: 'No age, sex, race, disability, national origin or health detail is stored or used. Employment outreach follows equal opportunity rules.' }),
    defaultNotices: Object.freeze(['Unsubscribe link', 'Equal opportunity statement']),
    floorRules: Object.freeze([
      { id: 'guaranteed-outcome', pattern: 'guarantee[ds]?\\s+(a\\s+job|employment|tenure|a\\s+raise|a\\s+promotion|salary)', why: 'Employment, tenure and pay are never promised in outreach.' },
      { id: 'protected-trait', pattern: '\\b(young|digital\\s+native|recent\\s+graduates?\\s+only|native\\s+speakers?|energetic|youthful|able-bodied)\\b', why: 'Outreach must not point at age, language background, health or other protected traits.' },
    ]),
  }),
})

const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const item of Object.values(value)) deepFreeze(item)
  }
  return value
}

const preset = (kind) => deepFreeze({ preset: true, forbidden: [], notices: [...POOLS[kind.pool].defaultNotices], privacy: { ...POOLS[kind.pool].defaultPrivacy }, ...kind })

export const DEFAULT_TARGET_KINDS = deepFreeze([
  preset({
    id: 'student', label: 'Student', summary: 'Prospective domestic undergraduates.', pool: 'prospects',
    filter: { excludeTerritory: ['International'] }, channels: ['email', 'sms'], autoSendBelow: 200,
    approverRole: ROLES.enrollmentManager, limits: { channels: ['email', 'sms'], autoSendBelow: 500 },
  }),
  preset({
    id: 'international', label: 'International', summary: 'Prospective students outside the United States.', pool: 'prospects',
    filter: { territory: 'International' }, channels: ['email'], autoSendBelow: 50,
    approverRole: ROLES.enrollmentManager, limits: { channels: ['email'], autoSendBelow: 100 },
    notices: ['Unsubscribe link', 'Privacy notice for the recipient’s country'],
    privacy: { regimes: ['FERPA', 'Country privacy law'], note: 'Local privacy law may apply. Counts only; no names leave the recruiting workspace.' },
    forbidden: [{ id: 'visa-promise', pattern: 'visa\\s+(is\\s+)?(approved|guaranteed)|we\\s+(can\\s+)?(get|secure)\\s+your\\s+visa', why: 'Immigration outcomes are never promised. Refer to the international office.' }],
  }),
  preset({
    id: 'medical', label: 'Medical and health sciences', summary: 'Prospects interested in health fields, chosen by field of study only.', pool: 'prospects',
    filter: { majorAny: ['Health', 'Nutrition', 'Exercise', 'Biochem', 'Microbiology'] }, channels: ['email'], autoSendBelow: 0,
    approverRole: ROLES.enrollmentManager, limits: { channels: ['email'], autoSendBelow: 50 },
    privacy: { regimes: ['FERPA'], note: 'Chosen by field of study only, never by health information. The recruiting workspace holds none.' },
    forbidden: [{ id: 'health-detail', pattern: 'diagnos|medication|your\\s+condition|illness|disabilit', why: 'Outreach never refers to a person’s health.' }],
  }),
  preset({
    id: 'staff', label: 'Staff', summary: 'Candidates for staff roles.', pool: 'candidates',
    filter: { track: 'staff' }, channels: ['email'], autoSendBelow: 0,
    approverRole: ROLES.talentLead, limits: { channels: ['email'], autoSendBelow: 0 },
  }),
  preset({
    id: 'professor', label: 'Professor', summary: 'Candidates for faculty positions.', pool: 'candidates',
    filter: { track: 'faculty' }, channels: ['email'], autoSendBelow: 0,
    approverRole: ROLES.talentLead, limits: { channels: ['email'], autoSendBelow: 0 },
    notices: ['Unsubscribe link', 'Equal opportunity statement', 'Search committee contact'],
  }),
])

const error = (code, field, message) => ({ code, field, message })
const isStringList = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string' && item.trim().length > 0)
const ID_PATTERN = /^[a-z][a-z0-9-]{1,31}$/

/** Checks one target kind against the floors of its pool. Returns a list of problems; empty means valid. */
export const validateTargetKind = (kind) => {
  const errors = []
  const pool = POOLS[kind?.pool]
  if (!kind || typeof kind !== 'object') return [error('INVALID', 'kind', 'A target kind is required.')]
  if (!ID_PATTERN.test(kind.id || '')) errors.push(error('ID_INVALID', 'id', 'Use 2 to 32 lowercase letters, digits or hyphens, starting with a letter.'))
  if (typeof kind.label !== 'string' || kind.label.trim().length === 0 || kind.label.length > 60) errors.push(error('LABEL_INVALID', 'label', 'A label of 1 to 60 characters is required.'))
  if (!pool) return [...errors, error('POOL_UNKNOWN', 'pool', 'Choose prospective students or employment candidates.')]

  const filter = kind.filter || {}
  for (const [key, value] of Object.entries(filter)) {
    if (!pool.filters.includes(key)) errors.push(error('FILTER_UNKNOWN', `filter.${key}`, `${key} is not a filter for ${pool.label.toLowerCase()}.`))
    else if (['majorAny', 'excludeTerritory'].includes(key) ? !isStringList(value) : typeof value !== 'string' || value.trim() === '') errors.push(error('FILTER_INVALID', `filter.${key}`, `${key} has the wrong shape.`))
  }

  const limits = kind.limits || {}
  const limitChannels = limits.channels
  if (!Array.isArray(limitChannels) || limitChannels.length === 0 || limitChannels.some((channel) => !pool.maxChannels.includes(channel))) {
    errors.push(error('LIMIT_CHANNELS', 'limits.channels', `Channels for ${pool.label.toLowerCase()} can only be: ${pool.maxChannels.join(', ')}.`))
  }
  if (!Number.isInteger(limits.autoSendBelow) || limits.autoSendBelow < 0 || limits.autoSendBelow > pool.autoSendCeiling) {
    errors.push(error('LIMIT_AUTOSEND', 'limits.autoSendBelow', `The most that can be sent without approval is ${pool.autoSendCeiling}.`))
  }

  if (!Array.isArray(kind.channels) || kind.channels.length === 0 || kind.channels.some((channel) => !CHANNELS.includes(channel) || !(limitChannels || []).includes(channel))) {
    errors.push(error('CHANNELS_INVALID', 'channels', `Choose at least one channel from: ${(limitChannels || []).join(', ') || 'none'}.`))
  }
  if (!Number.isInteger(kind.autoSendBelow) || kind.autoSendBelow < 0 || kind.autoSendBelow > (limits.autoSendBelow ?? 0)) {
    errors.push(error('AUTOSEND_INVALID', 'autoSendBelow', `Send without approval below a whole number from 0 to ${limits.autoSendBelow ?? 0}. Zero means every campaign needs approval.`))
  }
  if (!pool.approvers.includes(kind.approverRole)) errors.push(error('APPROVER_INVALID', 'approverRole', `Approval must come from: ${pool.approvers.join(', ')}.`))
  if (!isStringList(kind.notices)) errors.push(error('NOTICES_INVALID', 'notices', 'Notices must be a list of text.'))

  for (const rule of kind.forbidden || []) {
    try { new RegExp(rule.pattern, 'i') } catch { errors.push(error('RULE_INVALID', 'forbidden', `Rule ${rule.id} is not a valid pattern.`)) }
  }
  return errors
}

export const validateTargetKinds = (kinds) => {
  const errors = []
  const seen = new Set()
  for (const kind of kinds) {
    if (seen.has(kind.id)) errors.push(error('ID_DUPLICATE', 'id', `${kind.id} appears twice.`))
    seen.add(kind.id)
    errors.push(...validateTargetKind(kind).map((item) => ({ ...item, kindId: kind.id })))
  }
  return errors
}

const EDITABLE = Object.freeze(['label', 'summary', 'filter', 'channels', 'autoSendBelow', 'notices'])

/** Changes one kind. Locked fields (pool, limits, privacy, forbidden words) are refused, and the result must pass the floors. */
export const applyKindChange = (kinds, id, patch = {}) => {
  const current = kinds.find((kind) => kind.id === id)
  if (!current) return { ok: false, kinds, errors: [error('NOT_FOUND', 'id', 'No such target kind.')] }
  const locked = Object.keys(patch).filter((key) => !EDITABLE.includes(key))
  if (locked.length > 0) return { ok: false, kinds, errors: locked.map((key) => error('FIELD_LOCKED', key, `${key} cannot be changed here.`)) }
  const next = { ...current, ...patch, filter: patch.filter ? { ...patch.filter } : current.filter }
  const errors = validateTargetKind(next)
  if (errors.length > 0) return { ok: false, kinds, errors }
  return { ok: true, kinds: kinds.map((kind) => (kind.id === id ? deepFreeze(next) : kind)), errors: [] }
}

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32)

/** Adds a custom kind. It starts as strict as its pool allows: approval for every campaign. */
export const addTargetKind = (kinds, input = {}) => {
  const pool = POOLS[input.pool]
  if (!pool) return { ok: false, kinds, errors: [error('POOL_UNKNOWN', 'pool', 'Choose prospective students or employment candidates.')] }
  const kind = {
    id: input.id || slug(String(input.label || '')),
    label: String(input.label || '').trim(),
    summary: input.summary || '',
    pool: input.pool,
    filter: { ...(input.filter || {}) },
    channels: input.channels || ['email'],
    autoSendBelow: input.autoSendBelow ?? 0,
    approverRole: input.approverRole || pool.approvers[0],
    limits: { channels: [...pool.maxChannels], autoSendBelow: pool.autoSendCeiling },
    privacy: { ...pool.defaultPrivacy },
    notices: input.notices || [...pool.defaultNotices],
    forbidden: [],
    preset: false,
  }
  const errors = [...validateTargetKind(kind), ...(kinds.some((item) => item.id === kind.id) ? [error('ID_DUPLICATE', 'id', `${kind.id} already exists.`)] : [])]
  if (errors.length > 0) return { ok: false, kinds, errors }
  return { ok: true, kinds: [...kinds, deepFreeze(kind)], errors: [] }
}

export const removeTargetKind = (kinds, id) => {
  const kind = kinds.find((item) => item.id === id)
  if (!kind) return { ok: false, kinds, errors: [error('NOT_FOUND', 'id', 'No such target kind.')] }
  if (kind.preset) return { ok: false, kinds, errors: [error('PRESET', 'id', 'Built-in kinds can be changed but not removed.')] }
  return { ok: true, kinds: kinds.filter((item) => item.id !== id), errors: [] }
}

/** Whether a campaign of this size needs someone else's approval, and who decides. */
export const approvalFor = (kind, size) => {
  const required = kind.autoSendBelow === 0 || size >= kind.autoSendBelow
  return {
    required, approverRole: kind.approverRole, threshold: kind.autoSendBelow,
    reason: required
      ? (kind.autoSendBelow === 0 ? `Every ${kind.label} campaign needs approval.` : `${size} is at or above the ${kind.autoSendBelow} limit for ${kind.label} campaigns.`)
      : `${size} is below the ${kind.autoSendBelow} limit, so the recruiter may send.`,
  }
}

const matches = (kind, row) => {
  const filter = kind.filter || {}
  if (kind.pool === 'prospects') {
    if (filter.territory && row.territory !== filter.territory) return false
    if (filter.excludeTerritory?.includes(row.territory)) return false
    if (filter.majorAny && !filter.majorAny.some((part) => row.intendedMajor.includes(part))) return false
    return !filter.source || row.source === filter.source
  }
  if (filter.track && row.track !== filter.track) return false
  if (filter.roleFamily && row.roleFamily !== filter.roleFamily) return false
  return !filter.source || row.source === filter.source
}

const rowsFor = (kind, tables) => tables[POOLS[kind.pool].table] || []

/** Who a campaign for this kind may contact: matches, minus duplicates, minus anyone who has not agreed to the channel. */
export const buildAudience = (kind, tables, channel = kind.channels[0]) => {
  if (!kind.channels.includes(channel)) return { ok: false, code: 'CHANNEL_NOT_ALLOWED', message: `${kind.label} campaigns can use: ${kind.channels.join(', ')}.` }
  const matched = rowsFor(kind, tables).filter((row) => matches(kind, row))
  const unique = matched.filter((row) => !row.duplicateOf)
  const consented = unique.filter((row) => row.consent?.[channel] === true)
  return {
    ok: true, kindId: kind.id, pool: kind.pool, channel, matched: matched.length, excludedDuplicates: matched.length - unique.length,
    excludedNoConsent: unique.length - consented.length, size: consented.length, ids: consented.map((row) => row.id),
    approval: approvalFor(kind, consented.length),
  }
}

/** How many unique people are at each stage of the funnel for this kind. */
export const pipelineFor = (kind, tables) => {
  const rows = rowsFor(kind, tables).filter((row) => matches(kind, row) && !row.duplicateOf)
  const stages = POOLS[kind.pool].stages.map((stage) => ({ ...stage, count: rows.filter((row) => row.stage === stage.id).length }))
  return { kindId: kind.id, pool: kind.pool, total: rows.length, stages }
}

/** Checks a draft against the pool floors and the kind's own rules. */
export const checkDraft = (kind, draft = {}) => {
  const subject = String(draft.subject || '').trim()
  const body = String(draft.body || '').trim()
  const problems = []
  if (!subject) problems.push({ id: 'subject-required', why: 'A subject is required.' })
  if (!body) problems.push({ id: 'body-required', why: 'A message is required.' })
  if (body.length > 2000) problems.push({ id: 'body-too-long', why: 'Keep the message under 2000 characters.' })
  const text = `${subject}\n${body}`
  for (const rule of [...POOLS[kind.pool].floorRules, ...(kind.forbidden || [])]) {
    if (new RegExp(rule.pattern, 'i').test(text)) problems.push({ id: rule.id, why: rule.why })
  }
  return { ok: problems.length === 0, problems }
}
