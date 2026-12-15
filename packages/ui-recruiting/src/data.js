import { createRecruitingService } from '@highered/recruiting'
import { personOf, roleLabel } from '@highered/ui-kernel'

export const RECRUITING_ERRORS = Object.freeze({
  DRAFT_REJECTED: { title: 'Message not allowed', message: 'The message breaks a rule for this kind of outreach.', action: 'Change the wording shown below and try again.' },
  CHANNEL_NOT_ALLOWED: { title: 'Channel not allowed', message: 'This kind of outreach cannot use that channel.', action: 'Choose one of the channels listed for the kind.' },
  EMPTY_AUDIENCE: { title: 'Nobody to contact', message: 'Nobody who matches has agreed to this channel.', action: 'Widen the audience or choose another channel.' },
  AUDIENCE_CHANGED: { title: 'The audience changed', message: 'Who this campaign reaches is not what was approved.', action: 'Create the campaign again so it is reviewed as it stands.' },
  TARGET_REJECTED: { title: 'Setting not allowed', message: 'That setting is outside what is allowed for this kind.', action: 'Read the limits shown beside the field.' },
  CAMPAIGN_INVALID: { title: 'Campaign needs a name', message: 'A campaign needs a name of 1 to 80 characters.', action: 'Add a name and try again.' },
  COHORT_REJECTED: { title: 'Cohort request not allowed', message: 'The cohort request was refused by policy or is missing required input.', action: 'Revise the prompt and try again.' },
  COHORT_PREVIEW_REQUIRED: { title: 'Preview required', message: 'Publish is available only after a successful preview.', action: 'Preview the cohort request first.' },
  ALREADY_SUBMITTED: { title: 'Already sent for review', message: 'This package is already with its reviewers.', action: 'Wait for the decision, or change the package to make a new version.' },
  PACKAGE_DECISION_REFUSED: { title: 'Decision not recorded', message: 'The decision breaks a rule for governed campaigns.', action: 'Read the reason shown and try again.' },
  ALREADY_DISPATCHED: { title: 'Already run', message: 'This version of the package has already been run through its channels.', action: 'Change the package to make a new version.' },
  PACKAGE_DISPATCH_BLOCKED: { title: 'Cannot be sent yet', message: 'The package is not approved, has expired or has changed.', action: 'Read what is listed on the package and fix it first.' },
  PACKAGE_REJECTED: { title: 'Package not created', message: 'The package breaks a rule for governed campaigns.', action: 'Change what is listed below and try again.' },
  COHORT_NAME_REQUIRED: { title: 'Cohort name required', message: 'Publishing requires a name for the cohort.', action: 'Add a short cohort name and publish again.' },
})

let service = null
/** The recruiting records, built the first time a screen needs them. */
export const recruitingData = () => (service ||= createRecruitingService())

export const audienceOf = (kind, channel) => recruitingData().audienceForKind(kind, channel)
export const pipelineOf = (kind) => recruitingData().pipelineForKind(kind)
export const cohortBuilder = () => recruitingData()

/** A campaign's status follows its proposal: it cannot send until the approver has decided. */
export const campaignStatus = (state, campaign) => {
  if (campaign.sentAt) return 'sent'
  if (!campaign.proposalId) return 'ready'
  const proposal = state.proposals.find((item) => item.id === campaign.proposalId)
  if (!proposal || proposal.status === 'pending') return 'awaiting-approval'
  return proposal.status === 'approved' ? 'ready' : 'declined'
}

export const STATUS_CHIP = Object.freeze({
  'awaiting-approval': ['Awaiting approval', 'warn'],
  ready: ['Ready to send', 'ok'],
  declined: ['Declined', 'danger'],
  sent: ['Sent', 'info'],
})

/** The proposal an approver sees for a campaign that needs approval. */
export const campaignProposal = ({ id, kind, campaign, audience, now }) => ({
  id, kind: 'campaign', title: `Campaign: ${campaign.name}`, subjectName: `${kind.label} outreach`, subjectIsYou: false,
  requestedAt: now, due: '1d', status: 'pending', approverRole: audience.approval.approverRole, scopes: [],
  plan: [`Send “${campaign.subject}” by ${campaign.channel} to ${audience.size} ${kind.label.toLowerCase()} contacts`],
  rationale: [audience.approval.reason, `${audience.excludedDuplicates} duplicates and ${audience.excludedNoConsent} people who have not agreed to ${campaign.channel} are left out`],
  citations: [`Target kind rules: ${kind.label}`, 'Consent held for each contact'],
  impact: { audience: `${audience.size} people`, channel: campaign.channel, 'left out': `${audience.excludedDuplicates + audience.excludedNoConsent}`, 'approval limit': kind.autoSendBelow === 0 ? 'Always' : `${kind.autoSendBelow} people` },
  trace: [
    { rule: audience.approval.reason, outcome: 'needs-review' },
    { rule: 'Contacts who have not agreed to the channel are left out', outcome: 'pass' },
    { rule: 'Duplicate records are left out', outcome: 'pass' },
    { rule: 'The recruiter cannot approve their own campaign', outcome: 'pass' },
  ],
  // The facts the approver's queue shows, as fields rather than sentences (the view words them, G-036).
  campaign: {
    name: campaign.name, kindId: kind.id, kindLabel: kind.label, channel: campaign.channel, subject: campaign.subject, body: campaign.body,
    requester: personOf('recruiter'), audienceSize: audience.size, matched: audience.matched, excludedDuplicates: audience.excludedDuplicates,
    excludedNoConsent: audience.excludedNoConsent, limit: kind.autoSendBelow, threshold: audience.approval.threshold, notices: kind.notices,
    dueAt: new Date(Date.parse(now) + 24 * 3_600_000).toISOString(), campaignId: campaign.id, sample: Boolean(campaign.sample),
  },
  decision: null, closedReason: null,
  timeline: [
    { at: now, label: `${personOf('recruiter')} asked to send this campaign` },
    { at: now, label: `Policy: ${roleLabel(audience.approval.approverRole).toLowerCase()} approval required` },
  ],
})

export const SAMPLE_PROPOSAL_ID = 'prop-sample-campaign'

/**
 * A request the demonstration holds so the approver's queue is never empty: a real campaign for the Student kind, built by
 * the same rules as one a recruiter creates. It is marked as a sample and is the only request of its kind the demo seeds.
 */
export const sampleCampaignProposal = (kind, now) => {
  const channel = 'email'
  const audience = audienceOf(kind, channel)
  const campaign = {
    id: 'cmp-sample', sample: true, name: 'Fall deadline reminder', channel,
    subject: 'Fall applications close March 1',
    body: 'Applications for the fall term close on March 1. Start early so we can help you finish. You can stop these messages at any time with the unsubscribe link in this message.',
  }
  return campaignProposal({ id: SAMPLE_PROPOSAL_ID, kind, campaign, audience, now })
}
