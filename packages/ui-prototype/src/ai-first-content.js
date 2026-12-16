// AI-first prototype (step 8.2.15): fixture content and the pure logic over it.
// Fixture data only. Strings are en-US and es-US; the view never builds a sentence from fragments.

export const LANGS = ['en', 'es']
export const tr = (value, lang) => (value && typeof value === 'object' ? (value[lang] ?? value.en) : value)

export const UI = {
  prototype: { en: 'Prototype', es: 'Prototipo' },
  aboutPage: { en: 'About this page', es: 'Acerca de esta página' },
  explain: { en: 'Explain', es: 'Explicar' },
  dismiss: { en: 'Dismiss', es: 'Descartar' },
  pageAi: { en: 'Page AI', es: 'IA de la página' },
  brand: { en: 'University of Pittsburgh', es: 'Universidad de Pittsburgh' },
  product: { en: 'HigherEd', es: 'HigherEd' },
  portal: { en: 'Opening portal', es: 'Portal de entrada' },
  preferences: { en: 'Preferences', es: 'Preferencias' },
  prefTheme: { en: 'Theme', es: 'Tema' },
  prefLang: { en: 'Language and direction', es: 'Idioma y dirección' },
  prefDisplay: { en: 'Display', es: 'Pantalla' },
  textSize: { en: 'Text size', es: 'Tamaño del texto' },
  motion: { en: 'Reduce motion', es: 'Reducir movimiento' },
  demoTools: { en: 'Demo tools', es: 'Herramientas de demostración' },
  stepOf: { en: 'Step {n} of {total}', es: 'Paso {n} de {total}' },
  review: { en: 'Review', es: 'Revisar' },
  reviewStep: { en: 'Review your answers', es: 'Revise sus respuestas' },
  back: { en: 'Back', es: 'Atrás' },
  next: { en: 'Next', es: 'Siguiente' },
  submit: { en: 'Submit', es: 'Enviar' },
  skip: { en: 'Skip for now', es: 'Omitir por ahora' },
  later: { en: 'Save and finish later', es: 'Guardar y terminar después' },
  helpChoose: { en: 'Help me choose', es: 'Ayúdeme a elegir' },
  required: { en: 'Required', es: 'Obligatorio' },
  optional: { en: 'Optional', es: 'Opcional' },
  edit: { en: 'Edit', es: 'Editar' },
  needed: { en: 'Needed', es: 'Falta' },
  notAnswered: { en: 'Not answered', es: 'Sin responder' },
  yes: { en: 'Yes', es: 'Sí' },
  errRequired: { en: 'Choose an answer to continue', es: 'Elija una respuesta para continuar' },
  errDistinct: { en: 'Choose a different residence', es: 'Elija otra residencia' },
  errMissing: { en: 'Some answers are needed', es: 'Faltan algunas respuestas' },
  sentTitle: { en: 'Request sent', es: 'Solicitud enviada' },
  toHome: { en: 'Back to home', es: 'Volver al inicio' },
  savedLater: { en: 'Saved for later', es: 'Guardado para después' },
  resume: { en: 'Continue', es: 'Continuar' },
  wizardAria: { en: 'Housing preferences', es: 'Preferencias de vivienda' },
  scaleHint: { en: '1 relaxed to 5 very tidy', es: '1 relajado a 5 muy ordenado' },
  menu: { en: 'Menu', es: 'Menú' },
  close: { en: 'Close', es: 'Cerrar' },
  nav: { en: 'Navigation', es: 'Navegación' },
  scenario: { en: 'Session scenario', es: 'Escenario de sesión' },
  mode: { en: 'Mode', es: 'Modo' },
  modeDemo: { en: 'Demo', es: 'Demostración' },
  modeLive: { en: 'Live', es: 'En vivo' },
  uat: { en: 'UAT IDs', es: 'IDs de UAT' },
  language: { en: 'Language', es: 'Idioma' },
  direction: { en: 'Direction', es: 'Dirección' },
  ltr: { en: 'Left to right', es: 'De izquierda a derecha' },
  rtl: { en: 'Right to left', es: 'De derecha a izquierda' },
  askLabel: { en: 'Ask', es: 'Pregunte' },
  askPlaceholder: { en: 'Ask anything, or tap a pill', es: 'Pregunte lo que quiera o toque una opción' },
  askButton: { en: 'Ask', es: 'Preguntar' },
  whatCanIDo: { en: 'What can I do?', es: '¿Qué puedo hacer?' },
  youCan: { en: 'You can', es: 'Puede' },
  noMatch: { en: 'Not sure. Try one of these', es: 'No estoy seguro. Pruebe una de estas' },
  noOptions: { en: 'Nothing to do right now', es: 'Nada que hacer ahora' },
  answer: { en: 'Answer', es: 'Respuesta' },
  change: { en: 'Change · needs approval', es: 'Cambio · requiere aprobación' },
  examples: { en: 'Example asks', es: 'Ejemplos' },
  run: { en: 'Run it', es: 'Ejecutar' },
  different: { en: 'This should be different', es: 'Esto debería ser distinto' },
  noted: { en: 'Noted for the design review', es: 'Anotado para la revisión de diseño' },
  pinned: { en: 'Asked', es: 'Preguntado' },
  relevantNow: { en: 'Relevant now', es: 'Relevante ahora' },
  themeEditor: { en: 'Theme', es: 'Tema' },
  presets: { en: 'Presets', es: 'Temas predefinidos' },
  getLucky: { en: 'Get lucky', es: 'Probar suerte' },
  undo: { en: 'Undo', es: 'Deshacer' },
  reset: { en: 'Reset', es: 'Restablecer' },
  apply: { en: 'Apply', es: 'Aplicar' },
  accent: { en: 'Accent', es: 'Acento' },
  background: { en: 'Background', es: 'Fondo' },
  panel: { en: 'Panel', es: 'Panel' },
  text: { en: 'Text', es: 'Texto' },
  radius: { en: 'Radius', es: 'Radio' },
  density: { en: 'Density', es: 'Densidad' },
  scale: { en: 'Type scale', es: 'Escala de texto' },
  compact: { en: 'Compact', es: 'Compacta' },
  comfortable: { en: 'Comfortable', es: 'Cómoda' },
  spacious: { en: 'Spacious', es: 'Amplia' },
  contrast: { en: 'Contrast', es: 'Contraste' },
  contrastOk: { en: 'All checks pass', es: 'Todas las pruebas pasan' },
  contrastWarn: { en: 'Fails contrast', es: 'No cumple el contraste' },
  copied: { en: 'Copied', es: 'Copiado' },
  checks: {
    'text-on-background': { en: 'Text on background', es: 'Texto sobre fondo' },
    'text-on-panel': { en: 'Text on panel', es: 'Texto sobre panel' },
    'muted-on-panel': { en: 'Muted text on panel', es: 'Texto atenuado sobre panel' },
    'button-label': { en: 'Button label', es: 'Etiqueta de botón' },
    'accent-on-background': { en: 'Accent on background', es: 'Acento sobre fondo' },
    'accent-on-panel': { en: 'Accent on panel', es: 'Acento sobre panel' },
    'brand-red': { en: 'Brand red on bar', es: 'Rojo de marca en la barra' },
    'brand-red-bg': { en: 'Brand red on background', es: 'Rojo de marca sobre fondo' },
    'control-border': { en: 'Control border', es: 'Borde de control' },
  },
}

