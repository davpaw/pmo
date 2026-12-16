import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toHtml } from '@highered/shared-ui'
import { chip, OUTCOME } from './ui.js'
import { SHELL_MESSAGES } from './shell-copy.js'

// Step 8.2.6: the kernel's controls are the shared button and status pill.
const sources = ['shell.js', 'api-view.js', 'key-challenge.js', 'mobile-runtime.js', 'reads.js'].map(file => [file, readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')])

test('kernel chip renders the shared status pill with its words in both languages', () => {
  for (const [text, tone] of Object.values(OUTCOME)) {
    const out = toHtml(chip(text, tone, { language: 'es-US' }))
    assert.match(out, new RegExp(`class="ds-pill ds-pill--${tone} chip chip--${tone}"`))
    assert.match(out, /class="ds-pill ds-pill--\w+ chip chip--\w+"/)
  }
  assert.match(toHtml(chip('Aprobado', 'ok', { language: 'es-US' })), />Aprobado</)
  assert.match(toHtml(chip('x', 'nonsense')), /ds-pill--neutral/)
})

test('kernel views build their buttons with the shared button', () => {
  for (const [file, source] of sources) assert.ok(!/<button[^>]*class="btn(?: btn--primary)?"/.test(source.replace(/<button[^>]*id="drawer-close"[^>]*>/g, '')), `${file} hand-writes a .btn button`)
})

test('kernel stylesheet uses tokens and logical properties for controls', () => {
  const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8')
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'no literal colours')
  assert.match(css, /\.btn, \.ds-button/)
})

test('the words the pills and buttons carry have en-US and es-US messages with the same keys', () => {
  assert.deepEqual(Object.keys(SHELL_MESSAGES['es-US']).sort(), Object.keys(SHELL_MESSAGES['en-US']).sort())
  for (const key of ['outcomePass', 'outcomeReview', 'outcomeNote', 'dismiss', 'refresh', 'ask']) assert.ok(SHELL_MESSAGES['es-US'][key] && SHELL_MESSAGES['en-US'][key], key)
})
