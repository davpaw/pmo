import { createFormatters, createMessages, toHtml } from '@highered/shared-ui'

/**
 * Whole messages for the registrar Enrollment screen (G-036). Nothing on the screen is built from sentence fragments:
 * each message takes its values (names, labels, counts, formatted money and dates) whole. Names, hold labels, owners,
 * programs and terms are records and are shown as held. English and Spanish carry the same keys.
 */
export const ENROLLMENT_MESSAGES = {
  'en-US': {
    'title': 'Enrollment',
    'intro': '{program}, {term}. Holds are kept apart from a student’s stage so the cause and owner stay clear.',
    'switch.label': 'Program and term',
    'switch.program': 'Program',
    'switch.term': 'Term',
    'filter.holdsOnly': 'Show only students with a hold',
    'filter.summary': '{count, plural, =0 {No hold is open in this program and term.} one {# hold is open in this program and term.} other {# holds are open in this program and term.}}',
    'stats.label': 'Counts for the chosen program and term',
    'stat.seats': 'Seats left',
    'stat.seatsOf': 'of {total}',
    'stat.notLoaded': 'Not loaded',
    'stat.offers': 'Offers out',
    'stat.waitlisted': 'Waitlisted',
    'stat.enrolled': 'Enrolled',
    'stat.registered': 'Registered',
    'seats.notLoaded': 'Seats for this program and term have not been loaded, so no seat count is shown.',
    'define.title': 'What these words mean',
    'define.seats': 'Seats in this program and term that no offer has taken yet.',
    'define.offers': 'Students who are admitted and have an offer, but whose matriculation checklist is not finished.',
    'define.waitlisted': 'Students who meet the rules while every seat is already offered.',
    'define.enrolled': 'Students whose matriculation checklist is finished. They can register unless a hold blocks it.',
    'define.registered': 'Students who have chosen their first-term schedule.',
    'notLoaded.title': 'Enrollment data not loaded',
    'notLoaded.body': 'No enrollment data has been loaded for {program}, {term}, so no count is shown. An empty screen here would not mean nobody is enrolled.',
    'pipeline.title': 'Pipeline',
    'pipeline.empty': 'Nobody has been admitted yet.',
    'pipeline.noHolds': 'No student in this program and term has an open hold.',
    'stage.admitted': 'Admitted',
    'stage.waitlisted': 'Waitlisted',
    'stage.enrolled': 'Enrolled',
    'stage.registered': 'Registered',
    'stage.declined': 'Offer declined',
    'checklist.count': 'Checklist: {done} of {total} items done',
    'checklist.items': 'Checklist items for {name}',
    'checklist.done': 'Done',
    'checklist.open': 'Open',
    'checklist.owner': 'Owner: {owner}',
    'item.offer': 'Accept the offer and pay the {deposit} deposit',
    'item.aid': 'Decide on the aid offer',
    'item.health': 'Send the health form (staff only see that it arrived)',
    'item.orientation': 'Sign up for orientation',
    'owner.student': 'The student',
    'hold.summary': 'Hold: {label}. Owner: {owner}. The student cannot register until it is cleared.',
    'hold.ownerNone': 'not recorded',
    'hold.age': '{count, plural, =0 {Placed today} one {Open for # day} other {Open for # days}}',
    'hold.ageUnknown': 'Age not recorded',
    'hold.readonly': 'This hold belongs to {owner}. Only that office can clear it, so there is no clear action here.',
    'reason.label': 'Reason for clearing (the student sees it)',
    'reason.draft': 'Draft a reason from the evidence on file',
    'reason.draftNote': 'A draft is only text in the box. Edit it as you need. Nothing is cleared until you confirm on the next step.',
    'reason.review': 'Review before clearing',
    'draft.text': 'Cleared after reviewing the evidence on file for “{label}”. The matriculation checklist is {done} of {total} items done.',
    'error.reason': 'Write a reason of at least 3 characters. The student sees it.',
    'error.effect': 'Tick the box to confirm the effect before the hold is cleared.',
    'error.unavailable': 'This hold can no longer be cleared from here. Check the pipeline and try again.',
    'confirm.title': 'Confirm clearing the hold for {name}',
    'confirm.reason': 'Your reason, as the student will see it',
    'confirm.effect': 'Clearing “{label}” removes the hold and the college treats it as resolved. {name} can then register. Your reason is shown to the student and recorded in the audit log.',
    'confirm.checkbox': 'I have read the effect above and confirm it.',
    'confirm.submit': 'Clear the hold',
    'confirm.back': 'Back to edit the reason',
    'assistant.title': 'Students blocked from registering',
    'assistant.none': 'No student is blocked by a hold.',
    'assistant.line': '{name}: {label}. Owner: {owner}.',
    'assistant.lineOther': '{name}: {label}. Owner: {owner}. Read only here.',
    'assistant.note': 'The assistant only reads. You clear a hold yourself, with a reason, on the Enrollment screen.',
    'assistant.open': 'Open Enrollment',
  },
  'es-US': {
    'title': 'Matrícula',
    'intro': '{program}, {term}. Las retenciones se muestran aparte de la etapa del estudiante para que la causa y el responsable queden claros.',
    'switch.label': 'Programa y período',
    'switch.program': 'Programa',
    'switch.term': 'Período',
    'filter.holdsOnly': 'Mostrar solo estudiantes con una retención',
    'filter.summary': '{count, plural, =0 {No hay ninguna retención abierta en este programa y período.} one {Hay # retención abierta en este programa y período.} other {Hay # retenciones abiertas en este programa y período.}}',
    'stats.label': 'Cifras del programa y período elegidos',
    'stat.seats': 'Cupos disponibles',
    'stat.seatsOf': 'de {total}',
    'stat.notLoaded': 'No cargado',
    'stat.offers': 'Ofertas enviadas',
    'stat.waitlisted': 'En lista de espera',
    'stat.enrolled': 'Matriculados',
    'stat.registered': 'Inscritos',
    'seats.notLoaded': 'Los cupos de este programa y período no se han cargado, por lo que no se muestra la cifra.',
    'define.title': 'Qué significan estas palabras',
    'define.seats': 'Cupos de este programa y período que ninguna oferta ha ocupado todavía.',
    'define.offers': 'Estudiantes admitidos con una oferta, cuya lista de matriculación aún no está terminada.',
    'define.waitlisted': 'Estudiantes que cumplen las reglas mientras todos los cupos ya están ofrecidos.',
    'define.enrolled': 'Estudiantes con la lista de matriculación terminada. Pueden inscribirse salvo que una retención lo impida.',
    'define.registered': 'Estudiantes que ya eligieron su horario del primer período.',
    'notLoaded.title': 'Datos de matrícula no cargados',
    'notLoaded.body': 'No se han cargado datos de matrícula para {program}, {term}, por lo que no se muestra ninguna cifra. Una pantalla vacía aquí no significa que nadie esté matriculado.',
    'pipeline.title': 'Proceso',
    'pipeline.empty': 'Todavía no se ha admitido a nadie.',
    'pipeline.noHolds': 'Ningún estudiante de este programa y período tiene una retención abierta.',
    'stage.admitted': 'Admitido',
    'stage.waitlisted': 'En lista de espera',
    'stage.enrolled': 'Matriculado',
    'stage.registered': 'Inscrito',
    'stage.declined': 'Oferta rechazada',
    'checklist.count': 'Lista: {done} de {total} elementos hechos',
    'checklist.items': 'Elementos de la lista de {name}',
    'checklist.done': 'Hecho',
    'checklist.open': 'Pendiente',
    'checklist.owner': 'Responsable: {owner}',
    'item.offer': 'Aceptar la oferta y pagar el depósito de {deposit}',
    'item.aid': 'Decidir sobre la oferta de ayuda',
    'item.health': 'Enviar el formulario de salud (el personal solo ve que llegó)',
    'item.orientation': 'Inscribirse en la orientación',
    'owner.student': 'El estudiante',
    'hold.summary': 'Retención: {label}. Responsable: {owner}. El estudiante no puede inscribirse hasta que se elimine.',
    'hold.ownerNone': 'no registrado',
    'hold.age': '{count, plural, =0 {Puesta hoy} one {Abierta desde hace # día} other {Abierta desde hace # días}}',
    'hold.ageUnknown': 'Antigüedad no registrada',
    'hold.readonly': 'Esta retención pertenece a {owner}. Solo esa oficina puede eliminarla, por lo que aquí no hay acción para eliminarla.',
    'reason.label': 'Motivo para eliminarla (lo ve el estudiante)',
    'reason.draft': 'Redactar un motivo con la evidencia archivada',
    'reason.draftNote': 'Un borrador es solo texto en el cuadro. Edítelo como necesite. No se elimina nada hasta que confirme en el paso siguiente.',
    'reason.review': 'Revisar antes de eliminar',
    'draft.text': 'Eliminada tras revisar la evidencia archivada de «{label}». La lista de matriculación tiene {done} de {total} elementos hechos.',
    'error.reason': 'Escriba un motivo de al menos 3 caracteres. Lo ve el estudiante.',
    'error.effect': 'Marque la casilla para confirmar el efecto antes de eliminar la retención.',
    'error.unavailable': 'Esta retención ya no se puede eliminar desde aquí. Revise el proceso e inténtelo de nuevo.',
    'confirm.title': 'Confirmar la eliminación de la retención de {name}',
    'confirm.reason': 'Su motivo, tal como lo verá el estudiante',
    'confirm.effect': 'Al eliminar «{label}», se quita la retención y la universidad la da por resuelta. {name} podrá inscribirse. Su motivo se muestra al estudiante y queda en el registro de auditoría.',
    'confirm.checkbox': 'He leído el efecto anterior y lo confirmo.',
    'confirm.submit': 'Eliminar la retención',
    'confirm.back': 'Volver a editar el motivo',
    'assistant.title': 'Estudiantes que no pueden inscribirse',
    'assistant.none': 'Ningún estudiante está bloqueado por una retención.',
    'assistant.line': '{name}: {label}. Responsable: {owner}.',
    'assistant.lineOther': '{name}: {label}. Responsable: {owner}. Solo lectura aquí.',
    'assistant.note': 'El asistente solo lee. Usted elimina la retención, con un motivo, en la pantalla de Matrícula.',
    'assistant.open': 'Abrir Matrícula',
  },
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
/** Plain text of an escaped message, for places that escape once themselves (the assistant answer, the drafted reason). */
export const plainOf = (marker) => toHtml(marker).replace(/&(amp|lt|gt|quot|#39);/g, (_match, name) => ENTITIES[name])

const cache = new Map()
export const preferencesOf = (state) => state?.preferences ?? {}
const catalogFor = (state) => {
  const preferences = preferencesOf(state), key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(ENROLLMENT_MESSAGES, preferences)) }
  return cache.get(key)
}

/** A whole message as escaped markup, for templates. Missing translations fall back to English. */
export const say = (state) => (id, values) => catalogFor(state).message(id, values)
/** The same message as plain text. */
export const sayPlain = (state) => (id, values) => plainOf(catalogFor(state).message(id, values))

/** A number, a money amount or a date as plain text in the person's locale, to pass into a message as a value. */
export const formatText = (state) => {
  const f = createFormatters(preferencesOf(state))
  return Object.freeze({
    number: (value) => plainOf(f.number(value)),
    money: (value) => plainOf(f.currency(value, 'USD', { maximumFractionDigits: 0 })),
  })
}
