import test from 'node:test'
import assert from 'node:assert/strict'
import { CCAC_CATALOG_FACTS, generateContinuingEducationScenario } from './continuing-education.js'
import { createPopulationManifest, DEFAULT_POPULATION_TARGETS } from './population.js'
import { PITT_CATALOG } from './catalog.js'

test('CCAC facts are bound to acquisition evidence and do not import real faculty into the synthetic fixture', () => {
  assert.equal(CCAC_CATALOG_FACTS.version, 1)
  assert.ok(CCAC_CATALOG_FACTS.courses.length > 0)
  assert.ok(CCAC_CATALOG_FACTS.offerings.length > 0)
  assert.match(CCAC_CATALOG_FACTS.source.factsSha256, /^[a-f0-9]{64}$/)
  for (const course of CCAC_CATALOG_FACTS.courses) {
    assert.match(course.provenance.sha256, /^[a-f0-9]{64}$/)
    assert.match(course.provenance.url, /^https:\/\/shopcommunityed.ccac.edu\//)
    assert.equal(course.provenance.creditKind, 'derived_profile_assumption')
  }
  assert.equal(JSON.stringify(CCAC_CATALOG_FACTS).includes('faculty'), false)
  assert.ok(PITT_CATALOG.courses.length > 0)
})

test('continuing-education scenario preserves the 500-person cohort and generates deterministic, linked records', () => {
  const population = createPopulationManifest()
  const before = structuredClone(population)
  const scenario = generateContinuingEducationScenario({ seed: 77, population })
  assert.deepEqual(scenario, generateContinuingEducationScenario({ seed: 77, population }))
  assert.deepEqual(scenario.cohortTargets, DEFAULT_POPULATION_TARGETS)
  assert.deepEqual(population, before)
  const { courses, learners, instructors, sections, enrollments, charges } = scenario.tables
  assert.equal(learners.length, 500)
  assert.equal(enrollments.length, 500)
  assert.equal(charges.length, 500)
  const courseIds = new Set(courses.map((item) => item.id))
  const learnerIds = new Set(learners.map((item) => item.id))
  const instructorIds = new Set(instructors.map((item) => item.id))
  const sectionIds = new Set(sections.map((item) => item.id))
  for (const section of sections) {
    assert.ok(courseIds.has(section.courseId))
    assert.ok(instructorIds.has(section.instructorId))
    assert.ok(section.enrolled <= section.capacity)
    assert.equal(section.provenance.capacity, 'generated')
    assert.equal(section.purchasable, false)
    assert.equal(section.provenance.price, 'source_fact')
  }
  for (const enrollment of enrollments) {
    assert.ok(learnerIds.has(enrollment.studentId))
    assert.ok(sectionIds.has(enrollment.sectionId))
    assert.ok(courseIds.has(enrollment.courseId))
    assert.equal(enrollment.synthetic, true)
  }
  assert.equal(sections.reduce((count, section) => count + section.enrolled, 0), 500)
  for (const charge of charges) assert.equal(charge.status, 'synthetic_planning_estimate')
  assert.notDeepEqual(scenario.tables.sections, generateContinuingEducationScenario({ seed: 78, population }).tables.sections)
})

test('missing prices and unresolved schedules become visibly generated assumptions; invalid foreign keys fail', () => {
  const catalog = structuredClone(CCAC_CATALOG_FACTS)
  catalog.offerings = [{ ...catalog.offerings[0], price: { currency: 'USD', amountMinor: null }, errors: ['ambiguous time'] }]
  const result = generateContinuingEducationScenario({ catalog })
  const section = result.tables.sections[0]
  assert.equal(section.provenance.price, 'generated')
  assert.equal(section.provenance.schedule, 'generated')
  assert.equal(section.scheduleType, 'arranged')
  assert.deepEqual(section.occurrences, [])
  assert.ok(section.capacity >= 500)
  catalog.offerings[0].courseId = 'missing'
  assert.throws(() => generateContinuingEducationScenario({ catalog }), /foreign key/)
})
