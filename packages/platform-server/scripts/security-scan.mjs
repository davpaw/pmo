#!/usr/bin/env node
/**
 * The package's own secret and licence scan (step 7.4.2, THREAT-MODEL.md "Scans"). It needs no network and no extra tools:
 *
 *   secrets   every text file in this package is matched against the shapes of real credentials (private key blocks with a
 *             body, cloud and SaaS key prefixes, signed JWTs, URLs with a password). Test fixtures use obviously fake values
 *             that do not have these shapes. The repository's Gitleaks job (.github/workflows/secret-scan.yml) remains the
 *             check of record; this is the same idea, offline, for this package.
 *   licences  the runtime dependency closure of this package (dependencies and installed optional dependencies, followed
 *             through node_modules the way Node resolves them) with each package's declared licence. Third-party packages
 *             must carry a licence on the allow-list; the workspace's own packages are private and may be UNLICENSED.
 *
 * Usage: node scripts/security-scan.mjs   (exit code 1 when a secret or a licence outside the allow-list is found)
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ALLOWED_LICENCES = new Set(['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD'])
const SECRET_SHAPES = [
  ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----\s*[A-Za-z0-9+/=]{40,}/],
  ['AWS access key id', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['Stripe live key', /\b[sr]k_live_[A-Za-z0-9]{16,}/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['OpenAI-style key', /\bsk-(?:proj-)?[A-Za-z0-9]{32,}\b/],
  ['signed JWT', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}/],
  ['URL with a password', /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"`]+:[^\s@'"`$]{6,}@[^\s'"`]+/i],
]

const textFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.git')) return []
  const full = path.join(dir, entry.name)
  return entry.isDirectory() ? textFiles(full) : /\.(m?js|cjs|json|md|txt|ya?ml|sql|env|pem|key)$/i.test(entry.name) ? [full] : []
})

/** Tests prove that a connection address with a password is refused or redacted, so they hold made-up ones; nothing else is excused. */
const FIXTURE_ONLY = new Set(['URL with a password'])

export const scanSecrets = (dir = PACKAGE_DIR) => textFiles(dir).flatMap((file) => {
  const lines = fs.readFileSync(file, 'utf8').split('\n')
  const fixture = /\.test\.m?js$/.test(file)
  return lines.flatMap((line, index) => SECRET_SHAPES.filter(([, shape]) => shape.test(line))
    .map(([kind]) => ({ file: path.relative(dir, file), line: index + 1, kind, fixture: fixture && FIXTURE_ONLY.has(kind) })))
})

const findPackage = (name, fromDir) => {
  for (let dir = fromDir; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', name, 'package.json')
    if (fs.existsSync(candidate)) return fs.realpathSync(candidate)
    if (path.dirname(dir) === dir) return null
  }
}

const licenceOf = (manifest) => (typeof manifest.license === 'string' ? manifest.license
  : manifest.license?.type || (manifest.licenses || []).map((item) => item.type).join(' OR ') || 'NONE')

export const licenceClosure = (dir = PACKAGE_DIR) => {
  const seen = new Map()
  const unresolved = []
  const visit = (manifestPath) => {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    const key = `${manifest.name}@${manifest.version}`
    if (seen.has(key)) return
    seen.set(key, { name: manifest.name, licence: licenceOf(manifest), workspace: !manifestPath.includes(`${path.sep}node_modules${path.sep}`) })
    const optional = manifest.optionalDependencies || {}
    for (const name of Object.keys({ ...(manifest.dependencies || {}), ...optional })) {
      const found = findPackage(name, path.dirname(manifestPath))
      if (found) visit(found)
      else if (!Object.hasOwn(optional, name)) unresolved.push(`${name} (needed by ${key})`)
    }
  }
  visit(path.join(dir, 'package.json'))
  return { packages: [...seen].map(([key, value]) => ({ key, ...value })), unresolved }
}

export const licenceProblems = ({ packages }) => packages.filter((item) => (item.workspace
  ? !['UNLICENSED', 'NONE'].includes(item.licence) && !ALLOWED_LICENCES.has(item.licence)
  : !String(item.licence).split(/\s+OR\s+|[()]/).some((part) => ALLOWED_LICENCES.has(part.trim()))))

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const hits = scanSecrets()
  const secrets = hits.filter((hit) => !hit.fixture)
  const closure = licenceClosure()
  const problems = licenceProblems(closure)
  const byLicence = {}
  for (const item of closure.packages) (byLicence[item.licence] ??= []).push(item.key)
  console.log(`Secrets: ${secrets.length ? `${secrets.length} found` : 'none found'} in ${textFiles(PACKAGE_DIR).length} files.`)
  for (const hit of secrets) console.log(`  ${hit.file}:${hit.line} ${hit.kind}`)
  const fixtures = hits.filter((hit) => hit.fixture)
  if (fixtures.length) console.log(`  excused test fixtures (made-up credentials a test proves are refused or redacted): ${fixtures.map((hit) => `${hit.file}:${hit.line}`).join(', ')}`)
  console.log(`Licences: ${closure.packages.length} packages in the runtime closure (${closure.packages.filter((item) => !item.workspace).length} third-party).`)
  for (const [licence, keys] of Object.entries(byLicence).sort()) console.log(`  ${licence} (${keys.length}): ${keys.sort().join(', ')}`)
  if (closure.unresolved.length) console.log(`  not installed: ${closure.unresolved.join('; ')}`)
  for (const item of problems) console.log(`  not on the allow-list: ${item.key} ${item.licence}`)
  process.exitCode = secrets.length || problems.length || closure.unresolved.length ? 1 : 0
}
