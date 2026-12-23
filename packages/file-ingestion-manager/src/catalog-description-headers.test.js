import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveHeaders } from './header-mapping.js'

// Step 8.83.2: the optional description metadata columns map by their own names and spellings, and are never guessed from other columns.
const EXPECTED = ['course_code', 'title', 'credits', 'subject', 'description', 'description_format', 'description_language']

test('the description format and language columns resolve from common spellings and nothing else is borrowed for them', () => {
  const spelled = resolveHeaders(EXPECTED, ['Course Code', 'Title', 'Credits', 'Subject', 'Description', 'Description Format', 'description-language'])
  assert.deepEqual(spelled.missing, [])
  assert.equal(spelled.resolved.description_format, 'Description Format')
  assert.equal(spelled.resolved.description_language, 'description-language')
  const plain = resolveHeaders(EXPECTED, ['course_code', 'title', 'credits', 'subject', 'description', 'format', 'lang'])
  assert.deepEqual(plain.missing.sort(), ['description_format', 'description_language'], 'a column that merely looks similar is not mapped without review')
  assert.equal(plain.resolved.description, 'description')
})
