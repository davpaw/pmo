import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createPolicyWorkspace, policyWorkspaceResource } from './policy-workspace.js'
import { renderStudioHistory } from './views.js'
import { HISTORY_COPY_EN, HISTORY_COPY_ES } from './policy-history-copy.js'
import { studioMessages } from './studio-copy.js'
import { POLICIES } from './policies.js'

// 8.20.22: the connected History tab offers an auditor export and an as-of question; the standalone History tab compares any two versions.
const api = createPolicyWorkspace()
const prefs = (language = 'en-US') => ({ locale: language, language, timeZone: 'UTC' })
const base = (language) => ({ route: 'policy-history', actor: { id: 'auditor-1' }, preferences: prefs(language), viewState: {} })
const rows = [
  { id: 'release', version: 2, title: 'Release rule', effectiveFrom: '2026-06-01', publication: { at: '2026-05-20T10:00:00.000Z', reviewers: [{ actorId: 'rev-1', name: 'Riley <b>Reviewer</b>' }, { actorId: 'rev-2' }] }, provenance: { authorId: 'auth-1', authorName: 'Ada Author', reason: 'Tighten' }, inventory: { state: 'active' } },
  { id: 'release', version: 1, title: 'Release rule', effectiveFrom: '2026-01-01', effectiveUntil: '2026-06-01', inventory: { state: 'superseded' } },
]
const exported = (extra = {}) => ({ unit: 'policy-history-read', policyId: 'release', format: 'json', exportedAt: '2026-12-22T09:00:00.000Z', count: 2, truncated: false, rows: [
  { version: 1, versionId: 'release@v1', effectiveFrom: '2026-01-01T00:00:00.000Z', effectiveUntil: '2026-06-01T00:00:00.000Z', authorId: null, reviewers: [], reason: null },
  { version: 2, versionId: 'release@v2', effectiveFrom: '2026-06-01T00:00:00.000Z', effectiveUntil: null, authorId: 'auth-1', reviewers: [{ actorId: 'rev-1', name: 'Riley <b>Reviewer</b>' }, { actorId: 'rev-2' }], reason: '=SUM(1)' },
], ...extra })

test('the History tab names the reviewers where the server sent names, keeps ids otherwise, and offers export and the as-of question', () => {
  const page = toHtml(api.render(policyWorkspaceResource.id, { rows, total: 1, versions: 2, at: '2026-12-22T00:00:00.000Z' }, base()))
  assert.match(page, /Ada Author \(auth-1\)/)
  assert.match(page, /Riley &lt;b&gt;Reviewer&lt;\/b&gt; \(rev-1\), rev-2/)
  assert.doesNotMatch(page, /<b>/)
  assert.match(page, /data-form="policy-history-asof"/)
  assert.match(page, /<div class="field"><label for="asof-input">Your question<\/label>/)
  assert.equal((page.match(/data-action="policy-history-export"/g) || []).length, 2)
  assert.match(page, /data-format="csv"/)
  const es = toHtml(api.render(policyWorkspaceResource.id, { rows, total: 1, versions: 2, at: '2026-12-22T00:00:00.000Z' }, base('es-US')))
  assert.match(es, /¿Qué decía una política en una fecha\?/)
  assert.match(es, /Preparar exportación CSV/)
})

