import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { PERSONAS } from '@highered/demo-state/personas'

const here = new URL('.', import.meta.url).pathname
const sources = readdirSync(here).filter((file) => file.endsWith('.js') && !file.endsWith('.test.js'))

test('catalog sources read people from the persona seed, never write a seed name', () => {
  assert.ok(sources.includes('main.js'))
  for (const file of sources) {
    const text = readFileSync(join(here, file), 'utf8')
    for (const persona of PERSONAS) {
      assert.ok(!text.includes(persona.name), `${file} writes the seed name "${persona.name}" (${persona.id}); read it with getPersona('${persona.id}')`)
    }
  }
})

test('catalog demo students keep their ids and take names from the seed', () => {
  const main = readFileSync(join(here, 'main.js'), 'utf8')
  assert.match(main, /seedStudent\('student-full', 'priya-shah'/)
  assert.match(main, /seedStudent\('guest', 'jordan-kim'/)
})
