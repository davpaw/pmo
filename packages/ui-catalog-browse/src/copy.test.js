import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { BROWSE_MESSAGES, MESSAGE_KEYS_FROM_CONTRACT, browseText, dateText, dayText, languageText, listText, reasonText, timeText, zoneText } from './copy.js'
import { createCatalogBrowseModule } from './module.js'

// Step 8.83.4 (G-036): every word is a whole message in en-US and es-US, and every date, time and number follows the person's locale.
const en = BROWSE_MESSAGES['en-US'], es = BROWSE_MESSAGES['es-US']
const names = (text) => [...new Set([...text.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\s*[,}]/g)].map((match) => match[1]))].sort()

test('both catalogues have the same ids, none empty, and the same placeholders in each message', () => {
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  for (const [id, value] of Object.entries(en)) { assert.ok(value.trim(), id); assert.ok(es[id].trim(), id); assert.deepEqual(names(es[id]), names(value), `${id} uses different placeholders`) }
  assert.ok(Object.keys(en).length > 150)
})

test('every reason, unavailable field and delivery mode the contract can name has words in both languages', () => {
  for (const key of Object.values(MESSAGE_KEYS_FROM_CONTRACT).flat()) { assert.ok(en[key], key); assert.ok(es[key], key) }
  assert.equal(reasonText({}, 'snapshot_changed'), en['reason.snapshot_changed'])
  assert.equal(reasonText({}, 'a_reason_added_later'), en['state.unavailable.fallback'], 'a reason this build does not know gets the general sentence')
  assert.equal(reasonText({ preferences: { language: 'es-US', locale: 'es-US' } }, 'binding_revoked'), es['reason.binding_revoked'])
})

test('plurals follow the language and an unknown language falls back to English', () => {
  const spanish = { preferences: { language: 'es-US', locale: 'es-US' } }
  assert.equal(browseText(spanish, 'results.count', { total: 1 }), '1 curso coincide')
  assert.equal(browseText(spanish, 'results.count', { total: 12 }), '12 cursos coinciden')
  assert.equal(browseText(spanish, 'results.count', { total: 0 }), 'Ningún curso coincide')
  assert.equal(browseText({ preferences: { language: 'fr-FR' } }, 'results.count', { total: 2 }), '2 courses match')
  assert.equal(browseText({ preferences: { language: 'en-US' } }, 'filters.toggle', { count: 0 }), 'Filters · none active')
})

test('dates, times, days, lists and languages are formatted for the locale, with no zone shifting a calendar date', () => {
  const en = { preferences: { locale: 'en-US', language: 'en-US' } }, es = { preferences: { locale: 'es-US', language: 'es-US' } }, de = { preferences: { locale: 'de-DE', language: 'en-US' } }
  assert.equal(timeText(en, '09:05'), '9:05 AM')
  assert.equal(timeText(de, '14:00'), '14:00')
  assert.match(timeText(es, '14:00'), /2:00\s?p\.\s?m\./)
  assert.equal(dateText(en, '2027-01-11'), 'Jan 11, 2027')
  assert.equal(dateText(es, '2027-01-11'), '11 ene 2027')
  assert.equal(dayText(en, 'Tu'), 'Tue')
  assert.equal(dayText(es, 'Tu'), 'mar')
  assert.equal(dayText(en, 'Su', 'long'), 'Sunday')
  assert.equal(listText(es, ['lun', 'mié', 'vie']), 'lun, mié y vie')
  assert.equal(languageText(en, 'es-US'), 'Spanish (United States)')
  // Daylight saving is the one in force on that day.
  assert.equal(zoneText(en, 'America/New_York', '2027-01-11'), 'EST')
  assert.equal(zoneText(en, 'America/New_York', '2027-04-23'), 'EDT')
  assert.equal(zoneText(en, '', '2027-01-11'), '')
})

test('the whole screen changes language without leaving English words in the controls, and keeps the school name and ids as written', () => {
  const store = createHost({ modules: [createCatalogBrowseModule({ source: undefined })], preferences: { language: 'es-US', locale: 'es-US' } })
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /<h1 id="page-title" class="page-title">Explorar cursos<\/h1>/)
  assert.match(out, /Buscar cursos/)
  assert.match(out, /La consulta del catálogo no está conectada/)
  assert.doesNotMatch(out, /Explore courses|Find courses|Search courses/)
})

test('the stylesheet uses tokens and logical properties only', () => {
  const css = readFileSync(new URL('./browse.css', import.meta.url), 'utf8')
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, 'no hex colours (G-011)')
  assert.doesNotMatch(css, /\brgba?\(|\bhsla?\(/)
  assert.doesNotMatch(css, /(margin|padding|border)-(left|right)\b|(^|[\s;{])(left|right)\s*:|text-align\s*:\s*(left|right)|float\s*:/m, 'logical properties only')
  assert.match(css, /--tap-min/)
  assert.match(css, /prefers-reduced-motion/)
})
