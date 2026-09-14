import test from 'node:test'
import assert from 'node:assert/strict'

import {
  calculateCatalogEducationCostEstimate,
  calculateCatalogCostEstimate,
  conditionMatches,
  formatMoney,
  validateCostRelation,
} from './costs.js'

const base = {
  effectiveFrom: '2026-01-01',
  status: 'published',
  currency: 'USD',
  target: { type: 'course', id: 'BIO-220' },
}

const relation = (overrides = {}) => ({
  ...base,
  id: 'tuition-bio-220',
  category: 'tuition',
  label: 'BIO-220 tuition',
  calculation: { kind: 'per_credit', amountMinor: 42000 },
  ...overrides,
})

test('calculates itemized per-credit tuition and section fees in minor units', () => {
  const estimate = calculateCatalogCostEstimate({
    course: { id: 'BIO-220', credits: 4 },
    section: { id: 'BIO-220-01', deliveryMode: 'in_person' },
    at: '2026-09-01',
    relations: [
      relation(),
      relation({
        id: 'lab',
        category: 'lab_fee',
        label: 'Physiology lab fee',
        target: { type: 'section', id: 'BIO-220-01' },
        calculation: { kind: 'flat', amountMinor: 12500 },
      }),
    ],
  })

  assert.equal(estimate.subtotalMinor, 180500)
  assert.equal(estimate.totalMinor, 180500)
  assert.deepEqual(estimate.lineItems.map((item) => item.amountMinor), [168000, 12500])
  assert.equal(formatMoney(estimate.totalMinor), '$1,805.00')
})

test('uses student and offering facts without storing the student in the relation', () => {
  const discount = relation({
    id: 'resident-discount',
    category: 'discount',
    label: 'In-state learner discount',
    calculation: { kind: 'flat', amountMinor: -15000 },
    conditions: [{ fact: 'student.residency', operator: 'equals', value: 'in_state' }],
  })
  const estimate = calculateCatalogCostEstimate({
    course: { id: 'BIO-220', credits: 3 },
    student: { residency: 'in_state' },
    at: '2026-09-01',
    relations: [relation(), discount],
  })

  assert.equal(estimate.totalMinor, 111000)
  assert.equal(estimate.evaluations[1].applied, true)
  assert.equal(conditionMatches({ fact: 'student.residency', operator: 'equals', value: 'out_of_state' }, { student: { residency: 'in_state' } }), false)
})

test('applies an academic-plan fee only to the selected major or minor', () => {
  const estimate = calculateCatalogCostEstimate({
    course: { id: 'BIO-220', credits: 3 },
    academicPlan: { id: 'BSN-2026', type: 'major' },
    at: '2026-09-01',
    relations: [relation({
      id: 'clinical-program-fee',
      category: 'clinical_fee',
      label: 'BSN clinical program fee',
      target: { type: 'academic_plan', id: 'BSN-2026' },
      calculation: { kind: 'flat', amountMinor: 25000 },
    })],
  })

  assert.equal(estimate.totalMinor, 25000)
  assert.equal(estimate.evaluations[0].applied, true)
})

test('keeps inactive relations visible in the explanation but out of the total', () => {
  const estimate = calculateCatalogCostEstimate({
    course: { id: 'BIO-220', credits: 3 },
    at: '2026-09-01',
    relations: [relation({ id: 'expired', effectiveTo: '2026-06-01' })],
  })

  assert.equal(estimate.totalMinor, 0)
  assert.deepEqual(estimate.evaluations, [{ relationId: 'expired', applied: false, reasons: ['outside effective date range'] }])
})

test('adds a percentage charge after direct relations and rejects invalid authoring data', () => {
  const estimate = calculateCatalogCostEstimate({
    course: { id: 'BIO-220', credits: 2 },
    at: '2026-09-01',
    relations: [
      relation(),
      relation({
        id: 'technology',
        category: 'technology_fee',
        label: 'Technology fee',
        calculation: { kind: 'percentage_of_subtotal', rateBasisPoints: 250 },
      }),
    ],
  })

  assert.equal(estimate.subtotalMinor, 84000)
  assert.equal(estimate.totalMinor, 86100)
  assert.deepEqual(
    validateCostRelation(relation({ calculation: { kind: 'flat', amountMinor: 12.5 } })),
    ['flat and per_credit calculations require integer amountMinor'],
  )
})

test('uses configured class metadata for per-credit, books, lab, and equipment costs in an education estimate', () => {
  const course = { id: 'BIO-220', credits: 4, metadata: { cost_per_credit: 10000, books_cost: 12000 } }
  const section = { id: 'BIO-220-04', metadata: { lab_fee: 5000, goggles_cost: 2500 } }
  const metadataRelation = (id, target, calculation) => ({ id, target, category: 'other', label: id, currency: 'USD', effectiveFrom: '2026-01-01', status: 'published', calculation })
  const relations = [
    metadataRelation('per-credit', { type: 'course', id: 'BIO-220' }, { kind: 'metadata_per_credit', fact: 'course.metadata.cost_per_credit' }),
    metadataRelation('books', { type: 'course', id: 'BIO-220' }, { kind: 'metadata_amount', fact: 'course.metadata.books_cost' }),
    metadataRelation('lab', { type: 'section', id: 'BIO-220-04' }, { kind: 'metadata_amount', fact: 'section.metadata.lab_fee' }),
    metadataRelation('goggles', { type: 'section', id: 'BIO-220-04' }, { kind: 'metadata_amount', fact: 'section.metadata.goggles_cost' }),
    metadataRelation('term-fee', { type: 'term', id: 'fall-2026' }, { kind: 'flat', amountMinor: 1000 }),
  ]
  const estimate = calculateCatalogEducationCostEstimate({ selections: [{ course, section }, { course: { id: 'ENG-101', credits: 3 }, section: { id: 'ENG-101-01' } }], relations, term: { id: 'fall-2026' }, at: '2026-09-01' })
  assert.deepEqual(estimate.errors, [])
  assert.equal(estimate.totalMinor, 60_500)
  assert.equal(estimate.lineItems.filter((item) => item.relationId === 'term-fee').length, 1)
})

test('pass/fail, certificate, and audit classes do not apply metadata per-credit charges', () => {
  const price = (pricingBasis) => calculateCatalogCostEstimate({
    course: { id: 'CBE-101', credits: 3, pricingBasis, metadata: { cost_per_credit: 10000, books_cost: 5000 } },
    relations: [
      { id: 'per-credit', target: { type: 'course', id: 'CBE-101' }, category: 'tuition', label: 'Per credit', currency: 'USD', effectiveFrom: '2026-01-01', status: 'published', calculation: { kind: 'metadata_per_credit', fact: 'course.metadata.cost_per_credit' } },
      { id: 'books', target: { type: 'course', id: 'CBE-101' }, category: 'materials_fee', label: 'Books', currency: 'USD', effectiveFrom: '2026-01-01', status: 'published', calculation: { kind: 'metadata_amount', fact: 'course.metadata.books_cost' } },
    ], at: '2026-09-01',
  })
  for (const pricingBasis of ['pass_fail', 'certificate', 'audit']) {
    const estimate = price(pricingBasis)
    assert.equal(estimate.totalMinor, 5000)
    assert.deepEqual(estimate.evaluations[0].reasons, ['course pricing basis does not use per-credit charges'])
  }
  assert.equal(price('credit_hour').totalMinor, 35000)
})
