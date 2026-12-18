#!/usr/bin/env node
// Step 7.11.1: checks docs/beta-core-manifest.json, the list of what comes into the beta repository.
//
// Every tracked path is core (comes over), alpha-only (stays in alpha) or removed (never published); the most specific entry wins.
// The check fails when a tracked file has no entry, an entry matches nothing, a package has no entry of its own, or a core file reaches an
// alpha-only or removed file (a relative import, an @highered import, or a declared dependency). It also reports every use of the word
// "pilot" in core files, grouped by what must change, because the beta has modules and not pilot modules.
//
//   node scripts/validate-beta-manifest.mjs [--pilot] [--json]
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const CLASSES = Object.freeze(['core', 'alpha-only', 'removed'])
const SOURCE = /\.(?:js|mjs|cjs|jsx|ts|tsx)$/
const TEXT = /\.(?:js|mjs|cjs|jsx|ts|tsx|json|md|html|css|yml|yaml|sh|toml)$/
const IMPORT = /(?:\bimport\s*(?:[\w*{}\s,]+\s*from\s*)?|\bexport\s*(?:[\w*{}\s,]+\s*)?from\s*|\bimport\s*\(\s*|\brequire\s*\(\s*)(['"])([^'"\n]+)\1/g

/** The entry that governs a path: the longest entry path that is the path itself or a folder above it. */
export const entryFor = (entries, file) => {
  let best = null
  for (const entry of entries) if ((file === entry.path || file.startsWith(`${entry.path}/`)) && (!best || entry.path.length > best.path.length)) best = entry
  return best
}

/** Specifiers a source file imports. A string inside a comment can match; that over-reports and never under-reports. */
export const importsOf = (text) => [...text.matchAll(IMPORT)].map((match) => match[2])

const resolveRelative = (from, specifier, has) => {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier))
  return [base, `${base}.js`, `${base}.mjs`, `${base}.json`, `${base}/index.js`].find((candidate) => has(candidate)) ?? null
}

/**
 * @param {{ manifest: object, files: string[], read: (file: string) => string, workspaces?: Map<string, string> }} input
 * @returns {{ problems: string[], violations: object[], pilot: object, counts: object }}
 */
export const checkManifest = ({ manifest, files, read }) => {
  const problems = []
  const entries = Array.isArray(manifest?.entries) ? manifest.entries : []
  const have = new Set(files)
  const seen = new Set()
  for (const entry of entries) {
    if (typeof entry.path !== 'string' || !entry.path || entry.path.startsWith('/') || entry.path.endsWith('/') || entry.path.includes('..')) { problems.push(`entry path is not a clean relative path: ${JSON.stringify(entry.path)}`); continue }
    if (seen.has(entry.path)) problems.push(`entry listed twice: ${entry.path}`)
    seen.add(entry.path)
    if (!CLASSES.includes(entry.class)) problems.push(`${entry.path}: class must be one of ${CLASSES.join(', ')}`)
    if (typeof entry.reason !== 'string' || entry.reason.trim().length < 8) problems.push(`${entry.path}: give a reason`)
    if (!files.some((file) => file === entry.path || file.startsWith(`${entry.path}/`))) problems.push(`${entry.path}: matches no tracked file`)
    for (const excluded of entry.exclude ?? []) {
      if (entry.class !== 'core') problems.push(`${entry.path}: only a core entry can exclude paths`)
      if (!(excluded === entry.path || excluded.startsWith(`${entry.path}/`))) problems.push(`${entry.path}: exclude ${excluded} is outside the entry`)
      else if (!files.some((file) => file === excluded || file.startsWith(`${excluded}/`))) problems.push(`${entry.path}: exclude ${excluded} matches no tracked file`)
    }
    for (const written of entry.generated ?? []) if (!(entry.exclude ?? []).includes(written)) problems.push(`${entry.path}: generated ${written} must also be listed in exclude`)
  }
  const packages = [...new Set(files.filter((file) => file.startsWith('packages/')).map((file) => file.split('/').slice(0, 2).join('/')))].filter((dir) => files.some((file) => file.startsWith(`${dir}/`)))
  for (const dir of packages) if (!seen.has(dir)) problems.push(`${dir}: every package needs an entry of its own`)
  const classOf = (file) => entryFor(entries, file)?.class ?? null
  const excluded = (file) => entries.some((entry) => (entry.exclude ?? []).some((item) => file === item || file.startsWith(`${item}/`)))
  const generated = (file) => entries.some((entry) => (entry.generated ?? []).some((item) => file === item || file.startsWith(`${item}/`)))
  const counts = { core: 0, 'alpha-only': 0, removed: 0, excludedFromCore: 0 }
  for (const file of files) {
    const cls = classOf(file)
    if (!cls) { problems.push(`${file}: no entry covers this file`); continue }
    if (cls === 'core' && excluded(file)) counts.excludedFromCore++
    else if (cls in counts) counts[cls]++
  }
  // A core file must not reach a file that stays in alpha or is never published.
  const violations = []
  const packageOf = (name) => `packages/${name}`
  const push = (from, to, kind, cls) => violations.push({ from, to, kind, class: cls })
  for (const file of files) {
    if (classOf(file) !== 'core' || excluded(file)) continue
    if (/(^|\/)package\.json$/.test(file) && file.startsWith('packages/')) {
      let json
      try { json = JSON.parse(read(file)) } catch { problems.push(`${file}: is not valid JSON`); continue }
      for (const name of Object.keys({ ...json.dependencies, ...json.devDependencies, ...json.peerDependencies })) {
        if (!name.startsWith('@highered/')) continue
        const cls = classOf(packageOf(name.slice('@highered/'.length)))
        if (cls && cls !== 'core') push(file, name, 'dependency', cls)
      }
      continue
    }
    if (!SOURCE.test(file)) continue
    let text
    try { text = read(file) } catch { continue }
    for (const specifier of importsOf(text)) {
      if (specifier.startsWith('@highered/')) {
        const cls = classOf(packageOf(specifier.slice('@highered/'.length).split('/')[0]))
        if (cls && cls !== 'core') push(file, specifier, 'import', cls)
      } else if (specifier.startsWith('.')) {
        const target = resolveRelative(file, specifier, (candidate) => have.has(candidate))
        const cls = target ? classOf(target) : null
        if (target && cls && cls !== 'core') push(file, target, 'relative import', cls)
        else if (target && excluded(target) && !generated(target)) push(file, target, 'relative import of an excluded path', 'excluded')
      }
    }
  }
  // A file named under "rewrites" is acknowledged: it reaches an alpha-only path today and the extractor (or a later step) must change it.
  const rewriteList = Array.isArray(manifest?.rewrites) ? manifest.rewrites : []
  const rewritePaths = new Set(rewriteList.map((item) => item.path))
  for (const item of rewriteList) {
    if (typeof item.reason !== 'string' || item.reason.trim().length < 8) problems.push(`rewrite ${item.path}: give a reason`)
    if (!have.has(item.path)) problems.push(`rewrite ${item.path}: matches no tracked file`)
    else if (classOf(item.path) !== 'core') problems.push(`rewrite ${item.path}: only a core file needs a rewrite`)
    else if (!violations.some((violation) => violation.from === item.path)) problems.push(`rewrite ${item.path}: reaches nothing alpha-only any more; remove the entry`)
  }
  const rewrites = violations.filter((violation) => rewritePaths.has(violation.from))
  const open = violations.filter((violation) => !rewritePaths.has(violation.from))
  const pilot = pilotReport({ files, classOf, excluded, read })
  return { problems, violations: open, rewrites, pilot, counts }
}

/** Every use of the word pilot in a core file, grouped by what has to change when it becomes a module. */
export const pilotReport = ({ files, classOf, excluded, read }) => {
  const word = /pilot/i
  const groups = { 'file or folder names': [], 'package descriptions and ids': [], 'source code and ids': [], 'tests': [], 'copy and dictionary text': [], 'docs and config': [] }
  const bump = (group, file, count) => groups[group].push({ file, count })
  for (const file of files) {
    if (classOf(file) !== 'core' || excluded(file)) continue
    if (word.test(file)) bump('file or folder names', file, 1)
    if (!TEXT.test(file)) continue
    let text
    try { text = read(file) } catch { continue }
    const count = (text.match(/pilot/gi) ?? []).length
    if (!count) continue
    const group = /(^|\/)package\.json$/.test(file) ? 'package descriptions and ids'
      : /\.test\.(?:js|mjs)$/.test(file) || file.startsWith('test/') ? 'tests'
      : /(^|\/)[\w-]*(?:copy|messages|dictionary)[\w-]*\.js$/.test(file) ? 'copy and dictionary text'
      : SOURCE.test(file) ? 'source code and ids'
      : 'docs and config'
    bump(group, file, count)
  }
  const total = Object.values(groups).flat().reduce((sum, item) => sum + item.count, 0)
  return { total, files: new Set(Object.values(groups).flat().map((item) => item.file)).size, groups }
}

const repoFiles = (root) => execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter((file) => file && fs.existsSync(path.join(root, file)))

const main = () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'beta-core-manifest.json'), 'utf8'))
  const files = repoFiles(root)
  const result = checkManifest({ manifest, files, read: (file) => fs.readFileSync(path.join(root, file), 'utf8') })
  const flags = new Set(process.argv.slice(2))
  if (flags.has('--json')) console.log(JSON.stringify(result, null, 2))
  else {
    console.log(`files: ${result.counts.core} core, ${result.counts['alpha-only']} alpha-only, ${result.counts.removed} removed, ${result.counts.excludedFromCore} core files left out by an exclude`)
    for (const problem of result.problems) console.log(`problem: ${problem}`)
    const byFile = new Map()
    for (const item of result.violations) byFile.set(item.from, [...(byFile.get(item.from) ?? []), item])
    for (const [from, items] of byFile) for (const item of items) console.log(`core reaches ${item.class}: ${from} -> ${item.to} (${item.kind})`)
    for (const item of result.rewrites) console.log(`to rewrite: ${item.from} -> ${item.to} (${item.kind})`)
    console.log(`pilot: ${result.pilot.total} uses in ${result.pilot.files} core files`)
    for (const [group, items] of Object.entries(result.pilot.groups)) {
      if (!items.length) continue
      console.log(`  ${group}: ${items.length} files, ${items.reduce((sum, item) => sum + item.count, 0)} uses`)
      if (flags.has('--pilot')) for (const item of items) console.log(`    ${item.file} (${item.count})`)
    }
  }
  process.exitCode = result.problems.length || result.violations.length ? 1 : 0
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
