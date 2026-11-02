import test from 'node:test'
import assert from 'node:assert/strict'
import { bindInbox, bindIntentBar, escapeHtml, renderInbox, renderIntentBar, renderMetricsStrip, renderProposalCard } from './render.js'
import { APPROVER_ACTORS } from './personas.js'
import { createDemoExperience } from './demo.js'

test('escaping covers the characters that break out of HTML', () => {
  assert.equal(escapeHtml(`<script>"x"&'y'</script>`), '&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;')
})

test('the intent bar shows the typed value and the result, escaped', () => {
  const html = renderIntentBar({ value: '<b>hi</b>', result: { kind: 'answer', message: 'Try "this" & that' }, suggestions: ['Where is my request?'] })
  assert.match(html, /value="&lt;b&gt;hi&lt;\/b&gt;"/)
  assert.match(html, /role="status" data-kind="answer">Try &quot;this&quot; &amp; that/)
  assert.match(html, /data-ix-suggest="Where is my request\?"/)
  assert.doesNotMatch(html, /<b>hi/)
})

test('the inbox renders each decision with plan, why, policy, impact, and controls', async () => {
  const env = await createDemoExperience()
  const inbox = env.desk.inbox(APPROVER_ACTORS.registrar)
  const html = renderInbox({ inbox, approvers: Object.values(APPROVER_ACTORS), activeApproverId: APPROVER_ACTORS.registrar.id, metricsSummary: env.metrics.summary() })
  for (const section of ['Plan', 'Why', 'Policy', 'Simulated impact']) assert.match(html, new RegExp(`<h5>${section}</h5>`))
  assert.match(html, /data-ix-action="approve"/)
  assert.match(html, /data-ix-adjust data-step-index="0" data-field="sectionsToOpen"/)
  assert.match(html, /<option value="registrar-demo" selected>/)
  assert.match(html, /from 10 to 0/)
  assert.match(html, /Baselines are estimates, not telemetry/)
})

test('exceptions are called out and unavailable actions explain themselves', async () => {
  const env = await createDemoExperience()
  const html = renderInbox({ inbox: env.desk.inbox(APPROVER_ACTORS.advisor), approvers: [], activeApproverId: '' })
  assert.match(html, /<h3>Exceptions<\/h3>/)
  assert.match(html, /ix-card--attention/)
  assert.match(html, /ix-violation--high/)
  assert.match(html, /data-ix-action="modify" disabled title="Nothing in this plan can be adjusted by an approver\."/)
  assert.match(html, /data-ix-action="run" disabled/)
})

test('an empty inbox and a loading inbox say so', async () => {
  const env = await createDemoExperience()
  assert.match(renderInbox({ inbox: env.desk.inbox(APPROVER_ACTORS['institution-admin']) }), /Nothing needs your decision right now/)
  assert.match(renderInbox({ loading: true }), /aria-busy="true"/)
  assert.match(renderInbox({ inbox: env.desk.inbox(APPROVER_ACTORS.advisor), flash: { ok: false, message: '<img src=x>' } }), /ix-flash--error" role="status">&lt;img src=x&gt;/)
})

test('card text from a proposal cannot inject markup', async () => {
  const env = await createDemoExperience()
  const card = { ...env.desk.inbox(APPROVER_ACTORS.registrar).items[0], title: '<img src=x onerror=alert(1)>', summary: '"><script>1</script>', rationale: '<i>why</i>' }
  const html = renderProposalCard(card)
  assert.doesNotMatch(html, /<img|<script|<i>why/)
})

test('the metric strip reports the share of baseline avoided', () => {
  const html = renderMetricsStrip({ screensAvoided: 6, tasks: 2, avoidedShare: 0.6, intentShare: 1 })
  assert.match(html, /<strong>6<\/strong> screens avoided across 2 tasks/)
  assert.match(html, /60% of the module-screen baseline; 100% of tasks/)
})

const fakeRoot = () => {
  const handlers = {}
  return { handlers, addEventListener: (type, handler) => { handlers[type] = handler }, removeEventListener: (type) => { delete handlers[type] } }
}

test('bindInbox reads the reason and adjustments from the card it was clicked in', () => {
  const root = fakeRoot()
  const calls = []
  const unbind = bindInbox(root, { onDecide: (call) => calls.push(call), onApprover: (id) => calls.push({ approver: id }) })
  const card = {
    dataset: { proposalId: 'p-1' },
    querySelector: () => ({ value: 'because' }),
    querySelectorAll: () => [{ dataset: { stepIndex: '0', field: 'sectionsToOpen' }, value: '2' }],
  }
  root.handlers.click({ target: { closest: (selector) => (selector === '[data-ix-action]' ? { disabled: false, dataset: { ixAction: 'modify' }, closest: () => card } : null) } })
  root.handlers.click({ target: { closest: () => ({ disabled: true, dataset: { ixAction: 'approve' }, closest: () => card }) } })
  root.handlers.change({ target: { matches: () => true, value: 'advisor-demo' } })
  assert.deepEqual(calls, [
    { action: 'modify', proposalId: 'p-1', rationale: 'because', changes: [{ stepIndex: 0, field: 'sectionsToOpen', value: '2' }] },
    { approver: 'advisor-demo' },
  ])
  unbind()
  assert.deepEqual(Object.keys(root.handlers), [])
})

test('bindIntentBar submits the form value and suggestion buttons', () => {
  const root = fakeRoot()
  const sent = []
  bindIntentBar(root, { onSubmit: (text) => sent.push(text) })
  const original = globalThis.FormData
  globalThis.FormData = class { constructor() { this.get = () => '  Where is my request?  ' } }
  let prevented = false
  root.handlers.submit({ preventDefault: () => { prevented = true }, target: { closest: () => ({}) } })
  root.handlers.click({ target: { closest: () => ({ dataset: { ixSuggest: 'Switch me' } }) } })
  globalThis.FormData = original
  assert.equal(prevented, true)
  assert.deepEqual(sent, ['Where is my request?', 'Switch me'])
})

test('rationale drafts are escaped, busy decisions are disabled, and server cards have no persona switch', async () => {
  const { createDemoExperience } = await import('./demo.js')
  const { APPROVER_ACTORS } = await import('./personas.js')
  const { renderInbox } = await import('./render.js')
  const experience = await createDemoExperience()
  const inbox = experience.desk.inbox(APPROVER_ACTORS.registrar)
  const markup = renderInbox({ inbox, drafts: { [inbox.items[0].id]: '\"><script>bad</script>' }, busy: true })
  assert.ok(markup.includes('&quot;&gt;&lt;script&gt;bad&lt;/script&gt;'))
  assert.ok(!markup.includes('<script>'))
  assert.ok(!markup.includes('data-ix-approver'))
  assert.match(markup, /data-ix-action="approve" disabled/)
})
