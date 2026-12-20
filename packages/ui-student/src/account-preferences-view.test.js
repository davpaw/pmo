import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { ACCOUNT_PREFERENCES_PATH, accountPreferencesResource, renderPreferencesSection } from './preferences-view.js'

const shown = (language, kept, mine = {}) => toHtml(renderPreferencesSection({
  role: 'student', remote: true, openCards: ['prefs'], viewState: {}, preferences: { language, locale: language, theme: 'daylight', textSize: 1, ...mine },
  resources: { [accountPreferencesResource.id]: { data: kept } },
})).toString()

test('the account copy is read from the account-preferences route, quietly', () => {
  assert.equal(accountPreferencesResource.path, ACCOUNT_PREFERENCES_PATH)
  assert.equal(accountPreferencesResource.quiet, true)
})

test('a different copy kept on the account is offered, in English and Spanish, and an identical or absent one is not', () => {
  const kept = { kept: true, preferences: { theme: 'midnight', textSize: 1.5 } }
  assert.match(shown('en-US', kept), /data-prefs-kept[\s\S]*Use the choices kept on my account/)
  assert.match(shown('es-US', kept), /Usar las opciones guardadas en mi cuenta/)
  assert.doesNotMatch(shown('en-US', { kept: false }), /data-prefs-kept/)
  assert.doesNotMatch(shown('en-US', { kept: true, preferences: { theme: 'daylight', textSize: 1 } }), /data-prefs-kept/)
})
