import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost } from '@highered/ui-kernel'
import { createCatalogBrowseModule } from './module.js'
import { createFixtureSource } from './fixture.js'
import { browseOf } from './model.js'
import { connectBrowseUrl } from './url.js'

const win = (search = '') => {
  const listeners = {}
  const env = { location: { pathname: '/', search }, history: { entries: [], pushState(_s, _t, url) { this.entries.push(url); env.location.search = url.includes('?') ? url.slice(url.indexOf('?')) : '' } }, addEventListener: (name, fn) => { listeners[name] = fn }, removeEventListener: (name) => { delete listeners[name] }, listeners }
  return env
}
const host = () => createHost({ modules: [createCatalogBrowseModule({ source: createFixtureSource() })] })

test('the address holds only the query, page and course, and a new entry is added when they change', () => {
  const store = host()
  const env = win('?fixture=ready')
  const link = connectBrowseUrl(store, env)
  store.browseAct({ type: 'search', values: { q: 'calculus' } })
  const [url] = env.history.entries.slice(-1)
  assert.match(url, /q=calculus/)
  assert.match(url, /fixture=ready/)
  assert.doesNotMatch(url, /role|person|actor|compare/)
  link.stop()
  assert.equal(env.listeners.popstate, undefined)
})

test('opening an address restores that query, and Back restores the earlier one', () => {
  const store = host()
  const env = win('?q=writing&course=SYNWR101')
  connectBrowseUrl(store, env)
  assert.equal(browseOf(store.getState()).query.q, 'writing')
  assert.equal(browseOf(store.getState()).courseId, 'SYNWR101')
  env.location.search = '?q=calculus'
  env.listeners.popstate()
  assert.equal(browseOf(store.getState()).query.q, 'calculus')
})

test('an address with hostile or unknown values is cleaned, never trusted', () => {
  const store = host()
  connectBrowseUrl(store, win('?q=%3Cscript%3E&course=..%2Fx&sort=drop%20table&unknown=1'))
  const ui = browseOf(store.getState())
  assert.equal(ui.query.q, '')
  assert.match(ui.courseId, /^[A-Za-z0-9]*$/)
  assert.notEqual(ui.query.sort, 'drop table')
})

test('without a window nothing is connected', () => {
  assert.doesNotThrow(() => connectBrowseUrl(host(), null).stop())
})
