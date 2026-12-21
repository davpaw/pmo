import { DEFAULT_LANGUAGES, requestTypeChangeProblems, requestTypesProblems } from '../../../src/contracts/request-types.js'
import { DEFAULT_RETENTION_MONTHS, ticketSettingsProblems } from '../../../src/contracts/service-tickets.js'

/**
 * Request types (step 8.10.16): the college defines what a student can start besides the governed changes, as decided in 8.10.14.
 * Each type is one record (id, kind ask | ticket | change, words in every language, owning office or source), kept in the setup
 * run, so the college creates, changes and retires a type here and nothing is hard-coded in a screen. Setup holds no secret: a
 * feed's location or credential lives in a named environment variable outside the repository, and setup records only that name.
 * A type is never deleted (it is retired and keeps its id and words), and a retired id is not reused.
 */
export const REQUEST_TYPES_PROMPTS = Object.freeze({
  types: 'request_types_json', current: 'request_types_current_json', offices: 'request_offices', officeRoles: 'request_office_roles', retention: 'ticket_retention_months', feeds: 'request_feed_refs', owner: 'request_types_owner', confirmed: 'request_types_confirmed',
})
export const REQUEST_TYPES_SHAPE = '[{"id":"room-issue","kind":"ticket","office":"residence-life","words":{"en-US":{"title":"Room issue"},"es-US":{"title":"Problema de habitación"}}},{"id":"dinner","kind":"ask","source":"dining.menu","feed":"DINING_FEED_REF","words":{"en-US":{"title":"What\'s for dinner","example":"What is for dinner?"},"es-US":{"title":"Qué hay de cena","example":"¿Qué hay de cena?"}}},{"id":"housing","kind":"change","source":"highered.housing.housing-preference","words":{"en-US":{"title":"Housing"},"es-US":{"title":"Vivienda"}}}]'
export const REQUEST_FEED_ROTATION = 'A feed credential is kept in the environment variable named here, outside the repository, and setup records only that name. To rotate it: issue a new credential at the feed\'s provider, put it in that variable, restart the platform, confirm the feed still answers, then revoke the old one. A type that names a feed whose variable is empty answers that the college has not connected it.'
export const REQUEST_TYPES_CHANGE = 'To add, change or retire a type: edit the list and run setup again, pasting the list now in force as the current list. A type is retired by setting its status to retired with the date; it is never deleted, keeps its id and words, and its id is not reused. Setup validates the list but does not change what students see: once the approving office has confirmed it, an institution administrator publishes it with PUT /v1/platform/request-types (send {"types": [...]}). The platform checks it again, keeps the list in force if it fails, audits each publication and serves students only the active types. Until a list is published a student is offered none. No secret is sent or stored.'
export const TICKET_SETTINGS_NOTE = `Service tickets are personal data. Only the student and the staff roles named for the owning office read a ticket, every read is audited, and no model reads one. Closed tickets are kept for the retention period recorded here (${DEFAULT_RETENTION_MONTHS} months when none is entered) and then removed. Once the approving office has confirmed, an institution admin publishes the office roles and the period (PUT /v1/platform/service-ticket-settings with offices and retentionMonths); the platform checks them again.`
const OWNERS = ['registrar', 'student-affairs']
const NAME = /^[a-z][a-z0-9-]{1,39}$/
const REF = /^[A-Z][A-Z0-9_]{2,63}$/

const parse = (text) => { try { return JSON.parse(text) } catch { return undefined } }
const names = (text) => String(text ?? '').split(/[\s,]+/).map((item) => item.trim()).filter(Boolean)
const needsOffices = (types) => Array.isArray(types) && types.some((type) => type?.kind === 'ticket')
const rolePairs = (text) => {
  const offices = {}
  for (const item of names(text)) { const [office, role, ...rest] = item.split('='); if (!office || !role || rest.length) return null; (offices[office] ??= []).push(role) }
  return offices
}
const feedsOf = (types) => [...new Set((Array.isArray(types) ? types : []).filter((type) => type?.kind === 'ask' && type.feed).map((type) => type.feed))]

const PROMPTS = [
  { id: REQUEST_TYPES_PROMPTS.types, kind: 'text', required: true, label: 'Enter the request types as a JSON list (id, kind, words in each language, and the owning office, source or feed reference). Enter [] when the college has none. No secret, address or credential belongs here.', placeholder: REQUEST_TYPES_SHAPE },
  { id: REQUEST_TYPES_PROMPTS.current, kind: 'text', required: true, label: 'Enter the list of request types now in force, so no type is deleted and no retired id is reused. Enter [] the first time.', placeholder: '[]' },
  { id: REQUEST_TYPES_PROMPTS.owner, kind: 'choice', required: true, label: 'Which office approves the request types and any change to them?', options: [{ value: 'registrar', label: 'Registrar' }, { value: 'student-affairs', label: 'Student affairs' }] },
  { id: REQUEST_TYPES_PROMPTS.confirmed, kind: 'choice', required: true, label: 'Has that office confirmed these types, their words in every language and their owning offices are the college\'s?', options: [{ value: 'confirmed', label: 'Yes, confirmed' }] },
]

