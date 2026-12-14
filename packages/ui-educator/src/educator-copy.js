import { createMessages, toHtml } from '@highered/shared-ui'

/** Whole messages for the Educator screens (G-036): ICU plurals, no sentence built from fragments, en-US and es-US. */
export const EDUCATOR_MESSAGES = {
  'en-US': {
    'classes.title': 'My classes',
    'classes.intro': 'The classes you teach this term. You see only your own classes and their rosters.',
    'classes.synthetic': 'Synthetic registrar data for the demo. A real roster will come from the registrar.',
    'classes.none': 'You do not teach any classes this term.',
    'classes.open': 'Open {title}',
    'classes.card': '{term} · {sections, plural, one {# section} other {# sections}} · {size, plural, one {# student} other {# students}}',
    'classes.selected': 'Selected',
    'roster.title': 'Roster for {title}',
    'roster.caption': 'Students in this class',
    'roster.colName': 'Student',
    'roster.colSection': 'Section',
    'roster.empty': 'Select a class to see its roster.',
    'roster.access': 'Read-only roster from the registrar',
    'roster.report': 'Report a roster problem',
    'roster.reportLabel': 'What is wrong with this roster?',
    'roster.reportSend': 'Send to the registrar',
    'setup.title': 'Teacher and class setup',
    'setup.intro': 'How this class is named on your screens. The roster itself belongs to the registrar and is not edited here.',
    'setup.none': 'Open a class first.',
    'setup.teacher': 'Teacher name',
    'setup.class': 'Class name',
    'setup.save': 'Save teacher and class',
    'setup.saved': 'Saved. The change is in the audit trail.',
    'setup.audit': 'Changes to this class',
    'setup.auditEmpty': 'No changes yet.',
    'audit.setup': 'Setup saved by {who}: {title}',
    'audit.report': 'Roster problem sent by {who}: {note}',
    'error.NOT_YOUR_CLASS': 'You can open only the classes you teach.',
    'error.SETUP_INVALID': 'Use 1 to 80 characters for the class name and for the teacher name.',
    'error.NOTE_INVALID': 'Say what is wrong with the roster, in 1 to 200 characters.',
  },
  'es-US': {
    'classes.title': 'Mis clases',
    'classes.intro': 'Las clases que enseña este período. Solo ve sus propias clases y sus listas.',
    'classes.synthetic': 'Datos sintéticos del registro para la demostración. Una lista real vendrá del registro académico.',
    'classes.none': 'No enseña ninguna clase este período.',
    'classes.open': 'Abrir {title}',
    'classes.card': '{term} · {sections, plural, one {# sección} other {# secciones}} · {size, plural, one {# estudiante} other {# estudiantes}}',
    'classes.selected': 'Seleccionada',
    'roster.title': 'Lista de {title}',
    'roster.caption': 'Estudiantes de esta clase',
    'roster.colName': 'Estudiante',
    'roster.colSection': 'Sección',
    'roster.empty': 'Seleccione una clase para ver su lista.',
    'roster.access': 'Lista de solo lectura del registro académico',
    'roster.report': 'Informar de un problema en la lista',
    'roster.reportLabel': '¿Qué está mal en esta lista?',
    'roster.reportSend': 'Enviar al registro académico',
    'setup.title': 'Configuración del docente y la clase',
    'setup.intro': 'Cómo se nombra esta clase en sus pantallas. La lista pertenece al registro académico y no se edita aquí.',
    'setup.none': 'Abra primero una clase.',
    'setup.teacher': 'Nombre del docente',
    'setup.class': 'Nombre de la clase',
    'setup.save': 'Guardar docente y clase',
    'setup.saved': 'Guardado. El cambio consta en el registro de auditoría.',
    'setup.audit': 'Cambios en esta clase',
    'setup.auditEmpty': 'Aún no hay cambios.',
    'audit.setup': 'Configuración guardada por {who}: {title}',
    'audit.report': 'Problema de lista enviado por {who}: {note}',
    'error.NOT_YOUR_CLASS': 'Solo puede abrir las clases que enseña.',
    'error.SETUP_INVALID': 'Use de 1 a 80 caracteres para el nombre de la clase y para el del docente.',
    'error.NOTE_INVALID': 'Diga qué está mal en la lista, en 1 a 200 caracteres.',
  },
}

const cache = new Map()
const messagesFor = (state) => {
  const preferences = state?.preferences ?? {}, key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(EDUCATOR_MESSAGES, preferences)) }
  return cache.get(key)
}
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
/** A message as plain text; views put it into html`...`, which escapes it once. */
export const educatorText = (state, id, values) => toHtml(messagesFor(state).message(id, values)).replace(/&(amp|lt|gt|quot|#39);/g, (_match, name) => ENTITIES[name])
export const errorText = (state, code) => (Object.hasOwn(EDUCATOR_MESSAGES['en-US'], `error.${code}`) ? educatorText(state, `error.${code}`) : String(code))
