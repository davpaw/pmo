import { html, createMessages } from '@highered/shared-ui'

/** What an approver sees of a drafted proposal before the decision: who drafted it, why, what it read and what it assumes. */
const CATALOG = {
  'en-US': {
    title: 'How this was drafted',
    drafter: 'Drafted by {agent}',
    why: 'Why',
    noRationale: 'This request has no rationale on file.',
    sources: 'What it read',
    noCitations: 'This request cites no records.',
    assumptions: 'What the plan assumes',
    noAssumptions: 'This request states no assumptions.',
  },
  es: {
    title: 'Cómo se redactó',
    drafter: 'Redactado por {agent}',
    why: 'Por qué',
    noRationale: 'Esta solicitud no tiene justificación registrada.',
    sources: 'Lo que leyó',
    noCitations: 'Esta solicitud no cita registros.',
    assumptions: 'Qué supone el plan',
    noAssumptions: 'Esta solicitud no indica supuestos.',
  },
}

const SCALAR = (value) => ['string', 'number', 'boolean'].includes(typeof value) || value === null
const assumptionsOf = (proposal) => (proposal.steps || []).flatMap((step) => Object.entries(step?.payload && typeof step.payload === 'object' ? step.payload : {})
  .filter(([, value]) => SCALAR(value)).map(([key, value]) => ({ key, value })))

export const renderProposalReasoning = (proposal, state = {}) => {
  const messages = createMessages(CATALOG, state.preferences || {})
  const t = (id, values) => messages.message(id, values)
  const numbers = new Intl.NumberFormat(messages.locale)
  const shown = (value) => value === null ? '—' : typeof value === 'number' ? numbers.format(value) : String(value)
  const citations = Array.isArray(proposal.citations) ? proposal.citations : []
  const assumptions = assumptionsOf(proposal)
  const rationale = typeof proposal.rationale === 'string' ? proposal.rationale.trim() : ''
  return html`<section class="reasoning" data-proposal-reasoning="${proposal.id}"><h4>${t('title')}</h4>
    ${proposal.agentId ? html`<p data-reasoning-drafter>${t('drafter', { agent: proposal.agentId })}</p>` : ''}
    <h5>${t('why')}</h5>${rationale ? html`<p data-reasoning-rationale>${rationale}</p>` : html`<p data-reasoning-rationale="none">${t('noRationale')}</p>`}
    <h5>${t('sources')}</h5>${citations.length ? html`<ul data-reasoning-citations>${citations.map((item) => html`<li>${item?.label ?? item?.ref ?? String(item)}</li>`)}</ul>` : html`<p data-reasoning-citations="none">${t('noCitations')}</p>`}
    <h5>${t('assumptions')}</h5>${assumptions.length ? html`<ul data-reasoning-assumptions>${assumptions.map((item) => html`<li>${item.key}: ${shown(item.value)}</li>`)}</ul>` : html`<p data-reasoning-assumptions="none">${t('noAssumptions')}</p>`}
  </section>`
}
