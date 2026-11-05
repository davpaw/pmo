import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import { getEventLog, loadScenario } from '@highered/demo-state'
import { GUIDED_TOURS, NARRATIVE_B_BEATS, bindDemoControls, getBeatDestination, getTourProgress, goToBeat, renderDemoControls } from './demo-controls.js'
import { getVisibleProjectTree, sampleUsers } from './portal-data.js'

test('both approved narratives have presenter-ready beat sheets', () => {
  for (const [id, tour] of Object.entries(GUIDED_TOURS)) {
    assert.ok(tour.title && tour.summary, `${id} needs presenter context`)
    assert.ok(tour.beats.length >= 5, `${id} needs a complete cross-surface story`)
    for (const beat of tour.beats) {
      assert.ok(beat.persona && beat.surface && beat.action && beat.proof && beat.note)
      assert.match(beat.href, /^\/(?:#|portal\/|campus\/|ingest\/)/)
    }
  }
})

test('Narrative B tour actions map only to named, real state transitions', () => {
  const actionIds = new Set(NARRATIVE_B_BEATS.map((beat) => beat.id))
  for (const beat of GUIDED_TOURS['narrative-b'].beats) {
    if (beat.demoAction) assert.ok(actionIds.has(beat.demoAction))
  }
})

test('tour progress clamps out-of-range presenter state', () => {
  assert.deepEqual(getTourProgress('narrative-a', -20), { current: 1, total: 5, complete: false })
  assert.deepEqual(getTourProgress('narrative-b', 99), { current: 7, total: 7, complete: true })
  assert.deepEqual(getTourProgress('unknown', 0), { current: 0, total: 0, complete: false })
})

/* ------------------------------------------------------------ stepper */

const makeStorage = () => {
  const map = new Map()
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
    key: (index) => [...map.keys()][index] ?? null,
    get length() { return map.size },
  }
}
const escapeHtml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

beforeEach(() => {
  globalThis.localStorage = makeStorage()
  globalThis.sessionStorage = makeStorage()
})

/** The smallest DOM the controls need: elements found by data attribute, with click and change listeners. */
const makeDocument = () => {
  const elements = []
  const make = (attrs) => {
    const listeners = {}
    const element = {
      dataset: attrs, value: '', listeners,
      addEventListener: (type, fn) => { listeners[type] = fn },
      dispatchEvent: (event) => { listeners[event.type]?.({ type: event.type, target: element }); return true },
      click: () => listeners.click?.({ target: element }),
    }
    elements.push(element)
    return element
  }
  const selectorOf = (selector) => selector.match(/^\[data-([a-z-]+)(?:="([^"]*)")?\]$/)
  return {
    make,
    querySelector: (selector) => (selector === '#scenario-select' ? elements.find((item) => item.id === 'scenario-select') : null) ?? null,
    querySelectorAll: (selector) => {
      const match = selectorOf(selector)
      if (!match) return []
      const key = match[1].replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
      return elements.filter((item) => key in item.dataset && (match[2] === undefined || item.dataset[key] === match[2]))
    },
  }
}

test('stepper lists every beat of narrative B by title and marks one as current', () => {
  loadScenario('narrative-b')
  const markup = renderDemoControls(escapeHtml)
  const stepper = markup.match(/<ol class="guided-tour-steps"[\s\S]*?<\/ol>/)[0]
  const beats = GUIDED_TOURS['narrative-b'].beats
  assert.equal(stepper.match(/data-tour-step="/g).length, beats.length)
  for (const beat of beats) assert.ok(stepper.includes(escapeHtml(beat.title)), `stepper is missing "${beat.title}"`)
  assert.equal(stepper.match(/aria-current="step"/g).length, 1)
  assert.match(markup, /You are here · 1 of 7/)
  assert.match(markup, /data-tour-goto/)
})

test('every beat names a persona that exists and a route that persona can open', () => {
  for (const [scenario, tour] of Object.entries(GUIDED_TOURS)) {
    for (const beat of tour.beats) {
      const { personaId, route } = getBeatDestination(beat)
      if (beat.personaId) assert.ok(sampleUsers.some((user) => user.id === personaId), `${scenario}: unknown persona ${personaId}`)
      if (!route) continue
      const user = sampleUsers.find((entry) => entry.id === personaId)
      assert.ok(user, `${scenario}: "${beat.title}" opens a shell route without naming a persona`)
      const [sectionId, itemId] = route.split('/')
      const section = getVisibleProjectTree(user).find((entry) => entry.id === sectionId)
      assert.ok(section || route === 'teacher-portal', `${scenario}: ${user.id} cannot open ${route}`)
      if (section && itemId) assert.ok(section.items.some((item) => item.id === itemId), `${scenario}: ${user.id} cannot open ${route}`)
    }
  }
})

test('going to a beat switches persona before it navigates, and opens other surfaces in a new tab', () => {
  const doc = makeDocument()
  const selector = doc.make({})
  selector.id = 'scenario-select'
  selector.value = 'guest'
  const seen = []
  selector.addEventListener('change', (event) => seen.push(['persona', event.target.value]))
  const opened = []
  const win = {
    location: { get hash() { return this._hash }, set hash(value) { seen.push(['route', value]); this._hash = `#${value}` }, _hash: '' },
    open: (...args) => opened.push(args),
  }

  goToBeat(GUIDED_TOURS['narrative-b'].beats[2], { doc, win })
  assert.deepEqual(seen, [['persona', 'enrollee'], ['route', 'student/enrollment']])

  goToBeat(GUIDED_TOURS['narrative-b'].beats[1], { doc, win })
  assert.equal(opened.length, 1)
  assert.deepEqual(opened[0], ['/portal/', '_blank', 'noopener'])
})

test('stepper next and back walk the narrative and run only named transitions', () => {
  loadScenario('narrative-b')
  const doc = makeDocument()
  const original = globalThis.document
  globalThis.document = doc
  try {
    for (const attrs of [{ demoAction: 'load-scenario' }, { tourStep: '0' }, { tourAction: 'previous' }, { tourAction: 'advance' }, { tourAction: 'restart' }]) doc.make(attrs)
    let rendered = 0
    bindDemoControls(() => { rendered += 1 }, { reload: () => {} })
    const press = (name) => doc.querySelectorAll(`[data-tour-action="${name}"]`)[0].click()
    const here = () => JSON.parse(globalThis.sessionStorage.getItem('highered-guided-tour-v1'))

    press('advance')
    assert.equal(here().step, 1)
    assert.equal(getEventLog().at(-1).type, 'enrollment.accepted', 'the first beat runs its named action')
    press('advance')
    press('previous')
    assert.equal(here().step, 1)
    press('previous')
    press('previous')
    assert.equal(here().step, 0, 'back stops at the first beat')
    assert.equal(rendered, 5)
  } finally {
    globalThis.document = original
  }
})
