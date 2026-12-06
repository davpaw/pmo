// Fails when a *.test.js / *.test.mjs file is not run by any test script.
// A file counts as covered when a `node --test` command in a package.json
// script (resolved against that package) or a workflow step names or globs it,
// or when a workflow runs the test group (scripts/test-groups.mjs) the file belongs to.
// Run: node scripts/check-test-coverage.mjs   (npm run check:test-coverage)
import { execFileSync } from 'node:child_process'
import { existsSync, globSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assignGroups, groupsRunByWorkflows } from './test-groups.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TEST_FILE = /\.test\.m?js$/

function listTestFiles(root) {
  let files
  try {
    files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n')
  } catch {
    files = readdirSync(root, { recursive: true }).map(String)
  }
  return files.filter((f) => f && TEST_FILE.test(f) && !f.split('/').includes('node_modules') && existsSync(join(root, f)))
}

// Every `node --test <args>` command in a shell string, as argument lists.
export function nodeTestArguments(command) {
  const out = []
  for (const segment of command.split(/&&|\|\||;|\n/)) {
    const match = segment.match(/node\s+(?:--[\w=-]+\s+)*--test\b(.*)$/)
    if (!match) continue
    const args = match[1].match(/"[^"]*"|'[^']*'|\S+/g) || []
    out.push(args.map((a) => a.replace(/^["']|["']$/g, '')).filter((a) => !a.startsWith('-')))
  }
  return out
}

export function coveredFiles(root, testFiles) {
  const covered = new Set()
  const cover = (baseDir, args) => {
    for (const arg of args) {
      for (const hit of globSync(arg, { cwd: baseDir })) {
        const rel = relative(root, resolve(baseDir, hit))
        if (testFiles.includes(rel)) covered.add(rel)
      }
    }
  }
  const packageFiles = ['package.json', ...globSync('packages/*/package.json', { cwd: root })]
  for (const file of packageFiles) {
    const manifest = JSON.parse(readFileSync(join(root, file), 'utf8'))
    for (const command of Object.values(manifest.scripts || {})) {
      for (const args of nodeTestArguments(command)) cover(join(root, dirname(file)), args)
    }
  }
  for (const file of globSync('.github/workflows/*.{yml,yaml}', { cwd: root })) {
    for (const args of nodeTestArguments(readFileSync(join(root, file), 'utf8'))) cover(root, args)
  }
  // The group runner (scripts/test-groups.mjs) runs a file when a workflow runs the group the file belongs to.
  const groups = assignGroups(testFiles, (f) => readFileSync(join(root, f), 'utf8'))
  for (const name of groupsRunByWorkflows(root)) for (const file of groups[name] || []) covered.add(file)
  return covered
}

export function uncoveredTests(root = ROOT) {
  const testFiles = listTestFiles(root)
  const covered = coveredFiles(root, testFiles)
  return { total: testFiles.length, missing: testFiles.filter((f) => !covered.has(f)).sort() }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { total, missing } = uncoveredTests()
  if (missing.length) {
    console.error(`${missing.length} of ${total} test files are not run by any test script:`)
    for (const f of missing) console.error(`  ${f}`)
    process.exit(1)
  }
  console.log(`All ${total} test files are covered by a test script.`)
}
