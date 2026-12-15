import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { CAMPAIGN_MESSAGES } from './campaign-copy.js'
import { CONNECTED_COHORTS_MESSAGES } from './connected-cohorts-copy.js'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from './index.js'

// Step 8.22.11: the recruiter Cohorts route draws server data in a connected session, and the demonstration is unchanged.
const modules = [recruitingModule, enrollmentManagerModule, talentLeadModule]
const response = (body, status = 200) => ({ status, json: async () => body })
const connected = (cohort, language = 'en-US') => createHost({ modules, preferences: { language, locale: language }, platform: { url: 'https://college.example', fetchImpl: async (url) => (url.endsWith('/auth/session') ? response({ actor: { id: 'recruiting-person', roles: ['recruiter'] } }) : cohort(url)) } })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const settle = () => new Promise((resolve) => setTimeout(resolve, 30))
const ready = async (cohort, language) => { const store = connected(cohort, language); await store.ready; store.navigate('cohorts'); await settle(); return store }
const FIXTURE = /Intl website cohort|CHRT-|Describe a cohort|Preview cohort|No cohort has been published yet|Western PA|Website inquiry|P-0\d+/

test('both languages have the same connected cohort messages, merged into the catalogue', () => {
  assert.deepEqual(Object.keys(CONNECTED_COHORTS_MESSAGES['es-US']).sort(), Object.keys(CONNECTED_COHORTS_MESSAGES['en-US']).sort())
  for (const language of ['en-US', 'es-US']) for (const id of Object.keys(CONNECTED_COHORTS_MESSAGES[language])) assert.equal(CAMPAIGN_MESSAGES[language][id], CONNECTED_COHORTS_MESSAGES[language][id])
})

test('the route is listed in platform.screens with its read, and the read is the cohort read the pipeline uses', () => {
  const config = recruitingModule.platform
  assert.deepEqual(Object.keys(config.screens), ['cohorts'])
  assert.deepEqual(config.screens.cohorts.reads.map((read) => read.path), ['/v1/recruiting/cohort'])
  assert.equal(config.routes.cohorts, undefined)
})

test('connected, the Cohorts route reads the server and draws its counts, not the not-connected line or any fixture', async () => {
  const seen = []
  const store = await ready((url) => { seen.push(url); return response({ data: { found: true, size: 12345, byStage: { inquiry: 7, engaged: 5000, applied: 7338 } } }) })
  assert.ok(seen.some((url) => String(url).includes('/v1/recruiting/cohort')), JSON.stringify(seen))
  const out = page(store)
  assert.match(out, /data-cohorts-server/); assert.match(out, /data-cohorts-status="ready"/)
  assert.match(out, /12,345 people/)
  assert.match(out, /data-stage="engaged"[\s\S]*?Engaged[\s\S]*?5,000/)
  assert.match(out, /data-stage="inquiry"[\s\S]*?Fewer than 10/)
  assert.match(out, /does not yet hold cohort definitions/)
  assert.doesNotMatch(out, /not yet connected to a service|not connected/i)
  assert.doesNotMatch(out, FIXTURE)
  assert.equal(typeof store.previewCohort, 'undefined')
})

test('connected, a server with no counts or a failing read says so and never shows a zero or a fixture', async () => {
  const none = await ready(() => response({ data: { found: false } }))
  assert.match(page(none), /data-cohorts-status="none"/); assert.match(page(none), /returned no recruiting counts/)
  const failed = await ready(() => response({ error: { code: 'UNAVAILABLE' } }, 503))
  assert.match(page(failed), /data-cohorts-status="unavailable"/); assert.match(page(failed), /not a count of zero/)
  for (const store of [none, failed]) { assert.doesNotMatch(page(store), FIXTURE); assert.doesNotMatch(page(store), /not yet connected to a service/) }
})

test('connected, Spanish draws the same server counts in Spanish', async () => {
  const store = await ready(() => response({ data: { found: true, size: 441, byStage: { inquiry: 122, engaged: 70, applied: 249 } } }), 'es-US')
  const out = page(store)
  assert.match(out, /441 personas/); assert.match(out, /Interesado/); assert.match(out, /Describir una cohorte con palabras y publicarla no está disponible/)
  assert.doesNotMatch(out.slice(out.indexOf('data-cohorts-server')), /Prospects on the platform|People at each stage|Open the pipeline/)
})

test('the demonstration (no platform URL) draws the same Cohorts screen as before, from its own cohort service', () => {
  const store = createHost({ modules, clock: () => new Date('2026-10-18T14:00:00Z') })
  store.navigate('cohorts')
  const out = page(store)
  assert.match(out, /data-cohorts/); assert.doesNotMatch(out, /data-cohorts-server/)
  assert.match(out, /Describe a cohort/); assert.match(out, /No cohort has been published yet/)
  assert.equal(store.previewCohort({ domain: 'recruiting', prompt: 'show international prospects from website source' }).ok, true)
  assert.match(page(store), /The filter, in plain words/)
})
