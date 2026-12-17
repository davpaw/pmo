import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { accountsModule, aidDirectorModule, aidReviewerModule } from './index.js'
import { ELIGIBILITY_MESSAGES } from './eligibility-copy.js'

const clock = () => new Date('2026-12-15T12:00:00Z')
const host = () => createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], clock })
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); store.navigate('eligibility'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const visible = (html) => html.replace(/<[^>]+>/g, ' ')

test('each review status is a translated label with a plain definition, never a raw key', () => {
  const store = as(host(), 'aid-director')
  const en = page(store), text = visible(en)
  for (const label of ['Warning', 'Suspended', 'Plan in progress', 'Appeal pending']) assert.ok(text.includes(label), label)
  // 8.2.39: the plain definitions left the screen; each is still in the catalog and the page explanation covers the words.
  for (const [key, definition] of [['warning', /first time and has been told/], ['suspended', /Aid is stopped/], ['plan-in-progress', /approved academic plan/], ['appeal-pending', /has appealed/]]) assert.match(ELIGIBILITY_MESSAGES['en-US'][`status.${key}.def`], definition)
  assert.ok(!/plan-in-progress|appeal-pending/.test(text), 'no raw status key is visible')
  assert.match(text, /reviews are open/)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  const es = visible(page(store))
  for (const word of ['Advertencia', 'Suspendida', 'Plan en curso', 'Apelación pendiente', 'revisiones abiertas']) assert.ok(es.includes(word), word)
  assert.ok(!/Warning|Suspended|Appeal pending/.test(es))
})

test('the rule in force and a pending proposal with its modeled effect appear together, and only when one exists', () => {
  const store = as(host(), 'aid-reviewer')
  assert.match(page(store), /data-eligibility-pending="none"/)
  assert.match(visible(page(store)), /No proposal is waiting for the director/)
  const sent = store.proposeEligibility({ minGpa: 2.25, minPace: 67 })
  assert.equal(sent.ok, true)
  as(store, 'aid-director')
  const out = page(store)
  const text = visible(out)
  assert.ok(out.indexOf('data-eligibility-force') < out.indexOf(`data-eligibility-pending="${sent.proposalId}"`))
  assert.match(text, /In force now/)
  assert.match(text, /GPA at least 2\.00, pace at least 67%/)
  assert.match(text, /Proposed: GPA at least 2\.25/)
  for (const label of ['Students considered', 'At risk now', 'At risk under the change', 'Newly at risk', 'Newly clear']) assert.ok(text.includes(label), label)
  assert.match(text, /Limit when it was sent: 5% of students/)
  assert.match(out, /data-action="navigate" data-route="inbox"/, 'the director can open the inbox item')
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  const es = visible(page(store))
  assert.match(es, /Propuesta: Promedio mínimo 2\.25/)
  as(store, 'aid-reviewer')
  assert.ok(!/data-route="inbox"/.test(page(store).split('data-eligibility-pending')[1].split('</div>')[0]), 'the reviewer is not offered the director’s inbox')
})

test('a count never names a student, small counts are a floor, and opening one needs a stated reason', () => {
  const store = as(host(), 'aid-director')
  const out = page(store)
  assert.ok(!/\bstu-\d|S-\d{3}|person-\d/.test(out))
  assert.match(visible(out), /fewer than 5/)
  // 8.2.39: the floor note and the privacy note moved to the page explanation (route explain), tested in page-asks.test.js
  assert.ok(!/href=|data-route="(?!inbox)[^"]*"[^>]*>[^<]*(student|review)/i.test(out.split('data-eligibility-reviews')[1].split('data-eligibility-pending')[0]), 'a count links to no case')
})

test('the illustrative-thresholds caution stays visible in both languages and for both roles', () => {
  const store = host()
  for (const role of ['aid-reviewer', 'aid-director']) {
    as(store, role)
    store.setPreferences({ language: 'en-US', locale: 'en-US' })
    assert.match(visible(page(store)), /Illustrative\. Never an award decision/)
    store.setPreferences({ language: 'es-US', locale: 'es-US' })
    assert.match(visible(page(store)), /Ilustrativo\. Nunca una decisión de ayuda/)
  }
})

test('the Changes list says what it lists, the catalog has the same keys in both languages, and no colour is hard-coded', () => {
  assert.deepEqual(Object.keys(ELIGIBILITY_MESSAGES['es-US']).sort(), Object.keys(ELIGIBILITY_MESSAGES['en-US']).sort())
  const store = as(host(), 'aid-reviewer')
  assert.match(visible(page(store)), /Changes sent/)
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(readFileSync(new URL('./eligibility-copy.js', import.meta.url), 'utf8')))
})
