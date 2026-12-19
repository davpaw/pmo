import { createMessages } from '@highered/shared-ui'
import { readPreferences } from '@highered/shared-personalization'

/** Kernel copy only. Domain labels, records, rules and people stay with their owner. */
export const SHELL_MESSAGES = {
  'en-US': {
    pausedNote:'Changes are paused because the audit record failed verification. You can still read everything here.', outcomePass:'Pass', outcomeReview:'Needs review', outcomeNote:'Note',
    askPlaceholder:'Ask a question', labelWithState:'{label} ({state})', askLabel:'Ask or tell me anything', ask:'Ask', channels:'Channels', channelHint:'SMS and voice give the same answers. Approving there needs a one-time code.', web:'Web', sms:'SMS', voice:'Voice', viewAs:'View as', homeLogo:'HigherEd home', menu:'Menu', theme:'Theme', preferences:'Display preferences', language:'Language', textSize:'Text size', normalSize:'Normal', reduceMotion:'Reduce motion', debugMode:'Debug mode', uatMode:'UAT mode', copyUatCode:'Copy UAT screen code', displayMenu:'Display', 'displaySync.applied':'Your saved display settings are applied.', 'displaySync.saving':'Saving to your profile…', 'displaySync.saved':'Saved to your profile.', 'displaySync.failed':'Not saved to your profile. Your choice still applies here.',
    'theme.daylight':'Daylight','theme.midnight':'Midnight','theme.access':'High contrast',
    pausedTitle:'Changes are paused.', pausedMessage:'The audit record failed its integrity check. You can still read, and turn permissions off.', openRole:'Open {role}', operationsAlerted:'Operations has been alerted.', main:'Main', answerBlocked:'Answer blocked', answer:'Answer', youAsked:'You asked: “{utterance}”', dismiss:'Dismiss', close:'Close', prototype:'Prototype.', fixtureNotice:'Fixture data, no network. Nothing here changes a real record.', resetDemo:'Reset demo', demoPath:'Demo path', skip:'Skip to content',
    signInContinue:'Sign in to continue', signingIn:'Taking you to sign in…', logOut:'Log out', workspace:'Workspace', refresh:'Refresh session and records', signIn:'Sign in with your college', readOnly:'Read-only workspace. Evidence is supplied by the server.', askCollege:'Ask your college', readCurrent:'Read the current record.', submitExplanation:'Submit a request for the owning service to review. Approval and execution are separate.', readRecord:'Read record', submitRequest:'Submit request', noService:'No service was selected. Please describe the request more specifically.', serverResponse:'Server response', agentDraftTitle:'Drafted for review', agentDraftStatus:'Status: {status}', agentRationale:'Why', agentCitations:'What it read', agentLabel:'How it was drafted', agentReads:'Records read: {reads}', agentPrompt:'Prompt version {version}, {ms} ms', agentDeclinedTitle:'The agent declined', agentDeclinedNothing:'Nothing was drafted.', agentNotDraftedTitle:'Nothing was drafted', agentUnavailable:'The agent could not get an answer from its model.', agentRefused:'The rules that bound the agent refused its answer.', agentNotAllowed:'You are not allowed to ask this agent.', agentFailed:'The request did not complete.', agentModeLive:'Live model', agentModeRecorded:'Recorded response', details:'Details', notConnected:'This screen is not yet connected to a service.', connectedFooter:'Connected to the college platform. Permissions and changes are checked by the server.', furtherDetail:'Open the owning record for further detail.', notProvided:'Not provided', recordYes:'Yes', recordNo:'No', recordTable:'Table of records', emptyRecord:'Nothing on file.', showing:'Showing {shown} of {total} items. This display is incomplete.', yourAccount:'your account', yourRequest:'your request', yourSubmission:'your submission',
    'read.loading.title':'Loading {label}', 'read.loading.message':'This is still being read. Nothing is shown until it arrives.',
    'read.notLoaded.title':'{label} is not loaded yet','read.notLoaded.message':'The college has not published the data this needs, so nothing was checked. That is not an answer about you or your record.','read.notLoaded.action':'Ask the person who loads your college’s data to publish it. This screen shows it as soon as it is.',
    'read.empty.application':'No application has been submitted.','read.empty.offer':'No enrollment offer is on file.','read.empty.housing':'No housing request is on file.','read.empty.program':'No program with that name.','read.noResult.title':'{label} has nothing to show','read.noResult.message':'The data is loaded and there is nothing on file here.','read.noResult.action':'If you expected something, check with the office that owns it.',
    'read.partial.title':'{label} is incomplete','read.partial.message':'Some of the data behind this is not loaded. Totals and lists below may be short.','read.partial.missing':' Missing: {fields}.','read.partial.action':'Do not treat a missing figure as zero.',
    'read.notAvailable.title':'{label} is not available yet','read.notAvailable.message':'No service provides this data in this release.','read.notAvailable.action':'Nothing is wrong with your record.',
    'read.denied.title':'You cannot open {label}','read.denied.message':'Your role does not permit this.','read.denied.action':'Ask your administrator if you need access.',
    'read.expired.title':'{label} needs you to sign in again','read.expired.message':'Your session ended, so this was not read. You are still on this screen, and a reason you were writing is kept.','read.expired.action':'Sign in again, then continue.',
    'read.stepUp.title':'{label} needs a second confirmation','read.stepUp.message':'This needs the code we sent you before it can be read or changed. You are still on this screen.','read.stepUp.action':'Confirm with the code, then continue.',
    'read.failed.title':'{label} could not be read','read.failed.message':'The read failed, so this is not an answer about you or your record.','read.failed.action':'Try again in a moment.',
    'mobile.fallback.summary':'Open {screen}.','mobile.fallback.ask':'What should I know about {screen}?',
    'status.application.title':'Application status','status.application.term':'Term','status.application.program':'Intended program','status.application.submitted':'Submitted','status.application.documents':'Documents received','status.application.notFound':'No application is on file for this person.','status.application.readOnly':'This is a status read. It changes nothing and offers no decision.','status.stage.in-review':'In review','status.stage.admitted':'Admitted','status.stage.denied':'Not admitted','status.stage.waitlisted':'Waitlisted','status.stage.unknown':'Status recorded',
    'status.offer.title':'Enrollment offer','status.offer.status':'Offer','status.offer.deposit':'Deposit','status.offer.deadline':'Respond by','status.offer.tasks':'Onboarding tasks','status.offer.noTasks':'No onboarding tasks are open.','status.offer.texts':'Text reminders','status.offer.textsOn':'Opted in','status.offer.textsOff':'Not opted in','status.offer.noOffer':'No enrollment offer is on file for this person.','status.offer.readOnly':'This is a read. It does not accept, decline or change the offer.','status.offer.open':'Open','status.offer.accepted':'Accepted','status.offer.declined':'Declined','status.offer.expired':'Expired','status.offer.unknown':'Status recorded','status.task.open':'Open','status.task.completed':'Done','status.task.overdue':'Overdue','status.task.closed':'Closed','status.task.deposit':'Deposit','status.task.housing':'Housing','status.task.student-id':'Student ID','status.task.meal-plan':'Meal plan','status.task.other':'Task',
    'status.program.title':'Program','status.program.core':'Required courses','status.program.electives':'Elective options','status.program.revisions':'Open curriculum revisions','status.program.noProgram':'No program with that name.','status.program.readOnly':'This is a read of the published program. It changes no requirement and no one\'s record.',
    readInputsIntro:'Choose what to read. Leave a field empty to read your own record.', 'read.param.major':'Program name', 'read.param.revisionId':'Curriculum revision', 'read.param.subject':'Person (staff only)', 'read.param.accessReason':'Reason for reading about this person',
    'read.error.READ_PARAMETER_REQUIRED':'This is needed before the read.', 'read.error.READ_PARAMETER_INVALID':'This is not an allowed value.', 'read.error.READ_PARAMETER_TOO_SHORT':'This is too short.', 'read.error.READ_PARAMETER_TOO_LONG':'This is too long.', 'read.error.READ_PARAMETER_UNSUPPORTED':'This input is not accepted for this read.',
    thisScreen:'this screen', sessionEnded:'Your session ended.', secondConfirmation:'This needs a second confirmation.', signInAgain:' Sign in again to keep going.', confirmCode:' Confirm with the code we sent you to keep going.', stayOnScreen:'You stay on {screen}, and a reason you were writing is kept.', signedIn:'I have signed in again', confirmed:'I have confirmed',
  },
  'es-US': {
    pausedNote:'Los cambios están en pausa porque no se pudo verificar el registro de auditoría. Puedes seguir consultando la información.', outcomePass:'Aprobado', outcomeReview:'Requiere revisión', outcomeNote:'Nota',
    askPlaceholder:'Haz una pregunta', labelWithState:'{label} ({state})', askLabel:'Pregunta o dime lo que necesitas', ask:'Preguntar', channels:'Canales', channelHint:'SMS y voz ofrecen las mismas respuestas. Para aprobar por esos canales necesitas un código de un solo uso.', web:'Web', sms:'SMS', voice:'Voz', viewAs:'Ver como', homeLogo:'Inicio de HigherEd', menu:'Menú', theme:'Tema', preferences:'Preferencias de visualización', language:'Idioma', textSize:'Tamaño del texto', normalSize:'Normal', reduceMotion:'Reducir movimiento', debugMode:'Modo depuración', uatMode:'Modo UAT', copyUatCode:'Copiar código de pantalla UAT', displayMenu:'Pantalla', 'displaySync.applied':'Se aplicaron tus ajustes de pantalla guardados.', 'displaySync.saving':'Guardando en tu perfil…', 'displaySync.saved':'Guardado en tu perfil.', 'displaySync.failed':'No se guardó en tu perfil. Tu elección sigue vigente aquí.',
    'theme.daylight':'Claro','theme.midnight':'Medianoche','theme.access':'Alto contraste',
    pausedTitle:'Los cambios están en pausa.', pausedMessage:'El registro de auditoría no superó la comprobación de integridad. Puedes seguir leyendo y desactivar permisos.', openRole:'Abrir {role}', operationsAlerted:'Se ha avisado a Operaciones.', main:'Principal', answerBlocked:'Respuesta bloqueada', answer:'Respuesta', youAsked:'Preguntaste: «{utterance}»', dismiss:'Descartar', close:'Cerrar', prototype:'Prototipo.', fixtureNotice:'Datos de ejemplo, sin conexión a servicios. Nada aquí modifica un registro real.', resetDemo:'Restablecer demostración', demoPath:'Recorrido de demostración', skip:'Saltar al contenido',
    signInContinue:'Inicia sesión para continuar', signingIn:'Te llevamos a iniciar sesión…', logOut:'Cerrar sesión', workspace:'Espacio de trabajo', refresh:'Actualizar sesión y registros', signIn:'Inicia sesión con tu institución', readOnly:'Espacio de trabajo de solo lectura. El servidor proporciona la evidencia.', askCollege:'Pregunta a tu institución', readCurrent:'Consulta el registro actual.', submitExplanation:'Envía una solicitud para que la revise el servicio responsable. La aprobación y la ejecución son pasos distintos.', readRecord:'Consultar registro', submitRequest:'Enviar solicitud', noService:'No se seleccionó ningún servicio. Describe la solicitud con más detalle.', serverResponse:'Respuesta del servidor', agentDraftTitle:'Borrador para revisión', agentDraftStatus:'Estado: {status}', agentRationale:'Por qué', agentCitations:'Lo que leyó', agentLabel:'Cómo se redactó', agentReads:'Registros leídos: {reads}', agentPrompt:'Versión del prompt {version}, {ms} ms', agentDeclinedTitle:'El agente declinó', agentDeclinedNothing:'No se redactó nada.', agentNotDraftedTitle:'No se redactó nada', agentUnavailable:'El agente no obtuvo respuesta de su modelo.', agentRefused:'Las reglas que limitan al agente rechazaron su respuesta.', agentNotAllowed:'No tienes permiso para consultar a este agente.', agentFailed:'La solicitud no se completó.', agentModeLive:'Modelo en vivo', agentModeRecorded:'Respuesta grabada', details:'Detalles', notConnected:'Esta pantalla todavía no está conectada a un servicio.', connectedFooter:'Conectado a la plataforma de la institución. El servidor comprueba los permisos y los cambios.', furtherDetail:'Abre el registro responsable para ver más detalles.', notProvided:'No proporcionado', recordYes:'Sí', recordNo:'No', recordTable:'Tabla de registros', emptyRecord:'No hay datos en el expediente.', showing:'Se muestran {shown} de {total} elementos. Esta vista está incompleta.', yourAccount:'tu cuenta', yourRequest:'tu solicitud', yourSubmission:'tu envío',
    'read.loading.title':'Cargando {label}','read.loading.message':'La consulta sigue en curso. No se muestra nada hasta recibir el resultado.',
    'read.notLoaded.title':'{label} todavía no está disponible','read.notLoaded.message':'La institución no ha publicado los datos necesarios, por lo que no se ha comprobado nada. Esto no es una respuesta sobre ti ni sobre tu expediente.','read.notLoaded.action':'Pide a la persona responsable de cargar los datos que los publique. Esta pantalla los mostrará en cuanto estén disponibles.',
    'read.empty.application':'No se ha enviado ninguna solicitud.','read.empty.offer':'No hay ninguna oferta de inscripción en el expediente.','read.empty.housing':'No hay ninguna solicitud de vivienda en el expediente.','read.empty.program':'No hay ningún programa con ese nombre.','read.noResult.title':'{label} no tiene resultados','read.noResult.message':'Los datos están cargados y no hay nada en este expediente.','read.noResult.action':'Si esperabas un resultado, consulta con la oficina responsable.',
    'read.partial.title':'{label} está incompleto','read.partial.message':'Faltan algunos datos. Los totales y las listas pueden estar incompletos.','read.partial.missing':' Faltan: {fields}.','read.partial.action':'No interpretes un dato ausente como cero.',
    'read.notAvailable.title':'{label} todavía no está disponible','read.notAvailable.message':'Ningún servicio proporciona estos datos en esta versión.','read.notAvailable.action':'Esto no indica ningún problema en tu expediente.',
    'read.denied.title':'No puedes abrir {label}','read.denied.message':'Tu rol no lo permite.','read.denied.action':'Consulta con la administración si necesitas acceso.',
    'read.expired.title':'{label} requiere que vuelvas a iniciar sesión','read.expired.message':'La sesión terminó y no se consultaron los datos. Sigues en esta pantalla y se conserva el motivo que estabas escribiendo.','read.expired.action':'Inicia sesión de nuevo y continúa.',
    'read.stepUp.title':'{label} requiere una segunda confirmación','read.stepUp.message':'Necesitas el código que te enviamos antes de consultar o cambiar estos datos. Sigues en esta pantalla.','read.stepUp.action':'Confirma con el código y continúa.',
    'read.failed.title':'No se pudo consultar {label}','read.failed.message':'La consulta falló. Esto no es una respuesta sobre ti ni sobre tu expediente.','read.failed.action':'Vuelve a intentarlo dentro de un momento.',
    'mobile.fallback.summary':'Abrir {screen}.','mobile.fallback.ask':'¿Qué debo saber sobre {screen}?',
    'status.application.title':'Estado de la solicitud','status.application.term':'Período','status.application.program':'Programa previsto','status.application.submitted':'Enviada','status.application.documents':'Documentos recibidos','status.application.notFound':'No hay una solicitud registrada para esta persona.','status.application.readOnly':'Esta es una consulta de estado. No cambia nada ni ofrece ninguna decisión.','status.stage.in-review':'En revisión','status.stage.admitted':'Admitido','status.stage.denied':'No admitido','status.stage.waitlisted':'En lista de espera','status.stage.unknown':'Estado registrado',
    'status.offer.title':'Oferta de inscripción','status.offer.status':'Oferta','status.offer.deposit':'Depósito','status.offer.deadline':'Responder antes del','status.offer.tasks':'Tareas de incorporación','status.offer.noTasks':'No hay tareas de incorporación abiertas.','status.offer.texts':'Recordatorios por texto','status.offer.textsOn':'Aceptó recibirlos','status.offer.textsOff':'No los aceptó','status.offer.noOffer':'No hay una oferta de inscripción registrada para esta persona.','status.offer.readOnly':'Esta es una consulta. No acepta, rechaza ni cambia la oferta.','status.offer.open':'Abierta','status.offer.accepted':'Aceptada','status.offer.declined':'Rechazada','status.offer.expired':'Vencida','status.offer.unknown':'Estado registrado','status.task.open':'Abierta','status.task.completed':'Hecha','status.task.overdue':'Vencida','status.task.closed':'Cerrada','status.task.deposit':'Depósito','status.task.housing':'Vivienda','status.task.student-id':'Identificación estudiantil','status.task.meal-plan':'Plan de comidas','status.task.other':'Tarea',
    'status.program.title':'Programa','status.program.core':'Cursos obligatorios','status.program.electives':'Opciones de cursos optativos','status.program.revisions':'Revisiones curriculares abiertas','status.program.noProgram':'No hay un programa con ese nombre.','status.program.readOnly':'Esta es una consulta del programa publicado. No cambia ningún requisito ni el registro de nadie.',
    readInputsIntro:'Elige qué consultar. Deja un campo vacío para consultar tu propio registro.', 'read.param.major':'Nombre del programa', 'read.param.revisionId':'Revisión del currículo', 'read.param.subject':'Persona (solo personal)', 'read.param.accessReason':'Motivo para consultar a esta persona',
    'read.error.READ_PARAMETER_REQUIRED':'Esto es necesario antes de la consulta.', 'read.error.READ_PARAMETER_INVALID':'Este valor no está permitido.', 'read.error.READ_PARAMETER_TOO_SHORT':'Es demasiado corto.', 'read.error.READ_PARAMETER_TOO_LONG':'Es demasiado largo.', 'read.error.READ_PARAMETER_UNSUPPORTED':'Esta entrada no se acepta para esta consulta.',
    thisScreen:'esta pantalla', sessionEnded:'La sesión terminó.', secondConfirmation:'Se necesita una segunda confirmación.', signInAgain:' Inicia sesión de nuevo para continuar.', confirmCode:' Confirma con el código que te enviamos para continuar.', stayOnScreen:'Sigues en {screen} y se conserva el motivo que estabas escribiendo.', signedIn:'Ya he vuelto a iniciar sesión', confirmed:'Ya he confirmado',
  },
}

