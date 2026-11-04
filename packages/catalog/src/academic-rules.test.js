import assert from 'node:assert/strict'
import test from 'node:test'
import { PITT_CATALOG } from '@highered/synthetic-data'
import { evaluatePrerequisites, prerequisiteExplorer, programLoadRule } from './academic-rules.js'

const course = PITT_CATALOG.courses.find((item) => PITT_CATALOG.prerequisiteOf(item.id))
const prerequisite = PITT_CATALOG.prerequisiteOf(course.id)

test('the prerequisite explorer shows the direct rule, its chain and courses it unlocks', () => {
  const result = prerequisiteExplorer(course.id)
  assert.equal(result.direct[0].id, prerequisite)
  assert.equal(result.source, 'derived-catalog-rule')
  assert.ok(Array.isArray(result.chain) && Array.isArray(result.unlocks))
  assert.equal(prerequisiteExplorer('not-a-course'), null)
})

test('completed, transfer-equivalent and approved waiver evidence satisfy a prerequisite', () => {
  assert.equal(evaluatePrerequisites(course.id).eligible, false)
  assert.equal(evaluatePrerequisites(course.id, { attempts: [{ courseId: prerequisite, status: 'completed' }] }).eligible, true)
  assert.equal(evaluatePrerequisites(course.id, { transferCredits: [{ equivalentCourseId: prerequisite, status: 'accepted' }] }).eligible, true)
  assert.equal(evaluatePrerequisites(course.id, { waivers: [{ courseId: prerequisite, status: 'approved' }] }).eligible, true)
})

test('program load rules differ by published program family', () => {
  const nursing = PITT_CATALOG.majors.find((major) => major.homeSubject === 'NUR')
  if (nursing) assert.equal(programLoadRule(nursing.name).creditsToGraduate, 128)
  assert.equal(programLoadRule('Unknown major').creditsToGraduate, 120)
})
