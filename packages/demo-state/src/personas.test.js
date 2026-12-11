import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import {
  PERSONAS, definePersona, getPersona, personaShort, SHOWCASE_APPLICATION_SEED, getShowcaseSeed,
} from './personas.js'
import { SCENARIOS } from './scenarios.js'

const PACKAGES = fileURLToPath(new URL('../..', import.meta.url))

test('every persona has a unique id and maps to at least one canonical role', () => {
  assert.equal(new Set(PERSONAS.map((p) => p.id)).size, PERSONAS.length)
  for (const persona of PERSONAS) {
    assert.ok(persona.canonicalRoles.length > 0, `${persona.id} has no canonical role`)
    assert.ok(Object.isFrozen(persona))
  }
})

test('the provost is the executive role and a persona grants no permission by itself', () => {
  const provost = getPersona('provost')
  assert.deepEqual([...provost.canonicalRoles], ['executive'])
  assert.equal(provost.title, 'Provost')
  // data only: a persona carries no grant, scope or permission field
  for (const persona of PERSONAS) {
    assert.deepEqual(Object.keys(persona).sort(), ['canonicalRoles', 'given', 'id', 'label', 'name', 'pilotRoles', 'platformRoles', 'roles', 'short', 'title'])
  }
})

test('a persona with a missing field, a repeated id or an unmapped role is refused', () => {
  const ok = { id: 'extra-1', name: 'Test Person', given: 'Test', short: 'Test', label: 'Extra', roles: ['staff'] }
  assert.throws(() => definePersona({ ...ok, name: '' }), /name is required/)
  assert.throws(() => definePersona({ ...ok, roles: [] }), /at least one role/)
  assert.throws(() => definePersona({ ...ok, roles: ['no-such-role'] }), /does not map to a canonical role/)
  assert.throws(() => definePersona({ ...ok, roles: [], platformRoles: ['no-such-role'] }), /does not map to a canonical role/)
  const added = definePersona(ok)
  assert.deepEqual([...added.canonicalRoles], ['staff'])
  assert.throws(() => definePersona(ok), /already defined/)
})

test('an unknown persona id fails closed', () => {
  assert.throws(() => getPersona('nobody'), /no persona/)
  assert.equal(getShowcaseSeed('no-such-application'), null)
})

test('every showcase application has a featured persona from the seed and labelled illustrative figures', () => {
  assert.deepEqual(Object.keys(SHOWCASE_APPLICATION_SEED).sort(), ['academic-operations', 'admissions-yield', 'campus-operations', 'student-success'])
  for (const id of Object.keys(SHOWCASE_APPLICATION_SEED)) {
    const seed = getShowcaseSeed(id)
    assert.ok(PERSONAS.includes(seed.featured))
    assert.equal(seed.metrics.length, 3)
    for (const metric of seed.metrics) {
      assert.ok(metric.value && metric.label)
      assert.equal(metric.basis, 'illustrative')
    }
  }
})

test('scenario narratives take their names from the seed', () => {
  const a = SCENARIOS.find((s) => s.id === 'narrative-a')
  assert.match(a.summary, new RegExp(`^${personaShort('enrollee')} hits`))
  assert.ok(a.beats.includes(`${personaShort('institution-admin')} sees it clear on governance`))
  const b = SCENARIOS.find((s) => s.id === 'narrative-b')
  assert.ok(b.beats.includes(`${personaShort('educator')} sees ${personaShort('enrollee')} on the roster`))
})

const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const sourcesOf = (pkg, skip = []) => readdirSync(join(PACKAGES, pkg, 'src'))
  .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js') && !skip.includes(f))
  .map((f) => [`${pkg}/src/${f}`, stripComments(readFileSync(join(PACKAGES, pkg, 'src', f), 'utf8'))])

test('no seed persona name is written outside the seed in demo-state or suite-showcase', () => {
  const needles = PERSONAS.flatMap((p) => [p.name, /^[A-Z]/.test(p.short) ? p.short : null]).filter(Boolean)
  const offenders = []
  for (const [file, src] of [...sourcesOf('demo-state', ['personas.js']), ...sourcesOf('suite-showcase')]) {
    for (const needle of needles) {
      const pattern = new RegExp(`(?<![A-Za-z])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`)
      if (pattern.test(src)) offenders.push(`${file}: "${needle}" — read it from the persona seed`)
    }
  }
  assert.deepEqual(offenders, [], offenders.join('\n'))
})

test('every suite role the seed covers maps to its canonical roles and grants nothing', () => {
  const suite = PERSONAS.filter((p) => p.pilotRoles.length)
  assert.equal(suite.length, 30)
  for (const persona of suite) {
    assert.deepEqual(persona.pilotRoles, [persona.id])
    assert.ok(persona.canonicalRoles.length >= 1, persona.id)
    assert.ok(persona.title, persona.id)
  }
  // operations and access administration stay apart from institution-wide administration
  assert.deepEqual([...getPersona('admin').canonicalRoles], ['operations-manager'])
  assert.deepEqual([...getPersona('access-admin').canonicalRoles], ['access-admin'])
  assert.ok(!getPersona('admin').canonicalRoles.includes('institution-admin'))
  assert.throws(() => definePersona({ id: 'bad-pilot', name: 'Test Person', given: 'Test', short: 'Test', label: 'Bad', pilotRoles: ['nope'] }), /pilot role "nope"/)
})
