import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { PERSONAS, getPersona } from '@highered/demo-state/personas'
import { ROLE_DIRECTORY } from './roles.js'

const PACKAGES = fileURLToPath(new URL('../..', import.meta.url))
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const sourcesOf = (pkg) => readdirSync(join(PACKAGES, pkg, 'src'))
  .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))
  .map((f) => [`${pkg}/src/${f}`, stripComments(readFileSync(join(PACKAGES, pkg, 'src', f), 'utf8'))])

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

test('the people ui-kernel shows for a seed persona are the seed\'s', () => {
  assert.equal(ROLE_DIRECTORY.student.person, getPersona('student-full').name)
  assert.equal(ROLE_DIRECTORY.applicant.person, getPersona('enrollee').name)
  assert.equal(ROLE_DIRECTORY.executive.person, getPersona('provost').name)
  assert.equal(ROLE_DIRECTORY.executive.title, getPersona('provost').title)
  // the suite's names are the seed's: nothing the suite already showed has changed
  assert.deepEqual([ROLE_DIRECTORY.student.person, ROLE_DIRECTORY.applicant.person, ROLE_DIRECTORY.executive.person], ['Alex Rivera', 'Jamie Okoye', 'Elena Brooks'])
})

test('no seed persona name is written in ui-kernel or ui-lifecycle outside the seed', () => {
  // Full names anywhere; a bare short name only when it is not part of another person's name (Marcus Oyelaran, Casey Morgan).
  const fullNames = PERSONAS.map((p) => p.name)
  const shortNames = PERSONAS.map((p) => p.short).filter((short) => /^[A-Z]/.test(short))
  const offenders = []
  for (const [file, src] of [...sourcesOf('ui-kernel'), ...sourcesOf('ui-lifecycle')]) {
    for (const name of fullNames) {
      if (new RegExp(`(?<![A-Za-z])${escape(name)}(?![A-Za-z])`).test(src)) offenders.push(`${file}: "${name}"`)
    }
    for (const short of shortNames) {
      const bare = new RegExp(`(?<![A-Za-z])(?<![A-Z][a-z]+ )${escape(short)}(?![A-Za-z])(?! [A-Z][a-z])`)
      if (bare.test(src)) offenders.push(`${file}: bare "${short}"`)
    }
  }
  assert.deepEqual(offenders, [], `read the person from @highered/demo-state/personas:\n${offenders.join('\n')}`)
})
