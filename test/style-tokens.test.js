import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { portalThemes } from '../src/portal-data.js'

const componentStyles = new URL('../src/style.css', import.meta.url)
const tokenStyles = new URL('../packages/shared-personalization/src/tokens.css', import.meta.url)
const main = new URL('../src/main.js', import.meta.url)
const literalColour = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\bwhite(?!-)|(?<![-\w])transparent\b/g

test('root component CSS consumes the token contract instead of literal colours', async () => {
  const css = await readFile(componentStyles, 'utf8')
  assert.deepEqual(css.match(literalColour) || [], [])
  assert.doesNotMatch(css, /:root(?:\[data-theme=)?/)
})

test('root theme aliases and custom defaults live in the shared source', async () => {
  const css = await readFile(tokenStyles, 'utf8')
  assert.match(css, /--bg-elevated: var\(--surface-1\)/)
  assert.match(css, /--accent-strong: var\(--accent-contrast\)/)
  assert.match(css, /--custom-default-accent:/)
})

test('the root app offers exactly the three themes, shares the tokens and keeps the global theme key', async () => {
  assert.deepEqual(portalThemes.map((theme) => theme.value).sort(), ['access', 'custom', 'midnight'], 'Daylight is the default; the two other themes and the person\'s own custom theme')
  for (const removed of ['graphite', 'spirit', 'paper', 'busmap', 'forest', 'sunset']) assert.ok(!portalThemes.some((theme) => theme.value === removed), removed)
  const css = await readFile(tokenStyles, 'utf8')
  assert.doesNotMatch(css, /data-theme='(?:graphite|spirit|paper|busmap|forest|sunset)'/)
  const source = await readFile(main, 'utf8')
  assert.match(source, /GLOBAL_THEME_STORAGE_KEY/)
})

test('every root entry loads the shared tokens before component styles', async () => {
  for (const entry of ['main', 'demo-main', 'marketing-main']) {
    const source = await readFile(new URL(`../src/${entry}.js`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /from '\.\/tokens\.css'|import '\.\/tokens\.css'/, entry)
    const tokens = source.indexOf("import '@highered/shared-personalization/tokens.css'")
    assert.ok(tokens >= 0 && tokens < source.indexOf("import './style.css'"), `${entry} imports the shared tokens first`)
  }
})

const declared = (css) => [...css.matchAll(/(?:^|[;{\s])(--[\w-]+)\s*:/g)].map((m) => m[1])
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')

test('the root has no tokens.css of its own: shared-personalization is the single source', () => {
  assert.equal(existsSync(new URL('../src/tokens.css', import.meta.url)), false)
})

test('no root surface stylesheet redeclares a token owned by the shared source', async () => {
  const shared = new Set(declared(stripComments(await readFile(tokenStyles, 'utf8'))))
  const sheets = (await readdir(new URL('../src/', import.meta.url))).filter((f) => f.endsWith('.css'))
  assert.ok(sheets.includes('style.css'))
  for (const sheet of sheets) {
    const css = stripComments(await readFile(new URL(`../src/${sheet}`, import.meta.url), 'utf8'))
    const conflicts = declared(css).filter((name) => shared.has(name))
    assert.deepEqual(conflicts, [], `src/${sheet} redeclares shared tokens`)
  }
})

test('every var(--token) the root CSS and JS read is defined by the shared source or set locally', async () => {
  const shared = new Set(declared(stripComments(await readFile(tokenStyles, 'utf8'))))
  const files = (await readdir(new URL('../src/', import.meta.url))).filter((f) => /\.(css|js)$/.test(f))
  const local = new Set()
  const used = new Map()
  for (const file of files) {
    const text = await readFile(new URL(`../src/${file}`, import.meta.url), 'utf8')
    if (file.endsWith('.css')) declared(stripComments(text)).forEach((n) => local.add(n))
    // Runtime-set properties, e.g. style.setProperty('--panel-bg', ...) or inline style="--x: ..".
    for (const m of text.matchAll(/(?:setProperty\(\s*['"`]|--)(--?[\w-]+)/g)) if (m[0].includes('setProperty')) local.add(m[1])
    for (const m of text.matchAll(/(?<![\w-])(--[\w-]+)\s*:/g)) local.add(m[1])
    for (const m of text.matchAll(/var\(\s*(--[\w-]+)\s*(,)?/g)) if (!m[2]) used.set(m[1], file)
  }
  const missing = [...used].filter(([name]) => !shared.has(name) && !local.has(name))
  assert.deepEqual(missing, [])
})
