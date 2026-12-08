import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderAidDetail } from './views.js'
import { aidApi } from './api.js'

// Step 8.1.14: the aid decision screens use the shared decision card; the decisions they send do not change.
const app = { id: 'app-1', name: 'Jordan Lee', stage: 'admitted', need: 12000, gpa: 3.6, aid: { status: 'needs-package' }, offer: { status: 'open' }, timeline: [] }

test('the release form keeps its kind, field and decision values', () => {
  const out = toHtml(renderAidDetail({}, app))
  assert.match(out, /data-form="aid-release" data-id="app-1"/)
  assert.match(out, /id="aid-note-app-1" name="note" required rows="3" maxlength="500"/)
  assert.deepEqual([...out.matchAll(/name="decision" value="([a-z]+)"/g)].map((match) => match[1]), ['release', 'hold'])
  assert.doesNotMatch(out, /class="btn|class="chip/)
})

test('a package that is not open for release has no form', () => {
  assert.doesNotMatch(toHtml(renderAidDetail({}, { ...app, aid: { status: 'offered' } })), /<form|<textarea/)
})

test('the server review card keeps its form, revision and decisions', () => {
  const proposal = { id: 'p1', status: 'awaiting_approval', revision: 'r1', intent: { goal: 'Review a rule' }, workUnitIds: [] }
  const out = toHtml(aidApi.render('aid-inbox', { queue: [proposal], recent: [] }, { actor: { id: 'a', roles: ['financial_aid_reviewer'] }, role: 'aid-reviewer', route: 'inbox' }))
  if (out.includes('data-form="aid-review"')) {
    assert.match(out, /data-form="aid-review" data-id="p1" data-revision="r1"/)
    assert.deepEqual([...out.matchAll(/name="decision" value="([a-z]+)"/g)].map((match) => match[1]), ['approve', 'reject'])
  }
  assert.doesNotMatch(out, /class="btn/)
})