Object.assign(SHELL_MESSAGES['en-US'], {
  "error.ACCESS_REASON_REQUIRED.title": "Reason needed",
  "error.ACCESS_REASON_REQUIRED.message": "Opening or deciding on a student record needs a reason, and the student can see it.",
  "error.ACCESS_REASON_REQUIRED.action": "Add a short reason and continue.",
  "error.POLICY_DENIED.title": "Not allowed by policy",
  "error.POLICY_DENIED.message": "A rule blocks this action for your role.",
  "error.POLICY_DENIED.action": "Open the policy trace to see which rule applied.",
  "error.RATE_LIMITED.title": "Slow down for a moment",
  "error.RATE_LIMITED.message": "Too many requests were sent in a short time.",
  "error.RATE_LIMITED.action": "Wait a few seconds and try again.",
  "error.NOT_AVAILABLE.title": "Not available yet",
  "error.NOT_AVAILABLE.message": "This part of the platform is not connected yet.",
  "error.NOT_AVAILABLE.action": "Use the inbox or ask in plain language instead.",
  "error.LEDGER_INTEGRITY.title": "Changes are paused",
  "error.LEDGER_INTEGRITY.message": "The audit record failed its integrity check, so nothing that needs to be recorded can be saved or opened.",
  "error.LEDGER_INTEGRITY.action": "Operations must recover the record. Viewing still works.",
  "error.NOT_READY.title": "Not ready yet",
  "error.NOT_READY.message": "This step is not available in the current state.",
  "error.NOT_READY.action": "Check the status and try again.",
  "error.ACCESS_REASON_REQUIRED.flash": "Reason needed. Opening or deciding on a student record needs a reason, and the student can see it.",
  "error.POLICY_DENIED.flash": "Not allowed by policy. A rule blocks this action for your role.",
  "error.RATE_LIMITED.flash": "Slow down for a moment. Too many requests were sent in a short time.",
  "error.NOT_AVAILABLE.flash": "Not available yet. This part of the platform is not connected yet.",
  "error.LEDGER_INTEGRITY.flash": "Changes are paused. The audit record failed its integrity check, so nothing that needs to be recorded can be saved or opened.",
  "error.NOT_READY.flash": "Not ready yet. This step is not available in the current state."
})
Object.assign(SHELL_MESSAGES['es-US'], {
  "error.ACCESS_REASON_REQUIRED.title": "Se necesita un motivo",
  "error.ACCESS_REASON_REQUIRED.message": "Abrir un expediente estudiantil o decidir sobre él requiere un motivo que el estudiante puede ver.",
  "error.ACCESS_REASON_REQUIRED.action": "Añade un motivo breve y continúa.",
  "error.POLICY_DENIED.title": "La política no lo permite",
  "error.POLICY_DENIED.message": "Una regla impide esta acción para tu rol.",
  "error.POLICY_DENIED.action": "Abre la traza de políticas para ver qué regla se aplicó.",
  "error.RATE_LIMITED.title": "Espera un momento",
  "error.RATE_LIMITED.message": "Se enviaron demasiadas solicitudes en poco tiempo.",
  "error.RATE_LIMITED.action": "Espera unos segundos y vuelve a intentarlo.",
  "error.NOT_AVAILABLE.title": "Todavía no está disponible",
  "error.NOT_AVAILABLE.message": "Esta parte de la plataforma no está conectada todavía.",
  "error.NOT_AVAILABLE.action": "Usa la bandeja de entrada o pregunta con tus propias palabras.",
  "error.LEDGER_INTEGRITY.title": "Los cambios están en pausa",
  "error.LEDGER_INTEGRITY.message": "El registro de auditoría no superó la comprobación de integridad. No se puede guardar ni abrir nada que requiera registro.",
  "error.LEDGER_INTEGRITY.action": "Operaciones debe recuperar el registro. Las consultas siguen disponibles.",
  "error.NOT_READY.title": "Todavía no está listo",
  "error.NOT_READY.message": "Este paso no está disponible en el estado actual.",
  "error.NOT_READY.action": "Comprueba el estado y vuelve a intentarlo.",
  "error.ACCESS_REASON_REQUIRED.flash": "Se necesita un motivo. Abrir un expediente estudiantil o decidir sobre él requiere un motivo que el estudiante puede ver.",
  "error.POLICY_DENIED.flash": "La política no lo permite. Una regla impide esta acción para tu rol.",
  "error.RATE_LIMITED.flash": "Espera un momento. Se enviaron demasiadas solicitudes en poco tiempo.",
  "error.NOT_AVAILABLE.flash": "Todavía no está disponible. Esta parte de la plataforma no está conectada todavía.",
  "error.LEDGER_INTEGRITY.flash": "Los cambios están en pausa. El registro de auditoría no superó la comprobación de integridad. No se puede guardar ni abrir nada que requiera registro.",
  "error.NOT_READY.flash": "Todavía no está listo. Este paso no está disponible en el estado actual."
})

