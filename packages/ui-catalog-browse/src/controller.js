import { BROWSE_ASSIST_PATH } from '../../../src/contracts/catalog-browse.js'
import { assistBody } from './assist.js'
import { RESOURCE_IDS, browseOf, compareEntry, currentReleaseKey, outcomeOf, readsOf, releaseKeyOf, rowsOf } from './model.js'
import { CHIP_FIELDS, STARTERS, capabilitiesPath, cursorOf, detailPath, instructorsPath, reduceBrowse, searchPath } from './query.js'

/**
 * What a click or a form does, once, for both ways the screens run: in a configured page the host keeps the choices in its
 * view state and re-reads through the platform; in the standalone fixture page the part keeps them and reads its source.
 * Every handler builds a typed action and hands it to `act`; the reducer in query.js decides the new state, so the two
 * ways cannot drift apart.
 */

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** What a filter form says, as the typed values the reducer cleans. */
export const harvest = (form) => {
  const data = new FormData(form)
  const option = form.elements?.namedItem?.('instructor')?.selectedOptions?.[0]
  const text = (name) => { const value = data.get(name); return typeof value === 'string' ? value : undefined }
  const values = {
    q: text('q'), subject: text('subject'), creditsMin: text('creditsMin'), creditsMax: text('creditsMax'),
    delivery: data.getAll('delivery'), days: data.getAll('days'),
    timeFrom: text('timeFrom'), timeTo: text('timeTo'), timeMatch: text('timeMatch'), meetings: text('meetings'),
    dateFrom: text('dateFrom'), dateTo: text('dateTo'), building: text('building'), period: text('period'),
    instructor: text('instructor'), instructorName: option?.dataset?.name ?? '', instructorText: text('instructorText'),
  }
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined))
}

/** The follow-up after a state change that needs the catalog read again, or only the selected course. */
const RELOAD = new Set(['search', 'patch', 'remove', 'clear', 'sort', 'next', 'previous', 'first', 'restart', 'retry', 'restore', 'assistApply', 'assistUndo'])

const lastDetail = new WeakMap()
export const rememberDetail = (store, path) => lastDetail.set(store, path)
export const detailLoaded = (store) => lastDetail.get(store)

/**
 * After the answers are in: keep the page, the picked course and the comparison consistent with the release they came from,
 * make sure a course is picked that the current page actually has, and say which detail to read. Pure.
 */
export const settle = (ui, reads) => {
  let next = ui
  const results = outcomeOf(reads.results, { requested: false })
  const caps = outcomeOf(reads.capabilities, { requested: false })
  const key = releaseKeyOf(results.kind === 'ok' ? results.payload.provenance : caps.kind === 'ok' ? caps.payload.provenance : null)
  if (key) next = next.seen && next.seen !== key ? reduceBrowse(next, { type: 'released', key }) : reduceBrowse(next, { type: 'seen', key })
  let want = null
  if (results.kind === 'ok') {
    const rows = results.payload.results
    if (!rows.length) { if (next.courseId) next = { ...reduceBrowse(next, { type: 'deselect' }), notice: next.notice } } else {
      // An automatic pick must not erase the notice the release change just left.
      if (!rows.some((row) => row.courseId === next.courseId)) next = { ...reduceBrowse(next, { type: 'select', courseId: rows[0].courseId }), notice: next.notice }
      want = detailPath(next.query, next.courseId)
    }
  }
  return { ui: next, detailPath: want, releaseChanged: next.seen !== ui.seen && Boolean(ui.seen) }
}

// ---------------------------------------------------------------------------------------------------------------------
// Configured page: the host's view state and the platform reads

const viewStateOf = (store) => browseOf(store.getState())
/**
 * One question to the assistant through the platform (a POST read: the platform answers a proposal, a question or an answer and
 * changes nothing). The platform host keeps the answer in the one detail slot, so the course that was open is read again after.
 * A late answer for a question that is no longer the current one is ignored (the sequence number), as is one for another release.
 */
