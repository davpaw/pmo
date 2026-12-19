import { randomBytes } from 'node:crypto'
import { safeReturnTo } from './sign-in.js'

/**
 * The front door (3.4.11): the page a person lands on to sign in.
 *
 * The college's login (OIDC or SAML through the existing flow) is always on the page and works with no script. Face unlock is
 * the device's own passkey prompt (Face ID, Windows Hello, a fingerprint): the page never reads a face and uses no camera. The one
 * script runs under a per-response nonce; it only calls this server's passkey routes (passkeys.js) and the browser's WebAuthn API.
 * The animated face is decorative: aria-hidden, plays only while the device prompt is open, and stops under prefers-reduced-motion.
 * The device remembers, in localStorage under FACE_UNLOCK_KEY, only "enrolled" or "declined"; it is a hint for which button to
 * lead with, never proof of anything (the server decides who signs in).
 */
export const LOGIN_PAGE_PATH = '/v1/platform/auth/sign-in'
export const FACE_UNLOCK_KEY = 'highered.faceUnlock'

export const loginPageHeaders = (nonce) => Object.freeze({
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`,
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
})
export const newNonce = () => randomBytes(18).toString('base64')

const MESSAGES = {
  'en-US': {
    title: 'Sign in', brand: 'higherEd', eyebrow: 'Identity and access', visualTitle: 'Your identity. Your access.', visualText: 'One secure way in to your college.',
    visualNote: 'The animation is only decoration. This page does not use your camera.',
    firstTitle: 'Welcome', firstText: 'Sign in with your college account.', college: 'Use your college login', pickLabel: 'Sign in as', pickGo: 'Sign in',
    privacy: 'We never see your face or your password.',
    notSupported: 'This device cannot use face unlock, so use your college login.',
    offerTitle: 'Turn on face unlock for this device?', offerText: 'Next time, your device’s own Face ID, Windows Hello or fingerprint prompt can sign you in. Your face stays on the device. You can turn this off any time in Preferences.',
    offerYes: 'Turn on face unlock', offerNo: 'Not now', offerNote: 'Not now won’t ask again on this device until you ask for it in Preferences.',
    offerWorking: 'Your device is asking you to confirm…', offerDone: 'Face unlock is on for this device.', continue: 'Continue',
    backTitle: 'Welcome back', face: 'Sign in with face unlock', faceNote: 'The animation plays only while your device’s prompt is open. This page does not use the camera.', working: 'Your device is asking you to confirm…',
    problemTitle: 'Face unlock didn’t finish', tryAgain: 'Try face unlock again',
    cancelled: 'Your device cancelled the prompt. Nothing was changed.', refused: 'Face unlock could not sign you in. Use your college login.', failed: 'Face unlock could not be set up. You can continue, and try again later.',
    unavailable: 'Sign-in is not set up for this college. Contact your administrator.', deviceName: 'This device',
  },
  'es-US': {
    title: 'Iniciar sesión', brand: 'higherEd', eyebrow: 'Identidad y acceso', visualTitle: 'Tu identidad. Tu acceso.', visualText: 'Una forma segura de entrar a tu institución.',
    visualNote: 'La animación es solo decoración. Esta página no usa tu cámara.',
    firstTitle: 'Te damos la bienvenida', firstText: 'Inicia sesión con tu cuenta de la institución.', college: 'Usar el inicio de sesión de tu institución', pickLabel: 'Iniciar sesión como', pickGo: 'Iniciar sesión',
    privacy: 'Nunca vemos tu rostro ni tu contraseña.',
    notSupported: 'Este dispositivo no puede usar el desbloqueo facial; usa el inicio de sesión de tu institución.',
    offerTitle: '¿Activar el desbloqueo facial en este dispositivo?', offerText: 'La próxima vez, el aviso propio de tu dispositivo (Face ID, Windows Hello o huella) puede iniciar tu sesión. Tu rostro se queda en el dispositivo. Puedes desactivarlo cuando quieras en Preferencias.',
    offerYes: 'Activar el desbloqueo facial', offerNo: 'Ahora no', offerNote: 'Si eliges «Ahora no», no se volverá a preguntar en este dispositivo hasta que lo pidas en Preferencias.',
    offerWorking: 'Tu dispositivo te pide que confirmes…', offerDone: 'El desbloqueo facial está activado en este dispositivo.', continue: 'Continuar',
    backTitle: 'Te damos la bienvenida de nuevo', face: 'Iniciar sesión con desbloqueo facial', faceNote: 'La animación solo se ve mientras el aviso de tu dispositivo está abierto. Esta página no usa la cámara.', working: 'Tu dispositivo te pide que confirmes…',
    problemTitle: 'El desbloqueo facial no terminó', tryAgain: 'Probar de nuevo el desbloqueo facial',
    cancelled: 'Tu dispositivo canceló el aviso. No se cambió nada.', refused: 'El desbloqueo facial no pudo iniciar tu sesión. Usa el inicio de sesión de tu institución.', failed: 'No se pudo activar el desbloqueo facial. Puedes continuar e intentarlo más tarde.',
    unavailable: 'El inicio de sesión no está configurado para esta institución. Consulta con tu administrador.', deviceName: 'Este dispositivo',
  },
}
export const LOGIN_PAGE_LANGUAGES = Object.freeze(Object.keys(MESSAGES))
export const loginPageMessages = (language) => MESSAGES[language]

/** en-US unless the person's browser (or ?lang=) asks for Spanish. */
export const pickLanguage = ({ lang, acceptLanguage } = {}) => {
  const wanted = String(lang || acceptLanguage || '').split(',').map((part) => part.trim().toLowerCase().split(';')[0])
  for (const code of wanted) { if (code.startsWith('es')) return 'es-US'; if (code.startsWith('en')) return 'en-US' }
  return 'en-US'
}

export const escape = (value) => String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch])

// Decorative mesh only: it is never a measurement of a face.
const mesh = () => {
  const point = (i, j) => {
    const angle = i * Math.PI / 18, latitude = j * Math.PI / 24
    const y = -Math.cos(latitude) * 108
    const x = 76 * Math.sin(latitude) * Math.sin(angle) * (1 - .28 * Math.max(0, y / 108))
    const z = 60 * Math.sin(latitude) * Math.cos(angle) + (Math.cos(angle) > 0 ? 24 * Math.exp(-((x / 15) ** 2) - (((y - 4) / 24) ** 2)) - 12 * Math.exp(-(((Math.abs(x) - 30) / 18) ** 2) - (((y + 22) / 12) ** 2)) : 0)
    return [150 + x + z * .18, 150 + y]
  }
  let path = ''
  const pair = (p) => p.map((n) => n.toFixed(1)).join(' ')
  for (let j = 1; j < 24; j++) for (let i = -9; i < 9; i++) path += `M${pair(point(i, j))}L${pair(point(i + 1, j))}L${pair(point(i + 1, j + 1))}Z`
  return path
}
const MESH = mesh()

const STYLE = `:root{--bg:#081324;--panel:#101d30;--line:#344a60;--text:#edf5ff;--muted:#bdcddd;--accent:#80e6ee;--accent-text:#071c2b;--button:#172b41;--edge:#54738b}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:1rem/1.55 system-ui,sans-serif;min-block-size:100vh;display:grid;place-items:center;padding:1.5rem}
main{inline-size:min(100%,60rem);display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--line);border-radius:1.5rem;overflow:hidden;background:var(--panel)}
.visual{padding:2rem;text-align:center;background:radial-gradient(ellipse at center,#16465a,#0a1729 75%);display:flex;flex-direction:column;justify-content:center;align-items:center}
.brand{font-size:1.5rem;font-weight:750}.brand .ed{color:#ff8a8a}.pick{display:block;margin-block:.5rem}.pick span{display:block;font-weight:650;margin-block-end:.35rem}.pick select{inline-size:100%;min-block-size:2.75rem;font:inherit;border-radius:.65rem;border:1px solid var(--edge);padding:.5rem .7rem;background:var(--button);color:var(--text)}.eyebrow{color:#76e5ef;font-size:.8rem;text-transform:uppercase;letter-spacing:.12em;margin:.25rem 0}
svg{inline-size:min(100%,16rem);block-size:auto;overflow:hidden}.scan{animation:scan 3.5s linear infinite;animation-play-state:paused;opacity:.35}.live .scan{animation-play-state:running;opacity:1}
@keyframes scan{from{transform:translateY(-110px)}to{transform:translateY(110px)}}@media(prefers-reduced-motion:reduce){.scan{animation:none}}
.panel{padding:2.5rem;display:flex;flex-direction:column;justify-content:center;min-inline-size:0}h1{font-size:2rem;line-height:1.15;margin:.5rem 0 1rem;overflow-wrap:anywhere}h2{font-size:1.25rem;margin:.4rem 0}p{color:var(--muted);margin:.5rem 0 1rem;overflow-wrap:anywhere}
.btn{display:flex;align-items:center;justify-content:center;inline-size:100%;min-block-size:2.75rem;font:inherit;font-weight:650;border-radius:.65rem;border:1px solid var(--edge);padding:.6rem .9rem;background:var(--button);color:var(--text);margin-block:.5rem;cursor:pointer;text-align:center;text-decoration:none}
.btn.primary{background:var(--accent);color:var(--accent-text);border-color:var(--accent)}.btn:focus-visible,.pick select:focus-visible{outline:3px solid var(--text);outline-offset:3px}.btn:hover{border-color:var(--text)}
.note{font-size:.85rem}[hidden]{display:none!important}
@media(max-width:42rem){body{padding:.75rem}main{grid-template-columns:1fr}.visual{padding:1rem}.visual svg{inline-size:8rem}.panel{padding:1.25rem}h1{font-size:1.6rem}}`

const SCRIPT = String.raw`(() => {
  const main = document.querySelector('main')
  const on = main.dataset.passkeys === '1'
  const mode = main.dataset.mode
  const ask = main.dataset.ask === '1'
  const KEY = main.dataset.key
  const dec = (text) => { const s = text.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(s + '='.repeat((4 - s.length % 4) % 4)), (c) => c.charCodeAt(0)).buffer }
  const enc = (buffer) => { let s = ''; for (const byte of new Uint8Array(buffer)) s += String.fromCharCode(byte); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
  const remember = (value) => { try { if (value) localStorage.setItem(KEY, value); else localStorage.removeItem(KEY) } catch (_) {} }
  const known = () => { try { return localStorage.getItem(KEY) } catch (_) { return null } }
  const back = main.dataset.return.startsWith('/') && !main.dataset.return.startsWith('//') ? main.dataset.return : '/'
  const show = (name, message) => {
    for (const el of main.querySelectorAll('[data-state]')) el.hidden = el.dataset.state !== name
    for (const el of main.querySelectorAll('[data-message]')) el.hidden = el.dataset.message !== message
    document.body.classList.toggle('live', name === 'working')
    const heading = main.querySelector('[data-state="' + name + '"] h1'); if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }) }
  }
  const post = async (path, body) => {
    const response = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) })
    let data = null; try { data = await response.json() } catch (_) {}
    return { ok: response.ok, status: response.status, data }
  }
  const supported = async () => on && !!(window.PublicKeyCredential && navigator.credentials && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false))
  const enroll = async () => {
    show('working')
    try {
      const begun = await post(main.dataset.registerOptions)
      if (!begun.ok) return show('offer', 'failed')
      const o = begun.data.options
      const credential = await navigator.credentials.create({ publicKey: { ...o, challenge: dec(o.challenge), user: { ...o.user, id: dec(o.user.id) }, excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: dec(c.id) })) } })
      const r = credential.response
      const done = await post(main.dataset.registerVerify, { challengeId: begun.data.challengeId, label: main.dataset.deviceName, response: { id: credential.id, rawId: enc(credential.rawId), type: credential.type, authenticatorAttachment: credential.authenticatorAttachment || undefined, clientExtensionResults: credential.getClientExtensionResults(), response: { clientDataJSON: enc(r.clientDataJSON), attestationObject: enc(r.attestationObject), transports: r.getTransports ? r.getTransports() : [] } } })
      if (!done.ok) return show('offer', 'failed')
      remember('enrolled'); show('done')
    } catch (error) { show('offer', error && error.name === 'NotAllowedError' ? 'cancelled' : 'failed') }
  }
  const signIn = async () => {
    show('working')
    try {
      const begun = await post(main.dataset.loginOptions)
      if (!begun.ok) return show('problem', 'refused')
      const o = begun.data.options
      const credential = await navigator.credentials.get({ publicKey: { ...o, challenge: dec(o.challenge), allowCredentials: (o.allowCredentials || []).map((c) => ({ ...c, id: dec(c.id) })) } })
      const r = credential.response
      const done = await post(main.dataset.loginVerify, { challengeId: begun.data.challengeId, response: { id: credential.id, rawId: enc(credential.rawId), type: credential.type, authenticatorAttachment: credential.authenticatorAttachment || undefined, clientExtensionResults: credential.getClientExtensionResults(), response: { clientDataJSON: enc(r.clientDataJSON), authenticatorData: enc(r.authenticatorData), signature: enc(r.signature), userHandle: r.userHandle ? enc(r.userHandle) : undefined } } })
      if (done.ok) return location.assign(back)
      if (done.status === 401) remember(null)
      show('problem', 'refused')
    } catch (error) { show('problem', error && error.name === 'NotAllowedError' ? 'cancelled' : 'refused') }
  }
  main.addEventListener('click', (event) => {
    const el = event.target.closest('[data-do]'); if (!el) return
    const action = el.dataset.do
    if (action === 'enroll') enroll()
    else if (action === 'decline') { remember('declined'); location.assign(back) }
    else if (action === 'continue') location.assign(back)
    else if (action === 'sign-in') signIn()
  })
  supported().then((yes) => {
    if (mode === 'offer') {
      if (!yes) return location.replace(back)
      if (!ask && known()) return location.replace(back)
      return show('offer')
    }
    if (yes && known() === 'enrolled') return show('returning')
    if (on && !yes) show('first', 'notSupported')
  })
})()`

// Sends the browser to the college login with the chosen person as the login hint. The page's policy forbids form posts, so this is a script.
const PICK_SCRIPT = `document.querySelectorAll('[data-pick-go]').forEach(function(b){b.addEventListener('click',function(){var s=b.parentNode.querySelector('[data-pick-select]');location.href=b.getAttribute('data-college')+'&login_hint='+encodeURIComponent(s.value)})})`

/** The page. `passkeys` is whether this platform has face unlock; `mode` is 'offer' straight after the college login. */
export const loginPage = ({ returnTo, available = true, passkeys = false, mode = 'signin', ask = false, language = 'en-US', nonce = newNonce(), people = [] } = {}) => {
  const m = MESSAGES[language] ?? MESSAGES['en-US']
  const back = safeReturnTo(returnTo)
  const college = `/v1/platform/auth/login?returnTo=${encodeURIComponent(back)}`
  const collegeButton = available ? `<a class="btn primary" href="${escape(college)}">${escape(m.college)}</a>` : ''
  // With the simulated sign-in (this machine only) the server offers its list of people; the button then becomes a drop-down of them.
  const picker = `<label class="pick"><span>${escape(m.pickLabel)}</span><select data-pick-select>${people.map((person) => `<option value="${escape(person.login)}">${escape(`${person.name}${person.email && person.email !== person.name ? ` (${person.email})` : ''}${person.label ? ` - ${person.label}` : ''}`)}</option>`).join('')}</select></label><button type="button" class="btn primary" data-pick-go data-college="${escape(college)}">${escape(m.pickGo)}</button>`
  const login = available ? (people.length ? picker : collegeButton) : ''
  const collegeLink = available ? `<a class="btn" href="${escape(college)}">${escape(m.college)}</a>` : ''
  const brandHtml = escape(m.brand).replace(/Ed$/, '<span class="ed">Ed</span>')
  const msg = (id, text) => `<p data-message="${id}" role="status" hidden>${escape(text)}</p>`
  const messages = ['notSupported', 'cancelled', 'refused', 'failed'].map((id) => msg(id, m[id])).join('')
  const face = (id, rest) => `<section data-state="${id}" ${id === 'first' ? '' : 'hidden'}>${rest}</section>`
  return `<!doctype html>