// The answer and change boxes (8.2.21): whole messages, same keys in both languages.
Object.assign(SHELL_MESSAGES['en-US'], {
  'boxes.group': 'Relevant to you now',
  'boxes.answer': 'Answer',
  'boxes.change': 'Change',
  'boxes.needsApproval': 'Needs approval',
  'boxes.examples': 'Example asks',
  'boxes.run': 'Run it',
  'boxes.explain': 'Explain',
  'boxes.different': 'This should be different',
  'boxes.explainAnswer': 'This box only shows you information. It changes nothing. I explain and suggest; you decide.',
  'boxes.explainChange': 'This is a change, so it needs approval. Run it asks for a proposal first, and nothing changes until you confirm it.',
  'boxes.confirm': 'Nothing has changed. This asks for a proposal that you review and confirm before anything is changed.',
  'boxes.send': 'Ask for a proposal',
  'boxes.cancel': 'Cancel',
  'boxes.noFeedback': 'Feedback is not set up here. Tell your product owner what should be different about this box.',
})
Object.assign(SHELL_MESSAGES['es-US'], {
  'boxes.group': 'Relevante para ti ahora',
  'boxes.answer': 'Respuesta',
  'boxes.change': 'Cambio',
  'boxes.needsApproval': 'Requiere aprobación',
  'boxes.examples': 'Preguntas de ejemplo',
  'boxes.run': 'Ejecutar',
  'boxes.explain': 'Explicar',
  'boxes.different': 'Esto debería ser distinto',
  'boxes.explainAnswer': 'Este cuadro solo te muestra información. No cambia nada. Yo explico y sugiero; tú decides.',
  'boxes.explainChange': 'Esto es un cambio, así que requiere aprobación. Ejecutar pide primero una propuesta, y nada cambia hasta que la confirmes.',
  'boxes.confirm': 'Nada ha cambiado. Esto pide una propuesta que revisas y confirmas antes de que se cambie algo.',
  'boxes.send': 'Pedir una propuesta',
  'boxes.cancel': 'Cancelar',
  'boxes.noFeedback': 'Los comentarios no están configurados aquí. Dile a tu responsable de producto qué debería ser distinto en este cuadro.',
})