const askAssistant = async (store, seq, action) => {
  const before = viewStateOf(store)
  const body = assistBody({ ui: before, text: action.text, choice: action.choice, releaseKey: currentReleaseKey(store.getState()) })
  const response = await store.inspect(BROWSE_ASSIST_PATH, body)
  const ui = viewStateOf(store)
  const next = reduceBrowse(ui, { type: 'assistResult', seq, response: response && typeof response === 'object' ? response : { status: 0 } })
  if (!same(next, ui)) store.setViewState({ catalogBrowse: next })
  const keep = browseOf(store.getState())
  if (keep.courseId) { const path = detailPath(keep.query, keep.courseId); rememberDetail(store, path); await store.loadDetail(path) }
}

const apiAct = (store, action) => {
  const ui = viewStateOf(store)
  const next = reduceBrowse(ui, action)
  const saved = store.setViewState({ catalogBrowse: next })
  if (saved?.ok === false) return saved
  if (action.type === 'assistAsk') {
    if (next.assist.status === 'asking') void askAssistant(store, next.assist.seq, action)
    return { ok: true }
  }
  if (RELOAD.has(action.type)) { void store.load(); return { ok: true } }
  if (action.type === 'select') {
    const path = detailPath(next.query, next.courseId)
    rememberDetail(store, path)
    if (next.courseId) void store.loadDetail(path)
  }
  if (action.type === 'open') { void store.navigate('browse'); return { ok: true } }
  return { ok: true }
}

/** The host calls this once every read of a route has answered (platform.domain.afterLoad). */
export const afterLoad = async (store) => {
  const state = store.getState()
  const ui = browseOf(state)
  const { ui: next, detailPath: want } = settle(ui, readsOf(state))
  if (!same(next, ui)) store.setViewState({ catalogBrowse: next })
  if (want && (!state.detail || want !== detailLoaded(store))) { rememberDetail(store, want); await store.loadDetail(want) }
}

export const readPath = (resource, state) => {
  const ui = browseOf(state)
  if (resource.id === RESOURCE_IDS.capabilities) return capabilitiesPath(ui.query.period)
  if (resource.id === RESOURCE_IDS.results) return searchPath(ui.query, cursorOf(ui))
  if (resource.id === RESOURCE_IDS.instructors) return instructorsPath(ui.instructorText, ui.query.period)
  return undefined
}

// ---------------------------------------------------------------------------------------------------------------------
// Bindings

export const act = (store, action) => (typeof store.browseAct === 'function' ? store.browseAct(action) : apiAct(store, action))

const detailFor = (store, id) => {
  const read = readsOf(store.getState()).detail
  const outcome = outcomeOf(read, { requested: false })
  return outcome.kind === 'ok' && outcome.payload.course?.courseId === id ? outcome.payload : null
}
/** On a narrow screen the course is read on its own, so focus goes to it; on a wide one it stays on the list the person is working through. */
const stacked = (el) => { const host = el.closest?.('.cb'); return Boolean(host && host.clientWidth && host.clientWidth < 900) }

