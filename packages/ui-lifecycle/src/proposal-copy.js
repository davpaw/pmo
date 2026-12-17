// Words for the lifecycle proposal wizard (8.2.32), in en-US and es-US (G-036). The view holds no literal text.
// Every field the governed actions can ask for has its own label, question and help here, so no sentence is built from pieces.
const en = {
  intro: 'This submits a proposal. Approval and execution are separate; the server checks the record revision again before changing anything. Answer a few short questions, check them on the Review step, then send the request. Nothing is sent until you choose Submit on Review.',
  start: 'Start the request', continue: 'Continue the request', kept: 'Your answers are kept in this session only. Nothing has been sent.',
  record: 'Record', recordNote: 'The record and its revision are fixed by this form and are sent with your answers.',
  reviewNote: 'Submitting sends a request for approval. It does not change the record: approval and execution are separate steps, and the server checks the record revision again before changing anything.',
  invalidReview: 'Check the reason and the record reference. Use Edit to correct them.',
  helpLabelNote: 'This help explains the question. It does not answer it for you.',
  lSubject: 'Person record reference', qSubject: 'Which person’s record is this about?', hSubject: 'Use the record reference from your lookup, up to 100 characters.',
  lAccess: 'Reason to access this record', qAccess: 'Why do you need to access this record?', hAccess: 'At least 3 characters, up to 500.',
  lReason: 'Reason', qReason: 'Why are you asking for this?', hReason: 'At least 3 characters, up to 2000. The approver reads this.',
  errReason: 'Write a reason of at least 3 characters.', errAccess: 'Write an access reason of at least 3 characters.',
  helpSubject: 'The server only shows the record you are allowed to see, and only for the reason you give. Use the record reference from your lookup. This help does not pick a record for you.',
  helpAccess: 'The access reason is recorded with the request. Say plainly why this record is needed. This help does not write it for you.',
  helpReason: 'The reason is what the approver reads. Say what you are asking for and why. Approval alone does not change the record.',
  helpReference: 'This is a reference the server looks up when the request is reviewed. Use the one shown on the record or given by its owner. This help does not pick one for you.',
  helpValue: 'The server checks this value when the request is reviewed. Use the value shown in your records. This help does not choose it for you.',
  helpChoice: 'Each option sends a different request, and every request still needs approval and a separate execution. Which one fits is your decision. This help does not choose for you.',
  refused: 'The request was not accepted. The server answered with the code {code}. Check your answers and try again.',
  RECORD_CHANGED: 'The record changed since this form was shown. Refresh the page, then check your answers and submit again.',
  NOT_READY: 'The record is not ready for a request right now. Refresh the page and try again.',
  ACCESS_REASON_REQUIRED: 'The record reference and the access reason must match the record you loaded. Use Edit to check them.',
  INVALID_INPUT: 'One of the answers is not valid. Use Edit to check them.',
  fields: {
    term: { label: 'Term code', question: 'Which term is this application for?', hint: 'Use the term code the admissions office gave you.', help: 'helpValue' },
    intendedMajor: { label: 'Intended program', question: 'Which program do you intend to study?', hint: 'Write the program name as you know it.', help: 'helpValue' },
    evidenceRef: { label: 'Evidence reference', question: 'Which evidence supports this request?', hint: 'Use the reference of evidence already on file.', help: 'helpReference' },
    loanId: { label: 'Loan reference', question: 'Which loan is this about?', hint: 'Use the loan reference shown on your aid record.', help: 'helpReference' },
    amount: { label: 'Requested amount (if reducing)', question: 'If you are reducing the loan, what amount do you want?', hint: 'Skip this unless you chose to reduce.', help: 'helpValue' },
    taskId: { label: 'Onboarding task reference', question: 'Which onboarding task is this about?', hint: 'Use the task reference shown on your checklist.', help: 'helpReference' },
    aidYear: { label: 'Aid year', question: 'Which aid year is this about?', hint: 'Use the aid year shown on the award, for example 2026-27.', help: 'helpValue' },
    deadline: { label: 'Offer deadline', question: 'What offer deadline are you requesting?', hint: 'Use a date such as 2030-12-05.', help: 'helpValue' },
    depositCents: { label: 'Deposit in cents', question: 'What deposit, in cents, are you requesting?', hint: 'Digits only: 50000 is 500 dollars.', help: 'helpValue' },
    sectionId: { label: 'Section reference', question: 'Which course section is this about?', hint: 'Use the section reference shown on the schedule.', help: 'helpReference' },
    operation: { label: 'Change', question: 'Do you want to add, drop or swap the section?', help: 'helpChoice' },
    decision: { label: 'Decision', question: 'What is your decision?', help: 'helpChoice' },
  },
  decisions: {
    respondLoan: { label: 'Decision', question: 'What is your decision on the loan?' },
    releaseAid: { label: 'Decision', question: 'Should the aid package be released or held?' },
    respondAid: { label: 'Decision', question: 'Do you accept or decline the whole aid package?' },
    decideApplication: { label: 'Recommendation', question: 'Which admissions decision do you recommend?' },
  },
  options: { accept: 'Accept', decline: 'Decline', reduce: 'Reduce', release: 'Release', hold: 'Hold', add: 'Add', drop: 'Drop', swap: 'Swap', admit: 'Admit', deny: 'Deny', waitlist: 'Waitlist', 'request-info': 'Request information' },
}
const es = {
  intro: 'Esto envía una propuesta. La aprobación y la ejecución son pasos separados; el servidor vuelve a comprobar la revisión del registro antes de modificar nada. Responda unas preguntas breves, revíselas en el paso de revisión y luego envíe la solicitud. No se envía nada hasta que elija Enviar en la revisión.',
  start: 'Iniciar la solicitud', continue: 'Continuar la solicitud', kept: 'Sus respuestas se conservan solo en esta sesión. No se ha enviado nada.',
  record: 'Registro', recordNote: 'El registro y su revisión los fija este formulario y se envían con sus respuestas.',
  reviewNote: 'Al enviar se manda una solicitud de aprobación. No modifica el registro: la aprobación y la ejecución son pasos separados, y el servidor vuelve a comprobar la revisión del registro antes de modificar nada.',
  invalidReview: 'Revise el motivo y la referencia del registro. Use Editar para corregirlos.',
  helpLabelNote: 'Esta ayuda explica la pregunta. No la responde por usted.',
  lSubject: 'Referencia del registro de persona', qSubject: '¿De qué persona es el registro?', hSubject: 'Use la referencia del registro de su consulta, hasta 100 caracteres.',
  lAccess: 'Motivo para acceder al registro', qAccess: '¿Por qué necesita acceder a este registro?', hAccess: 'Al menos 3 caracteres y hasta 500.',
  lReason: 'Motivo', qReason: '¿Por qué lo solicita?', hReason: 'Al menos 3 caracteres y hasta 2000. La persona que aprueba lo lee.',
  errReason: 'Escriba un motivo de al menos 3 caracteres.', errAccess: 'Escriba un motivo de acceso de al menos 3 caracteres.',
  helpSubject: 'El servidor solo muestra el registro que usted puede ver y solo por el motivo que indique. Use la referencia del registro de su consulta. Esta ayuda no elige un registro por usted.',
  helpAccess: 'El motivo de acceso queda registrado con la solicitud. Explique con claridad por qué necesita este registro. Esta ayuda no lo redacta por usted.',
  helpReason: 'El motivo es lo que lee quien aprueba. Diga qué solicita y por qué. La aprobación por sí sola no modifica el registro.',
  helpReference: 'Es una referencia que el servidor busca cuando se revisa la solicitud. Use la que aparece en el registro o la que le dio su responsable. Esta ayuda no elige una por usted.',
  helpValue: 'El servidor comprueba este valor cuando se revisa la solicitud. Use el valor que aparece en sus registros. Esta ayuda no lo elige por usted.',
  helpChoice: 'Cada opción envía una solicitud distinta, y toda solicitud necesita aprobación y una ejecución aparte. Cuál conviene es decisión suya. Esta ayuda no elige por usted.',
  refused: 'No se aceptó la solicitud. El servidor respondió con el código {code}. Revise sus respuestas e inténtelo de nuevo.',
  RECORD_CHANGED: 'El registro cambió desde que se mostró este formulario. Actualice la página, revise sus respuestas y envíe de nuevo.',
  NOT_READY: 'El registro no está listo para una solicitud en este momento. Actualice la página e inténtelo de nuevo.',
  ACCESS_REASON_REQUIRED: 'La referencia del registro y el motivo de acceso deben coincidir con el registro cargado. Use Editar para revisarlos.',
  INVALID_INPUT: 'Una de las respuestas no es válida. Use Editar para revisarlas.',
  fields: {
    term: { label: 'Código del período', question: '¿Para qué período es esta solicitud?', hint: 'Use el código de período que le dio la oficina de admisiones.', help: 'helpValue' },
    intendedMajor: { label: 'Programa previsto', question: '¿Qué programa piensa estudiar?', hint: 'Escriba el nombre del programa como lo conoce.', help: 'helpValue' },
    evidenceRef: { label: 'Referencia de evidencia', question: '¿Qué evidencia respalda esta solicitud?', hint: 'Use la referencia de una evidencia que ya esté en el expediente.', help: 'helpReference' },
    loanId: { label: 'Referencia del préstamo', question: '¿De qué préstamo se trata?', hint: 'Use la referencia del préstamo que aparece en su registro de ayuda.', help: 'helpReference' },
    amount: { label: 'Importe al reducir', question: 'Si reduce el préstamo, ¿qué importe quiere?', hint: 'Omita esto salvo que haya elegido reducir.', help: 'helpValue' },
    taskId: { label: 'Referencia de tarea', question: '¿De qué tarea de incorporación se trata?', hint: 'Use la referencia de tarea que aparece en su lista.', help: 'helpReference' },
    aidYear: { label: 'Año de ayuda', question: '¿De qué año de ayuda se trata?', hint: 'Use el año de ayuda que aparece en la adjudicación, por ejemplo 2026-27.', help: 'helpValue' },
    deadline: { label: 'Fecha límite de oferta', question: '¿Qué fecha límite de oferta solicita?', hint: 'Use una fecha como 2030-12-05.', help: 'helpValue' },
    depositCents: { label: 'Depósito en centavos', question: '¿Qué depósito, en centavos, solicita?', hint: 'Solo dígitos: 50000 son 500 dólares.', help: 'helpValue' },
    sectionId: { label: 'Referencia de sección', question: '¿De qué sección del curso se trata?', hint: 'Use la referencia de sección que aparece en el horario.', help: 'helpReference' },
    operation: { label: 'Cambio', question: '¿Quiere agregar, eliminar o intercambiar la sección?', help: 'helpChoice' },
    decision: { label: 'Decisión', question: '¿Cuál es su decisión?', help: 'helpChoice' },
  },
  decisions: {
    respondLoan: { label: 'Decisión', question: '¿Cuál es su decisión sobre el préstamo?' },
    releaseAid: { label: 'Decisión', question: '¿Se debe liberar o retener el paquete de ayuda?' },
    respondAid: { label: 'Decisión', question: '¿Acepta o rechaza el paquete de ayuda completo?' },
    decideApplication: { label: 'Recomendación', question: '¿Qué decisión de admisión recomienda?' },
  },
  options: { accept: 'Aceptar', decline: 'Rechazar', reduce: 'Reducir', release: 'Liberar', hold: 'Retener', add: 'Agregar', drop: 'Eliminar', swap: 'Intercambiar', admit: 'Admitir', deny: 'Denegar', waitlist: 'Lista de espera', 'request-info': 'Solicitar información' },
}
export const PROPOSAL_MESSAGES = Object.freeze({ 'en-US': Object.freeze(en), 'es-US': Object.freeze(es) })
export const proposalLocale = (state) => (String(state?.preferences?.language ?? state?.preferences?.locale ?? 'en').toLowerCase().startsWith('es') ? 'es-US' : 'en-US')
export const proposalMessages = (state) => PROPOSAL_MESSAGES[proposalLocale(state)]
export const proposalText = (state, key) => proposalMessages(state)[key]
/** The words for one field of one action: its decision wording when it is the decision, otherwise the field's own. */
export const fieldCopy = (state, actionId, name) => {
  const messages = proposalMessages(state), own = messages.fields[name] ?? { label: name, question: name, help: 'helpValue' }
  return name === 'decision' ? { ...own, ...(messages.decisions[actionId] ?? {}) } : own
}
