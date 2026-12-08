import { html, statusPill } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'

/**
 * The top of a decision card: what is being decided, its state as a chip, who asked and when, when it lapses and whose
 * approval it needs, from the fields the server sends with every proposal. The full record stays one click away for audit.
 * The state and approver roles are shared-ui status pills, so every colour is a token.
 */
const WORDS = {
  en: {
    status: { awaiting_approval: ['Waiting for a decision', 'warn'], approved: ['Approved', 'ok'], rejected: ['Declined', 'danger'], executed: ['Done', 'ok'], expired: ['Expired', 'danger'], withdrawn: ['Withdrawn', ''] },
    requested: 'Requested', expires: 'Expires', needs: 'Needs approval from', details: 'Record details', unknownStatus: 'Status',
  },
  es: {
    status: { awaiting_approval: ['Esperando una decisión', 'warn'], approved: ['Aprobada', 'ok'], rejected: ['Rechazada', 'danger'], executed: ['Hecha', 'ok'], expired: ['Vencida', 'danger'], withdrawn: ['Retirada', ''] },
    requested: 'Solicitada', expires: 'Vence', needs: 'Requiere la aprobación de', details: 'Detalles del registro', unknownStatus: 'Estado',
  },
}
const wordsFor = (state) => WORDS[state?.preferences?.language?.split('-')[0]] || WORDS.en
const when = (value, locale, timeZone) => (typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(value)) : '')

const roleLabel = (role) => String(role).replace(/[-_]+/g, ' ').replace(/^./, (first) => first.toUpperCase())

/** What is being decided, in words: the goal the request states, or the work unit's own name when the summary carries none. */
export const decisionTitle = (proposal) => {
  const goal = proposal.intent?.goal || proposal.goal
  if (goal) return goal
  const unit = (proposal.workUnitIds || proposal.steps?.map((step) => step.workUnitId) || [])[0]
  return unit ? roleLabel(String(unit).split('.').at(-1)) : proposal.id
}

/** With a `record`, the full record is one click away; without one the caller shows its own details. */
export const renderDecisionHeader = (proposal, state, record) => {
  const t = wordsFor(state), locale = state?.preferences?.locale
  const zone = state?.preferences?.timeZone || 'UTC'
  const [label, tone] = t.status[proposal.status] || [`${t.unknownStatus}: ${proposal.status ?? ''}`, '']
  const needs = (proposal.decision?.requiredApprovals || []).map((item) => item?.role).filter(Boolean)
  const requested = when(proposal.createdAt, locale, zone), expires = when(proposal.expiresAt, locale, zone)
  return html`<div class="row" data-decision-header>
    ${statusPill({ label, tone: tone || 'neutral', data: { 'decision-status': proposal.status ?? '' } })}
    ${requested ? html`<span class="muted">${t.requested} ${requested}</span>` : ''}
    ${expires && proposal.status === 'awaiting_approval' ? html`<span class="muted">${t.expires} ${expires}</span>` : ''}
  </div>
  ${needs.length ? html`<p class="muted">${t.needs}: ${needs.map((role) => html`${statusPill({ label: roleLabel(role) })} `)}</p>` : ''}
  ${record === undefined ? '' : html`<details><summary>${t.details}</summary>${renderApiRecord(record, 0, state?.preferences)}</details>`}`
}
