#!/usr/bin/env node
// Step 7.11.2: builds the beta repository from this one (alpha), using docs/beta-core-manifest.json.
//
//   node scripts/extract-beta.mjs <empty-output-dir> [--install] [--test] [--keep-on-failure]
//
// It copies only core files, leaves out what the manifest excludes, renames pilot to module in paths and text, rewrites the few files
// that must change, writes a trimmed PMO plan, refuses a tree that still says pilot, holds an alpha-only import or looks like it contains a
// secret, and makes one commit with fixed author and dates so the same alpha commit gives the same tree. With --install it runs npm install
// in the output, and with --test it runs the beta test groups there, so a broken extraction is caught before anything is published.
// The output must be outside this repository and empty or absent. Nothing is pushed.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkManifest } from './validate-beta-manifest.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const ROOT = path.resolve(HERE, '..')
const TEXT = /\.(?:js|mjs|cjs|jsx|ts|tsx|json|md|html|css|yml|yaml|sh|toml|txt|svg|env|example|gitignore|gitleaksignore|rules|nvmrc|dockerignore)$|(?:^|\/)(?:Dockerfile|CODEOWNERS|commit-msg|pre-commit|\.rules|\.nvmrc|\.gitignore|\.dockerignore|\.gitleaksignore)$/
const MAX_TEXT_BYTES = 8 * 1024 * 1024

// ---- pilot becomes module ------------------------------------------------------------------------------------------------------
// Specific names first (their plain replacement would collide with an existing name or lose meaning), then the general rule:
// "Pilot" or "PILOT" anywhere, and lower-case "pilot" at the start of a word ("copilots" is left alone).
export const RENAMES = Object.freeze([
  ['pilot-grade', 'beta-grade'], ['Pilot-grade', 'Beta-grade'],
  ['pilotPackageInSuite', 'uiPackageInSuite'], ['pilotPackage', 'uiPackage'], ['pilotPages', 'uiPages'],
  ['Pilot module: ', 'Module: '], ['Pilot domain: ', 'Domain: '], ['Pilot kernel: ', 'Kernel: '], ['Pilot UI: ', 'UI: '],
  ['pilot module', 'module'], ['pilot shell', 'shell'], ['pilot modules', 'modules'],
])
const GENERAL = [[/Pilot/g, 'Module'], [/PILOT/g, 'MODULE'], [/(?<![A-Za-z])pilot/g, 'module']]

export const renameText = (text) => {
  let out = text
  for (const [from, to] of RENAMES) out = out.split(from).join(to)
  for (const [pattern, to] of GENERAL) out = out.replace(pattern, to)
  return out
}
export const renamePath = (file) => file.split('/').map((segment) => renameText(segment)).join('/')
/** What is left of the word after the rename, as the same rule sees it. */
export const leftoverPilot = (text) => (text.match(/Pilot|PILOT|(?<![A-Za-z])pilot/g) ?? []).length

// ---- files that must change beyond the rename ------------------------------------------------------------------------------------
const dropAlphaDeps = (json, keep) => {
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    if (!json[field]) continue
    for (const name of Object.keys(json[field])) if (name.startsWith('@highered/') && !keep.has(name)) delete json[field][name]
    if (!Object.keys(json[field]).length) delete json[field]
  }
}

