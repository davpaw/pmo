import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { SUGGESTIONS, initialState, renderPanel } from './agent-panel.js'

const render = (patch = {}) => toHtml(renderPanel({ ...initialState(), ...patch }))

test('panel: a collapsed bar at the bottom with a toggle that reports its state', () => {
  const out = render({ status: { configured: true, model: 'm', issues: [] } })
  assert.match(out, /aria-label="Ask the PMO Agent"/)
  assert.match(out, /aria-expanded="false"/)
  assert.match(out, /data-agent-toggle/)
  assert.match(out, /id="agent-body"[^>]*hidden/)
  assert.match(render({ open: true, status: { configured: true, model: 'm', issues: [] } }), /aria-expanded="true"/)
})

test('panel: without a key it explains setup and disables asking', () => {
  const out = render({ open: true, status: { configured: false, issues: ['No key is set. Run: npm run pmo -- agent setup'] } })
  assert.match(out, /npm run pmo -- agent setup/)
  assert.match(out, /Not set up/)
  assert.match(out, /data-agent-input[^>]*disabled/)
})

test('panel: with a key it offers starter questions and nothing is disabled', () => {
  const out = render({ open: true, status: { configured: true, model: 'gpt-x', issues: [] } })
  for (const text of SUGGESTIONS) assert.ok(out.includes(`data-agent-suggest="${text}"`), text)
  assert.ok(!/data-agent-input[^>]*disabled/.test(out))
  assert.match(out, /Nothing typed here can change them/)
})

test('panel: messages and drafts are escaped, never interpreted', () => {
  const hostile = '<img src=x onerror=alert(1)><script>alert(2)</script>'
  const out = render({
    open: true,
    status: { configured: true, model: 'm', issues: [] },
    draft: hostile,
    messages: [{ role: 'user', text: hostile }, { role: 'agent', text: hostile, flagged: true }],
  })
  assert.ok(!out.includes('<img src=x'))
  assert.ok(!out.includes('<script>'))
  assert.ok(out.includes('&lt;img src=x'))
  assert.match(out, /Rules unchanged/)
})
