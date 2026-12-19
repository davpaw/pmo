import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { html, raw, toHtml } from './html.js'
import { textField, askBox, button, linkButton, contextBox, BOX_KINDS, decisionCard, demoBar, eyebrow, lookupInput, mobileShell, railLayout, statusPill, summaryCard, MOBILE_CARD_LIMIT } from './patterns.js'
import * as shared from './index.js'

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

test('button: id, accessible name, aria-controls, aria-expanded and data-* attributes, escaped; nothing else', () => {
  const named = out(button({ label: 'Close', kind: 'quiet', data: { action: 'close-drawer' }, attributes: { id: 'drawer-close', 'aria-label': 'Close "panel"', 'aria-controls': 'menu', 'aria-expanded': false, 'data-topic': 'a<b' } }))
  assert.equal(named, '<button type="button" class="ds-button ds-button--quiet" data-action="close-drawer" id="drawer-close" aria-label="Close &quot;panel&quot;" aria-controls="menu" aria-expanded="false" data-topic="a&lt;b"  >Close</button>')
  for (const name of ['onclick', 'onfocus', 'style', 'href', 'class', 'type', 'innerHTML', 'aria-hidden', 'data-', 'data-Bad', 'data-x" onclick="y', 'ID', 'srcdoc']) assert.throws(() => button({ label: 'x', attributes: { [name]: '1' } }), TypeError, name)
  assert.match(out(button({ label: 'x', attributes: { 'aria-label': html`Say ${'"hi" <b>'}` } })), /aria-label="Say &quot;hi&quot; &lt;b&gt;"/, 'a translated message is already escaped')
  assert.doesNotMatch(out(button({ label: 'x', attributes: { id: '"><script>alert(1)</script>' } })), /<script>/)
})

test('button: aria-pressed, aria-describedby and formnovalidate are accepted; style and event handlers still throw', () => {
  assert.match(out(button({ label: 'x', attributes: { 'aria-pressed': 'true', 'aria-describedby': 'n', formnovalidate: '' } })), /aria-pressed="true" aria-describedby="n" formnovalidate=""/)
  assert.throws(() => button({ label: 'x', attributes: { style: 'color:red' } }), TypeError)
  assert.throws(() => button({ label: 'x', attributes: { onclick: 'f()' } }), TypeError)
})