test('the export and the as-of question are reachable only by their own paths and methods', async () => {
  assert.equal(api.allows('/v1/platform/policy-catalog/release/history-export?format=csv', 'GET'), true)
  assert.equal(api.allows('/v1/platform/policy-catalog/release/history-export', 'GET'), true)
  assert.equal(api.allows('/v1/platform/policy-catalog/release/history-export?format=xml', 'GET'), false)
  assert.equal(api.allows('/v1/platform/policy-catalog/a/b/history-export', 'GET'), false)
  assert.equal(api.allows('/v1/platform/policy-catalog/release/history-export', 'POST'), false)
  assert.equal(api.allowsRead('/v1/platform/policy-assistant/as-of', 'POST'), true)
  assert.equal(api.allowsRead('/v1/platform/policy-assistant/as-of', 'GET'), false)
  const calls = []
  const store = { loadDetail: (path) => calls.push(['load', path]), inspect: (path, body) => calls.push(['inspect', path, body]) }
  api.bindings.click['policy-history-export'](store, { dataset: { id: 'rel ease', format: 'csv' } })
  api.bindings.submit['policy-history-asof'](store, { elements: { namedItem: () => ({ value: '  what did release say last March  ' }) } })
  api.bindings.submit['policy-history-asof'](store, { elements: { namedItem: () => ({ value: '   ' }) } })
  assert.deepEqual(calls, [['load', '/v1/platform/policy-catalog/rel%20ease/history-export?format=csv'], ['inspect', '/v1/platform/policy-assistant/as-of', { question: 'what did release say last March' }]])
})

