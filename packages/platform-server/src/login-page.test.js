import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { LOGIN_PAGE_LANGUAGES, loginPage, loginPageHeaders, loginPageMessages, pickLanguage } from './login-page.js'

const NONCE = 'dGVzdC1ub25jZS12YWx1ZQ=='
const page = (options = {}) => loginPage({ nonce: NONCE, ...options })

test('the header lets exactly one nonce script and one nonce style run, the page call its own server, and nothing else', () => {
  const headers = loginPageHeaders(NONCE)
  assert.equal(headers['content-security-policy'], `default-src 'none'; script-src 'nonce-${NONCE}'; style-src 'nonce-${NONCE}'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`)
  assert.doesNotMatch(headers['content-security-policy'], /unsafe-inline|unsafe-eval|\*|https?:/)
  assert.equal(headers['permissions-policy'], 'camera=(), microphone=(), geolocation=()')
  assert.equal(headers['cache-control'], 'no-store')
  const html = page({ passkeys: true })
  assert.equal((html.match(/<script/g) || []).length, 1, 'one script')
  assert.equal((html.match(/<script nonce="/g) || []).length, 1)
  assert.equal((html.match(/<style/g) || []).length, 1)
  assert.equal((html.match(new RegExp(`nonce="${NONCE}"`, 'g')) || []).length, 2, 'the script and the style carry this response\'s nonce')
  assert.doesNotMatch(html, /\son(click|load|error)=|javascript:|<iframe|<img|<link|src=|<form|type="password"|getUserMedia|mediaDevices/)
})

test('the script is valid and never touches the camera, a face image or the network beyond the passkey routes', () => {
  const html = page({ passkeys: true })
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(html)[1]
  assert.doesNotThrow(() => new vm.Script(script))
  assert.doesNotMatch(script, /getUserMedia|mediaDevices|ImageCapture|canvas|FaceDetector|eval\(|new Function|innerHTML|document\.write/)
  for (const route of ['register-options', 'register-verify', 'login-options', 'login-verify']) assert.match(html, new RegExp(`data-${route}="/v1/platform/auth/passkey/[a-z/]+"`))
})

test('the college login is on screen in every state and works without the script', () => {
  const html = page({ passkeys: true, returnTo: '/#/atlas' })
  const href = '/v1/platform/auth/login?returnTo=%2F%23%2Fatlas'
  assert.ok(html.includes(`href="${href}"`))
  const sections = html.split('<section data-state=').slice(1).map((chunk) => chunk.split('</section>')[0])
  assert.deepEqual(sections.map((chunk) => /^"(\w+)"/.exec(chunk)[1]), ['first', 'offer', 'working', 'done', 'returning', 'problem'])
  for (const state of ['first', 'returning', 'problem']) assert.ok(sections.find((chunk) => chunk.startsWith(`"${state}"`)).includes(href), `${state} shows the college login`)
  // offer, working and done are mid-flow: each has a way on that is not face unlock, or is the college page itself
  assert.ok(sections.find((chunk) => chunk.startsWith('"offer"')).includes('data-do="decline"'))
  assert.ok(sections.find((chunk) => chunk.startsWith('"done"')).includes('data-do="continue"'))
  // with no script, only the first state is visible
  assert.equal((html.match(/<section data-state="first" >/g) || []).length, 1)
  assert.equal((html.match(/<section data-state="\w+" hidden>/g) || []).length, 5)
})

test('without passkeys, or without a configured provider, the page is the college login only', () => {
  const off = page({ passkeys: false })
  assert.doesNotMatch(off, /<script|data-do=|data-state="offer"/)
  assert.ok(off.includes('Use your college login'))
  const unconfigured = page({ available: false, passkeys: true })
  assert.doesNotMatch(unconfigured, /<script|href="\/v1\/platform\/auth\/login/)
  assert.match(unconfigured, /Sign-in is not set up for this college/)
})

test('the face is decorative and never described as being read', () => {
  const html = page({ passkeys: true })
  assert.match(html, /<svg [^>]*aria-hidden="true"/)
  assert.match(html, /@media\(prefers-reduced-motion:reduce\)\{\.scan\{animation:none\}\}/)
  assert.match(html, /\.scan\{animation:scan 3\.5s linear infinite;animation-play-state:paused/)
  assert.match(html, /\.live \.scan\{animation-play-state:running/)
  for (const language of LOGIN_PAGE_LANGUAGES) {
    const text = Object.values(loginPageMessages(language)).join(' ')
    assert.doesNotMatch(text, /scan(ning)? your face|reads? your face|recogni[sz]e your face|escane|reconoce tu rostro|lee tu rostro/i)
  }
  assert.match(page({ passkeys: true }), /does not use your camera/)
})

test('every string is in the dictionary in both languages, with the same keys', () => {
  assert.deepEqual(LOGIN_PAGE_LANGUAGES, ['en-US', 'es-US'])
  assert.deepEqual(Object.keys(loginPageMessages('es-US')).sort(), Object.keys(loginPageMessages('en-US')).sort())
  for (const language of LOGIN_PAGE_LANGUAGES) for (const [key, value] of Object.entries(loginPageMessages(language))) assert.ok(value.trim().length > 1, `${language} ${key}`)
  assert.match(page({ language: 'es-US', passkeys: true }), /<html lang="es"[^>]*>/)
  assert.match(page({ language: 'es-US', passkeys: true }), /Iniciar sesión con desbloqueo facial/)
  assert.equal(pickLanguage({ acceptLanguage: 'es-MX,es;q=0.9,en;q=0.8' }), 'es-US')
  assert.equal(pickLanguage({ acceptLanguage: 'fr-FR' }), 'en-US')
  assert.equal(pickLanguage({ lang: 'es', acceptLanguage: 'en-US' }), 'es-US')
  assert.equal(pickLanguage({}), 'en-US')
  // no fragments assembled from pieces: every message is whole
  assert.doesNotMatch(page({ passkeys: true }).replace(/<script[\s\S]*<\/script>/, '').replace(/<svg[\s\S]*<\/svg>/, ''), /undefined|\[object/)
})

test('the layout holds at 320px, 200% text and right-to-left: relative units, logical properties, 44px targets, no fixed widths', () => {
  const html = page({ passkeys: true })
  const css = /<style[^>]*>([\s\S]*?)<\/style>/.exec(html)[1]
  assert.doesNotMatch(css, /(?:^|[;{\s])(?:margin-left|margin-right|padding-left|padding-right|left|right)\s*:/, 'logical properties only, so right-to-left mirrors')
  assert.doesNotMatch(css, /(?:^|[;{])\s*(?:font-size|inline-size|block-size|min-inline-size|min-block-size)\s*:\s*\d+px/, 'sizes grow with text')
  assert.match(css, /\.btn\{[^}]*min-block-size:2\.75rem/, '44px at the default size, and it grows with text')
  assert.match(css, /overflow-wrap:anywhere/)
  assert.match(css, /@media\(max-width:42rem\)\{.*main\{grid-template-columns:1fr\}/)
})

test('the return address is local and escaped, the language is chosen, and the page is safe with hostile input', () => {
  for (const value of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)']) {
    const html = page({ returnTo: value, passkeys: true })
    assert.match(html, /data-return="\/"/, value)
    assert.ok(html.includes('returnTo=%2F"'), value)
  }
  const hostile = page({ returnTo: '/"><script>alert(1)</script>', passkeys: true })
  assert.equal((hostile.match(/<script/g) || []).length, 1, 'the hostile text added no script')
  assert.ok(hostile.includes('data-return="/&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"'))
})
