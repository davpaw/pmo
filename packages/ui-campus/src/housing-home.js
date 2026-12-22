import { button, createMessages, html } from '@highered/shared-ui'
import { routeLabel } from '@highered/ui-kernel'

export const HOUSING_HOME_MESSAGES = Object.freeze({
  'en-US': {
    home: 'Home',
    open: 'Open Housing',
    detail: 'Open the existing screen to review details and use its current controls.',
  },
  'es-US': {
    home: 'Inicio',
    open: 'Abrir Housing',
    detail: 'Abra la pantalla existente para revisar los detalles y utilizar sus controles actuales.',
  },
})

export const housingHomeRoute = Object.freeze({
  id: 'housing-home',
  label: routeLabel('campus.housing.home', { 'en-US': HOUSING_HOME_MESSAGES['en-US'].home, 'es-US': HOUSING_HOME_MESSAGES['es-US'].home }),
  icon: '⌂',
})

/** A usable entry before mobile cards; Housing keeps the office's existing controls. */
export const renderHousingHome = state => {
  const { message } = createMessages(HOUSING_HOME_MESSAGES, state.preferences)
  return html`<section aria-labelledby="housing-home-title">
    <h1 id="housing-home-title" class="page-title">${message('home')}</h1>
    <div class="card">
      ${button({ label: message('open'), kind: 'primary', data: { action: 'navigate', route: 'housing' } })}
      <p>${message('detail')}</p>
    </div>
  </section>`
}
