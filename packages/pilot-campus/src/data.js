import { createHousingService, crewLoad, matchRoommates } from '@highered/dorms'
import { createDiningService } from '@highered/food-plans'
import { createParkingPermitView, fineBalance } from '@highered/parking'
import { createSafetyBrief, createSafetyReadHandlers, createSafetyService } from '@highered/safety'
import { createCampusLifeService, moderationQueue, moderationSummary, screenAnnouncement } from '@highered/campus-life'
import { personOf } from '@highered/pilot-kernel'

const ruleError = (title = 'Setting not allowed') => ({ title, message: 'That value is outside what is allowed.', action: 'Use a value within the range shown.' })

export const HOUSING_ERRORS = Object.freeze({ HOUSING_RULE_REJECTED: ruleError() })
export const DINING_ERRORS = Object.freeze({ DINING_RULE_REJECTED: ruleError() })
export const PARKING_ERRORS = Object.freeze({ PARKING_RULE_REJECTED: ruleError() })
export const SAFETY_ERRORS = Object.freeze({ SAFETY_RULE_REJECTED: ruleError() })
export const ROOMMATE_ERRORS = Object.freeze({ ROOMMATE_RULE_REJECTED: ruleError() })
export const FINE_ERRORS = Object.freeze({ FINE_RULE_REJECTED: ruleError() })
export const DISCLOSURE_ERRORS = Object.freeze({ DISCLOSURE_RULE_REJECTED: ruleError() })
export const MODERATION_ERRORS = Object.freeze({ MODERATION_RULE_REJECTED: ruleError() })
export const ANNOUNCE_ERRORS = Object.freeze({
  ANNOUNCEMENT_REJECTED: { title: 'Announcement not valid', message: 'The title, the message or the audience is missing or too long.', action: 'Read the message shown and try again.' },
  ANNOUNCEMENT_REQUESTED: { title: 'Already sent', message: 'An announcement with this title for this audience is already waiting.', action: 'Wait for the decision, or change the title.' },
})

let housing = null
let dining = null
let parking = null
let safety = null
let campusLife = null
/** The service data, built the first time a screen needs it. */
export const housingData = () => (housing ||= createHousingService())
export const diningData = () => (dining ||= createDiningService())
export const parkingData = () => (parking ||= createParkingPermitView())
export const safetyData = () => (safety ||= createSafetyBrief(createSafetyService()))
export const campusLifeData = () => (campusLife ||= createCampusLifeService())

const statusOf = (state, proposalId) => {
  const proposal = state.proposals.find((item) => item.id === proposalId)
  if (!proposal || proposal.status === 'pending') return 'awaiting'
  return proposal.status === 'approved' ? 'approved' : 'declined'
}
export const announcementStatus = statusOf

export const STATUS_CHIP = Object.freeze({
  awaiting: ['Awaiting a decision', 'warn'],
  approved: ['Approved to publish', 'ok'],
  declined: ['Declined', 'danger'],
})

export const AUDIENCE_LABEL = Object.freeze({ 'all-students': 'All students', residents: 'Residents', commuters: 'Commuters' })

/**
 * A campus announcement is a proposal: the audience size and the screening
 * result are shown to the approver before anything goes out. A screening hit
 * raises attention; it never publishes or blocks by itself.
 */
export const announcementProposal = ({ id, announcement, reach, screen, now }) => ({
  id, kind: 'campus-announcement', title: `Announce: ${announcement.title}`,
  subjectName: `${AUDIENCE_LABEL[announcement.audience]} announcement`, subjectIsYou: false,
  requestedAt: now, due: '2d', status: 'pending', approverRole: 'student-affairs', scopes: [],
  plan: [`Publish “${announcement.title}” to ${AUDIENCE_LABEL[announcement.audience].toLowerCase()}. Nothing goes out until it is approved.`],
  rationale: ['A message to a whole audience speaks for the institution, so the author does not approve it.', screen.hits.length ? `Screening raised ${screen.hits.length} review term${screen.hits.length === 1 ? '' : 's'}: ${screen.hits.join(', ')}.` : 'Screening raised no review terms.'],
  citations: ['Campus communications policy', 'Message screening terms'],
  impact: { 'people reached': reach, 'screening result': screen.risk, 'review terms hit': screen.hits.length, basis: 'observed' },
  trace: [
    { rule: 'The title, message and audience are valid', outcome: 'pass' },
    { rule: 'The author cannot approve their own message', outcome: 'pass' },
  ],
  decision: null, closedReason: null,
  timeline: [{ at: now, label: `${personOf('events-moderator')} asked for approval` }, { at: now, label: 'Policy: student affairs approval required' }],
})

export { screenAnnouncement }

/**
 * Demonstration records for the answers the campus services give once a college publishes the tables behind them. They are
 * sample data, labelled as such on every screen, and they hold no real student: ids are placeholders and no screen shows one.
 */
const dayAfter = (asOf, days) => new Date(Date.parse(asOf) + days * 86400000).toISOString()
const hourAfter = (asOf, hours) => new Date(Date.parse(asOf) + hours * 3600000).toISOString()

export const ROOMMATE_SAMPLE = Object.freeze([
  { studentId: 'sample-1', sleep: 'early', cleanliness: 4, guests: 'rarely', smokes: false },
  { studentId: 'sample-2', sleep: 'early', cleanliness: 5, guests: 'sometimes', smokes: false },
  { studentId: 'sample-3', sleep: 'late', cleanliness: 2, guests: 'often', smokes: false },
  { studentId: 'sample-4', sleep: 'flexible', cleanliness: 2, guests: 'often', smokes: false },
  { studentId: 'sample-5', sleep: 'late', cleanliness: 1, guests: 'often', smokes: true },
  { studentId: 'sample-6', sleep: 'early', cleanliness: 4, guests: 'rarely', smokes: false, needsAccessibleRoom: true },
])

