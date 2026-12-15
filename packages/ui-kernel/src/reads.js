import { html } from '@highered/shared-ui'
import { shellMessage, sourceText } from './shell-copy.js'
import { routeLabelText } from './route-label.js'

/**
 * Honest states for data read from the platform. A screen must never turn
 * "we have not been given this yet" into "there is nothing", or a refused
 * request into an empty page. Each outcome of a read gets its own state and
 * its own words, and a module can word each of its read units for its own
 * screen.
 *
 * What the platform sends (see the platform API):
 *   200 { data: { found: true, ... } }                      loaded
 *   200 { data: { found: true, missing: ['grades'] } }      partial
 *   200 { data: { found: false, notLoaded: true } }         the college has not published it
 *   200 { data: { found: false } }                          loaded, and this person has none
 *   401 { error: { code: 'AUTHENTICATION_REQUIRED' } }      the session ended
 *   403 { error: { code: 'STEP_UP_REQUIRED' } }             a second confirmation is needed
 *   403 { error: { code: ... } }                            the role may not read this
 *   501 { error: { code: 'NOT_IMPLEMENTED' } }              no service provides it yet
 * Only the state is kept here, never the records: the data stays with the view
 * that draws it.
 */
export const READ_STATUS = Object.freeze({
  LOADING: 'loading',
  LOADED: 'loaded',
  PARTIAL: 'partial',
  NOT_LOADED: 'not-loaded',
  NO_RESULT: 'no-result',
  NOT_AVAILABLE: 'not-available',
  DENIED: 'denied',
  SESSION_EXPIRED: 'session-expired',
  STEP_UP_REQUIRED: 'step-up-required',
  FAILED: 'failed',
})

const S = READ_STATUS
const MAX_TEXT = 300
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const clean = (value) => (typeof value === 'string' ? value.trim().slice(0, MAX_TEXT) : '')

/** The states that replace a screen, as opposed to `loaded` and `partial`, which show it. */
export const BLOCKING_STATUSES = Object.freeze([S.LOADING, S.NOT_LOADED, S.NO_RESULT, S.NOT_AVAILABLE, S.DENIED, S.SESSION_EXPIRED, S.STEP_UP_REQUIRED, S.FAILED])

/** The two states that interrupt the person, not just the screen. */
export const SESSION_STATUSES = Object.freeze({ [S.SESSION_EXPIRED]: 'expired', [S.STEP_UP_REQUIRED]: 'step-up' })

/**
 * Reads a platform response, `{ status, body }`, into one state.
 * A missing or unreadable response, including a failed network call, is `failed`.
 */
export const classifyRead = (response) => {
  if (!isObject(response) || !Number.isInteger(response.status)) return { status: S.FAILED, message: '' }
  const { status } = response
  const body = isObject(response.body) ? response.body : {}
  const error = isObject(body.error) ? body.error : null
  const code = clean(error?.code)
  const message = clean(error?.message)

  if (code === 'STEP_UP_REQUIRED') return { status: S.STEP_UP_REQUIRED, code, message }
  if (status === 401) return { status: S.SESSION_EXPIRED, code: code || 'AUTHENTICATION_REQUIRED', message }
  if (status === 403) return { status: S.DENIED, code, message }
  if (status === 501 || code === 'NOT_IMPLEMENTED') return { status: S.NOT_AVAILABLE, code: code || 'NOT_IMPLEMENTED', message }
  if (status < 200 || status >= 300 || error) return { status: S.FAILED, code, message }

  const data = isObject(body.data) ? body.data : body
  if (data.found === false) return data.notLoaded === true ? { status: S.NOT_LOADED, message: clean(data.message) } : { status: S.NO_RESULT, message: clean(data.message) }
  const missing = Array.isArray(data.missing) ? data.missing.map(clean).filter(Boolean) : []
  if (missing.length || data.partial === true) return { status: S.PARTIAL, missing }
  return { status: S.LOADED }
}

const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1)
const listOf = (items) => items.join(', ')

/**
 * The words for one state of one read unit; a loaded read has none. A unit is `{ label, notLoaded?, noResult?, partial? }, label a lower-case noun phrase such as `your balance``;
 * the optional text replaces the default sentence for that state.
 */
