/**
 * The local simulated provider's single-account entry; real provider sign-in is unchanged. This page is a plain string the dev proxy serves
 * without a bundler, so it carries the shared button's class names (the markup button() renders) instead of importing it.
 */
export const LOCAL_LOGIN_PAGE = `<!doctype html>
<html lang="en" data-theme="daylight"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in · Atlas</title><link rel="stylesheet" href="/src/login.css"></head>
<body class="atlas-login-page"><main class="atlas-login" aria-labelledby="login-title">
  <p class="eyebrow">HigherEd · Atlas</p><h1 id="login-title">Sign in</h1>
  <form action="/v1/platform/auth/login" method="get">
    <label for="login-account">Account</label><input id="login-account" value="Ian Admin" readonly autocomplete="off">
    <p class="muted">Institution administrator</p>
    <input type="hidden" name="login_hint" value="admin"><input type="hidden" name="returnTo" value="/#/atlas">
    <button type="submit" class="ds-button ds-button--primary">Sign in</button>
  </form><p class="atlas-login-note">Local demonstration sign-in. No password is required.</p>
</main></body></html>`

export const LOCAL_LOGIN_CSP = "default-src 'none'; style-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
