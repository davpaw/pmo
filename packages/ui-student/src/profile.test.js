import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { studentModule } from './index.js'
import { audiencePreview, changesFromValues, renderProfile, renderProfileAccess, requiresSharingReview, studentProfileDomain, widensVisibility } from './profile.js'
import { profileServer } from './profile.test-support.mjs'
import { valuesFromAnswers } from './profile-wizard.js'
import { oldFormChanges } from './profile.old-form.test-support.mjs'

const privateVisibility = { chosenName: 'only-me', pronouns: 'only-me', pronunciation: 'only-me', shareWithProxy: false }
const changes = { names: { chosen: { state: 'provided', value: '秘密 Chosen' }, pronunciation: { state: 'provided', value: { text: 'Zoh ee' } } }, pronouns: { state: 'provided', value: { kind: 'free-text', text: 'ze/zir' } }, visibility: privateVisibility }
const profile = { personId: 'synthetic', names: { legal: { full: 'Legal Person' }, ...changes.names }, pronouns: changes.pronouns, visibility: privateVisibility }
const state = { role: 'student', preferences: { language: 'en-US', locale: 'en-US' } }

test('profile previews use the canonical surface/audience resolver and preserve legal-document and proxy privacy', () => {
  const rows = audiencePreview(profile)
  assert.equal(rows.length, 12)
  assert.equal(rows.find(row => row.context === 'email').displayName, '秘密 Chosen')
  for (const row of rows.filter(row => row.context !== 'email')) assert.equal(row.displayName, 'Legal Person', row.context)
  const wide = audiencePreview({ ...profile, visibility: { chosenName: 'everyone', pronouns: 'everyone', pronunciation: 'everyone', shareWithProxy: true } })
  assert.equal(wide.find(row => row.context === 'proxy-portal').displayName, '秘密 Chosen')
  assert.equal(wide.find(row => row.context === 'classroom-roster').pronouns.value.text, 'ze/zir')
  for (const context of ['transcript', 'diploma', 'federal-aid', 'tax-form', 'immigration']) {
    const row = wide.find(row => row.context === context); assert.equal(row.displayName, 'Legal Person'); assert.equal(row.pronouns, undefined); assert.equal(row.pronunciation, undefined)
  }
})

test('each widening and independent proxy opt-in needs review; narrowing alone is not widening', () => {
  for (const key of ['chosenName', 'pronouns', 'pronunciation']) for (const level of ['staff-with-need', 'instructors-of-my-courses', 'everyone']) assert.equal(widensVisibility(privateVisibility, { ...privateVisibility, [key]: level }), true)
  assert.equal(widensVisibility(privateVisibility, { ...privateVisibility, shareWithProxy: true }), true)
  assert.equal(widensVisibility({ ...privateVisibility, chosenName: 'everyone', shareWithProxy: true }, privateVisibility), false)
  assert.equal(widensVisibility(undefined, privateVisibility), false)
  const wide = { ...profile, visibility: { ...privateVisibility, chosenName: 'instructors-of-my-courses' } }
  assert.equal(requiresSharingReview(wide, { ...wide, names: { ...wide.names, chosen: { state: 'provided', value: 'Newly shared name' } } }), true, 'An existing visibility grant must not silently expose a new value')
  assert.equal(requiresSharingReview(wide, { ...profile, names: { ...profile.names, chosen: { state: 'provided', value: 'Private new name' } } }), false)
})

test('private defaults, native labelled controls, localized copy, escaped values and no profile persistence in the prototype', () => {
  const host = createHost({ modules: [studentModule] }); host.navigate('profile')
  const html = renderAppHtml(host.getState(), host.meta)
  assert.match(html, /Only me/); assert.match(html, /<dt>Share with my proxy<\/dt><dd>No, do not share<\/dd>/)
  assert.match(html, /data-action="profile-wizard-start"/); assert.doesNotMatch(html, /data-form="student-profile"|<form[^>]*profile|<dialog/)
  assert.doesNotMatch(html, /data-wizard-input/, 'The wizard opens only when the student starts it')
  assert.equal(host.saveLocalProfile(changes).ok, true)
  assert.equal(host.getState().localProfile.profile.names.chosen.value, '秘密 Chosen')
  assert.equal(createHost({ modules: [studentModule] }).getState().localProfile.profile.names.chosen, undefined)
  const invalid = toHtml(renderProfile({ profile: { ...profile, names: { legal: { full: '<img onerror=alert(1)>' } } }, version: 0 }, state))
  assert.doesNotMatch(invalid, /<img/); assert.match(invalid, /unavailable/)
  assert.match(toHtml(renderProfile({ profile, version: 0 }, { ...state, preferences: { language: 'es-US' } })), /Nombre legal registrado|Editar mi perfil/)
  assert.match(toHtml(renderProfileAccess({ accesses: [{ byActorId: '<script>', workUnitId: 'records.transcript', at: '2026-12-05T12:00:00Z', reason: '<b>Private</b>' }] }, state)), /&lt;script&gt;/)
  assert.match(toHtml(renderProfileAccess({ accesses: [] }, state)), /No access entries were returned/)
})