const wording = (unit, read, t, compose) => {
  const label = unit.label
  switch (read.status) {
    case S.LOADED:
      return null
    case S.LOADING:
      return { title: t('read.loading.title', { label: label }), message: t('read.loading.message'), action: '', tone: 'neutral', role: 'status' }
    case S.NOT_LOADED:
      return {
        title: t('read.notLoaded.title', { label: cap(label) }),
        message: unit.notLoaded || t('read.notLoaded.message'),
        action: t('read.notLoaded.action'),
        tone: 'warn',
        role: 'status',
      }
    case S.NO_RESULT:
      return {
        title: t('read.noResult.title', { label: cap(label) }),
        message: unit.noResult || read.message || t('read.noResult.message'),
        action: t('read.noResult.action'),
        tone: 'neutral',
        role: 'status',
      }
    case S.PARTIAL:
      return {
        title: t('read.partial.title', { label: cap(label) }),
        message: compose(unit.partial || t('read.partial.message'), read.missing?.length ? t('read.partial.missing', { fields: listOf(read.missing) }) : ''),
        action: t('read.partial.action'),
        tone: 'warn',
        role: 'status',
      }
    case S.NOT_AVAILABLE:
      return { title: t('read.notAvailable.title', { label: cap(label) }), message: t('read.notAvailable.message'), action: t('read.notAvailable.action'), tone: 'neutral', role: 'status' }
    case S.DENIED:
      return { title: t('read.denied.title', { label: label }), message: read.message || t('read.denied.message'), action: t('read.denied.action'), tone: 'warn', role: 'alert' }
    case S.SESSION_EXPIRED:
      return { title: t('read.expired.title', { label: cap(label) }), message: t('read.expired.message'), action: t('read.expired.action'), tone: 'warn', role: 'alert' }
    case S.STEP_UP_REQUIRED:
      return { title: t('read.stepUp.title', { label: cap(label) }), message: t('read.stepUp.message'), action: t('read.stepUp.action'), tone: 'warn', role: 'alert' }
    default:
      return { title: t('read.failed.title', { label: cap(label) }), message: t('read.failed.message'), action: t('read.failed.action'), tone: 'warn', role: 'alert' }
  }
}

export const readWording = (unit, read) => wording(unit, read, sourceText, (...parts) => parts.join(''))

/** The empty answers the platform sends in English, by work unit: the sentence it sends and the shell copy that replaces it (8.1.29).
 *  Only a message that is exactly the known sentence is replaced; any other platform message is shown as it came. */
export const EMPTY_ANSWERS = Object.freeze({
  'highered.admissions.application-status': { key: 'read.empty.application', source: 'No application has been submitted.' },
  'highered.enrollment.offer': { key: 'read.empty.offer', source: 'No enrollment offer is on file.' },
  'highered.housing.housing-request': { key: 'read.empty.housing', source: 'No housing request is on file.' },
  'highered.programs.program-details': { key: 'read.empty.program', source: 'No program with that name.' },
})

/** One notice for one read unit in one state. */
export const renderReadNotice = (unit, read, unitId = '', preferences = {}) => {
  const known = read.status === S.NO_RESULT && !unit.noResult ? EMPTY_ANSWERS[unit.workUnitId || unitId] : null
  if (known && read.message === known.source) unit = { ...unit, noResult: shellMessage(preferences, known.key) }
  const words = wording(unit, read, (key, values) => shellMessage(preferences, key, values), (...parts) => html`${parts}`)
  return html`<section class="notice ${words.tone === 'warn' ? 'notice--warn' : ''}" role="${words.role}" data-read-state="${read.status}" data-read-unit="${unitId}">
  <h2>${words.title}</h2>
  <p>${words.message}</p>
  ${words.action && html`<p class="muted">${words.action}</p>`}
</section>`
}

/**
 * Wraps a view so it shows what a read really returned. With no read recorded
 * the view draws as before. With a blocking state the notice replaces the view;
 * with `partial` the notice sits above it. `units` is one unit id or several.
 */
export const readGate = (units, render) => (state, meta) => {
  const defined = meta.reads?.[state.role] || {}
  const known = [].concat(units).map((id) => [id, state.reads?.[id]]).filter(([, read]) => read)
  const unitOf = (id) => defined[id] || { label: id }
  const blocking = known.filter(([, read]) => BLOCKING_STATUSES.includes(read.status))
  if (blocking.length) return html`<div class="stack">${blocking.map(([id, read]) => renderReadNotice(unitOf(id), read, id, state.preferences))}</div>`
  const partial = known.filter(([, read]) => read.status === S.PARTIAL)
  const view = render(state, meta)
  if (!partial.length) return view
  return html`<div class="stack">${partial.map(([id, read]) => renderReadNotice(unitOf(id), read, id, state.preferences))}${view}</div>`
}

/** The banner for a session that ended or a step-up that is needed. It names the screen the person stays on. */
export const renderSessionBanner = (state, meta) => {
  const session = state.session
  if (!session) return ''
  const routes = meta.routes[session.place.role] || []
  const screen = routeLabelText(routes.find((route) => route.id === session.place.route)?.label, state) || sourceText('thisScreen')
  const expired = session.kind === 'expired'
  return html`<div class="banner" role="alert" data-session="${session.kind}">
    <p><strong>${expired ? shellMessage(state, 'sessionEnded') : shellMessage(state, 'secondConfirmation')}</strong>
      ${expired ? shellMessage(state, 'signInAgain') : shellMessage(state, 'confirmCode')}
      ${shellMessage(state, 'stayOnScreen', { screen })}</p>
    <button type="button" class="btn" data-action="resume-session">${expired ? shellMessage(state, 'signedIn') : shellMessage(state, 'confirmed')}</button>
  </div>`
}
