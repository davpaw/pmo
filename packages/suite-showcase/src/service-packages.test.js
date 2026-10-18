import test from 'node:test'
import assert from 'node:assert/strict'
import { ROLE_APPLICATIONS } from './showcase-model.js'
import { loadServiceCards, ROLE_SERVICE_PACKAGES, SERVICE_PACKAGES, servicePackagesForRole } from './service-packages.js'

test('every role maps to existing service packages', () => {
  assert.deepEqual(Object.keys(ROLE_SERVICE_PACKAGES).sort(), ROLE_APPLICATIONS.map((role) => role.id).sort())
  for (const role of ROLE_APPLICATIONS) {
    const entries = servicePackagesForRole(role.id)
    assert.equal(entries.length, ROLE_SERVICE_PACKAGES[role.id].length)
    assert.ok(entries.length >= 3)
  }
  assert.equal(new Set(SERVICE_PACKAGES.map((entry) => entry.id)).size, 12)
})

test('each role loads live cards from its service packages', async () => {
  for (const role of ROLE_APPLICATIONS) {
    const cards = await loadServiceCards(role.id)
    assert.equal(cards.length, ROLE_SERVICE_PACKAGES[role.id].length)
    for (const card of cards) {
      assert.equal(card.status, 'ready', `${card.packageName} should load`)
      assert.ok(card.answer.length > 0 && card.citations.length > 0)
      assert.match(card.dataset, /^highered-synthetic-/)
    }
  }
})

test('an unknown role has no cards', async () => {
  assert.deepEqual(await loadServiceCards('nobody'), [])
})
