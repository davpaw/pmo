import { createFormatters, createMessages, html, statusPill } from '@highered/shared-ui'
import { plainOf } from './forecast-copy.js'

/**
 * The Provost's strategic home (8.16.8). It organizes the nine strategic areas of the academic model. Only two have a governed read
 * today (predictive analytics and scenario modeling), so they show a headline; the other seven say plainly that no governed read
 * serves them yet. A figure the platform has not supplied is "not loaded", never zero or invented. No registrar transaction
 * screen is composed here: the Provost governs the academic model, the Registrar operates it.
 */
export const PROVOST_AREAS = Object.freeze([
  { id: 'portfolio', read: null },
  { id: 'performance', read: null },
  { id: 'policy', read: null },
  { id: 'faculty', read: null },
  { id: 'profitability', read: null },
  { id: 'curriculum', read: null },
  { id: 'accreditation', read: null },
  { id: 'predictive', read: 'forecast' },
  { id: 'scenario', read: 'scenario' },
])

export const PROVOST_MESSAGES = {
  'en-US': {
    'home.title': 'Provost workspace',
    'home.principle': 'The Provost governs the academic model. The Registrar operates it. AI connects the two.',
    'home.areas': 'Strategic areas',
    'status.connected': 'Connected',
    'status.notConnected': 'Not connected',
    'area.portfolio.name': 'Academic portfolio',
    'area.performance.name': 'Institutional performance',
    'area.policy.name': 'Academic policy',
    'area.faculty.name': 'Faculty utilization',
    'area.profitability.name': 'Program profitability',
    'area.curriculum.name': 'Curriculum governance',
    'area.accreditation.name': 'Accreditation',
    'area.predictive.name': 'Predictive analytics',
    'area.scenario.name': 'Scenario modeling',
    'area.none': 'No governed read serves this area yet. Nothing is shown rather than a guess.',
    'area.predictive.headline': 'Expected fall enrollment: {value}',
    'area.predictive.notLoaded': 'The forecast figure is not loaded.',
    'area.scenario.headline': 'Test aid, outreach and sections below, and compare two saved scenarios.',
  },
  'es-US': {
    'home.title': 'Espacio de trabajo del Provost',
    'home.principle': 'El Provost gobierna el modelo académico. El Registrador lo opera. La IA conecta a ambos.',
    'home.areas': 'Áreas estratégicas',
    'status.connected': 'Conectado',
    'status.notConnected': 'No conectado',
    'area.portfolio.name': 'Portafolio académico',
    'area.performance.name': 'Desempeño institucional',
    'area.policy.name': 'Política académica',
    'area.faculty.name': 'Uso del profesorado',
    'area.profitability.name': 'Rentabilidad de programas',
    'area.curriculum.name': 'Gobernanza del currículo',
    'area.accreditation.name': 'Acreditación',
    'area.predictive.name': 'Analítica predictiva',
    'area.scenario.name': 'Modelado de escenarios',
    'area.none': 'Ninguna lectura gobernada atiende esta área todavía. No se muestra nada en lugar de una suposición.',
    'area.predictive.headline': 'Matrícula esperada de otoño: {value}',
    'area.predictive.notLoaded': 'La cifra del pronóstico no está cargada.',
    'area.scenario.headline': 'Pruebe ayuda, difusión y secciones abajo, y compare dos escenarios guardados.',
  },
}

/** The area cards: a headline only where a governed read exists and its figure is loaded. `figures` = { forecast: number|null, scenario: boolean }. */
export const provostHomeModel = (figures = {}) => PROVOST_AREAS.map((area) => {
  const connected = area.read === 'forecast' ? true : area.read === 'scenario' ? true : false
  const value = area.read === 'forecast' && Number.isFinite(figures.forecast) ? figures.forecast : null
  return { id: area.id, connected, value, kind: area.read }
})

const cache = new Map()
const messagesFor = (preferences = {}) => {
  const key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(PROVOST_MESSAGES, preferences)) }
  return cache.get(key)
}

export const renderProvostHome = (state, figures) => {
  const messages = messagesFor(state.preferences), say = (id, values) => messages.message(id, values)
  const formats = createFormatters(state.preferences)
  const cards = provostHomeModel(figures).map((area) => {
    let line = say('area.none')
    if (area.kind === 'forecast') line = area.value === null ? say('area.predictive.notLoaded') : say('area.predictive.headline', { value: plainOf(formats.number(area.value)) })
    if (area.kind === 'scenario') line = say('area.scenario.headline')
    return html`<article class="card" data-provost-area="${area.id}" data-connected="${area.connected ? 'yes' : 'no'}">
      <h3>${say(`area.${area.id}.name`)}</h3>
      ${statusPill({ label: say(area.connected ? 'status.connected' : 'status.notConnected'), tone: area.connected ? 'ok' : 'neutral' })}
      <p>${line}</p></article>`
  })
  return html`<section data-provost-home aria-labelledby="provost-title">
    <h2 id="provost-title">${say('home.title')}</h2>
    <p class="muted">${say('home.principle')}</p>
    <h3 class="sr-only">${say('home.areas')}</h3>
    <div class="grid">${cards}</div></section>`
}

/** The enrollment figure of the latest term in the server's aggregate, or null when it is hidden or absent (never zero). */
export const connectedForecastFigure = (model) => {
  const row = model.rows.at(-1), cell = row?.cells.find((entry) => /enroll/i.test(entry.id))
  return cell && cell.value !== null ? cell.value : null
}
