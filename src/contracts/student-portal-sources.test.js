import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as sources from './student-portal-sources.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const portal = join(root, 'packages', 'student-portal')
const contracts = join(root, 'src', 'contracts') + sep
const filesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  if (['node_modules', 'dist'].includes(entry.name)) return []
  const path = join(dir, entry.name)
  return entry.isDirectory() ? filesUnder(path) : /\.(?:js|mjs)$/.test(entry.name) ? [path] : []
})
const IMPORT = /(?:import|export)\s*(?:\{([^}]*)\}|[^'"]*?)\s*from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g
const importsOf = (file) => [...readFileSync(file, 'utf8').matchAll(IMPORT)].map((match) => ({ names: match[1], spec: match[2] || match[3] || match[4] }))
const barrel = join(contracts, 'student-portal-sources.js')

test('the student portal barrel exposes every name the portal imports', () => {
  for (const name of [
    'financeModel', 'recordsWorkspaceModel', 'roleProfiles', 'sampleUsers',
    'schedulingModel', 'studentDomainModel', 'supportWorkspaceModel',
    'buildLogMapChannelsViewModel', 'buildMockStudentScheduleOptions',
    'buildSampleStudentAIRouterPayload', 'deriveAIRouterTaskForStudent',
    'buildJiraIssuePayload', 'getJiraRuntimeConfig',
  ]) {
    assert.notEqual(sources[name], undefined, `${name} is exported`)
  }
})

test('nothing in the student portal imports a root src path except through src/contracts', () => {
  const files = filesUnder(portal)
  assert.ok(files.length > 10, 'the scan found the portal files')
  const bad = []
  for (const file of files) {
    for (const { spec } of importsOf(file)) {
      if (!spec.startsWith('.')) continue
      const target = resolve(dirname(file), spec)
      const inRoot = target.startsWith(join(root, 'src') + sep)
      if (inRoot && !target.startsWith(contracts)) bad.push(`${relative(root, file)} -> ${spec}`)
      if (!inRoot && !target.startsWith(portal + sep)) bad.push(`${relative(root, file)} -> ${spec} (outside the package)`)
    }
  }
  assert.deepEqual(bad, [])
})

test('the doorway exports exactly the names the portal imports from it', () => {
  const wanted = new Set()
  for (const file of filesUnder(portal)) {
    for (const { names, spec } of importsOf(file)) {
      if (names && resolve(dirname(file), spec) === barrel) names.split(',').map((name) => name.trim().split(/\s+as\s+/)[0]).filter(Boolean).forEach((name) => wanted.add(name))
    }
  }
  assert.deepEqual(Object.keys(sources).sort(), [...wanted].sort())
})