export const shellPreferences = (state = {}) => state.preferences || readPreferences({ storage: null, browser: {}, institution: { ...state, language: state.language || state.locale || 'en-US' } })
const cache = new Map()
export const shellMessages = state => {
  const preferences = shellPreferences(state), key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(SHELL_MESSAGES, preferences)) }
  return cache.get(key)
}
export const shellMessage = (state, key, values) => shellMessages(state).message(key, values)
/**
 * A simple message (named values only, no plurals) as plain text, for a value that travels in an attribute or in an ask. A message
 * from shellMessage is escaped markup; this is the catalog text itself, in the person's language, filled in. Render it inside html``.
 */
export const shellText = (state, key, values = {}) => String((SHELL_MESSAGES[shellMessages(state).language] || {})[key] ?? SHELL_MESSAGES['en-US'][key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''))
/** Legacy word-returning read API. It remains plain data; rendering uses html. */
export const sourceText = (key, values = {}) => (SHELL_MESSAGES['en-US'][key] || key).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''))

export const shellError = (state, code, fallback) => Object.hasOwn(SHELL_MESSAGES['en-US'], `error.${code}.title`) ? Object.fromEntries(['title', 'message', 'action'].map(field => [field, shellMessage(state, `error.${code}.${field}`)])) : fallback
export const shellFlash = state => state.flash?.code && Object.hasOwn(SHELL_MESSAGES['en-US'], `error.${state.flash.code}.flash`) ? shellMessage(state, `error.${state.flash.code}.flash`) : state.flash?.text

