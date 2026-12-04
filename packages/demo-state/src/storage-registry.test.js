import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

import {
  STORAGE_CLASSES, STORAGE_REGISTRY, STORE_KEY, AUDIT_LOG_KEY, EVENT_LOG_KEY,
  getStorageEntry, isRegisteredKey, keysByClass, resetPreferences, resetDemo,
  readState, writeState, getEventLog,
} from './index.js'

const makeStorage = () => {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    keys: () => [...map.keys()],
  }
}

let backends
beforeEach(() => {
  backends = { local: makeStorage(), session: makeStorage() }
  globalThis.localStorage = backends.local
  globalThis.sessionStorage = backends.session
})

const seedEverything = () => {
  for (const entry of STORAGE_REGISTRY) {
    backends[entry.storage].setItem(entry.key, JSON.stringify({ seeded: entry.key }))
  }
}

test('keys are unique and every entry has a known class and storage', () => {
  const keys = STORAGE_REGISTRY.map((entry) => entry.key)
  assert.equal(new Set(keys).size, keys.length)
  const classes = Object.values(STORAGE_CLASSES)
  for (const entry of STORAGE_REGISTRY) {
    assert.ok(classes.includes(entry.class), entry.key)
    assert.ok(['local', 'session'].includes(entry.storage), entry.key)
    assert.ok(entry.owner, entry.key)
  }
})

test('lookup helpers agree with the registry', () => {
  assert.equal(getStorageEntry('highered-student-portal-theme-v1').class, 'preference')
  assert.equal(getStorageEntry('highered-student-portal-registration-plan-v1').class, 'handoff')
  assert.equal(getStorageEntry('nope'), null)
  assert.equal(isRegisteredKey(STORE_KEY), true)
  assert.ok(keysByClass('system').includes(AUDIT_LOG_KEY))
  assert.ok(keysByClass('system').includes(EVENT_LOG_KEY))
})

test('resetPreferences clears preferences and nothing else', () => {
  seedEverything()
  const cleared = resetPreferences({ backends })
  assert.deepEqual([...cleared].sort(), [...keysByClass('preference')].sort())
  for (const entry of STORAGE_REGISTRY) {
    const present = backends[entry.storage].getItem(entry.key) !== null
    assert.equal(present, entry.class !== 'preference', `${entry.key} (${entry.class})`)
  }
})

test('resetPreferences reaches session storage as well as local', () => {
  backends.session.setItem('highered-workspace-studio-v2', '{}')
  backends.local.setItem('student-portal-locale', 'es')
  assert.deepEqual(resetPreferences({ backends }).sort(), ['highered-workspace-studio-v2', 'student-portal-locale'])
  assert.equal(backends.session.getItem('highered-workspace-studio-v2'), null)
})

test('the guided-tour key is a session preference, and reset clears it from session storage', () => {
  assert.equal(getStorageEntry('highered-guided-tour-v1').storage, 'session')
  backends.session.setItem('highered-guided-tour-v1', '{}')
  assert.ok(resetPreferences({ backends }).includes('highered-guided-tour-v1'))
  assert.equal(backends.session.getItem('highered-guided-tour-v1'), null)
})

test('a root source file that names a registered key uses the storage the registry declares', () => {
  const srcDir = new URL('../../../src/', import.meta.url)
  const files = readdirSync(srcDir).filter((name) => name.endsWith('.js') && !name.endsWith('.test.js'))
  let checked = 0
  for (const name of files) {
    const text = readFileSync(new URL(name, srcDir), 'utf8')
    const usesLocal = /\blocalStorage\b/.test(text)
    const usesSession = /\bsessionStorage\b/.test(text)
    if (usesLocal === usesSession) continue
    for (const entry of STORAGE_REGISTRY) {
      if (!text.includes(`'${entry.key}'`)) continue
      checked += 1
      assert.equal(entry.storage, usesSession ? 'session' : 'local', `${entry.key} in src/${name}`)
    }
  }
  assert.ok(checked > 0, 'at least one root source file names a registered key')
})

test('resetDemo clears hand-offs and the demo store, and keeps preferences and system keys', () => {
  seedEverything()
  const { cleared } = resetDemo({ backends })
  for (const entry of STORAGE_REGISTRY) {
    const present = backends[entry.storage].getItem(entry.key) !== null
    if (entry.class === 'handoff' && entry.key !== STORE_KEY) {
      assert.equal(present, false, `${entry.key} should be cleared`)
    } else if (entry.class !== 'handoff') {
      assert.equal(present, true, `${entry.key} should survive`)
    }
  }
  assert.ok(cleared.includes('highered-student-portal-support-ticket-v1'))
  assert.ok(!cleared.includes(STORE_KEY), 'the demo store is cleared by clearState, not the sweep')
})

test('resetDemo resets the shared store and records the reset as an event', () => {
  writeState({ ...readState(), scenario: 'narrative-a', students: { enrollee: { status: { openTasks: 2 } } } })
  const { state } = resetDemo({ backends })
  assert.equal(state.scenario, null)
  assert.deepEqual(readState().students, {})
  assert.ok(getEventLog().some((event) => event.type === 'scenario.reset'))
})

test('a reset with unavailable storage does not throw', () => {
  const blocked = {
    getItem() { throw new Error('blocked') },
    removeItem() { throw new Error('blocked') },
  }
  assert.deepEqual(resetPreferences({ backends: { local: blocked, session: null } }), [])
  assert.doesNotThrow(() => resetDemo({ backends: { local: blocked, session: null } }))
})

test('resetting preferences leaves the audit log and event log alone', () => {
  backends.local.setItem(AUDIT_LOG_KEY, '[]')
  backends.local.setItem(EVENT_LOG_KEY, '[]')
  resetPreferences({ backends })
  resetDemo({ backends })
  assert.equal(backends.local.getItem(AUDIT_LOG_KEY), '[]')
  assert.notEqual(backends.local.getItem(EVENT_LOG_KEY), null)
})

test('shared language/display preferences survive demo reset and clear with theme preferences', () => {
  const key = 'highered-preferences-v1'
  assert.equal(getStorageEntry(key).owner, 'shared-personalization')
  assert.equal(getStorageEntry(key).class, 'preference')
  backends.local.setItem(key, JSON.stringify({ version: 1, language: 'es-US', textSize: 1.5 }))
  resetDemo({ backends }); assert.notEqual(backends.local.getItem(key), null)
  assert.ok(resetPreferences({ backends }).includes(key)); assert.equal(backends.local.getItem(key), null)
})
