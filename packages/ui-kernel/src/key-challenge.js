import { html } from '@highered/shared-ui'

const COPY = {
  en: { title: 'Sign in to Atlas', account: 'Local default: Ian Admin', key: 'Administrator secret key', hint: 'Use the key issued to your administrator account.', signIn: 'Sign in', cancel: 'Cancel', retry: 'Sign in', gate: 'Administrator access required', checking: 'Checking your session…', busy: 'Checking your key…', invalid: 'Key not accepted. Check the key and administrator role, then try again.', unavailable: 'The platform could not verify access. Check its connection and configuration, then try again.', expired: 'Sign in again to continue.', required: 'Enter your administrator secret key.' },
  es: { title: 'Iniciar sesión en Atlas', account: 'Cuenta local predeterminada: Ian Admin', key: 'Clave secreta de administrador', hint: 'Use la clave emitida para su cuenta de administrador.', signIn: 'Iniciar sesión', cancel: 'Cancelar', retry: 'Iniciar sesión', gate: 'Se requiere acceso de administrador', checking: 'Comprobando su sesión…', busy: 'Comprobando su clave…', invalid: 'Clave no aceptada. Compruebe la clave y el rol de administrador e inténtelo de nuevo.', unavailable: 'La plataforma no pudo verificar el acceso. Compruebe la conexión y la configuración.', expired: 'Inicie sesión de nuevo para continuar.', required: 'Introduzca su clave secreta de administrador.' },
}
export const renderKeyChallenge = state => {
  const c = COPY[String(state.preferences?.language || state.locale).startsWith('es') ? 'es' : 'en']
  const challenge = state.atlasChallenge, busy = ['checking', 'submitting'].includes(challenge.status)
  return html`<main id="main" class="atlas-access-gate" tabindex="-1"><h1>Atlas</h1><p>${c.gate}</p>${!challenge.open ? html`<button type="button" class="btn btn--primary" data-action="atlas-auth-retry">${c.retry}</button>` : ''}</main>
  ${challenge.open ? html`<dialog class="atlas-auth-dialog" data-atlas-challenge aria-labelledby="atlas-auth-title" aria-describedby="atlas-auth-hint">
    <h1 id="atlas-auth-title">${c.title}</h1><p class="muted">${c.account}</p>
    <form data-form="atlas-key"><label for="atlas-secret-key">${c.key}</label><input id="atlas-secret-key" name="secretKey" aria-describedby="atlas-auth-hint${challenge.error ? ' atlas-auth-error' : ''}" aria-invalid="${Boolean(challenge.error)}" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="8192" required ${busy ? html`disabled` : ''}>
    <p id="atlas-auth-hint">${c.hint}</p>${busy ? html`<p role="status">${challenge.status === 'checking' ? c.checking : c.busy}</p>` : ''}
    ${challenge.error ? html`<p id="atlas-auth-error" role="alert">${c[challenge.error] || c.invalid}</p>` : ''}
    <div class="row"><button type="submit" class="btn btn--primary" ${busy ? html`disabled` : ''}>${c.signIn}</button><button type="button" class="btn" data-action="atlas-auth-cancel">${c.cancel}</button></div></form>
  </dialog>` : ''}`
}
