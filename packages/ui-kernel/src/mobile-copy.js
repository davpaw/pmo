/** Whole messages, keyed for translation. Domain labels remain owned by their existing views. */
export const MOBILE_MESSAGES = Object.freeze({
  en: {
    offline: 'You are offline. Previously shown records may be stale. No new request or decision can be sent.',
    refreshNeeded: 'The connection changed. Refresh your session and records before sending a request or decision.',
    uncertain: 'The connection was interrupted. The last submission may have reached the college. Check the current request before deciding again.',
    reconcile: 'I checked the current request',
    refreshed: 'Last checked: {time}',
    stale: 'Previously loaded data. This may be out of date.',
    refresh: 'Refresh session and records',
    busy: 'Waiting for the server. Keep this page open until the result is confirmed.',
    install: 'Install HigherEd',
    instructions: 'To install, open your browser menu or Share menu and choose Add to Home Screen or Install app.',
    ready: 'App shell ready for offline launch. College records are not saved for offline use.',
    unavailable: 'Offline app installation is unavailable. Continue online.',
    update: 'An app update is ready. Finish your current work, then close all app windows and reopen to update.',
    demoOffline: 'Offline demonstration. These are fixture records; no college submission or decision is recorded.',
    acknowledged: 'Current records checked. The earlier submission remains unconfirmed here; a new decision requires an explicit action.',
  },
  es: {
    offline: 'No tienes conexión. Los registros mostrados pueden estar desactualizados. No se pueden enviar solicitudes ni decisiones nuevas.',
    refreshNeeded: 'La conexión cambió. Actualiza la sesión y los registros antes de enviar una solicitud o decisión.',
    uncertain: 'Se interrumpió la conexión. El último envío puede haber llegado a la institución. Comprueba la solicitud actual antes de decidir de nuevo.',
    reconcile: 'He comprobado la solicitud actual',
    refreshed: 'Última comprobación: {time}',
    stale: 'Datos cargados anteriormente. Pueden estar desactualizados.',
    refresh: 'Actualizar sesión y registros',
    busy: 'Esperando al servidor. Mantén esta página abierta hasta que se confirme el resultado.',
    install: 'Instalar HigherEd',
    instructions: 'Para instalar, abre el menú del navegador o Compartir y elige Añadir a pantalla de inicio o Instalar aplicación.',
    ready: 'La aplicación está lista para abrirse sin conexión. Los registros de la institución no se guardan para uso sin conexión.',
    unavailable: 'La instalación sin conexión no está disponible. Continúa con conexión.',
    update: 'Hay una actualización disponible. Termina tu trabajo, cierra todas las ventanas de la aplicación y vuelve a abrirla para actualizar.',
    demoOffline: 'Demostración sin conexión. Son registros de ejemplo; no se registra ningún envío ni decisión en la institución.',
    acknowledged: 'Registros actuales comprobados. El envío anterior sigue sin confirmarse aquí; una nueva decisión requiere una acción explícita.',
  },
})
export const mobileMessage = (key, locale = 'en', values = {}) => {
  const messages = MOBILE_MESSAGES[String(locale).split('-')[0]] || MOBILE_MESSAGES.en
  return (messages[key] || MOBILE_MESSAGES.en[key] || key).replace(/\{(\w+)\}/g, (_match, name) => String(values[name] ?? ''))
}
export const checkedAt = (value, locale) => {
  if (!value || !Number.isFinite(Date.parse(value))) return ''
  try { return new Intl.DateTimeFormat(locale || undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) } catch { return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) }
}
