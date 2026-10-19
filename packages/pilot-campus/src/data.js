import { createHousingService } from '@highered/dorms'
import { createDiningService } from '@highered/food-plans'
import { createParkingPermitView } from '@highered/parking'
import { createSafetyBrief, createSafetyService } from '@highered/safety'
import { createCampusLifeService, screenAnnouncement } from '@highered/campus-life'
import { personOf } from '@highered/pilot-kernel'

const ruleError = (title = 'Setting not allowed') => ({ title, message: 'That value is outside what is allowed.', action: 'Use a value within the range shown.' })

export const HOUSING_ERRORS = Object.freeze({ HOUSING_RULE_REJECTED: ruleError() })
export const DINING_ERRORS = Object.freeze({ DINING_RULE_REJECTED: ruleError() })
export const PARKING_ERRORS = Object.freeze({ PARKING_RULE_REJECTED: ruleError() })
export const SAFETY_ERRORS = Object.freeze({ SAFETY_RULE_REJECTED: ruleError() })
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
