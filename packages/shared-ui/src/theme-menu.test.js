import test from 'node:test'
import assert from 'node:assert/strict'
const THEME_OPTIONS = [{ id: 'daylight', label: 'Daylight' }, { id: 'midnight', label: 'Midnight' }, { id: 'access', label: 'High contrast' }]
import { keepThemeMenuOpen, themeMenu, toHtml } from './index.js'

test('the theme menu is a labelled disclosure with every shared theme', () => {
  const out = toHtml(themeMenu({ options: THEME_OPTIONS, current: 'midnight' }))
  assert.match(out, /<details class="theme-menu" id="theme-menu">/)
  assert.match(out, /<summary class="theme-menu__toggle" id="theme-menu-toggle">/)
  assert.match(out, /<label for="theme-select">Theme<\/label>/)
  assert.match(out, /<select id="theme-select" data-change="theme">/)
  for (const theme of THEME_OPTIONS) assert.ok(out.includes(`<option value="${theme.id}"`), theme.id)
  assert.equal((out.match(/ selected/g) || []).length, 1)
  assert.match(out, /<option value="midnight" selected>/)
})

test('the theme menu escapes a supplied label', () => {
  assert.ok(!toHtml(themeMenu({ options: THEME_OPTIONS, label: '<img onerror=x>' })).includes('<img'))
})

test('keepThemeMenuOpen restores an open menu after a re-render', () => {
  let menu = { open: true }
  const root = { querySelector: () => menu }
  const restore = keepThemeMenuOpen(root)
  menu = { open: false }
  restore()
  assert.equal(menu.open, true)
  menu = { open: false }
  const restoreClosed = keepThemeMenuOpen(root)
  menu = { open: false }
  restoreClosed()
  assert.equal(menu.open, false)
})


test('theme menu accepts translated labels without accepting markup', () => {
  const out = toHtml(themeMenu({ options: [{ id: 'daylight', label: 'Claro' }], current: 'daylight', label: 'Menú', themeLabel: 'Tema <img src=x>' }))
  assert.match(out, /Menú/); assert.match(out, /Tema &lt;img src=x&gt;/); assert.ok(!out.includes('<img'))
})
