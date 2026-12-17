// Words for the report-subscription wizard (8.2.31), in en-US and es-US (G-036). The view holds no literal text.
const en = {
  title: 'Request a report subscription change',
  intro: 'Answer four short questions, check them on the Review step, then send the request. Nothing is sent until you choose Submit on Review.',
  start: 'Start the request', continue: 'Continue the request', kept: 'Your answers are kept in this session only. Nothing has been sent.',
  summary: 'Your request so far',
  heading: 'Report subscription request',
  lReport: 'Report', lOperation: 'Change', lChannel: 'Delivery channel', lReason: 'Reason',
  qReport: 'Which published report is this about?', qOperation: 'Do you want to subscribe or unsubscribe?', qChannel: 'Where should the report be delivered?', qReason: 'Why are you asking for this change?',
  hReport: 'Use the report reference its owner gave you: letters, numbers, dots, dashes, colons or underscores, up to 100 characters.',
  hReason: 'At least 3 characters, up to 2000. The approver reads this.',
  subscribe: 'Subscribe', unsubscribe: 'Unsubscribe', inbox: 'In-app inbox', email: 'Email',
  errReport: 'Enter a valid report reference: start with a letter or number, then letters, numbers and . _ : - only, up to 100 characters.',
  errReason: 'Write a reason of at least 3 characters.',
  reviewNote: 'Submitting sends a request for approval. It does not start delivery: after it is approved you still execute it with its own confirmation, and the server checks that the report is published and the channel is permitted.',
  invalidReview: 'Check the report reference and the reason. Use Edit to correct them.',
  helpReport: 'The report reference identifies a published report. The server checks that it is published when the approved request runs. Published report discovery is not available here, so use the reference its owner supplied. This help does not pick a report for you.',
  helpOperation: 'Subscribe asks for the report to be delivered to you. Unsubscribe asks for delivery to stop. Both are requests that need approval. This help does not choose for you.',
  helpChannel: 'In-app inbox keeps the report inside this application. Email sends it to the address on your account, when the channel is permitted. Which one fits is your decision.',
  helpReason: 'The reason is what the approver reads. Say what the report is for and why the change helps. Approval alone does not start delivery.',
}
const es = {
  title: 'Solicitar cambio de suscripción a informe',
  intro: 'Responda cuatro preguntas breves, revíselas en el paso de revisión y luego envíe la solicitud. No se envía nada hasta que elija Enviar en la revisión.',
  start: 'Iniciar la solicitud', continue: 'Continuar la solicitud', kept: 'Sus respuestas se conservan solo en esta sesión. No se ha enviado nada.',
  summary: 'Su solicitud hasta ahora',
  heading: 'Solicitud de suscripción a informe',
  lReport: 'Informe', lOperation: 'Cambio', lChannel: 'Canal de entrega', lReason: 'Motivo',
  qReport: '¿De qué informe publicado se trata?', qOperation: '¿Quiere suscribirse o cancelar la suscripción?', qChannel: '¿Dónde se debe entregar el informe?', qReason: '¿Por qué solicita este cambio?',
  hReport: 'Use la referencia que le dio el responsable del informe: letras, números, puntos, guiones, dos puntos o guiones bajos, hasta 100 caracteres.',
  hReason: 'Al menos 3 caracteres y hasta 2000. La persona que aprueba lo lee.',
  subscribe: 'Suscribirse', unsubscribe: 'Cancelar suscripción', inbox: 'Bandeja de la aplicación', email: 'Correo electrónico',
  errReport: 'Escriba una referencia válida: empiece con una letra o un número y use solo letras, números y . _ : - hasta 100 caracteres.',
  errReason: 'Escriba un motivo de al menos 3 caracteres.',
  reviewNote: 'Al enviar se manda una solicitud de aprobación. No inicia la entrega: una vez aprobada, usted la ejecuta con su propia confirmación, y el servidor comprueba que el informe esté publicado y que el canal esté permitido.',
  invalidReview: 'Revise la referencia del informe y el motivo. Use Editar para corregirlos.',
  helpReport: 'La referencia identifica un informe publicado. El servidor comprueba que esté publicado cuando se ejecuta la solicitud aprobada. Aquí no se pueden buscar informes publicados, así que use la referencia del responsable. Esta ayuda no elige un informe por usted.',
  helpOperation: 'Suscribirse pide que el informe se le entregue. Cancelar la suscripción pide que la entrega se detenga. Ambas son solicitudes que necesitan aprobación. Esta ayuda no elige por usted.',
  helpChannel: 'La bandeja de la aplicación guarda el informe dentro de esta aplicación. El correo lo envía a la dirección de su cuenta, cuando el canal esté permitido. Cuál le conviene es decisión suya.',
  helpReason: 'El motivo es lo que lee quien aprueba. Diga para qué sirve el informe y por qué ayuda el cambio. La aprobación por sí sola no inicia la entrega.',
}
export const SUBSCRIPTION_MESSAGES = Object.freeze({ 'en-US': Object.freeze(en), 'es-US': Object.freeze(es) })
export const subscriptionLocale = (state) => (String(state.preferences?.language ?? state.preferences?.locale ?? 'en').toLowerCase().startsWith('es') ? 'es-US' : 'en-US')
export const subscriptionText = (state, key) => SUBSCRIPTION_MESSAGES[subscriptionLocale(state)][key]