// The mobile shell (8.2.8): whole messages, same keys in both languages.
Object.assign(SHELL_MESSAGES['en-US'], {
  'mobile.ai': 'Ask the assistant',
  'mobile.aiNote': 'The assistant explains and suggests. You decide, and nothing changes until you confirm it.',
  'mobile.cards': 'Summaries for you',
  'mobile.askCard': 'Ask about {card}',
  'mobile.openCard': 'Open {card}',
  'mobile.about': 'About: {card}',
  'mobile.withheld': 'Some summaries are not shown because your role cannot see them.',
})
Object.assign(SHELL_MESSAGES['es-US'], {
  'mobile.ai': 'Pregunta al asistente',
  'mobile.aiNote': 'El asistente explica y sugiere. Tú decides, y nada cambia hasta que lo confirmes.',
  'mobile.cards': 'Resúmenes para ti',
  'mobile.askCard': 'Preguntar sobre {card}',
  'mobile.openCard': 'Abrir {card}',
  'mobile.about': 'Sobre: {card}',
  'mobile.withheld': 'Algunos resúmenes no se muestran porque tu rol no puede verlos.',
})

// The left rail and the brand bar (8.2.16): whole messages, same keys in both languages.
Object.assign(SHELL_MESSAGES['en-US'], {
  'rail.portal': 'Opening portal',
  'rail.institution': 'University of Pittsburgh',
  'rail.session': 'Session tools',
  'cid.copy': 'Copy container ID {id}',
  'cid.copied': 'Copied container ID {id}',
})
Object.assign(SHELL_MESSAGES['es-US'], {
  'rail.portal': 'Portal de entrada',
  'rail.institution': 'Universidad de Pittsburgh',
  'rail.session': 'Herramientas de sesión',
  'cid.copy': 'Copiar el ID del contenedor {id}',
  'cid.copied': 'ID del contenedor copiado: {id}',
})