test('a prepared export lists the versions, offers the file and shows server text escaped', () => {
  const state = base()
  const json = toHtml(api.render('detail', exported(), state))
  assert.match(json, /data-history-export="release" data-format="json"/)
  assert.match(json, /2 versions of release prepared on Dec 22, 2026/)
  assert.match(json, /download="release-history\.json"/)
  assert.match(json, /href="data:application\/json;charset=utf-8,/)
  assert.match(json, /release@v2/); assert.match(json, /Riley &lt;b&gt;Reviewer&lt;\/b&gt; \(rev-1\); rev-2/)
  assert.match(json, /Jan 1, 2026 — Jun 1, 2026/)
  assert.doesNotMatch(json, /<b>|undefined|NaN|\[object/)
  const csv = toHtml(api.render('detail', exported({ format: 'csv', filename: 'release-history-2026-12-22.csv', csv: 'Policy ID,Version\r\nrelease,1\r\n', truncated: true }), state))
  assert.match(csv, /href="data:text\/csv;charset=utf-8,Policy%20ID%2CVersion%0D%0Arelease%2C1%0D%0A"/)
  assert.match(csv, /download="release-history-2026-12-22\.csv"/)
  assert.match(csv, /only the latest 2 versions/)
  assert.match(toHtml(api.render('detail', exported(), base('es-US'))), /2 versiones de release preparadas el 22 dic 2026/)
})

test('an as-of answer cites version ids and dates, says nothing about compliance, and a refusal gives its reason in the language', () => {
  const answer = { answered: true, policyId: 'release', title: 'Release <i>rule</i>', from: '2026-03-01', to: '2026-03-31', kind: 'month', versions: [
    { version: 1, versionId: 'release@v1', effectiveFrom: '2026-01-01T00:00:00.000Z', effectiveUntil: '2026-06-01T00:00:00.000Z', statement: 'Consent first' }] }
  const out = toHtml(api.render('detail', { asOf: answer }, base()))
  assert.match(out, /data-as-of-answer="answered"/)
  assert.match(out, /From Mar 1, 2026 to Mar 31, 2026, Release &lt;i&gt;rule&lt;\/i&gt; \(release\) was in force as:/)
  assert.match(out, /data-version-id="release@v1"/)
  assert.match(out, /Version 1 \(release@v1\), effective Jan 1, 2026, until Jun 1, 2026\./)
  assert.match(out, /Its text: Consent first/)
  assert.match(out, /not a statement about compliance/)
  assert.doesNotMatch(out, /<i>|\bcomplied with\b|undefined|NaN/)
  const day = toHtml(api.render('detail', { asOf: { ...answer, kind: 'day', from: '2026-03-03', to: '2026-03-03', versions: [{ ...answer.versions[0], effectiveUntil: null, statement: null }] } }, base('es-US')))
  assert.match(day, /El 3 mar 2026, Release &lt;i&gt;rule&lt;\/i&gt; \(release\) estaba vigente como:/)
  assert.match(day, /vigente desde el 1 ene 2026, sin fecha de fin\./)
  for (const code of ['EMPTY', 'NO_POLICY', 'AMBIGUOUS_POLICY', 'NO_DATE', 'AMBIGUOUS_DATE', 'DATE_INVALID', 'DATE_IN_FUTURE', 'NO_VERSION']) {
    const refused = toHtml(api.render('detail', { asOf: { answered: false, code } }, base()))
    assert.match(refused, new RegExp(`data-as-of-answer="refused" data-reason="${code}"`)); assert.match(refused, /role="alert"/)
    assert.notEqual(toHtml(api.render('detail', { asOf: { answered: false, code } }, base('es-US'))).replace(/data-[^>]*>/g, ''), refused.replace(/data-[^>]*>/g, ''), code)
  }
  assert.match(toHtml(api.render('detail', { asOf: { answered: false, code: 'SOMETHING_NEW' } }, base())), /data-reason="OTHER"/)
})

test('the new copy has the same keys in both languages and every Spanish message differs from the English', () => {
  assert.deepEqual(Object.keys(HISTORY_COPY_ES).sort(), Object.keys(HISTORY_COPY_EN).sort())
  const en = studioMessages({}), es = studioMessages({ language: 'es-US' })
  for (const key of Object.keys(HISTORY_COPY_EN)) {
    const values = { count: 2, id: 'x', date: 'd', name: 'n', title: 't', from: 'a', to: 'b', until: 'u', version: '1', versionId: 'v', text: 'x' }
    if (!['ehNone'].includes(key)) assert.notEqual(toHtml(es.m(key, values)), toHtml(en.m(key, values)), key)
  }
})

// The standalone History tab: any two versions of a sample policy can be compared.
const meta = { grants: { author: ['policy.author'] } }
const standalone = (extra = {}, language = 'en-US') => toHtml(renderStudioHistory({ role: 'author', drafts: [], platform: { mode: 'live' }, policies: POLICIES.map((entry) => ({ id: entry.id, version: entry.version, value: entry.param.value })), preferences: { language, locale: language, timeZone: 'UTC' }, historyAt: '', ...extra }, meta))

test('the standalone History tab has a two-version picker and compares the versions chosen, in either order', () => {
  const fresh = standalone()
  assert.match(fresh, /data-form="history-compare" data-id="pol-overload"/)
  assert.match(fresh, /<div class="field"><label for="hist-a-pol-overload">Earlier version<\/label><select id="hist-a-pol-overload" name="a">/)
  assert.doesNotMatch(fresh, /data-form="history-compare" data-id="pol-waitlist"/, 'a policy with one version has nothing to pick')
  assert.match(fresh, /Version 2 beside version 3/)
  // A version published in this session is version 4, so the default is 4 beside 3 and the person can pick 2 beside 4.
  const published = [{ policyId: 'pol-overload', status: 'published', baseVersion: 3, timeline: [{ at: '2026-12-01T10:00:00.000Z' }], currentValue: 18, newValue: 17, approvals: [{ note: 'Checked.' }] }]
  assert.match(standalone({ drafts: published }), /Version 3 beside version 4/)
  const picked = standalone({ drafts: published, historyCompare: { 'pol-overload': { a: 4, b: 2 } } })
  assert.match(picked, /Version 2 beside version 4/, 'the older is always shown first')
  assert.match(picked, /<option value="2" selected>Version 2<\/option>/)
  assert.match(picked, /<option value="4" selected>Version 4<\/option>/)
  assert.match(standalone({ historyCompare: { 'pol-overload': { a: 2, b: 2 } } }), /Choose two different versions to compare\./)
  assert.match(standalone({ historyCompare: { 'pol-overload': { a: 9, b: 8 } } }), /Version 2 beside version 3/, 'versions that do not exist fall back to the default')
  assert.match(standalone({}, 'es-US'), /<label for="hist-a-pol-overload">Versión anterior<\/label>/)
})