export const ROLES = {
  student: { label: { en: 'Student', es: 'Estudiante' }, person: 'Ariana Lee', approver: { en: 'your advisor', es: 'su asesor' } },
  advisor: { label: { en: 'Advisor', es: 'Asesor' }, person: 'Maya Chen', approver: { en: 'the registrar', es: 'el registro' } },
  registrar: { label: { en: 'Registrar', es: 'Registro' }, person: 'Sam Ortiz', approver: { en: 'the dean', es: 'el decano' } },
}
export const ROLE_IDS = Object.keys(ROLES)

export const NAV = {
  student: [['home', { en: 'Home', es: 'Inicio' }], ['schedule', { en: 'Schedule', es: 'Horario' }], ['registration', { en: 'Registration', es: 'Inscripción' }], ['aid', { en: 'Aid', es: 'Ayuda' }]],
  advisor: [['home', { en: 'Home', es: 'Inicio' }], ['advisees', { en: 'Advisees', es: 'Asesorados' }], ['overrides', { en: 'Overrides', es: 'Excepciones' }]],
  registrar: [['home', { en: 'Home', es: 'Inicio' }], ['sections', { en: 'Sections', es: 'Secciones' }], ['holds', { en: 'Holds', es: 'Retenciones' }], ['waitlists', { en: 'Waitlists', es: 'Listas de espera' }]],
}

