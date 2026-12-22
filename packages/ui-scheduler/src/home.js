import { button, createMessages, html } from '@highered/shared-ui'
import { routeLabel, routeLabelText } from '@highered/ui-kernel'

export const SCHEDULER_HOME_MESSAGES = Object.freeze({
  'en-US': {
    'home.title': 'Home',
    'home.open': 'Open {scenario}',
    'home.detail': 'Open {scenario} to review the current schedule and use its existing controls. {decisions} and {gate} stay available from navigation.',
  },
  'es-US': {
    'home.title': 'Inicio',
    'home.open': 'Abrir {scenario}',
    'home.detail': 'Abra {scenario} para revisar el horario actual y utilizar sus controles existentes. {decisions} y {gate} siguen disponibles en la navegación.',
  },
})

export const schedulerHomeRoute = Object.freeze({
  id: 'scheduler-home',
  label: routeLabel('scheduler.route.home', { 'en-US': SCHEDULER_HOME_MESSAGES['en-US']['home.title'], 'es-US': SCHEDULER_HOME_MESSAGES['es-US']['home.title'] }),
  icon: '⌂',
})

/** A separate entry keeps the structured Scenario target reachable before and after mobile cards. */
export const renderSchedulerHome = (state, meta) => {
  const { message } = createMessages(SCHEDULER_HOME_MESSAGES, state.preferences)
  const routes = meta?.routes?.[state.role] || []
  const name = (id, fallback) => routeLabelText(routes.find(route => route.id === id)?.label, state) || fallback
  const labels = { scenario: name('scenario', 'Scenario'), decisions: name('inbox', 'Decisions'), gate: name('scenario-gate', 'Scenario gate') }
  return html`<section aria-labelledby="scheduler-home-title">
    <h1 id="scheduler-home-title" class="page-title">${message('home.title')}</h1>
    <div class="card">
      ${button({ label: message('home.open', labels), kind: 'primary', data: { action: 'navigate', route: 'scenario' } })}
      <p>${message('home.detail', labels)}</p>
    </div>
  </section>`
}
