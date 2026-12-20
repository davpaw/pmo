import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { REGISTRATION_CALENDAR_ENV, REGISTRATION_CALENDAR_PROMPTS as P, REGISTRATION_CALENDAR_RULE_KINDS, REGISTRATION_CALENDAR_SHAPE, registrationCalendarSetupAdapter as adapter } from './registration-calendar-adapter.js'

test('the registration calendar is not configured until the owning office is named and confirms the dates', () => {
  assert.equal(adapter.install({}).errors.length, 2)
  assert.equal(adapter.getPrompts({ answers: {} }).length, 2)
  assert.equal(adapter.install({ answers: { [P.owner]: 'registrar' } }).errors.length, 1)
  assert.equal(adapter.validate({ moduleConfig: { 'registration-calendar': { owner: 'registrar', confirmed: 'true' } } }).length, 1)
})

test('it records where the dates come from and how the source is changed, holding no secret', () => {
  const answers = { [P.owner]: 'registrar', [P.confirmed]: 'confirmed' }
  assert.deepEqual(adapter.getPrompts({ answers }), [])
  const { resources } = adapter.install({ answers })
  assert.deepEqual(resources.envKeys, [REGISTRATION_CALENDAR_ENV.calendar])
  assert.deepEqual(resources.credentialReferences, {})
  assert.equal(resources.owner, 'registrar')
  assert.match(resources.instructions, /registrar edits the setting/)
  assert.match(resources.instructions, /restarts the platform/)
  assert.match(resources.instructions, /nothing is rotated/)
  assert.doesNotThrow(() => JSON.parse(REGISTRATION_CALENDAR_SHAPE))
})

test('detection reports presence only and never the text', () => {
  const found = adapter.detect({ env: { REGISTRATION_CALENDAR_JSON: '{"terms":[]}' } })
  assert.deepEqual(found.detections, { registrationCalendarPresent: true })
  assert.doesNotMatch(JSON.stringify(found), /terms/)
  assert.equal(adapter.detect({ env: {} }).detections.registrationCalendarPresent, false)
})

test('.env.example lists the adapter\'s registration calendar key with a comment above, an empty value, a restart note and a parsable fake example', () => {
  const lines = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8').split('\n')
  const listed = lines.filter((line) => /^#?\s*REGISTRATION_CALENDAR\w*=/.test(line))
  assert.deepEqual(listed.map((line) => line.replace(/^#\s*/, '').split('=')[0]), [REGISTRATION_CALENDAR_ENV.calendar])
  const [line] = listed
  assert.equal(line.startsWith('#'), false, 'the key is not commented out')
  assert.equal(line.split('=')[1], '', 'carries no value, so copying the file sets nothing')
  const index = lines.indexOf(line)
  const block = []
  for (let i = index - 1; i >= 0 && lines[i].startsWith('# '); i -= 1) block.push(lines[i])
  assert.ok(block.length >= 3, 'explained by the comment lines above')
  assert.match(block.join('\n'), /restart/i)
  const example = block.find((text) => text.startsWith('# Example'))
  assert.ok(example, 'has an example line')
  const parsed = JSON.parse(example.slice(example.indexOf('{')))
  for (const term of parsed.terms) for (const date of [term.opens, term.closes, term.advising, term.paymentDue]) assert.match(date, /^2099-/, 'example dates are obviously fake')
})

test('the rule fields the platform checks are documented in the shape and the instructions, and no limit is invented', () => {
  const { resources } = adapter.install({ answers: { [P.owner]: 'registrar', [P.confirmed]: 'confirmed' } })
  assert.deepEqual(Object.keys(REGISTRATION_CALENDAR_RULE_KINDS), ['credits', 'days-off', 'earliest-start', 'latest-end'])
  const rules = JSON.parse(REGISTRATION_CALENDAR_SHAPE).terms[0].options[0].rules
  assert.ok(rules.some((rule) => rule.kind === 'credits' && rule.min === 12 && rule.max === 18))
  assert.ok(rules.some((rule) => rule.kind === 'days-off' && rule.days.includes('F')))
  assert.match(resources.instructions, /generation is unavailable and why/)
  assert.match(resources.instructions, /invents no limit/)
})