/** Proposed pairs, counted, for the rule in force. Pairs are for the coordinator's work unit; the screen shows counts. */
export const roommateSummary = (rule) => {
  const { pairs, unmatched, skipped } = matchRoommates(ROOMMATE_SAMPLE, rule)
  return { pairs: pairs.length, unmatched: unmatched.length, skipped, best: pairs[0]?.score ?? null }
}

export const maintenanceSample = (asOf) => {
  const day = dayAfter(asOf, 2).slice(0, 10)
  return {
    day,
    crews: [{ id: 'crew-plumbing', name: 'Plumbing', trade: 'plumbing', dailyCapacity: 2 }, { id: 'crew-electrical', name: 'Electrical', trade: 'electrical', dailyCapacity: 1 }],
    requests: [
      { id: 'job-1', trade: 'plumbing', status: 'scheduled', crewId: 'crew-plumbing', scheduledFor: day },
      { id: 'job-2', trade: 'plumbing', status: 'in-progress', crewId: 'crew-plumbing', scheduledFor: day },
      { id: 'job-3', trade: 'electrical', status: 'scheduled', crewId: 'crew-electrical', scheduledFor: day },
      { id: 'job-4', trade: 'electrical', status: 'approved' },
    ],
  }
}

export const crewSummary = () => {
  const sample = maintenanceSample(housingData().asOf)
  return { day: sample.day, crews: crewLoad(sample.requests, sample.crews, sample.day), waiting: sample.requests.filter((item) => item.status === 'approved').length }
}

export const citationSample = (asOf) => [
  { id: 'cit-1', studentId: 'sample-1', violation: 'wrong-lot', issuedAt: dayAfter(asOf, -45), status: 'issued', payments: [] },
  { id: 'cit-2', studentId: 'sample-2', violation: 'no-permit', issuedAt: dayAfter(asOf, -10), status: 'issued', payments: [{ amountCents: 2500, at: dayAfter(asOf, -5), by: 'sample-clerk' }] },
  { id: 'cit-3', studentId: 'sample-3', violation: 'expired-permit', issuedAt: dayAfter(asOf, -60), status: 'waived', payments: [] },
]

/** What the sample citations owe under the fine rule in force, in whole cents. */
export const fineSummary = (rule) => {
  const asOf = parkingData().asOf
  const balances = citationSample(asOf).map((citation) => fineBalance(citation, asOf, rule))
  return { citations: balances.length, late: balances.filter((item) => item.late).length, owedCents: balances.reduce((sum, item) => sum + item.balanceCents, 0), lateFeeCents: balances.reduce((sum, item) => sum + item.lateFeeCents, 0) }
}

export const gateSample = () => {
  const view = parkingData()
  const permit = view.tables.parkingPermits.find((item) => item.status === 'active')
  const lots = view.tables.parkingLots
  const other = lots.find((lot) => lot.id !== permit?.lotId && lot.permitType !== lots.find((entry) => entry.id === permit?.lotId)?.permitType)
  return [permit?.lotId, other?.id].filter(Boolean).map((lotId) => ({
    lot: lots.find((lot) => lot.id === lotId)?.name ?? 'Unknown', ...view.gateCheck({ permitId: permit.id, lotId, at: view.asOf }),
  }))
}

export const disclosureSample = (asOf) => [
  { incidentId: 'inc-1', to: 'counseling', reason: 'sample', requestedBy: 'sample-staff', requestedAt: hourAfter(asOf, -30), status: 'approved', fields: ['severity', 'status'], decidedAt: hourAfter(asOf, -24), expiresAt: hourAfter(asOf, 40) },
  { incidentId: 'inc-2', to: 'conduct-office', reason: 'sample', requestedBy: 'sample-staff', requestedAt: hourAfter(asOf, -100), status: 'approved', fields: ['severity'], decidedAt: hourAfter(asOf, -90), expiresAt: hourAfter(asOf, -18) },
  { incidentId: 'inc-3', to: 'law-enforcement', reason: 'sample', requestedBy: 'sample-staff', requestedAt: hourAfter(asOf, -2), status: 'requested', fields: ['severity', 'status', 'followUpDueAt', 'category', 'building'] },
]

/** The disclosure answer exactly as the work unit gives it, over the sample requests. */
export const disclosureSummary = () => {
  const base = createSafetyService()
  const service = createSafetyService({ meta: { id: base.dataset, asOf: base.asOf }, tables: { ...base.tables, disclosureRequests: disclosureSample(base.asOf) } })
  return createSafetyReadHandlers(service)['highered.safety.disclosure-requests'].run()
}

export const reportSample = (asOf) => [
  ...['r-1', 'r-2', 'r-3'].map((reporterId) => ({ targetKind: 'message', targetId: 'msg-1', reporterId, reason: 'spam', at: asOf })),
  { targetKind: 'event', targetId: 'evt-1', reporterId: 'r-4', reason: 'safety', at: asOf },
  { targetKind: 'message', targetId: 'msg-2', reporterId: 'r-5', reason: 'other', at: asOf },
]

/** The moderation queue under the review threshold in force. Counts and reasons; no reporter and no post text. */
export const moderationData = (rule) => {
  const reports = reportSample(campusLifeData().asOf)
  return { summary: moderationSummary(reports, rule), queue: moderationQueue(reports, rule) }
}