/** A root script is kept only when everything it runs is in the output. */
export const keepScript = (command, { has, workspaces }) => {
  for (const match of command.matchAll(/(?:^|[\s=])((?:\.\/)?(?:scripts|packages|deploy|test|src)\/[\w./-]+)/g)) {
    const target = match[1].replace(/^\.\//, '')
    if (!has(target)) return false
  }
  for (const match of command.matchAll(/--workspace\s+(@highered\/[\w-]+)/g)) if (!workspaces.has(match[1])) return false
  if (/(^|\s)vite(\s|$)/.test(command) && !has('vite.config.js')) return false
  return true
}

/** Removes a top-level test( 'title…' ) block, from its line to the line before the next top-level test or the end of the file. */
export const dropTest = (text, titleStart) => {
  const at = text.search(new RegExp(`^test\\((['"\`])${titleStart.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm'))
  if (at === -1) throw new Error(`test not found: ${titleStart}`)
  const rest = text.slice(at + 1)
  const next = rest.search(/\n(?:test|describe)\(/)
  return text.slice(0, at) + (next === -1 ? '' : rest.slice(next + 1))
}
/** Removes one object from the module registry array in the root data files. */
const dropRegistryEntry = (text, packageName) => {
  const marker = `  {\n    packageName: '${packageName}',\n`
  const at = text.indexOf(marker)
  const end = at === -1 ? -1 : text.indexOf('\n  },\n', at)
  if (end === -1) throw new Error(`registry entry not found: ${packageName}`)
  return text.slice(0, at) + text.slice(end + '\n  },\n'.length)
}
const replaceOnce = (text, find, to) => {
  if (!text.includes(find)) throw new Error(`patch no longer applies: ${String(find).slice(0, 60)}`)
  return text.replace(find, to)
}
/** Tests that guard against the word pilot keep their guard: the word in their patterns is written so the tree itself stays clean. */
const keepGuard = (text) => text.replace(/\/([^/\n]*?)pilot([^/\n]*?)\/([a-z]*)/gi, (_all, a, b, f) => `/${a}p[i]lot${b}/${f}`)

/** Beta versions of a few tests that read alpha-only files. Each patch must apply, so a change in alpha is noticed. Applied before the rename. */
const PATCHES = {
  'packages/shared-ui/src/render-safety.test.js': (t) => ['the root app assigns innerHTML', 'student-portal escapes every user-writable field', 'student-portal innerHTML sinks', 'the student-portal header module', 'student-portal escapes the AI answer sinks', 'the brand editor validates a stored font', 'the opening portal escapes every untrusted field'].reduce(dropTest, t.replace(/'student-portal', 'ui-prototype',\s*/, '').replace(/new Set\(\['student-portal'\]\)/, 'new Set([])')),
  'src/portal-data-platform.js': (t) => dropRegistryEntry(dropRegistryEntry(t, '@highered/student-portal'), '@highered/student-shell'),
  'packages/shared-ui/src/escape-guard.test.js': (t) => replaceOnce(replaceOnce(t, /^  '(?:packages\/student-portal\/|src\/)[^\n]*\n/gm.test(t) ? t.match(/^  '(?:packages\/student-portal\/|src\/)[^\n]*\n/m)[0] : '@@none@@', '').replace(/^  '(?:packages\/student-portal\/|src\/)[^\n]*\n/gm, ''), "'packages/suite-showcase/src/main.js', 'packages/suite-showcase/src/auto-demo.js', ", ''),
  'packages/demo-state/src/storage-registry.test.js': (t) => dropTest(t, 'a root source file that names a registered key'),
  'packages/demo-state/src/personas.test.js': (t) => replaceOnce(replaceOnce(t, ", ...sourcesOf('suite-showcase')", ''), "'label', 'name', 'pilotRoles', 'platformRoles'", "'label', 'moduleRoles', 'name', 'platformRoles'"),
  'packages/shared-personalization/src/contract.test.js': (t) => dropTest(t.split("['student-portal', 'style.css'], ['student-portal', 'responsive.css'],").join(''), 'the opening portal stylesheet'),
  'packages/customer-onboarding/src/onboarding-drift.test.js': (t) => replaceOnce(t, /\n  assert\.equal\(createHash\('sha256'\)\.update\(JSON\.stringify\(existing\)\)\.digest\('hex'\), '[0-9a-f]{64}'\)/.exec(t)?.[0] ?? '@@none@@', ''),
  'packages/ui-kernel/src/state-label.test.js': keepGuard,
  'packages/ui-suite/src/state-labels.test.js': keepGuard,
}

const TRANSFORMS = {
  ...PATCHES,
  // The beta's first commit holds everything, so the secret scan reads files that alpha's per-pull-request scan never re-reads. These are
  // a storage-key name and obviously fake test values (each named exactly), not credentials; alpha's commit-bound ignore lines cannot match here.
  '.gitleaks.toml': (text, { has }) => {
    const allow = (description, file, regex) => (has(file) ? `\n[[rules.allowlists]]\ndescription = "${description}"\ncondition = "AND"\npaths = ['''^${file.replace(/\./g, '\\.')}$''']\nregexTarget = "secret"\nregexes = ['''${regex}''']\n` : '')
    return `${text.replace(/\n*$/, '\n')}${[
      allow('Browser storage key name for compliance records, not a credential', 'packages/compliance/src/records.js', '^compliance-records-v1$'),
      allow('Obviously fake key in a redaction test', 'packages/setup-orchestrator/src/model-agreements-adapter.test.js', '^sk-live-ABCDEFGH12345678$'),
      allow('Obviously fake credentials in a rejection test', 'packages/setup-orchestrator/src/integration-adapters.test.js', '^(ATATT3xFfGF0abcdefghijklmnop1234567890|sk-proj-abcdefghijklmnopqrstuvwxyz123456|label=0123456789abcdef0123456789abcdef)$'),
    ].join('')}`
  },
  '.gitleaksignore': (text, { has }) => {
    const out = []
    let pending = []
    for (const line of text.split('\n')) {
      if (line.startsWith('#') || line === '') { pending.push(line); continue }
      const target = line.split(':')[1]
      if (target && has(target)) out.push(...pending, line)
      pending = []
    }
    return `${out.join('\n')}\n`
  },
}

/** The PMO's own data, cut to the beta packages. The plan starts empty: alpha keeps its history. */
export const trimPmoProject = (text, { hasPackage, hasScript }) => {
  const json = JSON.parse(text)
  json.moduleRenames = (json.moduleRenames ?? []).filter((item) => hasPackage(item.to))
  json.frozenPaths = (json.frozenPaths ?? []).filter((item) => !/^packages\/([^/*]+)/.test(item.glob) || hasPackage(/^packages\/([^/*]+)/.exec(item.glob)[1]))
  json.validators = (json.validators ?? []).filter((item) => !/^npm run ([\w:-]+)/.test(item.run) || hasScript(/^npm run ([\w:-]+)/.exec(item.run)[1]))
  for (const [name, service] of Object.entries(json.services ?? {})) if (/^npm run ([\w:-]+)/.test(service.command ?? '') && !hasScript(/^npm run ([\w:-]+)/.exec(service.command)[1])) delete json.services[name]
  for (const name of Object.keys(json.ports ?? {})) if (/launcher|demo/.test(name)) delete json.ports[name]
  if (json.completion?.legacyUndatedSteps) json.completion.legacyUndatedSteps = []
  return `${JSON.stringify(json, null, 2)}\n`
}
export const trimPmoModules = (text, { hasPackage }) => {
  const json = JSON.parse(text)
  const keep = (name) => hasPackage(name)
  for (const name of Object.keys(json.modules ?? {})) if (!keep(name)) delete json.modules[name]
  for (const entry of Object.values(json.modules ?? {})) for (const field of ['dependsOn', 'usedBy']) if (Array.isArray(entry[field])) entry[field] = entry[field].filter(keep)
  json.virtualModules = {}
  return `${JSON.stringify(json, null, 2)}\n`
}

/** Guardrails stay; one whose test or validator is not in the beta becomes a manual rule, and its module targets are cut to the beta packages. */
export const trimGuardrails = (text, { hasPath, hasPackage }) => {
  const json = JSON.parse(text)
  for (const rule of json.rules ?? []) {
    if (rule.enforcement?.ref && !hasPath(rule.enforcement.ref)) rule.enforcement = { kind: 'manual' }
    if (Array.isArray(rule.appliesTo)) rule.appliesTo = rule.appliesTo.filter((target) => !target.startsWith('module:') || hasPackage(target.slice('module:'.length)))
  }
  return `${JSON.stringify(json, null, 2)}\n`
}

const betaStep = (id, title, summary, acceptance, extra = []) => ({
  id, title, summary, status: 'roadmap', kind: 'build', modules: ['platform-server'],
  scope: { extra, onboardingReason: 'No new configuration: this carries the existing setup unchanged.' },
  effort: { size: 'M' }, risk: { level: 'low', notes: 'Scripts and docs only; nothing here changes the platform behaviour.' },
  value: { score: 4, why: 'Lets anyone who clones the beta run it and see the login page.' },
  tags: ['beta'], questions: [], onboarding: 'none', acceptance,
})
/** The beta's own plan: only beta steps. Alpha keeps its history. */
const minimalPlan = (sourceCommit) => ({
  note: `Beta plan: holds only beta steps. Extracted from alpha ${sourceCommit.slice(0, 12)}; alpha keeps the history.`,
  workstreams: [{
    id: '1', title: 'Beta', summary: 'Get the beta running for the first person who clones it.',
    epics: [{
      id: '1.1', title: 'Run the beta', summary: 'One start script, one stop script and one front door.',
      steps: [
        betaStep('1.1.1', 'One start script and one stop script', 'A single start script starts the platform and the web app, waits until they answer and prints the address of the login page. A stop script ends only the processes the start script recorded.', ['./start.sh starts everything and prints one URL that serves the login page.', './stop.sh ends only the recorded processes, reports each, and leaves the ports free.'], ['start.sh', 'stop.sh']),
        betaStep('1.1.2', 'Open-source files and CI', 'README, LICENSE, CONTRIBUTING, SECURITY and a CI workflow that runs the beta tests.', ['The README quick start, followed on a clean clone, ends at the login page.', 'CI runs the beta test groups.'], ['README.md', 'LICENSE', 'CONTRIBUTING.md', 'SECURITY.md', '.github/workflows/ci.yml']),
      ],
    }],
  }],
})

// ---- scans ---------------------------------------------------------------------------------------------------------------------
const SECRET_PATTERNS = [
  // A header alone is a rejection fixture in a test; a key has a body.
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----\s*[A-Za-z0-9+/=]{64,}/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/],
  ['API key', /\bsk-[A-Za-z0-9]{32,}\b/],
]
/** A pattern scan of text files, for use when Gitleaks is not installed. Reports names and paths, never the value. */
export const scanForSecrets = (files, read) => {
  const found = []
  for (const file of files) {
    if (!TEXT.test(file)) continue
    let text
    try { text = read(file) } catch { continue }
    for (const [name, pattern] of SECRET_PATTERNS) if (pattern.test(text)) found.push({ file, name })
  }
  return found
}

// ---- the extraction ------------------------------------------------------------------------------------------------------------
const git = (cwd, args, env = {}) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 256 * 1024 * 1024 }).trim()
const isInside = (child, parent) => { const rel = path.relative(parent, child); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)) }

/** Alpha tooling that reads the manifest: the manifest is alpha-only, so these stay behind with it. */
export const ALPHA_TOOLING = Object.freeze(['scripts/extract-beta.mjs', 'scripts/extract-beta.test.js', 'scripts/validate-beta-manifest.mjs', 'scripts/validate-beta-manifest.test.js'])

/** Files that belong to the beta only: installed at the root of the output, not copied as scripts/beta-template. */
export const BETA_TEMPLATE = 'scripts/beta-template'
export const BETA_ROOT_FILES = Object.freeze(['start.sh', 'stop.sh'])
/** Every file the beta writes itself: output path -> template in scripts/beta-template. They replace any alpha file at that path. */
export const BETA_FILES = Object.freeze({
  'start.sh': 'start.sh', 'stop.sh': 'stop.sh', 'README.md': 'README.md', LICENSE: 'LICENSE', NOTICE: 'NOTICE', 'CONTRIBUTING.md': 'CONTRIBUTING.md',
  'SECURITY.md': 'SECURITY.md', 'AGENTS.md': 'AGENTS.md', 'docs/ARCHITECTURE.md': 'ARCHITECTURE.md', '.github/workflows/ci.yml': 'ci.yml',
})
/** Alpha files the beta does not keep: the alpha review rules, the upstream receipts and the alpha release flow. */
export const BETA_DROPPED = Object.freeze(['.github/CODEOWNERS', '.github/workflows/pmo-guard.yml', '.github/workflows/pmo-upstream.yml', '.github/workflows/release.yml'])

/** Which files come over: core, not excluded, not alpha tooling. */
export const planFiles = ({ manifest, files }) => {
  const entries = manifest.entries
  const classOf = (file) => { let best = null; for (const e of entries) if ((file === e.path || file.startsWith(`${e.path}/`)) && (!best || e.path.length > best.path.length)) best = e; return best }
  const excluded = (file) => entries.some((e) => (e.exclude ?? []).some((x) => file === x || file.startsWith(`${x}/`)))
  return files.filter((file) => classOf(file)?.class === 'core' && !excluded(file) && !ALPHA_TOOLING.includes(file) && !BETA_DROPPED.includes(file) && !file.startsWith(`${BETA_TEMPLATE}/`))
}

export const extractBeta = ({ root = ROOT, out, install = false, test = false, log = () => {}, runner = spawnSync } = {}) => {
  if (!out) throw new Error('Give an output directory.')
  const target = path.resolve(out)
  if (isInside(target, root) || isInside(root, target)) throw new Error('The output must be outside this repository and not contain it.')
  if (fs.existsSync(target) && fs.readdirSync(target).length) throw new Error(`The output directory is not empty: ${target}`)
  const sourceCommit = git(root, ['rev-parse', 'HEAD'])
  const dirty = git(root, ['status', '--porcelain', '--untracked-files=no'])
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'beta-core-manifest.json'), 'utf8'))
  const tracked = git(root, ['ls-files', '-z']).split('\0').filter((file) => file && fs.existsSync(path.join(root, file)))
  const readSource = (file) => fs.readFileSync(path.join(root, file), 'utf8')
  const check = checkManifest({ manifest, files: tracked, read: readSource })
  if (check.problems.length || check.violations.length) throw new Error(`The manifest does not pass: ${[...check.problems, ...check.violations.map((v) => `${v.from} reaches ${v.to}`)].slice(0, 5).join('; ')}`)

  const include = planFiles({ manifest, files: tracked })
  const outputPaths = new Set(include.map(renamePath))
  const hasOutput = (p) => outputPaths.has(p) || [...outputPaths].some((o) => o.startsWith(`${p}/`))
  const keepPackages = new Set(include.filter((f) => /^packages\/[^/]+\/package\.json$/.test(f)).map((f) => JSON.parse(readSource(f)).name))
  const workspaces = new Set([...keepPackages].map((name) => renameText(name)))
  const rootJson = JSON.parse(readSource('package.json'))
  const keptScripts = Object.fromEntries(Object.entries(rootJson.scripts ?? {}).filter(([, command]) => keepScript(command, { has: hasOutput, workspaces: new Set(keepPackages) })))
  const written = new Map() // output path -> string | Buffer
  for (const file of include) {
    const outPath = renamePath(file)
    const abs = path.join(root, file)
    if (!TEXT.test(file) || fs.statSync(abs).size > MAX_TEXT_BYTES) { written.set(outPath, fs.readFileSync(abs)); continue }
    let text = fs.readFileSync(abs, 'utf8')
    if (TRANSFORMS[file]) text = TRANSFORMS[file](text, { has: (p) => outputPaths.has(p) })
    if (file === 'packages/pmo/data/project.json') text = trimPmoProject(text, { hasPackage: (name) => hasOutput(`packages/${name}`), hasScript: (name) => name in keptScripts })
    if (file === 'packages/pmo/data/guardrails.json') text = trimGuardrails(text, { hasPath: hasOutput, hasPackage: (name) => hasOutput(`packages/${name}`) })
    if (file === 'packages/pmo/data/modules.json') text = trimPmoModules(text, { hasPackage: (name) => hasOutput(`packages/${name}`) })
    if (file === 'package.json') {
      const json = JSON.parse(text)
      dropAlphaDeps(json, keepPackages)
      json.license = 'Apache-2.0'
      json.scripts = { start: './start.sh', stop: './stop.sh', ...keptScripts }
      delete json.allowScripts?.['@highered/student-shell']
      text = `${JSON.stringify(json, null, 2)}\n`
    } else if (/(^|\/)package\.json$/.test(file) && file.startsWith('packages/')) {
      const json = JSON.parse(text)
      dropAlphaDeps(json, keepPackages)
      if ('license' in json) json.license = 'Apache-2.0'
      text = `${JSON.stringify(json, null, 2)}\n`
    }
    written.set(outPath, renameText(text))
  }
  written.delete('package-lock.json')
  for (const [dest, template] of Object.entries(BETA_FILES)) written.set(dest, fs.readFileSync(path.join(root, BETA_TEMPLATE, template)))
  const ignore = String(written.get('.gitignore') ?? '')
  if (!/^\/?\.run\/?$/m.test(ignore)) written.set('.gitignore', `${ignore.replace(/\n*$/, '\n')}.run\n`)
  written.set('packages/pmo/data/plan.json', `${JSON.stringify(minimalPlan(sourceCommit), null, 2)}\n`)

  // the tree must be clean before it is written
  const problems = []
  for (const [file, content] of written) {
    if (leftoverPilot(file)) problems.push(`${file}: the path still says pilot`)
    if (typeof content === 'string' && leftoverPilot(content)) problems.push(`${file}: still says pilot`)
    if (/(^|\/)(\.env(\..*)?|integrity\.lock\.json|dist)(\/|$)/.test(file) && file !== '.env.example') problems.push(`${file}: must not be published`)
  }
  for (const hit of scanForSecrets([...written.keys()], (f) => String(written.get(f)))) problems.push(`${hit.file}: looks like a ${hit.name}`)
  if (problems.length) throw Object.assign(new Error(`The tree is not clean (${problems.length}): ${problems.slice(0, 8).join('; ')}`), { problems })

  fs.mkdirSync(target, { recursive: true })
  for (const [file, content] of [...written].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const dest = path.join(target, file)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, content)
    const source = file in BETA_FILES ? path.join(BETA_TEMPLATE, BETA_FILES[file]) : [...include].find((f) => renamePath(f) === file) ?? file
    const mode = fs.statSync(path.join(root, source), { throwIfNoEntry: false })?.mode
    if (mode && mode & 0o111) fs.chmodSync(dest, mode & 0o777)
  }
  log(`wrote ${written.size} files to ${target}`)

  git(target, ['init', '-q', '-b', 'main'])
  // The PMO catalog is generated from the beta packages, so it describes the beta and nothing from alpha. Some packages read their
  // module description from code that imports third-party packages, so the catalog is built in an installed tree (no lock file is
  // written, so the output stays the same every time); the installed tree is removed again unless --install or --test asked for it.
  const modules = path.join(target, 'node_modules')
  const installed = runner('npm', ['install', '--no-audit', '--no-fund', '--package-lock=false', '--ignore-scripts'], { cwd: target, encoding: 'utf8' })
  if (installed.status !== 0) throw new Error(`npm install failed in the output: ${`${installed.stdout ?? ''}${installed.stderr ?? ''}`.split('\n').filter(Boolean).slice(-4).join(' | ').slice(0, 600)}`)
  try {
    for (const args of [['build'], ['validate']]) {
      const done = runner('node', ['packages/pmo/scripts/pmo.mjs', ...args], { cwd: target, encoding: 'utf8' })
      if (done.status !== 0) throw new Error(`pmo ${args[0]} failed in the output: ${`${done.stdout ?? ''}${done.stderr ?? ''}`.split('\n').filter(Boolean).slice(-4).join(' | ').slice(0, 600)}`)
    }
  } finally { if (!install && !test) fs.rmSync(modules, { recursive: true, force: true }) }
  const date = git(root, ['log', '-1', '--format=%cI', 'HEAD'])
  const identity = { GIT_AUTHOR_NAME: 'HigherEd', GIT_AUTHOR_EMAIL: 'beta@highered.invalid', GIT_COMMITTER_NAME: 'HigherEd', GIT_COMMITTER_EMAIL: 'beta@highered.invalid', GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }
  git(target, ['add', '-A'])
  git(target, ['-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--no-gpg-sign', '-m', `Initial beta core, extracted from alpha ${sourceCommit.slice(0, 12)}`], identity)
  const result = { out: target, files: written.size, sourceCommit, dirtyAlpha: dirty.length > 0, commit: git(target, ['rev-parse', 'HEAD']), tree: git(target, ['rev-parse', 'HEAD^{tree}']) }

  const run = (command, args, label) => {
    log(`${label}…`)
    const done = runner(command, args, { cwd: target, stdio: 'inherit', env: { ...process.env, VITE_PLATFORM_API_URL: '' } })
    if (done.status !== 0) throw Object.assign(new Error(`${label} failed in ${target}`), { result })
  }
  if (test) run('node', ['scripts/test-groups.mjs', 'run', 'all'], 'beta tests')
  return result
}

const main = () => {
  const args = process.argv.slice(2)
  const out = args.find((arg) => !arg.startsWith('--'))
  if (!out) { console.error('Usage: node scripts/extract-beta.mjs <empty-output-dir> [--install] [--test]'); process.exitCode = 2; return }
  try {
    const result = extractBeta({ out, install: args.includes('--install'), test: args.includes('--test'), log: (line) => console.log(line) })
    console.log(JSON.stringify(result, null, 2))
    if (result.dirtyAlpha) console.log('note: alpha has uncommitted changes; the extraction uses the working tree.')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