export const requestTypesSetupAdapter = {
  id: 'request-types', title: 'Request types: asks, service tickets and governed changes',
  detect() { return { detections: {}, suggestions: [] } },
  getPrompts(run) {
    const a = run.answers || {}, types = parse(a[REQUEST_TYPES_PROMPTS.types])
    return [
      ...PROMPTS.filter((prompt) => !a[prompt.id]),
      ...(Array.isArray(types) && needsOffices(types) && !a[REQUEST_TYPES_PROMPTS.offices] ? [{ id: REQUEST_TYPES_PROMPTS.offices, kind: 'text', required: true, label: 'Which offices own service tickets? List their ids separated by commas, for example residence-life, it.', placeholder: 'residence-life, it' }] : []),
      ...(Array.isArray(types) && needsOffices(types) && !a[REQUEST_TYPES_PROMPTS.officeRoles] ? [{ id: REQUEST_TYPES_PROMPTS.officeRoles, kind: 'text', required: true, label: 'Which staff roles read each office\'s tickets? Enter office=role pairs separated by commas, for example residence-life=housing-coordinator, it=support-coach. Only these roles and the student who raised a ticket can read it.', placeholder: 'residence-life=housing-coordinator, it=support-coach' }] : []),
      ...(Array.isArray(types) && needsOffices(types) && !a[REQUEST_TYPES_PROMPTS.retention] ? [{ id: REQUEST_TYPES_PROMPTS.retention, kind: 'text', required: false, label: `How many months are closed tickets kept before they are removed? Leave blank for ${DEFAULT_RETENTION_MONTHS}.`, placeholder: String(DEFAULT_RETENTION_MONTHS) }] : []),
      ...(Array.isArray(types) && feedsOf(types).length && !a[REQUEST_TYPES_PROMPTS.feeds] ? [{ id: REQUEST_TYPES_PROMPTS.feeds, kind: 'text', required: true, label: 'Which environment variables hold the feeds the asks use? List the variable names separated by commas. Never enter a value.', placeholder: feedsOf(types).join(', ') }] : []),
    ]
  },
  buildConfig(run) {
    const a = run.answers || {}
    return {
      types: parse(a[REQUEST_TYPES_PROMPTS.types]), current: parse(a[REQUEST_TYPES_PROMPTS.current]) ?? [],
      offices: names(a[REQUEST_TYPES_PROMPTS.offices]), officeRoles: rolePairs(a[REQUEST_TYPES_PROMPTS.officeRoles]),
      retentionMonths: String(a[REQUEST_TYPES_PROMPTS.retention] ?? '').trim() === '' ? DEFAULT_RETENTION_MONTHS : Number(String(a[REQUEST_TYPES_PROMPTS.retention]).trim()), feeds: names(a[REQUEST_TYPES_PROMPTS.feeds]),
      owner: a[REQUEST_TYPES_PROMPTS.owner] || '', confirmed: a[REQUEST_TYPES_PROMPTS.confirmed] === 'confirmed',
    }
  },
  validate(run) {
    const c = run.moduleConfig?.['request-types'] || this.buildConfig(run)
    const problems = Array.isArray(c.types) ? requestTypesProblems(c.types, { languages: DEFAULT_LANGUAGES }) : ['Enter the request types as a JSON list.']
    if (!Array.isArray(c.types)) return [...problems, ...(OWNERS.includes(c.owner) ? [] : ['Name the office that approves the request types.']), ...(c.confirmed ? [] : ['The approving office must confirm the types before setup counts them as configured.'])]
    const previous = Array.isArray(c.current) ? c.current : []
    const prior = run.moduleConfig?.['request-types']?.types
    return [
      ...problems,
      ...(Array.isArray(c.current) ? requestTypesProblems(c.current, { languages: DEFAULT_LANGUAGES }).map((text) => `Current list: ${text}`) : ['The current list is a JSON list; enter [] the first time.']),
      ...requestTypeChangeProblems(Array.isArray(prior) && prior.length ? prior : previous, c.types),
      ...c.types.filter((type) => type?.kind === 'ticket' && NAME.test(type.office ?? '') && !c.offices.includes(type.office)).map((type) => `${type.id}: its office ${type.office} is not in the list of offices that own tickets.`),
      ...c.offices.filter((office) => !NAME.test(office)).map((office) => `${office} is not an office id (lowercase words joined by hyphens).`),
      ...(needsOffices(c.types) ? [
        ...(c.officeRoles ? ticketSettingsProblems({ offices: c.officeRoles, retentionMonths: c.retentionMonths }) : ['Enter the roles as office=role pairs, for example residence-life=housing-coordinator.']),
        ...c.types.filter((type) => type?.kind === 'ticket' && type.status !== 'retired' && NAME.test(type.office ?? '') && c.officeRoles && !c.officeRoles[type.office]).map((type) => `${type.id}: name the staff roles that read tickets for ${type.office}.`),
      ] : []),
      ...c.feeds.filter((name) => !REF.test(name)).map((name) => `${name} is not an environment variable name; enter the name, never a value.`),
      ...feedsOf(c.types).filter((name) => !c.feeds.includes(name)).map((name) => `The feed ${name} is not in the list of feed variables.`),
      ...(OWNERS.includes(c.owner) ? [] : ['Name the office that approves the request types.']),
      ...(c.confirmed ? [] : ['The approving office must confirm the types before setup counts them as configured.']),
    ]
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const c = run.moduleConfig?.['request-types'] || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated', source: 'setup-run', owner: c.owner, requestTypes: c.types, offices: c.offices, officeRoles: c.officeRoles ?? {}, retentionMonths: needsOffices(c.types) ? c.retentionMonths : null, feedReferences: c.feeds,
        status: c.types.length ? 'recorded' : 'none-recorded', publicSettings: {}, envKeys: c.feeds, shape: REQUEST_TYPES_SHAPE, credentialReferences: {},
        instructions: `${c.types.length ? '' : 'The college recorded no request types, so a student is offered none and nothing is made up. '}${REQUEST_TYPES_CHANGE} ${needsOffices(c.types) ? `${TICKET_SETTINGS_NOTE} ` : ''}${REQUEST_FEED_ROTATION}`,
      },
    }
  },
}
