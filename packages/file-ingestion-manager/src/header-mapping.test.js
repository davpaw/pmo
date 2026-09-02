import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveHeaders, describeResolution, normalizeHeader } from './header-mapping.js'

const TEMPLATE = ['student_id', 'term_code', 'program_code', 'status']

test('normalizeHeader collapses case and separators', () => {
  for (const variant of ['student_id', 'Student ID', 'StudentId', 'student-id', ' STUDENT_ID ']) {
    assert.equal(normalizeHeader(variant), 'studentid', variant)
  }
})

test('an exact match is reported as exact and needs no rewriting', () => {
  const r = resolveHeaders(TEMPLATE, TEMPLATE)
  assert.deepEqual(r.exact, TEMPLATE)
  assert.deepEqual(r.missing, [])
  assert.deepEqual(r.normalized, [])
  assert.deepEqual(r.aliased, [])
})

test('separator and case variants resolve without operator intervention', () => {
  const r = resolveHeaders(TEMPLATE, ['Student ID', 'Term-Code', 'programCode', 'STATUS'])
  assert.deepEqual(r.missing, [])
  assert.equal(r.resolved.student_id, 'Student ID')
  assert.equal(r.resolved.term_code, 'Term-Code')
  assert.equal(r.resolved.program_code, 'programCode')
  assert.equal(r.resolved.status, 'STATUS')
  assert.equal(r.normalized.length, 4)
})

test('known provider aliases resolve', () => {
  const r = resolveHeaders(['student_id', 'term_code'], ['Student Number', 'Academic Term'])
  assert.deepEqual(r.missing, [])
  assert.equal(r.resolved.student_id, 'Student Number')
  assert.equal(r.resolved.term_code, 'Academic Term')
  assert.equal(r.aliased.length, 2)
})

test('a genuinely absent column is still reported missing', () => {
  const r = resolveHeaders(TEMPLATE, ['Student ID', 'Term Code'])
  assert.deepEqual(r.missing, ['program_code', 'status'])
  assert.equal(r.resolved.student_id, 'Student ID')
})

test('a duplicate column cannot shadow the first occurrence', () => {
  const r = resolveHeaders(['status'], ['status', 'Status'])
  assert.equal(r.resolved.status, 'status')
  assert.deepEqual(r.unused, ['Status'])
})

test('columns the template does not use are reported, not silently dropped', () => {
  const r = resolveHeaders(['status'], ['status', 'notes', 'internal_flag'])
  assert.deepEqual(r.unused, ['notes', 'internal_flag'])
})

test('resolution is order-independent', () => {
  const a = resolveHeaders(TEMPLATE, ['STATUS', 'programCode', 'Term-Code', 'Student ID'])
  assert.deepEqual(a.missing, [])
  assert.equal(a.resolved.student_id, 'Student ID')
})

test('describeResolution says what it did and what it could not do', () => {
  const r = resolveHeaders(TEMPLATE, ['Student ID', 'Term Code'])
  const text = describeResolution(r)
  assert.match(text, /Auto-matched 2 headers/)
  assert.match(text, /Student ID → student_id/)
  assert.match(text, /Not present in the file: program_code, status/)
})

test('describeResolution is silent when everything matched exactly', () => {
  assert.equal(describeResolution(resolveHeaders(TEMPLATE, TEMPLATE)), '')
})

test('empty and malformed headers do not resolve to each other', () => {
  const r = resolveHeaders(['student_id'], ['', '   ', '---'])
  assert.deepEqual(r.missing, ['student_id'])
})
