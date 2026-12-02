import { html } from '@highered/shared-ui'
import { ROLES } from './data.js'

export const when = (iso) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

export const OUTCOME = Object.freeze({ pass: ['Pass', 'ok'], 'needs-review': ['Needs review', 'warn'], info: ['Note', 'info'] })

const STATUS = Object.freeze({
  approved: ['Approved', 'ok'],
  rejected: ['Declined', 'danger'],
  withdrawn: ['Withdrawn', 'neutral'],
  closed: ['Closed', 'neutral'],
})

export const chip = (text, tone = 'neutral') => html`<span class="chip chip--${tone}">${text}</span>`

/** A proposal's status. A pending one names who must decide it. */
export const statusChip = (proposal) => (proposal.status === 'pending'
  ? chip(`With ${ROLES[proposal.approverRole]?.label.toLowerCase() || 'approver'}`, 'warn')
  : chip(...(STATUS[proposal.status] || [proposal.status, 'neutral'])))

export const renderTimeline = (items) => html`<ol class="timeline">${items.map((item) => html`<li><time datetime="${item.at}">${when(item.at)}</time> ${item.label}</li>`)}</ol>`

export const renderImpact = (impact) => html`<dl class="impact">
  <div><dt>Graduation</dt><dd>${impact.graduation}</dd></div>
  <div><dt>Aid</dt><dd>${impact.aid}</dd></div>
  <div><dt>Tuition</dt><dd>${impact.tuition}</dd></div>
  <div><dt>Seats</dt><dd>${impact.seats}</dd></div>
</dl>`