test('unavailable, denied and expired profile reads never replace a college profile with a prototype or editable form', async () => {
  for (const status of [404, 403, 503, 401]) {
    const host = createHost({ modules: [studentModule], platform: { url: 'http://localhost:9876', development: true, fetchImpl: async url => ({ status: url.endsWith('/auth/session') ? 200 : status, json: async () => url.endsWith('/auth/session') ? { actor: { id: 'real-student', roles: ['student'] } } : { error: { code: 'PROFILE_UNAVAILABLE' } } }) } })
    await host.ready
    // A failed home read may expire the session; restore it on the requested route.
    host.navigate('profile'); await host.refresh()
    assert.doesNotMatch(renderAppHtml(host.getState(), host.meta), /data-form="student-profile"|Alex Rivera|Local prototype only/)
    assert.equal(host.getState().localProfile, undefined)
  }
})

test('pronoun choices retain declined, name-only, listed, free-text and unknown as distinct values, and equal what the old form saved', () => {
  const values = { chosen: 'Chosen', pronunciation: 'CHOh zen', chosenName: 'only-me', pronouns: 'only-me', pronunciationVisibility: 'only-me', pronounChoice: 'declined', pronounText: 'ze/zir' }
  const form = { elements: { namedItem: key => key === 'proxy' ? { checked: false } : { value: values[key] } }, querySelectorAll: () => [{ value: 'she-her' }, { value: 'they-them' }] }
  for (const kind of ['declined', 'unknown', 'not-asked', 'name-only', 'listed', 'free-text']) {
    values.pronounChoice = kind
    const old = oldFormChanges(form, profile)
    const answers = { chosen: 'Chosen', pronunciation: 'CHOh zen', pronounChoice: kind, pronounSets: 'she-her,they-them', pronounText: 'ze/zir', chosenVis: 'only-me', pronounVis: 'only-me', pronunciationVis: 'only-me', proxy: 'no' }
    const result = changesFromValues(valuesFromAnswers(answers), profile)
    assert.equal(result.pronouns.state, ['declined', 'unknown', 'not-asked'].includes(kind) ? kind : 'provided')
    if (kind === 'name-only') assert.deepEqual(result.pronouns.value, { kind })
    if (kind === 'listed') assert.deepEqual(result.pronouns.value.sets, ['she-her', 'they-them'])
    if (kind === 'free-text') assert.equal(result.pronouns.value.text, 'ze/zir')
    assert.equal(result.names.pronunciation.value.text, 'CHOh zen')
    assert.equal(result.visibility.pronunciation, 'only-me')
    // The wizard keeps chosen sets in vocabulary order; the old form listed the checked boxes in page order, which was vocabulary order too.
    assert.deepEqual(result, old)
  }
})

test('real profile routes persist on a new host, enforce version conflicts and isolate the other student', { timeout: 45000 }, async t => {
  const server = await profileServer(t)
  const make = () => createHost({ modules: [studentModule], platform: { url: server.url, development: true, fetchImpl: (url, options) => fetch(url, { ...options, headers: { ...options.headers, authorization: `Bearer ${server.tokens['student-full']}` } }) } })
  const host = make(); await host.ready; host.navigate('profile'); await host.load()
  assert.equal(host.getState().resources['my-profile'].data.version, 0)
  assert.equal(studentProfileDomain.allows('/v1/platform/profile', 'PUT'), true)
  assert.equal(studentProfileDomain.allows('/v1/platform/profiles/another/legal', 'PUT'), false)
  assert.equal((await host.change('/v1/platform/profile', { changes, expectedVersion: 0 }, 'PUT')).status, 200)
  assert.equal((await host.change('/v1/platform/profile', { changes, expectedVersion: 0 }, 'PUT')).status, 409)
  const next = make(); await next.ready; next.navigate('profile'); await next.load()
  assert.equal(next.getState().resources['my-profile'].data.profile.names.chosen.value, '秘密 Chosen')
  assert.equal((await server.call('student-limited', '/v1/platform/profile')).body.profile.names.chosen, undefined)
  assert.equal((await server.call('student-limited', '/v1/platform/profiles/student-full')).status, 403)
  assert.equal((await server.call('registrar-demo', '/v1/platform/profiles/student-full?context=transcript&accessReason=Review%20official%20record')).status, 200)
  await next.load()
  assert.equal(next.getState().resources['profile-access'].data.accesses[0].byActorId, 'registrar-demo')
  assert.match(renderAppHtml(next.getState(), next.meta), /Review official record/)
  assert.equal((await next.change('/v1/platform/profile', { changes: { names: { legal: { full: 'Forged' } } }, expectedVersion: 1 }, 'PUT')).status, 403)
  next.setConnection(false)
  assert.equal((await next.change('/v1/platform/profile', { changes, expectedVersion: 1 }, 'PUT')).code, 'OFFLINE')
})
