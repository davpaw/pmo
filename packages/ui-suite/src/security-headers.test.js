import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { platformOrigin, withConnectSrc, writeHeaders } from '../scripts/write-headers.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const config = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))

/** What the built suite needs, and nothing more: one bundle, one stylesheet, a manifest, a service worker, icons, and the API on its own origin. */
const EXPECTED_CSP = {
  'default-src': ["'none'"],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  // The views write a few style="width:..%" attributes into markup (progress bars, scroll regions). Styles set that way cannot be
  // hashed, so attributes alone are allowed inline. Style elements and scripts are not.
  'style-src-attr': ["'unsafe-inline'"],
  'img-src': ["'self'"],
  'font-src': ["'self'"],
  // An API on another origin must be added here (and to PLATFORM_ORIGINS on the server) when the suite is deployed against one.
  'connect-src': ["'self'"],
  'manifest-src': ["'self'"],
  'worker-src': ["'self'"],
  'base-uri': ["'none'"],
  'form-action': ["'self'"],
  'object-src': ["'none'"],
  'frame-ancestors': ["'none'"],
}

const headerMap = () => {
  const rule = config.headers.find((item) => item.source === '/(.*)')
  assert.ok(rule, 'every path carries the headers')
  return Object.fromEntries(rule.headers.map(({ key, value }) => [key.toLowerCase(), value]))
}
const parseCsp = (value) => Object.fromEntries(value.split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
  const [name, ...sources] = part.split(/\s+/)
  return [name, sources]
}))

test('the policy names exactly the directives and sources the suite needs', () => {
  assert.deepEqual(parseCsp(headerMap()['content-security-policy']), EXPECTED_CSP)
})

test('the policy is never loosened', () => {
  const csp = parseCsp(headerMap()['content-security-policy'])
  for (const [name, sources] of Object.entries(csp)) {
    for (const source of sources) {
      assert.ok(!['*', "'unsafe-eval'", "'wasm-unsafe-eval'", 'data:', 'blob:', 'http:', 'https:'].includes(source), `${name} allows ${source}`)
      if (source === "'unsafe-inline'") assert.equal(name, 'style-src-attr', 'inline is allowed for style attributes only')
    }
  }
  assert.ok(!csp['script-src'].includes("'unsafe-inline'") && !('script-src-elem' in csp) && !('script-src-attr' in csp))
  assert.deepEqual(csp['frame-ancestors'], ["'none'"])
})

test('the other security headers are present with their strict values', () => {
  const headers = headerMap()
  assert.match(headers['strict-transport-security'], /^max-age=(\d+)(; includeSubDomains)?$/)
  assert.ok(Number(headers['strict-transport-security'].match(/max-age=(\d+)/)[1]) >= 31536000)
  assert.match(headers['strict-transport-security'], /includeSubDomains/)
  assert.equal(headers['x-content-type-options'], 'nosniff')
  assert.equal(headers['referrer-policy'], 'no-referrer')
})

test('Git deployments stay off', () => assert.equal(config.git.deploymentEnabled, false))

test('the built suite fits the policy: no inline script or style element, no handler attribute, only same-origin files', async () => {
  const out = mkdtempSync(join(tmpdir(), 'suite-headers-'))
  try {
    await build({ root, logLevel: 'silent', build: { outDir: out, emptyOutDir: true } })
    const html = readFileSync(join(out, 'index.html'), 'utf8')
    for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      assert.match(match[1], /\bsrc="\/[^/]/, 'a script is a same-origin file')
      assert.equal(match[2].trim(), '', 'no inline script body')
    }
    assert.ok(!/<style\b/i.test(html), 'no style element')
    assert.ok(!/\son[a-z]+\s*=/i.test(html), 'no inline event handler')
    assert.ok(!/<(iframe|object|embed|base)\b/i.test(html))
    for (const [, url] of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) assert.match(url, /^\/[^/]/, `${url} is a same-origin path`)
    assert.ok(existsSync(join(out, 'manifest.webmanifest')) && existsSync(join(out, 'service-worker.js')))
    // The service worker and the manifest are same-origin files, covered by worker-src and manifest-src 'self'.
    assert.ok(/<link rel="manifest" href="\//.test(html))
    assert.ok(!/https?:\/\//.test(readFileSync(join(out, 'service-worker.js'), 'utf8')), 'the service worker reaches no other origin')
  } finally { rmSync(out, { recursive: true, force: true }) }
})

// Step 7.10.39: connect-src is built from VITE_PLATFORM_API_URL; the committed file stays strict.
const cspOf = (cfg) => parseCsp(Object.fromEntries(cfg.headers[0].headers.map(({ key, value }) => [key.toLowerCase(), value]))['content-security-policy'])
/** The policy may differ from the committed one in connect-src only, and connect-src must be present as 'self' plus at most the one origin. */
const assertBuiltPolicy = (cfg, origin) => {
  const csp = cspOf(cfg)
  assert.ok(Array.isArray(csp['connect-src']), 'connect-src is present')
  assert.deepEqual(csp['connect-src'], origin ? ["'self'", origin] : ["'self'"])
  assert.deepEqual({ ...csp, 'connect-src': null }, { ...EXPECTED_CSP, 'connect-src': null })
}
const script = join(root, 'scripts', 'write-headers.mjs')
const run = (url, ...args) => spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH, ...(url === undefined ? {} : { VITE_PLATFORM_API_URL: url }) } })