/** Session scenarios: who is signed in and the facts that decide which boxes are relevant. */
export const SCENARIOS = [
  { id: 'student-default', role: 'student', label: { en: 'Student, registration week', es: 'Estudiante, semana de inscripción' }, facts: { hold: false, waitlist: true, needsOverride: false } },
  { id: 'student-hold', role: 'student', label: { en: 'Student with a hold', es: 'Estudiante con retención' }, facts: { hold: true, waitlist: false, needsOverride: true } },
  { id: 'advisor-default', role: 'advisor', label: { en: 'Advisor, busy week', es: 'Asesor, semana ocupada' }, facts: { overrides: 3, conflicts: 1 } },
  { id: 'advisor-quiet', role: 'advisor', label: { en: 'Advisor, quiet week', es: 'Asesor, semana tranquila' }, facts: { overrides: 0, conflicts: 0 } },
  { id: 'registrar-default', role: 'registrar', label: { en: 'Registrar, add/drop', es: 'Registro, altas y bajas' }, facts: { overflow: 2, holds: 26 } },
  { id: 'registrar-quiet', role: 'registrar', label: { en: 'Registrar, quiet', es: 'Registro, tranquilo' }, facts: { overflow: 0, holds: 0 } },
]
export const scenarioById = (id) => SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0]
export const firstScenarioFor = (role) => SCENARIOS.find((s) => s.role === role) ?? SCENARIOS[0]

const B = (id, role, kind, title, values, asks, result, when = () => true) => ({ id, role, kind, title, values, asks, result, when })
const V = (value, label) => ({ value, label })

