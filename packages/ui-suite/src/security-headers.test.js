import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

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
