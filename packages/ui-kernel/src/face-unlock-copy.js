import { SHELL_MESSAGES } from './shell-copy.js'

// The Face unlock section on the Preferences page (3.4.11): whole messages, same keys in both languages.
// The device keeps the face; this section only lists the devices that can skip the college login and removes one.
Object.assign(SHELL_MESSAGES['en-US'], {
  'face.title': 'Face unlock',
  'face.intro': 'Devices that can sign you in with their own Face ID, Windows Hello or fingerprint, without the college login. Your face stays on the device; HigherEd keeps only a public key.',
  'face.loading': 'Loading your devices…',
  'face.empty': 'No device has face unlock yet. After you sign in with your college login, you are offered it on that device.',
  'face.failed': 'Your devices could not be loaded. Try again in a moment.',
  'face.retry': 'Try again',
  'face.listLabel': 'Devices with face unlock',
  'face.lastUsed': 'Last used {when}',
  'face.neverUsed': 'Not used yet',
  'face.remove': 'Remove {label}',
  'face.removed': 'Removed. That device needs the college login again.',
  'face.removeFailed': 'It was not removed. Try again.',
  'face.removeNote': 'Removing a device means it needs the college login again.',
  'face.turnOn': 'Turn on face unlock on this device',
  'face.turnOnNote': 'You sign in with your college login first, then your device asks you to confirm.',
})
Object.assign(SHELL_MESSAGES['es-US'], {
  'face.title': 'Desbloqueo facial',
  'face.intro': 'Dispositivos que pueden iniciar tu sesión con su propio Face ID, Windows Hello o huella, sin el inicio de sesión de la institución. Tu rostro se queda en el dispositivo; HigherEd solo guarda una clave pública.',
  'face.loading': 'Cargando tus dispositivos…',
  'face.empty': 'Ningún dispositivo tiene desbloqueo facial. Después de iniciar sesión con tu institución, se te ofrece en ese dispositivo.',
  'face.failed': 'No se pudieron cargar tus dispositivos. Vuelve a intentarlo dentro de un momento.',
  'face.retry': 'Reintentar',
  'face.listLabel': 'Dispositivos con desbloqueo facial',
  'face.lastUsed': 'Último uso: {when}',
  'face.neverUsed': 'Aún sin usar',
  'face.remove': 'Quitar {label}',
  'face.removed': 'Quitado. Ese dispositivo necesita de nuevo el inicio de sesión de la institución.',
  'face.removeFailed': 'No se quitó. Vuelve a intentarlo.',
  'face.removeNote': 'Si quitas un dispositivo, necesitará de nuevo el inicio de sesión de la institución.',
  'face.turnOn': 'Activar el desbloqueo facial en este dispositivo',
  'face.turnOnNote': 'Primero inicias sesión con tu institución y después tu dispositivo te pide que confirmes.',
})