export const bindings = Object.freeze({
  click: {
    'cb-select': (store, el, ui) => { if (stacked(el)) ui?.focusAfter('#cb-detail'); return act(store, { type: 'select', courseId: el.dataset.id }) },
    // Back to results: no state changes, so focus goes straight to the course the person came from.
    'cb-back': (store, el) => { el.ownerDocument.querySelector(`[data-action="cb-select"][data-id="${CSS.escape(el.dataset.id)}"]`)?.focus(); return { ok: true } },
    'cb-remove': (store, el) => (Object.hasOwn(CHIP_FIELDS, el.dataset.field) ? act(store, { type: 'remove', fields: CHIP_FIELDS[el.dataset.field] }) : { ok: false }),
    'cb-clear': (store, el, ui) => { ui?.focusAfter('#cb-q'); return act(store, { type: 'clear' }) },
    'cb-starter': (store, el, ui) => { ui?.focusAfter(`[data-action="cb-starter"][data-id="${CSS.escape(el.dataset.id)}"]`); return Object.hasOwn(STARTERS, el.dataset.id) ? act(store, { type: 'patch', values: STARTERS[el.dataset.id] }) : { ok: false } },
    'cb-facet': (store, el) => {
      const at = el.dataset.id.indexOf(':'), field = el.dataset.id.slice(0, at), value = el.dataset.id.slice(at + 1)
      const values = field === 'subject' ? { subject: value } : field === 'delivery' ? { delivery: [value] } : field === 'building' ? { building: value } : null
      return values ? act(store, { type: 'patch', values }) : { ok: false }
    },
    'cb-next': (store, el, ui) => { ui?.focusAfter('#cb-results-h'); return act(store, { type: 'next', cursor: el.dataset.cursor }) },
    'cb-previous': (store, el, ui) => { ui?.focusAfter('#cb-results-h'); return act(store, { type: 'previous' }) },
    'cb-first': (store, el, ui) => { ui?.focusAfter('#cb-results-h'); return act(store, { type: 'first' }) },
    'cb-restart': (store, el, ui) => { ui?.focusAfter('#cb-results-h'); return act(store, { type: 'restart' }) },
    'cb-retry': (store, el, ui) => { ui?.focusAfter('#cb-results-h'); return act(store, { type: 'retry' }) },
    'cb-dismiss': (store) => act(store, { type: 'dismissNotice' }),
    'cb-toggle-filters': (store, el) => {
      const form = el.closest('.cb-panel')?.querySelector('form[data-form="cb-filters"]')
      return act(store, { type: 'toggleFilters', open: el.getAttribute('aria-expanded') === 'true', values: form ? harvest(form) : undefined })
    },
    'cb-toggle-advanced': (store, el) => {
      const form = el.closest('form')
      return act(store, { type: 'toggleAdvanced', open: el.getAttribute('aria-expanded') === 'true', values: form ? harvest(form) : undefined })
    },
    'cb-compare': (store, el) => {
      const payload = detailFor(store, el.dataset.id)
      return payload ? act(store, { type: 'compareToggle', entry: compareEntry(payload) }) : { ok: false }
    },
    'cb-compare-remove': (store, el) => act(store, { type: 'compareRemove', courseId: el.dataset.id }),
    'cb-compare-clear': (store) => act(store, { type: 'compareClear' }),
    'cb-open': (store, el) => act(store, { type: 'open', courseId: el.dataset.id }),
    'cb-assist-apply': (store, el, ui) => { ui?.focusAfter('#cb-assist-q'); return act(store, { type: 'assistApply', releaseKey: currentReleaseKey(store.getState()) }) },
    'cb-assist-undo': (store, el, ui) => { ui?.focusAfter('#cb-assist-q'); return act(store, { type: 'assistUndo', releaseKey: currentReleaseKey(store.getState()) }) },
    'cb-assist-dismiss': (store, el, ui) => { ui?.focusAfter('#cb-assist-q'); return act(store, { type: 'assistDismiss' }) },
    // A choice the assistant asked for (an instructor, a major, a.m. or p.m.): the same sentence is asked again with the choice.
    'cb-assist-choice': (store, el, ui) => {
      const text = browseOf(store.getState()).assist.result?.original
      ui?.focusAfter('#cb-assist-h')
      return text ? act(store, { type: 'assistAsk', text, choice: { kind: el.dataset.kind, id: el.dataset.id } }) : { ok: false }
    },
  },
  change: {
    'cb-sort': (store, el, ui) => { ui?.focusAfter('#cb-sort'); return act(store, { type: 'sort', value: el.value }) },
  },
  submit: {
    'cb-assist': (store, form, event, ui) => { ui?.focusAfter('#cb-assist-h'); return act(store, { type: 'assistAsk', text: String(new FormData(form).get('text') ?? '') }) },
    'cb-filters': (store, form, event, ui) => { ui?.focusAfter('#cb-results-h'); return act(store, { type: 'search', values: harvest(form) }) },
  },
})

export { rowsOf }