// The ask-first home (8.2.20): whole messages, same keys in both languages.
Object.assign(SHELL_MESSAGES['en-US'], {
  'asks.whatCanIDo': 'What can I do?',
  'asks.aboutPage': 'About this page',
  'asks.group': 'Quick asks',
  'asks.options': 'Things you can do',
  'asks.optionsTitle': 'You can',
  'asks.optionsLead': 'Choose one, or type your own ask. I explain and suggest; you decide.',
  'asks.none': 'There is nothing to do from here right now.',
  'asks.open': 'Open {screen}',
  'asks.openLine': 'This opens {screen}. Opening a screen changes nothing.',
  'asks.changeNote': 'May propose a change that you confirm',
  'asks.aboutTitle': 'About {screen}',
  'asks.aboutLine': 'You are on {screen}. I can explain what is here and suggest what to do next. You decide, and nothing changes until you confirm it.',
  'asks.aboutDecide': 'I only explain and suggest. You decide, and nothing changes until you confirm it.',
  'asks.aboutNone': 'There is nothing to do from this screen right now, so I have no suggestions.',
  'asks.placeholder': 'Ask anything, or choose a pill',
  'asks.send': 'Ask',
})
Object.assign(SHELL_MESSAGES['es-US'], {
  'asks.whatCanIDo': '¿Qué puedo hacer?',
  'asks.aboutPage': 'Acerca de esta página',
  'asks.group': 'Preguntas rápidas',
  'asks.options': 'Lo que puedes hacer',
  'asks.optionsTitle': 'Puedes',
  'asks.optionsLead': 'Elige una opción o escribe tu propia pregunta. Yo explico y sugiero; tú decides.',
  'asks.none': 'No hay nada que hacer desde aquí por ahora.',
  'asks.open': 'Abrir {screen}',
  'asks.openLine': 'Esto abre {screen}. Abrir una pantalla no cambia nada.',
  'asks.changeNote': 'Puede proponer un cambio que tú confirmas',
  'asks.aboutTitle': 'Acerca de {screen}',
  'asks.aboutLine': 'Estás en {screen}. Puedo explicar lo que hay aquí y sugerir qué hacer después. Tú decides, y nada cambia hasta que lo confirmes.',
  'asks.aboutDecide': 'Solo explico y sugiero. Tú decides, y nada cambia hasta que lo confirmes.',
  'asks.aboutNone': 'No hay nada que hacer desde esta pantalla por ahora, así que no tengo sugerencias.',
  'asks.placeholder': 'Pregunta algo o elige una opción',
  'asks.send': 'Preguntar',
})