/** Boxes. kind is "answer" or "change" (needs approval). `when(facts)` decides whether it is relevant now. */
export const BOXES = [
  B('schedule', 'student', 'answer', { en: 'Your fall schedule', es: 'Su horario de otoño' },
    [V('5', { en: 'classes', es: 'clases' }), V('15', { en: 'credits', es: 'créditos' })],
    [{ en: 'Show my schedule', es: 'Mostrar mi horario' }, { en: 'Which labs fit Tuesday?', es: '¿Qué laboratorios caben el martes?' }],
    { en: 'Showing 5 classes, 15 credits', es: 'Mostrando 5 clases, 15 créditos' }),
  B('open-seats', 'student', 'answer', { en: 'Open calculus sections', es: 'Secciones abiertas de cálculo' },
    [V('4', { en: 'open', es: 'abiertas' }), V('2', { en: 'fit your hours', es: 'caben en su horario' })],
    [{ en: 'Find an open calculus class', es: 'Buscar una clase de cálculo abierta' }, { en: 'What classes fit my work hours?', es: '¿Qué clases caben en mi horario de trabajo?' }],
    { en: 'MATH 121 Tue/Thu 10:00 has 6 seats', es: 'MATH 121 mar/jue 10:00 tiene 6 cupos' }),
  B('hold', 'student', 'answer', { en: 'A hold blocks registration', es: 'Una retención bloquea la inscripción' },
    [V({ currency: 120 }, { en: 'bursar hold', es: 'retención de tesorería' })],
    [{ en: 'Why do I have a hold?', es: '¿Por qué tengo una retención?' }, { en: 'How do I clear it?', es: '¿Cómo la elimino?' }],
    { en: 'Pay the balance to clear it today', es: 'Pague el saldo para eliminarla hoy' }, (f) => f.hold),
  B('waitlist', 'student', 'change', { en: 'Join the CHEM 201 waitlist', es: 'Unirse a la lista de espera de CHEM 201' },
    [V('3', { en: 'your position', es: 'su posición' })],
    [{ en: 'Join the waitlist', es: 'Unirme a la lista de espera' }, { en: 'What is my waitlist status?', es: '¿Cuál es mi estado en la lista de espera?' }],
    { en: 'Request sent', es: 'Solicitud enviada' }, (f) => f.waitlist),
  B('override', 'student', 'change', { en: 'Request a prerequisite override', es: 'Solicitar una excepción de prerrequisito' },
    [V('PHYS 201', { en: 'needs MATH 121', es: 'requiere MATH 121' })],
    [{ en: 'Request a prerequisite override', es: 'Solicitar una excepción de prerrequisito' }],
    { en: 'Request sent', es: 'Solicitud enviada' }, (f) => f.needsOverride),
  B('housing', 'student', 'change', { en: 'Tell us how you like to live', es: 'Cuéntenos cómo le gusta vivir' },
    [V('9', { en: 'quick questions', es: 'preguntas rápidas' })],
    [{ en: 'Start housing preferences', es: 'Iniciar preferencias de vivienda' }],
    { en: 'Housing request sent', es: 'Solicitud de vivienda enviada' }),
  B('swap', 'student', 'change', { en: 'Swap my chemistry lab', es: 'Cambiar mi laboratorio de química' },
    [V('2', { en: 'other labs open', es: 'otros laboratorios abiertos' })],
    [{ en: 'Swap my chemistry lab', es: 'Cambiar mi laboratorio de química' }],
    { en: 'Request sent', es: 'Solicitud enviada' }),

  B('overrides', 'advisor', 'change', { en: 'Override requests to review', es: 'Excepciones por revisar' },
    [V('3', { en: 'waiting', es: 'en espera' }), V('72 h', { en: 'oldest', es: 'la más antigua' })],
    [{ en: 'Review override requests', es: 'Revisar excepciones' }, { en: 'Approve the safe ones', es: 'Aprobar las seguras' }],
    { en: 'Approvals sent', es: 'Aprobaciones enviadas' }, (f) => f.overrides > 0),
  B('conflict', 'advisor', 'change', { en: 'Schedule conflict for Ariana Lee', es: 'Conflicto de horario de Ariana Lee' },
    [V('2', { en: 'classes overlap', es: 'clases se superponen' })],
    [{ en: 'Ask an advisor to review this conflict', es: 'Pedir a un asesor revisar este conflicto' }],
    { en: 'Proposal sent', es: 'Propuesta enviada' }, (f) => f.conflicts > 0),
  B('at-risk', 'advisor', 'answer', { en: 'Advisees at risk', es: 'Asesorados en riesgo' },
    [V('7', { en: 'advisees', es: 'asesorados' }), V('2', { en: 'new this week', es: 'nuevos esta semana' })],
    [{ en: 'Who is at risk?', es: '¿Quién está en riesgo?' }, { en: 'Who has not registered?', es: '¿Quién no se ha inscrito?' }],
    { en: 'Listing 7 advisees', es: 'Mostrando 7 asesorados' }),
  B('appointments', 'advisor', 'answer', { en: 'Today’s appointments', es: 'Citas de hoy' },
    [V('4', { en: 'today', es: 'hoy' }), V('1:30 PM', { en: 'next', es: 'siguiente' })],
    [{ en: 'Show today’s appointments', es: 'Mostrar las citas de hoy' }],
    { en: 'Next: Jordan Park, 1:30 PM', es: 'Siguiente: Jordan Park, 1:30 PM' }),

  B('holds', 'registrar', 'answer', { en: 'Holds blocking registration', es: 'Retenciones que bloquean la inscripción' },
    [V('26', { en: 'students', es: 'estudiantes' })],
    [{ en: 'Who is blocked from registering?', es: '¿Quién no puede inscribirse?' }],
    { en: 'Listing 26 students', es: 'Mostrando 26 estudiantes' }, (f) => f.holds > 0),
  B('overflow', 'registrar', 'change', { en: 'Waitlist longer than the section can absorb', es: 'Lista de espera mayor que la sección' },
    [V('2', { en: 'sections', es: 'secciones' }), V('31', { en: 'waiting', es: 'en espera' })],
    [{ en: 'Open a second section', es: 'Abrir una segunda sección' }, { en: 'Raise the seat cap', es: 'Subir el cupo' }],
    { en: 'Proposal sent', es: 'Propuesta enviada' }, (f) => f.overflow > 0),
  B('sections', 'registrar', 'answer', { en: 'Sections this term', es: 'Secciones este período' },
    [V('723', { en: 'sections', es: 'secciones' }), V('26', { en: 'full', es: 'llenas' })],
    [{ en: 'Which sections are full?', es: '¿Qué secciones están llenas?' }, { en: 'How many seats are open?', es: '¿Cuántos cupos hay abiertos?' }],
    { en: '13,769 seats still open', es: '13.769 cupos aún abiertos' }),
  B('deadline', 'registrar', 'change', { en: 'Move the add/drop deadline', es: 'Mover la fecha límite de altas y bajas' },
    [V('Oct 3', { en: 'today', es: 'hoy' })],
    [{ en: 'Move the add/drop deadline', es: 'Mover la fecha límite de altas y bajas' }],
    { en: 'Proposal sent', es: 'Propuesta enviada' }),
]