test('linkButton: the button shape on a link, a download name, and only safe addresses', () => {
  assert.equal(out(linkButton({ label: 'Sign in', href: '/login' })), '<a class="ds-button ds-button--secondary" href="/login">Sign in</a>')
  assert.match(out(linkButton({ label: 'Get <b>', href: 'https://example.test/a?b=1&c=2', kind: 'primary' })), /ds-button--primary" href="https:\/\/example.test\/a\?b=1&amp;c=2">Get &lt;b&gt;</)
  assert.match(out(linkButton({ label: 'Save', href: 'data:application/json;charset=utf-8,%7B%7D', download: 'a"b.json' })), /download="a&quot;b.json"/)
  for (const href of ['javascript:alert(1)', 'data:text/html,x', '//evil.test/x', 'ftp://x', undefined]) assert.throws(() => linkButton({ label: 'x', href }), TypeError)
})

test('button: output is unchanged for callers that pass no attributes', () => {
  assert.equal(out(button({ label: 'Go' })), '<button type="button" class="ds-button ds-button--secondary"  >Go</button>')
  assert.equal(out(button({ label: 'Go', attributes: {} })), out(button({ label: 'Go' })))
  assert.equal(out(button({ label: 'Save', kind: 'primary', type: 'submit', data: { action: 'save' }, name: 'n', value: 'v', disabled: true, title: 'T' })), '<button type="submit" class="ds-button ds-button--primary" data-action="save" name="n" value="v" disabled title="T">Save</button>')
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
  assert.match(layout, /<aside class="ds-rail" aria-label="Navigation" data-container="rail">RAIL<\/aside>/)
  assert.match(layout, /<main class="ds-main" id="content" data-container="main" tabindex="-1">MAIN<\/main>/)
  assert.match(out(railLayout({ railLabel: 'n', rail: '', main: '' })), /id="main"/)
})

test('demoBar lists its label, controls and note in order', () => {
  const bar = out(demoBar({ label: 'Demo', controls: ['A', 'B'], note: 'Pick a scenario.' }))
  assert.match(bar, /role="region" aria-label="Demo"/)
  assert.ok(bar.indexOf('Demo') < bar.indexOf('>A<') && bar.indexOf('>A<') < bar.indexOf('>B<') && bar.indexOf('>B<') < bar.indexOf('Pick a scenario.'))
  assert.doesNotMatch(out(demoBar({ label: 'Demo' })), /ds-demo-bar__note/)
  assert.match(out(demoBar({ label: 'Demo' })), /data-container="session-tools"/, 'a UAT container name (8.2.22)')
})

test('askBox labels its field, submits through data-form and offers suggestions through ask-preset', () => {
  const box = out(askBox({ label: 'What would you like to do?', placeholder: 'Say it', submitLabel: 'Go', suggestions: ['What needs my approval?', 'Show "risk" <now>'] }))
  assert.match(box, /<form class="ds-ask" data-form="ask" data-container="ask">/)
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
  assert.match(html, /<article class="ds-decision" data-decision-id="p1" data-container="decision-p1" aria-labelledby="p1-title">/)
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

const askProps = { label: 'Ask or tell me anything', submitLabel: 'Ask', suggestions: ['What is due this week?'] }
const summary = (extra = {}) => summaryCard({ id: 'due', title: 'Next class', value: 'Biology 101, 9:00', detail: 'Room 204', status: { label: 'Today', tone: 'info' }, ask: { label: 'Ask about it', text: 'Tell me about my next class' }, open: { label: 'Open', data: { action: 'navigate', route: 'schedule' } }, ...extra })
const shell = (extra = {}) => mobileShell({ title: 'Alex Rivera', menuLabel: 'Menu', menu: raw('<a href="#a">Home</a>'), ask: askProps, aiLabel: 'Assistant', cardsLabel: 'Summaries', cards: [summary()], ...extra })

test('mobileShell puts the header, then the menu, then the AI section, then the cards, in that order', () => {
  const page = out(shell())
  const at = text => page.indexOf(text)
  assert.ok(at('ds-mobile__header') < at('ds-mobile__menu"') && at('ds-mobile__menu"') < at('ds-mobile__ai') && at('ds-mobile__ai') < at('ds-mobile__cards'), 'AI section before cards')
  assert.match(page, /<h1 class="ds-mobile__title">Alex Rivera<\/h1>/)
  assert.match(page, /<form class="ds-ask" data-form="ask" data-container="ask">/, 'the AI section is the shared askBox')
  assert.match(page, /<main class="ds-mobile__main" id="main" data-container="main" tabindex="-1">/)
  assert.match(out(shell({ mainId: 'content' })), /id="content"/)
})

test('mobileShell: the hamburger names the menu it controls and the menu is hidden until opened', () => {
  const closed = out(shell())
  assert.match(closed, /<button type="button" class="ds-button ds-mobile__menu-toggle" data-action="toggle-menu" aria-expanded="false" aria-controls="mobile-menu" aria-label="Menu">/)
  assert.match(closed, /<nav class="ds-mobile__menu" id="mobile-menu" data-container="mobile-menu" aria-label="Menu" hidden>/)
  const open = out(shell({ menuOpen: true, menuId: 'nav', menuAction: 'open-nav' }))
  assert.match(open, /aria-expanded="true" aria-controls="nav"/)
  assert.match(open, /data-action="open-nav"/)
  assert.doesNotMatch(open, /<nav[^>]* hidden>/)
})

test('mobileShell: the answer area is a polite live region that is always present', () => {
  assert.match(out(shell()), /<div class="ds-mobile__answer" aria-live="polite"><\/div>/)
  assert.match(out(shell({ answer: raw('<p>You have one class.</p>') })), /aria-live="polite"><p>You have one class\.<\/p>/)
})

test('mobileShell shows at most five cards and refuses a sixth, and needs the AI section', () => {
  assert.equal(MOBILE_CARD_LIMIT, 5)
  const many = n => Array.from({ length: n }, (_, i) => summary({ id: `c${i}` }))
  assert.equal((out(shell({ cards: many(5) })).match(/class="ds-summary"/g) || []).length, 5)
  assert.throws(() => shell({ cards: many(6) }), /at most 5 cards, got 6/)
  assert.doesNotMatch(out(shell({ cards: [] })), /ds-mobile__cards/)
  assert.throws(() => mobileShell({ title: 't', menuLabel: 'm', aiLabel: 'a' }), /needs ask/)
})

test('mobileShell: nothing that is not code is shown as markup', () => {
  const page = out(shell({ title: '<img src=x onerror=1>', menuLabel: '"><script>', aiLabel: '<b>', cardsLabel: '<i>', headerExtra: '<u>x</u>', answer: '<svg>' }))
  assert.doesNotMatch(page, /<img|<script|<b>|<i>|<u>|<svg/)
})

test('summaryCard: title, one-line value, detail, status, then ask and open', () => {
  const card = out(summary())
  assert.match(card, /<article class="ds-summary" data-container="card-due" aria-labelledby="due-title">/)
  assert.match(card, /<h3 class="ds-summary__title" id="due-title">Next class<\/h3>/)
  assert.match(card, /<p class="ds-summary__value">Biology 101, 9:00<\/p>/)
  assert.match(card, /<p class="ds-summary__detail">Room 204<\/p>/)
  assert.match(card, /ds-pill--info">Today</)
  assert.ok(card.indexOf('data-action="ask-preset"') < card.indexOf('data-route="schedule"'), 'asking comes before opening')
  assert.match(card, /data-action="ask-preset" data-text="Tell me about my next class"[^>]*>Ask about it</)
  assert.match(card, /data-action="navigate" data-route="schedule"[^>]*>Open</)
})

test('summaryCard: every card can be asked about, a card without a screen has no open action', () => {
  assert.throws(() => summaryCard({ id: 'x', title: 't', value: 'v' }), /every card can be asked about/)
  assert.throws(() => summaryCard({ id: 'x', title: 't', value: 'v', ask: { label: 'Ask' } }), /needs ask/)
  const askOnly = out(summary({ open: null, detail: '', status: null }))
  assert.equal((askOnly.match(/<button/g) || []).length, 1)
  assert.doesNotMatch(askOnly, /ds-summary__detail|ds-pill/)
  assert.match(out(summary({ headingLevel: 2 })), /<h2 class="ds-summary__title"/)
  assert.match(out(summary({ headingLevel: 9 })), /<h3 /)
})

test('summaryCard: anything that is not code is shown as text', () => {
  const card = out(summary({ title: '<img src=x onerror=1>', value: '<script>x</script>', detail: '<b>', ask: { label: '<u>', text: '"><svg>' }, status: { label: '<i>' }, open: { label: '<s>', data: { route: '"><x>' } } }))
  assert.doesNotMatch(card, /<img|<script|<b>|<u>|<svg|<i>|<s>|<x>/)
})

test('the mobile patterns are exported from the package', () => {
  assert.equal(shared.mobileShell, mobileShell)
  assert.equal(shared.summaryCard, summaryCard)
  assert.equal(shared.MOBILE_CARD_LIMIT, 5)
})

test('the mobile styles let text wrap and size by text, and keep the touch target', () => {
  const block = css.slice(css.indexOf('/* Mobile shell'))
  assert.match(block, /\.ds-mobile__menu\[hidden\] \{ display: none; \}/, 'the hidden attribute is not overridden by display')
  assert.match(block, /\.ds-mobile__menu-toggle[^}]*inline-size: var\(--tap-min\)/)
  assert.match(block, /\.ds-mobile__bars[^}]*inline-size: 1\.25em/, 'the hamburger scales with text size')
  assert.doesNotMatch(block, /\b(?:width|height)\s*:\s*\d+px/, 'no fixed pixel boxes for text')
  assert.ok((block.match(/overflow-wrap: anywhere/g) || []).length >= 3, 'long words wrap at 320px')
})

test('no component carries copy of its own', () => {
  const source = readFileSync(new URL('./patterns.js', import.meta.url), 'utf8')
  const strings = [...source.matchAll(/(?<![\w.$-])'([A-Z][a-z]+(?: [a-z]+)+[^']*)'/g)].map(match => match[1])
  assert.deepEqual(strings, [], 'sentences belong to the caller\'s catalogue (G-036)')
})

test('the main column is one shrinkable track, so a long answer card cannot widen the page (8.77.20)', () => {
  const main = css.match(/^\.ds-main\s*\{([^}]*)\}/m)?.[1] ?? ''
  assert.match(main, /grid-template-columns:\s*minmax\(0,\s*1fr\)/)
  assert.match(main, /min-width:\s*0/)
})

const boxParts = { id: 'hold', title: 'A <b>hold</b>', kindLabel: 'Answer', examplesLabel: 'Example asks', examples: [{ label: 'Why a hold?', data: { action: 'ask-preset', text: 'Why a hold?' } }], run: { label: 'Run it', data: { action: 'ask-preset', text: 'Why a hold?' } }, explain: { label: 'Explain', text: 'Read only.' }, different: { label: 'This should be different' } }
const changeParts = { ...boxParts, id: 'swap', kind: 'change', kindLabel: 'Change', approvalLabel: 'Needs approval', run: { label: 'Run it', data: { action: 'box-run', box: 'swap' } }, confirm: { text: 'Nothing has changed.', sendLabel: 'Ask for a proposal', cancelLabel: 'Cancel', sendData: { action: 'ask-preset', text: 'Swap' } } }

test('contextBox: an answer box has a title, values, example pills, Run it, Explain and This should be different', () => {
  assert.deepEqual([...BOX_KINDS], ['answer', 'change'])
  const answer = out(contextBox({ ...boxParts, values: [{ label: 'Balance', value: html`<bdi>$120</bdi>` }] }))
  assert.match(answer, /^<article class="ds-box ds-box--answer" data-container="box-hold" data-box="hold" data-kind="answer" aria-labelledby="box-hold-title">/)
  assert.match(answer, /<h3 class="ds-box__title" id="box-hold-title">A &lt;b&gt;hold&lt;\/b&gt;<\/h3>/, 'the title is escaped')
  assert.match(answer, /<dt>Balance<\/dt><dd><bdi>\$120<\/bdi><\/dd>/)
  assert.match(answer, /<ul class="ds-box__pills" aria-label="Example asks"><li><button[^>]*data-action="ask-preset"/)
  assert.match(answer, /ds-button--primary" data-action="ask-preset"[^>]*>Run it<\/button>/)
  assert.match(answer, /data-action="box-explain"[^>]*aria-controls="box-hold-explain" aria-expanded="false"[^>]*>Explain/)
  assert.match(answer, /data-action="box-different" data-box="hold"[^>]*>This should be different/)
  assert.doesNotMatch(answer, /Needs approval|ds-box__confirm/, 'an answer box asks for no approval')
  assert.match(answer, /id="box-hold-explain" hidden/)
})

test('contextBox: a change box is marked Needs approval, Run it controls a hidden confirm panel, and only the panel asks', () => {
  const change = out(contextBox(changeParts))
  assert.match(change, /ds-box--change/)
  assert.match(change, /<span class="ds-box__approval">Needs approval<\/span>/)
  assert.match(change, /data-action="box-run" data-box="swap" aria-controls="box-swap-confirm" aria-expanded="false"/)
  assert.match(change, /<div class="ds-box__confirm" id="box-swap-confirm" role="group" aria-label="Needs approval" hidden>/)
  assert.equal([...change.matchAll(/data-action="ask-preset"/g)].length, 2, 'the example pill and the confirm button ask; Run it does not')
})

test('contextBox refuses a box without its parts, and a change box that could run without a confirm', () => {
  for (const missing of ['title', 'run', 'explain', 'different', 'kindLabel']) assert.throws(() => contextBox({ ...boxParts, [missing]: undefined }), TypeError, missing)
  assert.throws(() => contextBox({ ...boxParts, kind: 'decide' }), /kind must be one of/)
  assert.throws(() => contextBox({ ...changeParts, confirm: null }), /never runs without the person confirming/)
  assert.throws(() => contextBox({ ...changeParts, approvalLabel: '' }), /approvalLabel/)
  assert.throws(() => contextBox({ ...boxParts, data: { 'x" onclick="y': 1 } }), TypeError)
})

test('the box styles are tokens only, mirror in rtl and keep 44px targets', () => {
  const rules = css.slice(css.indexOf('/* Answer and change box'))
  assert.match(rules, /\.ds-box__actions \.ds-button \{[^}]*min-block-size: max\(var\(--tap-min/)
  assert.match(rules, /\.ds-box__pills \.ds-button \{[^}]*min-block-size: max\(var\(--tap-min/)
  assert.match(rules, /\.ds-box \[hidden\] \{ display: none; \}/)
  assert.match(rules, /border-inline-start/)
})

test('textField ties its label, hint and error to the control, escapes the value and carries the limit', () => {
  const field = out(textField({ id: 'need', name: 'need', label: 'Describe it', value: '<b>"x"</b>', maxlength: 280, hint: '280 characters at most', error: 'Say something' }))
  assert.match(field, /<label class="ds-field__label" for="need">Describe it<\/label>/)
  assert.match(field, /<textarea class="ds-field__control" id="need" name="need" rows="3" maxlength="280"[^>]*aria-describedby="need-hint need-error" aria-invalid="true">/)
  assert.doesNotMatch(field, /<b>/)
  assert.match(field, /id="need-hint"/)
  assert.match(field, /id="need-error" role="alert"/)
  const plain = out(textField({ id: 'a', name: 'a', label: 'A' }))
  assert.doesNotMatch(plain, /aria-describedby|aria-invalid/)
})

test('the text field takes every colour, the border, radius and type from theme tokens, never a fixed value', () => {
  const css = readFileSync(new URL('./patterns.css', import.meta.url), 'utf8')
  const rules = css.split('\n').filter((line) => line.startsWith('.ds-field'))
  assert.ok(rules.length >= 6)
  for (const line of rules) assert.doesNotMatch(line, /#[0-9a-fA-F]{3,8}\b|\brgb\(|\bhsl\(/, line)
  assert.match(rules.join('\n'), /border-radius: var\(--radius-md\)/)
  assert.match(rules.join('\n'), /background: var\(--surface-2\)/)
})
