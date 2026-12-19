import { LOGIN_PAGE_PATH, newNonce } from './login-page.js'

/**
 * The platform's own landing after logging out (3.4.16), used when the college sets no sign-out address (3.4.15).
 * It needs no session and shows nothing about the previous person. No script runs. The mascot is a CSS background over a
 * monogram, so a missing or failing image leaves the monogram and never a broken image. The content policy allows images only
 * from the mascot's own https origin.
 */
export const SIGNED_OUT_PATH = '/v1/platform/auth/signed-out'

export const signedOutHeaders = (nonce, mascotUrl = null) => Object.freeze({
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'content-security-policy': `default-src 'none'; img-src ${mascotUrl ? new URL(mascotUrl).origin : "'none'"}; style-src 'nonce-${nonce}'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`,
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
})

const MESSAGES = {
  'en-US': { title: 'Logged out', heading: 'You have been logged out', line: 'Your session has ended on this device.', again: 'Sign in again', school: 'Your college', mascot: 'The college mascot' },
  'es-US': { title: 'Sesión cerrada', heading: 'Cerraste la sesión', line: 'Tu sesión terminó en este dispositivo.', again: 'Iniciar sesión de nuevo', school: 'Tu institución', mascot: 'La mascota de la institución' },
}
const escape = (value) => String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch])
const SAFE_CSS_URL = /^https:\/\/[^"'\\<>()\s]+$/

const STYLE = `:root{--bg:#081324;--panel:#101d30;--line:#344a60;--text:#edf5ff;--muted:#bdcddd;--accent:#80e6ee;--accent-text:#071c2b;--edge:#54738b}
*{box-sizing:border-box}body{margin:0;min-block-size:100vh;display:grid;place-items:center;background:var(--bg);color:var(--text);font:1rem/1.55 system-ui,sans-serif;padding:1.5rem}
main{inline-size:min(100%,28rem);text-align:center;background:var(--panel);border:1px solid var(--line);border-radius:1.25rem;padding:2.5rem 1.5rem}
.mascot{inline-size:9rem;block-size:9rem;border-radius:50%;border:3px solid var(--edge);margin:0 auto 1rem;background-color:var(--accent);background-size:cover;background-position:center;display:grid;place-items:center;font-size:3.5rem;font-weight:700;color:var(--accent-text)}
.mascot.has{color:transparent}h1{margin:.25rem 0;font-size:1.5rem;line-height:1.2;overflow-wrap:anywhere}.school{margin:0 0 1.25rem;color:var(--muted);font-size:1.1rem;overflow-wrap:anywhere}.line{margin:0 0 1.5rem}
.btn{display:inline-flex;align-items:center;justify-content:center;min-block-size:2.75rem;padding:.6rem 1.5rem;border-radius:999px;background:var(--accent);color:var(--accent-text);font-weight:700;text-decoration:none}
.btn:focus-visible{outline:3px solid var(--text);outline-offset:3px}.brand{margin-block-start:1.5rem;color:var(--muted);font-size:.9rem}.brand .ed{color:#ff8a8a}
@media(max-width:42rem){body{padding:.75rem}main{padding:1.5rem 1rem}}`

/** @param {{ language?: string, schoolName?: string | null, mascotUrl?: string | null, mascotAlt?: string | null, nonce?: string }} options */
export const signedOutPage = ({ language = 'en-US', schoolName = null, mascotUrl = null, mascotAlt = null, nonce = newNonce() } = {}) => {
  const m = MESSAGES[language] ?? MESSAGES['en-US']
  const school = schoolName || m.school
  const image = mascotUrl && SAFE_CSS_URL.test(mascotUrl) ? mascotUrl : null
  const letter = [...school.trim()][0]?.toUpperCase() ?? ''
  const art = image
    ? `<div class="mascot has" role="img" aria-label="${escape(mascotAlt || m.mascot)}"><span aria-hidden="true">${escape(letter)}</span></div>`
    : `<div class="mascot" aria-hidden="true">${escape(letter)}</div>`
  return `<!doctype html>
<html lang="${language.slice(0, 2)}" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(m.title)} | higherEd</title>
<style nonce="${nonce}">${STYLE}${image ? `.mascot.has{background-image:url("${image}")}` : ''}</style></head><body>
<main aria-labelledby="out-title">${art}<h1 id="out-title">${escape(m.heading)}</h1><p class="school">${escape(school)}</p><p class="line">${escape(m.line)}</p>
<a class="btn" href="${LOGIN_PAGE_PATH}">${escape(m.again)}</a><div class="brand">higher<span class="ed">Ed</span></div></main>
</body></html>`
}
