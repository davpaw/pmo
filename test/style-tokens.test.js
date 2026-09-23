import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { portalThemes } from '../src/portal-data.js'

const componentStyles = new URL('../src/style.css', import.meta.url)
const tokenStyles = new URL('../src/tokens.css', import.meta.url)
const main = new URL('../src/main.js', import.meta.url)
const literalColour = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\bwhite(?!-)|(?<![-\w])transparent\b/g

test('root component CSS consumes the token contract instead of literal colours', async () => {
  const css = await readFile(componentStyles, 'utf8')
  assert.deepEqual(css.match(literalColour) || [], [])
  assert.doesNotMatch(css, /:root(?:\[data-theme=)?/)
})

test('root theme aliases bridge to the shared contract while custom defaults stay local', async () => {
  const css = await readFile(tokenStyles, 'utf8')
  assert.match(css, /@import '@highered\/shared-personalization\/tokens\.css';/)
  assert.match(css, /--bg-elevated: var\(--surface-1\)/)
  assert.match(css, /--accent-strong: var\(--accent-contrast\)/)
  assert.doesNotMatch(css, /:root\[data-theme='forest'\]/)
  assert.doesNotMatch(css, /:root\[data-theme='sunset'\]/)
  assert.doesNotMatch(css, /:root\[data-theme='access'\]/)
  assert.match(css, /--custom-default-accent:/)
})

test('BusMap is a selectable global theme with a dedicated map-grid shell token', async () => {
  assert.ok(portalThemes.some((theme) => theme.value === 'busmap' && theme.label === 'BusMap'))
  const css = await readFile(tokenStyles, 'utf8')
  assert.match(css, /:root\[data-theme='busmap'\][\s\S]*--portal-background:/)
  const source = await readFile(main, 'utf8')
  assert.match(source, /GLOBAL_THEME_STORAGE_KEY/)
})

test('the root app loads tokens before component styles', async () => {
  const source = await readFile(main, 'utf8')
  assert.ok(source.indexOf("import './tokens.css'") < source.indexOf("import './style.css'"))
})
