import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { raw, toHtml } from './html.js'
import { askBox, button, decisionCard, demoBar, eyebrow, lookupInput, railLayout, statusPill } from './patterns.js'

const out = value => toHtml(value)
const css = readFileSync(new URL('./patterns.css', import.meta.url), 'utf8')
const tokens = readFileSync(new URL('../../shared-personalization/src/tokens.css', import.meta.url), 'utf8')

test('the stylesheet uses only colours from tokens and only tokens that exist', () => {
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i, 'no hex colours (G-011)')
  assert.doesNotMatch(css, /\brgba?\(|\bhsla?\(/i, 'no literal colour functions')
  const defined = new Set([...tokens.matchAll(/(--[a-z0-9-]+)\s*:/g)].map(match => match[1]))
  const used = [...new Set([...css.matchAll(/var\((--[a-z0-9-]+)/g)].map(match => match[1]))]
  const missing = used.filter(name => !defined.has(name))
  assert.deepEqual(missing, [], `tokens used but not defined in tokens.css: ${missing}`)
  assert.ok(used.length > 20)
})

test('the stylesheet uses logical properties so right-to-left mirrors', () => {
  assert.doesNotMatch(css, /\b(margin|padding)-(left|right)\b|\bborder-(left|right)\b|\btext-align:\s*(left|right)/)
})

test('button: kinds, data attributes, disabled and title', () => {
  assert.match(out(button({ label: 'Go' })), /^<button type="button" class="ds-button ds-button--secondary"/)
  assert.match(out(button({ label: 'Approve', kind: 'approve', data: { 'decision-action': 'approve' }, disabled: true, title: 'Needs a reason' })), /ds-button--approve" data-decision-action="approve" disabled\s+title="Needs a reason">Approve<\/button>/)
  assert.match(out(button({ label: 'x', kind: 'rainbow' })), /ds-button--secondary/, 'an unknown kind falls back')
  assert.match(out(button({ label: 'Save', kind: 'primary', type: 'submit' })), /type="submit" class="ds-button ds-button--primary"/)
})

test('button: markup in a label, title or data value is text, and data names are checked', () => {
  const unsafe = out(button({ label: '<img src=x onerror=alert(1)>', title: '"><script>', data: { text: '"><b>' } }))
  assert.doesNotMatch(unsafe, /<img|<script|<b>/)
  assert.throws(() => button({ label: 'x', data: { 'onclick="alert(1)" x': '1' } }), TypeError)
  assert.throws(() => button({ label: 'x', data: { 'Bad': '1' } }), TypeError)
})

test('eyebrow escapes its text and keeps to a few tags', () => {
  assert.equal(out(eyebrow({ text: 'Role-aware access' })), '<p class="ds-eyebrow">Role-aware access</p>')
  assert.equal(out(eyebrow({ text: 'Step', as: 'span' })), '<span class="ds-eyebrow">Step</span>')
  assert.equal(out(eyebrow({ text: 'x', as: 'script' })), '<p class="ds-eyebrow">x</p>')
  assert.doesNotMatch(out(eyebrow({ text: '<b>' })), /<b>/)
})

test('statusPill always shows its words and falls back to neutral', () => {
  assert.equal(out(statusPill({ label: 'Needs decision', tone: 'warn' })), '<span class="ds-pill ds-pill--warn">Needs decision</span>')
  assert.match(out(statusPill({ label: 'x', tone: 'sparkly' })), /ds-pill--neutral/)
  assert.match(out(statusPill({ label: 'In review' })), />In review</)
})

test('railLayout has a labelled rail and a focusable main with the given id', () => {
  const layout = out(railLayout({ railLabel: 'Navigation', rail: 'RAIL', main: 'MAIN', mainId: 'content' }))
  assert.match(layout, /<aside class="ds-rail" aria-label="Navigation">RAIL<\/aside>/)
  assert.match(layout, /<main class="ds-main" id="content" tabindex="-1">MAIN<\/main>/)
  assert.match(out(railLayout({ railLabel: 'n', rail: '', main: '' })), /id="main"/)
})

test('demoBar lists its label, controls and note in order', () => {
  const bar = out(demoBar({ label: 'Demo', controls: ['A', 'B'], note: 'Pick a scenario.' }))
  assert.match(bar, /role="region" aria-label="Demo"/)
  assert.ok(bar.indexOf('Demo') < bar.indexOf('>A<') && bar.indexOf('>A<') < bar.indexOf('>B<') && bar.indexOf('>B<') < bar.indexOf('Pick a scenario.'))
  assert.doesNotMatch(out(demoBar({ label: 'Demo' })), /ds-demo-bar__note/)
})

test('askBox labels its field, submits through data-form and offers suggestions through ask-preset', () => {
  const box = out(askBox({ label: 'What would you like to do?', placeholder: 'Say it', submitLabel: 'Go', suggestions: ['What needs my approval?', 'Show "risk" <now>'] }))
  assert.match(box, /<form class="ds-ask" data-form="ask">/)
  assert.match(box, /<label class="ds-ask__label" for="ask-input">What would you like to do\?<\/label>/)
  assert.match(box, /<input class="ds-ask__input" id="ask-input" name="utterance"/)
  assert.match(box, /type="submit" class="ds-button ds-button--primary"[^>]*>Go</)
  assert.equal((box.match(/data-action="ask-preset"/g) || []).length, 2)
  assert.match(box, /data-text="What needs my approval\?"/)
  assert.doesNotMatch(box, /<now>/)
  assert.doesNotMatch(out(askBox({ label: 'l', submitLabel: 's' })), /ds-ask__suggestions/)
})

test('lookupInput renders type-ahead list options and optional AI-assist trigger', () => {
  const control = out(lookupInput({
    id: 'major', name: 'major', value: '', placeholder: 'Type a major', required: true,
    options: ['Biology', 'Nursing', 'Biology'],
    aiPrompt: 'Suggest major values for this screen', aiLabel: 'AI suggest values',
  }))
  assert.match(control, /<input id="major" name="major" value="" placeholder="Type a major" required[^>]*list="major-lookup" autocomplete="on">/)
  assert.equal((control.match(/<option value="Biology"><\/option>/g) || []).length, 1, 'duplicate options are deduplicated')
  assert.match(control, /<option value="Nursing"><\/option>/)
  assert.match(control, /data-action="ask-preset"/)
  assert.match(control, /data-text="Suggest major values for this screen"/)
  assert.match(control, />AI suggest values<\/button>/)
})

const card = (extra = {}) => decisionCard({
  id: 'p1', title: 'Create or revise an academic plan', ref: '3290f3', status: { label: 'Needs decision', tone: 'warn' }, summary: 'Move student-full', subject: 'For student-full',
  detailsLabel: 'Plan, reasons, policy, and simulated impact', reasonLabel: 'Reason',
  sections: [{ title: 'Plan', items: ['Create a plan', 'Build a schedule'], ordered: true }, { title: 'Why', text: 'Aid risk is high.' }, { title: 'Policy', items: ['Needs approval from advisor.'] }],
  actions: [{ id: 'approve', label: 'Approve', kind: 'approve' }, { id: 'adjust', label: 'Adjust', disabled: true, title: 'Nothing to adjust' }, { id: 'decline', label: 'Decline', kind: 'decline' }],
  ...extra,
})

test('decisionCard: structure, ordered plan, reason field and actions', () => {
  const html = out(card())
  assert.match(html, /<article class="ds-decision" data-decision-id="p1" aria-labelledby="p1-title">/)
  assert.match(html, /<h4 id="p1-title">Create or revise an academic plan<\/h4>/)
  assert.match(html, /ds-pill--warn">Needs decision</)
  assert.match(html, /<ol><li>Create a plan<\/li><li>Build a schedule<\/li><\/ol>/)
  assert.match(html, /<label class="ds-decision__reason-label" for="p1-reason">Reason<\/label>/)
  assert.deepEqual([...html.matchAll(/data-decision-action="([a-z]+)"/g)].map(match => match[1]), ['approve', 'adjust', 'decline'])
  assert.match(html, /ds-button--approve/); assert.match(html, /ds-button--decline/)
  assert.match(html, /<details class="ds-decision__details" >/)
})

test('decisionCard: attention opens the details; busy disables every action; flags are pills', () => {
  assert.match(out(card({ attention: true })), /ds-decision--attention/)
  assert.match(out(card({ attention: true })), /<details[^>]*open/)
  assert.equal((out(card({ busy: true })).match(/disabled/g) || []).length, 3)
  assert.equal((out(card({ flags: ['Overdue', 'Escalated'] })).match(/ds-pill--warn/g) || []).length, 3)
})

test('decisionCard: anything that is not code is shown as text', () => {
  const html = out(card({ title: '<img src=x onerror=1>', summary: '<script>x</script>', sections: [{ title: '<b>', items: ['<i>'], text: '<u>' }], reasonValue: '"><svg>' }))
  assert.doesNotMatch(html, /<img|<script|<b>|<i>|<u>|<svg/)
})

test('decisionCard: form mode is a real form with a required reason and submit buttons', () => {
  const html = out(card({ headingLevel: 3, reasonId: 'reason-p1', reasonName: 'rationale', form: { kind: 'api-decision', data: { id: 'p1', revision: 'r1' }, maxlength: 2000 }, note: raw('<p>Recorded.</p>'), actions: [{ id: 'approve', label: 'Approve', kind: 'approve' }, { id: 'reject', label: 'Decline', kind: 'decline' }, { id: 'trace', label: 'Trace', data: { action: 'open-drawer' } }] }))
  assert.match(html, /<form class="ds-decision__form" data-form="api-decision" data-id="p1" data-revision="r1">/)
  assert.match(html, /<h3 id="p1-title">/)
  assert.match(html, /<textarea class="ds-decision__reason" id="reason-p1" name="rationale" required rows="3" maxlength="2000"><\/textarea>/)
  assert.match(html, /<label class="ds-decision__reason-label" for="reason-p1">/)
  assert.match(html, /type="submit" class="ds-button ds-button--approve" data-decision-action="approve" name="decision" value="approve"/)
  assert.match(html, /type="submit" class="ds-button ds-button--decline"[^>]*name="decision" value="reject"/)
  assert.match(html, /type="button" class="ds-button ds-button--secondary" data-action="open-drawer"/)
  assert.match(html, /<p>Recorded.<\/p>/)
  assert.doesNotMatch(out(card({ withForm: false })), /ds-decision__form|textarea|<input/)
  assert.match(out(card({ headingLevel: 9 })), /<h4 /)
})

test('decisionCard: a section can carry trusted markup', () => {
  assert.match(out(card({ sections: [{ title: 'Impact', body: raw('<dl><dt>Aid</dt></dl>') }] })), /<dl><dt>Aid<\/dt><\/dl>/)
})

test('statusPill takes data attributes', () => {
  assert.equal(out(statusPill({ label: 'Done', tone: 'ok', data: { 'decision-status': 'executed' } })), '<span class="ds-pill ds-pill--ok" data-decision-status="executed">Done</span>')
})

test('no component carries copy of its own', () => {
  const source = readFileSync(new URL('./patterns.js', import.meta.url), 'utf8')
  const strings = [...source.matchAll(/(?<![\w.$-])'([A-Z][a-z]+(?: [a-z]+)+[^']*)'/g)].map(match => match[1])
  assert.deepEqual(strings, [], 'sentences belong to the caller\'s catalogue (G-036)')
})
