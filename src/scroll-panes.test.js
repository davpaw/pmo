import assert from 'node:assert/strict'
import test from 'node:test'
import { readScrollPositions, restoreScrollPositions, showModuleAtTop } from './scroll-panes.js'

const pane = (scrollTop = 0) => ({
  scrollTop,
  scrolledIntoView: 0,
  scrollIntoView() { this.scrolledIntoView += 1 },
})

const shell = ({ sidebar = pane(), moduleWindow = pane() } = {}) => ({
  sidebar,
  moduleWindow,
  querySelector: (selector) => ({ '.sidebar': sidebar, '.content-panel': moduleWindow })[selector] || null,
})

test('both scroll positions are read before a render', () => {
  const host = shell({ sidebar: pane(120), moduleWindow: pane(640) })
  assert.deepEqual(readScrollPositions(host), { sidebar: 120, moduleWindow: 640 })
  assert.deepEqual(readScrollPositions({ querySelector: () => null }), { sidebar: 0, moduleWindow: 0 })
})

test('a render that is not a route change keeps both scroll positions', () => {
  const host = shell()
  restoreScrollPositions(host, { sidebar: 120, moduleWindow: 640 }, { routeChanged: false, narrow: false })
  assert.equal(host.sidebar.scrollTop, 120)
  assert.equal(host.moduleWindow.scrollTop, 640)
})

test('a route change keeps the sidebar and starts the module window at the top', () => {
  const host = shell()
  restoreScrollPositions(host, { sidebar: 120, moduleWindow: 640 }, { routeChanged: true, narrow: false })
  assert.equal(host.sidebar.scrollTop, 120)
  assert.equal(host.moduleWindow.scrollTop, 0)
  assert.equal(host.moduleWindow.scrolledIntoView, 0)
})

test('on a narrow screen a route change also brings the module window to the top of the view', () => {
  const host = shell()
  restoreScrollPositions(host, { sidebar: 0, moduleWindow: 640 }, { routeChanged: true, narrow: true })
  assert.equal(host.moduleWindow.scrollTop, 0)
  assert.equal(host.moduleWindow.scrolledIntoView, 1)
})

test('clicking the module that is already open sends its window back to the top', () => {
  const host = shell({ moduleWindow: pane(900) })
  showModuleAtTop(host, { narrow: false })
  assert.equal(host.moduleWindow.scrollTop, 0)
})

test('a shell with no panes is left alone', () => {
  assert.doesNotThrow(() => {
    showModuleAtTop({ querySelector: () => null })
    restoreScrollPositions({ querySelector: () => null }, { sidebar: 1, moduleWindow: 1 }, { routeChanged: true })
  })
})
