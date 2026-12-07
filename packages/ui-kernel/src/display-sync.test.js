import test from 'node:test'
import assert from 'node:assert/strict'
import { TEXT_SIZES, THEME_IDS } from '@highered/shared-personalization'
import { toProfileDisplay, fromProfileDisplay, TEXT_SIZE_CODES } from './display-sync.js'
import { PERSON_VOCABULARIES } from '../../../src/contracts/person-profile.js'

test('the profile vocabularies match the shell: text sizes and themes cannot drift apart', () => {
  assert.equal(TEXT_SIZE_CODES.length, TEXT_SIZES.length)
  const ids = (name) => PERSON_VOCABULARIES[name].values.map((value) => value.id)
  assert.deepEqual(ids('text-size'), [...TEXT_SIZE_CODES])
  assert.deepEqual(ids('display-theme'), [...THEME_IDS])
})

test('preferences round-trip through the profile display section', () => {
  const preferences = { language: 'es-US', textSize: 1.5, reducedMotion: true, theme: 'midnight' }
  const display = toProfileDisplay(preferences)
  assert.deepEqual(display.textSize, { state: 'provided', value: 'larger' })
  assert.deepEqual(fromProfileDisplay(display), preferences)
})

test('only provided values reach the shell, and junk is ignored', () => {
  assert.deepEqual(fromProfileDisplay(undefined), {})
  assert.deepEqual(fromProfileDisplay({ language: { state: 'unknown' }, textSize: { state: 'provided', value: 'huge' }, reducedMotion: { state: 'provided', value: 'yes' } }), {})
})
