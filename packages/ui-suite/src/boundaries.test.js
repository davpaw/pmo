import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const PACKAGES = fileURLToPath(new URL('../../', import.meta.url))
const KERNEL = 'ui-kernel'
// ui-catalog-browse is shared read-only browsing that the student and advisor modules compose (8.83.6); it imports only the kernel.
const DOMAINS = ['ui-requests', 'ui-governance', 'ui-lifecycle', 'ui-catalog', 'ui-scheduler', 'ui-review', 'ui-catalog-browse']
const ROLES = ['student', 'advisor', 'policy', 'registrar', 'auditor', 'operations', 'executive', 'applicant', 'admissions', 'aid', 'recruiting', 'programs', 'catalog', 'scheduler', 'money', 'services', 'campus', 'reports']
  .map((role) => `ui-${role}`)

const sourcesOf = (pkg) => {
  const dir = join(PACKAGES, pkg, 'src')
  return readdirSync(dir)
    .filter((name) => name.endsWith('.js') && !name.endsWith('.test.js'))
    .map((name) => [`${pkg}/${name}`, readFileSync(join(dir, name), 'utf8')])
}

const pilotImports = (src) => [...src.matchAll(/from\s+'(@highered\/ui-[a-z-]+)(?:\/[a-z-]*)?'/g)].map((match) => match[1].replace('@highered/', ''))

const offenders = (pkgs, allowed) => pkgs.flatMap((pkg) => sourcesOf(pkg).flatMap(([name, src]) => pilotImports(src)
  .filter((dep) => dep !== pkg && !allowed(dep, pkg)).map((dep) => `${name} imports ${dep}`)))

test('the kernel imports no pilot package', () => {
  assert.deepEqual(offenders([KERNEL], () => false), [])
})

test('a domain imports only the kernel and the domains it builds on', () => {
  assert.deepEqual(offenders(DOMAINS, (dep) => dep === KERNEL || DOMAINS.includes(dep)), [])
  assert.deepEqual(sourcesOf('ui-requests').flatMap(([name, src]) => pilotImports(src).filter((dep) => dep !== KERNEL).map((dep) => `${name} ${dep}`)), [])
})

test('a role module imports only the kernel and domains, never another role', () => {
  assert.deepEqual(offenders(ROLES, (dep) => dep === KERNEL || DOMAINS.includes(dep)), [])
})

test('every role module declares the packages it imports', () => {
  const missing = ROLES.flatMap((pkg) => {
    const declared = Object.keys(JSON.parse(readFileSync(join(PACKAGES, pkg, 'package.json'), 'utf8')).dependencies || {})
    return sourcesOf(pkg).flatMap(([name, src]) => pilotImports(src)
      .filter((dep) => dep !== pkg && !declared.includes(`@highered/${dep}`)).map((dep) => `${name} needs ${dep} in package.json`))
  })
  assert.deepEqual(missing, [])
})

test('only the kernel shell writes to the page, and no pilot source hard-codes a colour', () => {
  const all = [KERNEL, ...DOMAINS, ...ROLES, 'ui-suite']
  const writers = all.flatMap((pkg) => sourcesOf(pkg).filter(([, src]) => /\.innerHTML\s*=/.test(src)).map(([name]) => name))
  assert.deepEqual(writers, [`${KERNEL}/bootstrap.js`])
  const colours = all.flatMap((pkg) => sourcesOf(pkg).filter(([, src]) => /#[0-9a-f]{3,8}\b/i.test(src.replace(/\/\/.*$/gm, ''))).map(([name]) => name))
  assert.deepEqual(colours, [])
  const css = all.flatMap((pkg) => existsSync(join(PACKAGES, pkg, 'src/style.css')) ? [[pkg, readFileSync(join(PACKAGES, pkg, 'src/style.css'), 'utf8')]] : [])
  for (const [pkg, text] of css) assert.ok(!/#[0-9a-f]{3,8}\b/i.test(text), `${pkg} style.css must use tokens only`)
})

test('every role module runs alone: it has its own dev entry and port', () => {
  const ports = ROLES.map((pkg) => {
    assert.ok(existsSync(join(PACKAGES, pkg, 'src/dev.js')), `${pkg} has no dev.js`)
    const config = readFileSync(join(PACKAGES, pkg, 'vite.config.js'), 'utf8')
    return config.match(/port:\s*(\d+)/)?.[1]
  })
  assert.equal(new Set(ports).size, ROLES.length)
  assert.ok(ports.every(Boolean))
})
