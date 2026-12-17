import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost } from './host.js'
import { defineModule } from './part.js'
import { roleOf } from './roles.js'
import { routeLabel } from './route-label.js'
import { html } from '@highered/shared-ui'
import { TEXT_BUDGET, budgetViolations, measureMarkup, measureScreen } from './text-budget.js'

// Step 8.2.35: the text budget helper reproduces the figures of docs/plans/TEXT-AUDIT-2026-12-17.md for markup it is given.
const clock = () => new Date('2026-12-17T14:00:00Z')
const PROSE = 'Financial need is the figure recorded on the student file and the package is built from it' // 17 words
const FIXTURE = `
<div class="ds-demo-bar"><button>Reset the demo now please</button></div>
<section class="ask-first"><p>Ask anything you like about this very screen right now today</p></section>
<h1>Aid packages and holds</h1>
<p>${PROSE}</p>
<p>Choose a student.</p>
<table><thead><tr><th>Student name</th><th>Financial need amount now please</th></tr></thead><tbody><tr><td>Ada Lovelace</td><td>$13,000.00</td></tr></tbody></table>
<label>Reason</label>
<button>Release package</button>
<button>Hold this package with a reason</button>
<span class="chip">To package</span>
<script>var ignored = 'one two three four five six seven eight nine ten eleven twelve'</script>
<footer class="proto-foot">Prototype footer with many words that are never counted at all here</footer>`

test('the budget limits are the audit limits', () => {
  assert.deepEqual({ ...TEXT_BUDGET }, { titleWords: 6, proseWords: 20, totalWords: 120, labelWords: 4, buttonWords: 4, proseBlockWords: 12 })
})

test('fixture markup gives the audited figures and skips the shell chrome', () => {
  const m = measureMarkup(FIXTURE)
  assert.equal(m.titleWords, 4)
  assert.equal(m.headingWords, 4)
  assert.equal(m.proseWords, 17)
  assert.deepEqual(m.proseBlocks, [PROSE])
  assert.equal(m.controlWords, 2 + 6 + 2, 'two buttons and one chip')
  assert.equal(m.longButtons, 1)
  assert.equal(m.labelWords, 2 + 5 + 1, 'two column headings and a label')
  assert.equal(m.longLabels, 1)
  assert.equal(m.longLabelsAndButtons, 2)
  assert.equal(m.valueWords, 3 + 2 + 1, 'the short paragraph, a name and a figure')
  assert.equal(m.totalWords, 4 + 17 + 3 + 7 + 3 + 1 + 10)
  assert.deepEqual(budgetViolations(m), ['1 label over 4 words', '1 button or pill over 4 words'])
})

test('a screen within every limit has no violations and each limit is reported', () => {
  assert.deepEqual(budgetViolations(measureMarkup('<h1>Aid packages</h1><p>Choose a student to review a package.</p><button>Review</button>')), [])
  const long = Array.from({ length: 25 }, (_, i) => `w${i}`).join(' ')
  const found = budgetViolations(measureMarkup(`<h1>one two three four five six seven</h1><p>${long}</p><p>${long}</p><p>${long}</p><p>${long}</p><p>${long}</p>`))
  assert.equal(found.length, 3)
  assert.match(found[0], /title has 7 words/)
  assert.match(found[1], /prose has 125 words/)
  assert.match(found[2], /screen has 132 words/)
})

test('entities count as the words they stand for and tags in the markup are not words', () => {
  const m = measureMarkup('<h1>Tom &amp; Jerry</h1><p><b>Bold</b> text&nbsp;here</p>')
  assert.equal(m.titleWords, 3)
  assert.equal(m.totalWords, 3 + 3)
  assert.equal(measureMarkup('').totalWords, 0)
  assert.equal(measureMarkup(undefined).totalWords, 0)
})

test('measureScreen counts the main column of a rendered module screen and leaves the shell out', () => {
  const route = { id: 'home', label: routeLabel('r.home', { 'en-US': 'Home', 'es-US': 'Inicio' }), icon: 'H' }
  const module = defineModule({
    id: 'budget-fixture', role: roleOf('student', 'home'), routes: [route],
    views: { home: () => html`<h1>Home</h1><p>${PROSE}</p><button class="ds-button">Open plan</button>` },
  })
  const store = createHost({ modules: [module], clock })
  const m = measureScreen(store.getState(), store.meta)
  assert.equal(m.titleWords, 1)
  assert.equal(m.proseWords, 17)
  assert.ok(m.proseBlocks.includes(PROSE))
  assert.equal(m.longButtons, 0)
  assert.ok(m.totalWords >= 1 + 17 + 2 && m.totalWords < 60, `the shell adds no ask box or footer words (${m.totalWords})`)
  assert.deepEqual(budgetViolations(m), [])
})
