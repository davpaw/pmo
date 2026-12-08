import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const lines = readFileSync(new URL('./main.js', import.meta.url), 'utf8').split('\n')
const selectable = lines.filter(l => l.includes('<button type="button"') && l.includes("'is-selected'") && !l.includes('template-row') && !l.includes('audit-transcript-choice'))

test('every studio tab states the current view and every toggle states whether it is pressed', () => {
  const tabs = selectable.filter(l => l.includes('class="tab '))
  assert.equal(tabs.length, 6)
  for (const l of tabs) assert.match(l, /aria-current="page"/)
  const toggles = selectable.filter(l => !l.includes('class="tab '))
  assert.equal(toggles.length, 5)
  for (const l of toggles) assert.match(l, /aria-pressed="\$\{[^}]*\? 'true' : 'false'\}"/)
})

test('tabs are driven by the same state as the is-selected class', () => {
  for (const l of selectable.filter(l => l.includes('class="tab '))) {
    const cond = l.match(/\$\{(state\.activeView === '\w+') \? raw\(' aria-current/)?.[1]
    assert.ok(cond && l.includes(`${cond} ? 'is-selected'`), 'aria-current and is-selected share one condition')
  }
})
