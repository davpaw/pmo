import { DEFAULT_LANGUAGES, requestTypesProblems } from '../../../src/contracts/request-types.js'

/**
 * What onboarding lists about the college's request types (step 8.10.16): each type with its kind, status and title in every
 * language, the offices that own tickets and the setup reference names of the feeds. It reads what setup recorded
 * (`resources` of the request-types adapter) and invents nothing: with no type recorded it says so. A list that fails the
 * contract is reported, not listed.
 */
export const requestTypesListing = (recorded, { languages = DEFAULT_LANGUAGES } = {}) => {
  const types = Array.isArray(recorded?.requestTypes) ? recorded.requestTypes : null
  if (!types) return { status: 'not-recorded', types: [], offices: [], feeds: [], text: 'Request types have not been recorded in setup. A student is offered none.' }
  const problems = requestTypesProblems(types, { languages })
  if (problems.length) return { status: 'invalid', types: [], offices: [], feeds: [], problems, text: `The recorded request types fail the contract: ${problems.join(' ')}` }
  if (!types.length) return { status: 'none-recorded', types: [], offices: [], feeds: [], text: 'The college recorded no request types. A student is offered none and nothing is made up.' }
  const rows = types.map((type) => ({ id: type.id, kind: type.kind, status: type.status ?? 'active', titles: Object.fromEntries(languages.map((language) => [language, type.words[language].title])), office: type.office ?? null, source: type.source ?? null }))
  const offices = [...new Set(types.filter((type) => type.kind === 'ticket').map((type) => type.office))].sort()
  const feeds = [...new Set(types.filter((type) => type.kind === 'ask' && type.feed).map((type) => type.feed))].sort()
  const active = rows.filter((row) => row.status === 'active').length
  const roles = recorded?.officeRoles && typeof recorded.officeRoles === 'object' ? recorded.officeRoles : {}
  const ticketOffices = offices.map((office) => ({ office, roles: Array.isArray(roles[office]) ? [...roles[office]].sort() : [] }))
  const retentionMonths = offices.length ? (Number.isInteger(recorded?.retentionMonths) ? recorded.retentionMonths : 12) : null
  const tickets = offices.length ? ` Tickets are read only by the student and these roles: ${ticketOffices.map((item) => `${item.office} (${item.roles.join(', ') || 'no role set'})`).join('; ')}. Closed tickets are kept ${retentionMonths} months, then removed.` : ''
  return { status: 'recorded', types: rows, offices, ticketOffices, retentionMonths, feeds, text: `${active} active and ${rows.length - active} retired request types; ticket offices: ${offices.join(', ') || 'none'}; feed references: ${feeds.join(', ') || 'none'}.${tickets}` }
}
