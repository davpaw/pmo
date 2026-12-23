import { button, html } from '@highered/shared-ui'
import { routeLabel } from '@highered/ui-kernel'
import { draftsSummary, findingsSummary, labSummary, reviewSummary } from './policy-mobile.js'

const transfer = state => state.policies?.find(policy => policy.id === 'pol-transfer')
const standalone = state => !state.remote && !state.identity && !state.actor && !state.resources
const local = (state, en, es) => state.preferences.language === 'es-US' ? es : en
const number = (state, value) => new Intl.NumberFormat(state.preferences.locale).format(value)

export const transferAsk = {
  id: 'transfer-review', route: 'policy-home', grant: 'policy.author',
  title: routeLabel('policy.ask.transfer', { 'en-US': 'Transfer review', 'es-US': 'Revisión de transferencias' }),
  example: routeLabel('policy.ask.example', { 'en-US': 'Show transfer policy', 'es-US': 'Ver política de transferencias' }),
  box: {
    relevant: state => standalone(state) && Number.isFinite(transfer(state)?.value),
    values: state => [{ label: local(state, 'Credit limit', 'Límite de créditos'), value: number(state, transfer(state).value) }],
  },
}

const pages = {
  studio: ['Policies in force', 'Políticas vigentes', 'Draft change', 'Proponer cambio'],
  'policy-library': ['Policy library', 'Biblioteca de políticas', 'View policies', 'Ver políticas'],
  'policy-drafts': ['My drafts', 'Mis borradores', 'Edit drafts', 'Editar borradores', draftsSummary],
  'policy-simulation': ['Simulation lab', 'Laboratorio de simulación', 'Inspect simulations', 'Ver simulaciones', labSummary],
  'policy-findings': ['Findings', 'Hallazgos', 'Review findings', 'Revisar hallazgos', findingsSummary],
  'policy-review': ['Review queue', 'Cola de revisión', 'Review requests', 'Revisar solicitudes', reviewSummary],
  'policy-history': ['Policy history', 'Historial de políticas', 'Compare versions', 'Comparar versiones'],
}

// Creating a corrective draft from a finding lands on its editable record.
export const detailsOpen = (state, route) => state.openPolicyViews?.[route] ??
  ((route === 'policy-review' && Boolean(state.committeeReview)) ||
   (route === 'policy-drafts' && Boolean(state.drafts?.some(draft => draft.authorRole === state.role && draft.findingId && draft.status === 'draft'))))

export const summaryView = (route, renderDetail) => (state, meta) => {
  const [en, es, action, accion, summary] = pages[route]
  const open = detailsOpen(state, route)
  const disclosure = button({
    label: open ? local(state, 'Hide details', 'Ocultar detalles') : local(state, action, accion),
    data: { action: 'policy-details', id: route }, attributes: { 'aria-expanded': String(open) },
  })
  if (open) return html`${disclosure}${renderDetail(state, meta)}`
  const rule = transfer(state)
  const description = summary ? summary(state) : rule && (route === 'policy-history'
    ? local(state, 'Transfer review · version ', 'Revisión de transferencias · versión ') + number(state, rule.version)
    : local(state, 'Transfer credit limit · ', 'Límite de créditos · ') + number(state, rule.value))
  return html`<section><h1>${local(state, en, es)}</h1>
    ${description && html`<strong>${description}</strong>`}
    <p data-source="synthetic">${local(state, 'Sample policies. Authors cannot review their changes.', 'Políticas de muestra. Los autores no revisan sus cambios.')}</p>
    ${disclosure}</section>`
}