<html lang="${language.slice(0, 2)}" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(m.title)} | ${escape(m.brand)}</title>
<style nonce="${nonce}">${STYLE}</style></head><body>
<main aria-labelledby="login-title" data-passkeys="${passkeys && available ? 1 : 0}" data-mode="${mode === 'offer' ? 'offer' : 'signin'}" data-ask="${ask ? 1 : 0}" data-return="${escape(back)}" data-key="${FACE_UNLOCK_KEY}" data-device-name="${escape(m.deviceName)}" data-register-options="/v1/platform/auth/passkey/register/options" data-register-verify="/v1/platform/auth/passkey/register/verify" data-login-options="/v1/platform/auth/passkey/login/options" data-login-verify="/v1/platform/auth/passkey/login/verify">
<section class="visual"><div class="brand">${brandHtml}</div><p class="eyebrow">${escape(m.eyebrow)}</p>
<svg viewBox="0 0 300 300" aria-hidden="true" focusable="false"><circle cx="150" cy="150" r="132" fill="none" stroke="#4d899e" stroke-dasharray="4 8"/><path d="${MESH}" fill="none" stroke="#72dce9" stroke-width=".65" opacity=".75"/><path d="M50 65V40H75 M225 40H250V65 M50 235V260H75 M225 260H250V235" stroke="#8aeaf2" stroke-width="2" fill="none"/><g class="scan"><path d="M50 150H250" stroke="#a2faff" stroke-width="2"/><path d="M50 142H250" stroke="#74dbe8" stroke-width="14" opacity=".12"/></g></svg>
<h2>${escape(m.visualTitle)}</h2><p>${escape(m.visualText)}</p><p class="note">${escape(m.visualNote)}</p></section>
<section class="panel"><p class="eyebrow">${escape(m.eyebrow)}</p>
${face('first', `<h1 id="login-title">${escape(available ? m.firstTitle : m.title)}</h1><p>${escape(available ? m.firstText : m.unavailable)}</p>${login}<p class="note">${escape(m.privacy)}</p>`)}
${passkeys && available ? `${face('offer', `<h1>${escape(m.offerTitle)}</h1><p>${escape(m.offerText)}</p><button type="button" class="btn primary" data-do="enroll">${escape(m.offerYes)}</button><button type="button" class="btn" data-do="decline">${escape(m.offerNo)}</button><p class="note">${escape(m.offerNote)}</p>`)}
${face('working', `<h1>${escape(m.working)}</h1>`)}
${face('done', `<h1>${escape(m.offerDone)}</h1><button type="button" class="btn primary" data-do="continue">${escape(m.continue)}</button>`)}
${face('returning', `<h1>${escape(m.backTitle)}</h1><button type="button" class="btn primary" data-do="sign-in">${escape(m.face)}</button>${collegeLink}<p class="note">${escape(m.faceNote)}</p>`)}
${face('problem', `<h1>${escape(m.problemTitle)}</h1>${login}<button type="button" class="btn" data-do="sign-in">${escape(m.tryAgain)}</button>`)}
${messages}` : ''}
</section></main>
${passkeys && available ? `<script nonce="${nonce}">${SCRIPT}</script>` : ''}
${people.length && available ? `<script nonce="${nonce}">${PICK_SCRIPT}</script>` : ''}
</body></html>`
}