test('the committed vercel.json is the strict template: connect-src is present and exactly \'self\'', () => {
  assert.deepEqual(cspOf(config)['connect-src'], ["'self'"])
  assert.equal(config.headers[0].headers.filter(({ key }) => key === 'Content-Security-Policy').length, 1)
})

test('a built policy names \'self\' and exactly the configured origin, in a file other than the tracked vercel.json', () => {
  const out = mkdtempSync(join(tmpdir(), 'suite-csp-'))
  try {
    const before = readFileSync(join(root, 'vercel.json'), 'utf8')
    const none = writeHeaders({ env: {}, outDir: out })
    assertBuiltPolicy(JSON.parse(readFileSync(none.file, 'utf8')), null)
    assert.deepEqual(JSON.parse(readFileSync(none.file, 'utf8')), config, 'with no address the output equals the template')
    const set = writeHeaders({ env: { VITE_PLATFORM_API_URL: 'https://api.example.edu' }, outDir: out })
    const built = JSON.parse(readFileSync(set.file, 'utf8'))
    assertBuiltPolicy(built, 'https://api.example.edu')
    assert.deepEqual(built.headers[0].headers.filter(({ key }) => key !== 'Content-Security-Policy'), config.headers[0].headers.filter(({ key }) => key !== 'Content-Security-Policy'))
    assert.equal(readFileSync(join(root, 'vercel.json'), 'utf8'), before, 'the tracked file is untouched')
    assert.equal(writeHeaders({ env: { VITE_PLATFORM_API_URL: 'http://localhost:8787' }, local: true, outDir: out }).origin, 'http://localhost:8787')
  } finally { rmSync(out, { recursive: true, force: true }) }
})

test('the broadness check fails on a policy that is missing connect-src or names more than one origin', () => {
  const widened = (sources) => withConnectSrc(config, 'https://api.example.edu').headers[0].headers.map((h) => h.key === 'Content-Security-Policy' ? { ...h, value: h.value.replace(/connect-src [^;]*/, sources) } : h)
  assert.throws(() => assertBuiltPolicy({ headers: [{ headers: widened("connect-src 'self' https://api.example.edu https://other.example") }] }, 'https://api.example.edu'))
  assert.throws(() => assertBuiltPolicy({ headers: [{ headers: widened("connect-src 'self' https:") }] }, 'https://api.example.edu'))
  assert.throws(() => assertBuiltPolicy({ headers: [{ headers: widened("connect-src *") }] }, null))
  assert.throws(() => assertBuiltPolicy({ headers: [{ headers: widened('') }] }, null), 'missing connect-src')
  assert.throws(() => withConnectSrc({ headers: [{ headers: [{ key: 'Content-Security-Policy', value: "default-src 'none'" }] }] }, null), /exactly one connect-src/)
})

test('only a bare https origin is accepted; loopback http only in a local build', () => {
  assert.equal(platformOrigin(undefined), null)
  assert.equal(platformOrigin(''), null)
  assert.equal(platformOrigin('https://api.example.edu'), 'https://api.example.edu')
  assert.equal(platformOrigin('https://api.example.edu:8443'), 'https://api.example.edu:8443')
  for (const bad of ['http://api.example.edu', 'api.example.edu', 'ftp://api.example.edu', 'https://api.example.edu/', 'https://api.example.edu/v1', 'https://api.example.edu?x=1', 'https://api.example.edu#x', 'https://user:pw@api.example.edu', 'https://user@api.example.edu', 'https://*.example.edu', '*', 'https:', 'https://a.example.edu https://b.example.edu', "https://api.example.edu; script-src *", 'https://api.example.edu,https://b.example', 'https://API.example.edu', 'https://api.example.edu:443']) {
    assert.throws(() => platformOrigin(bad), /VITE_PLATFORM_API_URL/, bad)
    assert.throws(() => platformOrigin(bad, { local: true }), /VITE_PLATFORM_API_URL/, `${bad} (local)`)
  }
  for (const bad of ['http://localhost:8787', 'http://127.0.0.1:1']) assert.throws(() => platformOrigin(bad), /VITE_PLATFORM_API_URL/, bad)
  for (const ok of ['http://localhost:8787', 'http://127.0.0.1:8787', 'http://[::1]:8787']) assert.equal(platformOrigin(ok, { local: true }), ok)
  assert.throws(() => platformOrigin('http://api.example.edu', { local: true }), /loopback|https/)
})

test('the build script exits non-zero with a clear message for a non-https address, and zero for a valid one', () => {
  const bad = run('http://api.example.edu')
  assert.notEqual(bad.status, 0)
  assert.match(bad.stderr, /write-headers: VITE_PLATFORM_API_URL .*https/)
  assert.notEqual(run('http://localhost:8787').status, 0, 'loopback http fails in a production build')
  assert.notEqual(run('https://api.example.edu/').status, 0)
  const build = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts
  assert.match(build.build, /write-headers\.mjs$/, 'the production build runs the script without --local')
  assert.match(build['build:local'], /write-headers\.mjs --local$/)
})
