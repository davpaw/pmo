import { button, createMessages, html } from '@highered/shared-ui'
import { routeLabel } from '@highered/ui-kernel'

export const POLICY_HOME_MESSAGES = Object.freeze({
  'en-US': {
    home: 'Home',
    open: 'Open Overview',
    detail: 'Sample policies. Transfers above the limit need review.',
  },
  'es-US': {
    home: 'Inicio',
    open: 'Abrir Resumen',
    detail: 'Políticas de muestra. Las transferencias que exceden el límite requieren revisión.',
  },
})

export const policyHomeRoute = Object.freeze({
  id: 'policy-home',
  label: routeLabel('policy.home', { 'en-US': POLICY_HOME_MESSAGES['en-US'].home, 'es-US': POLICY_HOME_MESSAGES['es-US'].home }),
  icon: '⌂',
})

/** A minimal entry before mobile cards; the Overview keeps every control it has. */
export const renderPolicyHome = state => {
  const { message } = createMessages(POLICY_HOME_MESSAGES, state.preferences)
  return html`<section aria-labelledby="policy-home-title">
    <h1 id="policy-home-title" class="page-title">${message('home')}</h1>
    <div class="card">
      ${button({ label: message('open'), kind: 'primary', data: { action: 'navigate', route: 'studio' } })}
      <p>${message('detail')}</p>
    </div>
  </section>`
}
