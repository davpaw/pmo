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

const PEOPLE = [
  { login: 'student', name: 'Maya Student', email: 'maya.student@northstar.example.edu', label: 'Student' },
  { login: 'advisor', name: 'Sam Advisor', email: 'sam.advisor@northstar.example.edu', label: 'Advisor' },
  { login: 'unverified', name: 'Impostor <b>Registrar</b>', email: 'impostor@northstar.example.edu', label: 'MUST BE REFUSED: the address is not verified' },
]
const visibleText = (html) => html.replace(/<head>[\s\S]*?<\/head>|<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ')

test('the name is shown once, as higherEd with a lower-case h and a red Ed, in every language', () => {
  for (const language of LOGIN_PAGE_LANGUAGES) {
    const html = page({ language, passkeys: true })
    assert.equal((html.match(/<div class="brand">higher<span class="ed">Ed<\/span><\/div>/g) || []).length, 1, `${language} brand`)
    assert.doesNotMatch(visibleText(html), /HigherEd|Higher Ed/, `${language} no other spelling`)
    assert.equal((visibleText(html).match(/higher\s*Ed/gi) || []).length, 1, `${language}: the name is on screen once`)
    assert.match(html, /<title>[^<]*\| higherEd<\/title>/)
  }
  assert.match(page({}), /\.brand \.ed\{color:#ff8a8a\}/)
})

test('with the simulated sign-in the button becomes a labelled drop-down of the provider\'s people', () => {
  const html = page({ people: PEOPLE })
  const first = html.split('<section data-state=').find((chunk) => chunk.startsWith('"first"'))
  assert.match(first, /<label class="pick"><span>Sign in as<\/span><select data-pick-select>/)
  for (const person of PEOPLE) assert.ok(first.includes(`value="${person.login}"`), person.login)
  assert.match(first, /MUST BE REFUSED: the address is not verified/, 'people who must be refused are marked')
  assert.ok(first.indexOf('value="student"') < first.indexOf('value="advisor"') && first.indexOf('value="advisor"') < first.indexOf('value="unverified"'), 'the provider\'s order')
  assert.doesNotMatch(html, /<b>Registrar<\/b>/, 'names are escaped')
  assert.match(first, /<button type="button" class="btn primary" data-pick-go data-college="\/v1\/platform\/auth\/login\?returnTo=%2F">Sign in<\/button>/)
  assert.doesNotMatch(first, /Use your college login/)
  const scripts = [...html.matchAll(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/g)]
  assert.equal(scripts.length, 1)
  assert.equal(scripts[0][1], NONCE)
  assert.doesNotThrow(() => new vm.Script(scripts[0][2]))
  assert.doesNotMatch(scripts[0][2], /eval\(|new Function|innerHTML|document\.write/)
})

test('the drop-down button goes to the college login with the chosen person as the login hint', () => {
  const html = page({ people: PEOPLE, returnTo: '/workspace?x=1' })
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(html)[1]
  const button = { getAttribute: (name) => ({ 'data-college': '/v1/platform/auth/login?returnTo=%2Fworkspace%3Fx%3D1' })[name], addEventListener: (type, handler) => { button.click = handler }, parentNode: { querySelector: () => ({ value: 'advisor' }) } }
  const location = {}
  vm.runInNewContext(script, { document: { querySelectorAll: () => ({ forEach: (callback) => callback(button) }) }, location, encodeURIComponent })
  button.click()
  assert.equal(location.href, '/v1/platform/auth/login?returnTo=%2Fworkspace%3Fx%3D1&login_hint=advisor')
})

test('without the simulated sign-in the original college login button stays and there is no drop-down or extra script', () => {
  for (const html of [page({}), page({ people: [] }), page({ passkeys: true })]) {
    assert.match(html, /Use your college login/)
    assert.doesNotMatch(html, /data-pick|<select|class="pick"/)
  }
  assert.equal((page({ people: [] }).match(/<script/g) || []).length, 0)
  assert.doesNotMatch(page({ people: PEOPLE, available: false }), /data-pick|<select/, 'nothing to pick when sign-in is not set up')
})

test('a person with no address or label is listed by name alone', () => {
  const html = page({ people: [{ login: 'registrar', name: 'registrar', email: '', label: '' }] })
  assert.match(html, /<option value="registrar">registrar<\/option>/)
  const select = /<select[\s\S]*?<\/select>/.exec(html)[0]
  assert.doesNotMatch(select, /undefined|\(\)| - /)
})

test('the drop-down copy exists in every language the page has', () => {
  for (const language of LOGIN_PAGE_LANGUAGES) {
    const m = loginPageMessages(language)
    assert.ok(m.pickLabel && m.pickGo, language)
    assert.match(page({ language, people: PEOPLE }), new RegExp(`<span>${m.pickLabel}</span>`))
  }
})
