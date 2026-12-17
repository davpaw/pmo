import { FLOW_NODE_KINDS } from '@highered/flow-designer'

// Words for the add-a-step wizard (8.2.34), in en-US and es-US (G-036). The view holds no literal text. Nothing typed here is sent to a
// translation or model service, and Help me choose explains a question and never answers it (G-037).
const en = {
  title: 'Add a step',
  intro: 'Answer a few short questions, check them on the Review step, then add the step after the selected step. Nothing changes in the draft until you choose Submit on Review.',
  start: 'Start adding a step', resume: 'Continue adding a step', kept: 'Your answers are kept in this session only. Nothing has been added.',
  heading: 'New workflow step', submit: 'Add step',
  lLabel: 'Name', lKind: 'Kind', lOwner: 'Owner', lDescription: 'Description',
  qLabel: 'What is the step called?', qKind: 'What kind of step is it?', qOwner: 'Who does this step?', qDescription: 'What should the person doing it know?',
  hLabel: 'A short name, up to 120 characters. It appears on the canvas and in the outline.',
  hOwner: 'A person, role or office, up to 120 characters. You can leave it for later.',
  hDescription: 'Up to 500 characters. You can leave it for later.',
  reviewNote: 'Submitting adds this step to your draft after “{step}”. It is not sent to the registrar: the draft still needs its checks, a review and an approval before it can be activated.',
  helpLabel: 'The name is what people see on the canvas and in the outline, so say what happens in the step. This help does not choose a name for you.',
  helpKind: 'A task is work someone does. A decision splits the path. An approval waits for a person to approve. A notification tells someone. A record change updates a record and must sit behind an approval. Which fits is your decision.',
  helpOwner: 'The owner says who is responsible for doing the step. It is optional and can be changed later in the step inspector.',
  helpDescription: 'The description is guidance for whoever does the step. It is optional and can be changed later in the step inspector.',
  kinds: { start: 'Start', task: 'Task', decision: 'Decision', approval: 'Approval', notify: 'Notification', action: 'Record change', end: 'End' },
}
const es = {
  title: 'Agregar un paso',
  intro: 'Responda unas preguntas breves, revíselas en el paso de revisión y luego agregue el paso después del paso seleccionado. No cambia nada en el borrador hasta que elija Enviar en la revisión.',
  start: 'Empezar a agregar un paso', resume: 'Continuar agregando un paso', kept: 'Sus respuestas se conservan solo en esta sesión. No se ha agregado nada.',
  heading: 'Nuevo paso del flujo de trabajo', submit: 'Agregar paso',
  lLabel: 'Nombre', lKind: 'Tipo', lOwner: 'Responsable', lDescription: 'Descripción',
  qLabel: '¿Cómo se llama el paso?', qKind: '¿Qué tipo de paso es?', qOwner: '¿Quién hace este paso?', qDescription: '¿Qué debe saber quien lo hace?',
  hLabel: 'Un nombre corto, de hasta 120 caracteres. Aparece en el lienzo y en el esquema.',
  hOwner: 'Una persona, un rol o una oficina, hasta 120 caracteres. Puede dejarlo para después.',
  hDescription: 'Hasta 500 caracteres. Puede dejarla para después.',
  reviewNote: 'Al enviar se agrega este paso a su borrador después de «{step}». No se envía al registrador: el borrador aún necesita sus comprobaciones, una revisión y una aprobación antes de poder activarse.',
  helpLabel: 'El nombre es lo que la gente ve en el lienzo y en el esquema, así que diga qué ocurre en el paso. Esta ayuda no elige un nombre por usted.',
  helpKind: 'Una tarea es trabajo que alguien hace. Una decisión divide el camino. Una aprobación espera que una persona apruebe. Una notificación avisa a alguien. Un cambio de registro actualiza un registro y debe ir detrás de una aprobación. Cuál le conviene es decisión suya.',
  helpOwner: 'El responsable indica quién se encarga de hacer el paso. Es opcional y se puede cambiar después en el inspector del paso.',
  helpDescription: 'La descripción es una guía para quien hace el paso. Es opcional y se puede cambiar después en el inspector del paso.',
  kinds: { start: 'Inicio', task: 'Tarea', decision: 'Decisión', approval: 'Aprobación', notify: 'Notificación', action: 'Cambio de registro', end: 'Fin' },
}
export const STEP_MESSAGES = Object.freeze({ 'en-US': Object.freeze(en), 'es-US': Object.freeze(es) })
const language = (state) => state.preferences?.language ?? state.preferences?.locale ?? state.locale ?? globalThis.document?.documentElement?.lang ?? 'en'
export const stepLocaleOf = (state) => (String(language(state)).toLowerCase().startsWith('es') ? 'es-US' : 'en-US')
export const stepText = (locale, key) => STEP_MESSAGES[locale][key] ?? en[key]
export const stepKindLabel = (locale, kind) => STEP_MESSAGES[locale].kinds[kind] ?? en.kinds[kind] ?? kind
/** The review note for the step the new one will follow. */
export const stepReviewNote = (locale, after) => stepText(locale, 'reviewNote').replace('{step}', () => String(after ?? ''))
export const STEP_KIND_OPTIONS = Object.freeze([...FLOW_NODE_KINDS])