/** Role pills: the common asks, each opens one box. A pill shows only when its box is relevant. */
export const PILLS = {
  student: [
    { id: 'p-schedule', box: 'schedule', ask: { en: 'Show my schedule', es: 'Mostrar mi horario' } },
    { id: 'p-open', box: 'open-seats', ask: { en: 'Find an open class', es: 'Buscar una clase abierta' } },
    { id: 'p-hold', box: 'hold', ask: { en: 'Check my hold', es: 'Revisar mi retención' } },
    { id: 'p-waitlist', box: 'waitlist', ask: { en: 'Join a waitlist', es: 'Unirme a una lista de espera' } },
    { id: 'p-override', box: 'override', ask: { en: 'Request an override', es: 'Solicitar una excepción' } },
    { id: 'p-housing', box: 'housing', ask: { en: 'Housing preferences', es: 'Preferencias de vivienda' } },
    { id: 'p-swap', box: 'swap', ask: { en: 'Swap a lab', es: 'Cambiar un laboratorio' } },
  ],
  advisor: [
    { id: 'p-overrides', box: 'overrides', ask: { en: 'Review overrides', es: 'Revisar excepciones' } },
    { id: 'p-conflict', box: 'conflict', ask: { en: 'Fix a conflict', es: 'Resolver un conflicto' } },
    { id: 'p-risk', box: 'at-risk', ask: { en: 'Who is at risk?', es: '¿Quién está en riesgo?' } },
    { id: 'p-appts', box: 'appointments', ask: { en: 'Today’s appointments', es: 'Citas de hoy' } },
  ],
  registrar: [
    { id: 'p-holds', box: 'holds', ask: { en: 'Who is blocked?', es: '¿Quién está bloqueado?' } },
    { id: 'p-overflow', box: 'overflow', ask: { en: 'Open a second section', es: 'Abrir una segunda sección' } },
    { id: 'p-sections', box: 'sections', ask: { en: 'Which sections are full?', es: '¿Qué secciones están llenas?' } },
    { id: 'p-deadline', box: 'deadline', ask: { en: 'Move a deadline', es: 'Mover una fecha límite' } },
  ],
}

BOXES.find((b) => b.id === 'housing').approver = { en: 'the housing office', es: 'la oficina de vivienda' }
BOXES.find((b) => b.id === 'housing').wizard = true

export const boxById = (id) => BOXES.find((b) => b.id === id)
/** Boxes that apply to this person now. */
export const relevantBoxes = (role, facts) => BOXES.filter((b) => b.role === role && b.when(facts))
/** The role-specific options "What can I do?" answers with. A pill whose box is not relevant is not shown. */
export const pillsFor = (role, facts) => (PILLS[role] ?? []).filter((p) => boxById(p.box)?.when(facts))

const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim()
const ABOUT_ASK = /(what is this|about this|explain|this page|que es esto|que es esta|esta pagina|acerca de|explica|explicar)/
const OPTIONS_ASK = /(what can i do|can i do|what do i do|options|help|que puedo hacer|que puedo|opciones|ayuda)/

/**
 * Resolve typed or tapped text to an intent: { type: 'options' }, { type: 'box', box }, or { type: 'none' }.
 * Only boxes that are relevant now can match.
 */
export const resolveAsk = (text, role, facts, lang = 'en') => {
  const q = norm(text)
  if (!q) return { type: 'none' }
  if (ABOUT_ASK.test(q)) return { type: 'about' }
  if (OPTIONS_ASK.test(q)) return { type: 'options' }
  const allowed = relevantBoxes(role, facts)
  let best = null
  for (const box of allowed) {
    const phrases = [box.title, ...box.asks, ...(PILLS[role] ?? []).filter((p) => p.box === box.id).map((p) => p.ask)]
    for (const phrase of phrases) for (const l of LANGS) {
      const p = norm(tr(phrase, l))
      if (p === q) return { type: 'box', box: box.id }
      const words = new Set(p.split(' ').filter((w) => w.length > 2))
      const score = q.split(' ').filter((w) => w.length > 2 && words.has(w)).length
      if (score > (best?.score ?? 0)) best = { score, box: box.id }
    }
  }
  return best ? { type: 'box', box: best.box } : { type: 'none' }
}
