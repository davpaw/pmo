// AI-first prototype (step 8.2.15): the page AI's explanations. All explanatory prose lives here, not on the page.
// The page AI only explains and suggests. It changes nothing and adds no authority (G-037).
import { BOXES, ROLES, tr, LANGS } from './ai-first-content.js'

const PAGE = {
  student: {
    en: 'This is your home. Ask a question or tap a pill and the answer appears as a box. Answer boxes only show you information. Change boxes need approval: Run it sends a request to your advisor, and nothing changes until they decide. I can explain and suggest, but I cannot change anything myself.',
    es: 'Esta es su página de inicio. Haga una pregunta o toque una opción y la respuesta aparece como un recuadro. Los recuadros de respuesta solo muestran información. Los de cambio requieren aprobación: Ejecutar envía una solicitud a su asesor y nada cambia hasta que decida. Puedo explicar y sugerir, pero no puedo cambiar nada por mi cuenta.',
  },
  advisor: {
    en: 'This is your home as an advisor. Boxes appear when something needs you, such as override requests or conflicts. Answer boxes only show information. Change boxes need approval: Run it sends your decision to the registrar. I can explain and suggest, but I cannot change anything myself.',
    es: 'Esta es su página de inicio como asesor. Los recuadros aparecen cuando algo requiere su atención, como excepciones o conflictos. Los de respuesta solo muestran información. Los de cambio requieren aprobación: Ejecutar envía su decisión al registro. Puedo explicar y sugerir, pero no puedo cambiar nada por mi cuenta.',
  },
  registrar: {
    en: 'This is your home as the registrar. Boxes appear when something needs you, such as holds or full waitlists. Answer boxes only show information. Change boxes need approval: Run it sends a proposal to the dean. I can explain and suggest, but I cannot change anything myself.',
    es: 'Esta es su página de inicio como registro. Los recuadros aparecen cuando algo requiere su atención, como retenciones o listas de espera llenas. Los de respuesta solo muestran información. Los de cambio requieren aprobación: Ejecutar envía una propuesta al decano. Puedo explicar y sugerir, pero no puedo cambiar nada por mi cuenta.',
  },
}

const BOX = {
  schedule: { en: 'Your registered classes and credits this term. It is shown because it is the most common question.', es: 'Sus clases y créditos inscritos este período. Se muestra porque es la pregunta más común.' },
  'open-seats': { en: 'Calculus sections with seats left, and how many fit your hours. Asking only looks; it does not enroll you.', es: 'Secciones de cálculo con cupos y cuántas caben en su horario. Preguntar solo consulta; no lo inscribe.' },
  hold: { en: 'A balance on your account is blocking registration. It appears only while a hold exists. Paying the balance clears it.', es: 'Un saldo en su cuenta bloquea la inscripción. Aparece solo mientras exista la retención. Pagar el saldo la elimina.' },
  waitlist: { en: 'You are third on the waitlist for a full section. Joining or leaving is a change, so it goes to your advisor for approval.', es: 'Es el tercero en la lista de espera de una sección llena. Unirse o salir es un cambio, así que su asesor debe aprobarlo.' },
  override: { en: 'This class needs a prerequisite you do not have yet. An override is a request; your advisor decides.', es: 'Esta clase requiere un prerrequisito que aún no tiene. Una excepción es una solicitud; su asesor decide.' },
  housing: { en: 'A short form that helps the housing office suggest a room. This is a request, not a room assignment; you can change it until December 30, 2026. It needs approval from the housing office before anything is assigned.', es: 'Un formulario corto que ayuda a la oficina de vivienda a sugerir una habitación. Es una solicitud, no una asignación; puede cambiarla hasta el 30 de diciembre de 2026. Requiere la aprobación de la oficina de vivienda antes de asignar nada.' },
  swap: { en: 'Other lab sections have seats. A swap is a change, so your advisor approves it before your schedule moves.', es: 'Otras secciones de laboratorio tienen cupos. Un cambio requiere la aprobación de su asesor antes de mover su horario.' },
  overrides: { en: 'Students asked for a seat or prerequisite override and are waiting. Your decision goes to the registrar for approval.', es: 'Estudiantes pidieron una excepción de cupo o prerrequisito y esperan. Su decisión pasa al registro para su aprobación.' },
  conflict: { en: 'Two of this student’s classes overlap. I can suggest a fix, but a schedule change needs approval.', es: 'Dos clases de este estudiante se superponen. Puedo sugerir una solución, pero un cambio de horario requiere aprobación.' },
  'at-risk': { en: 'Advisees with signals such as no registration or low progress. It is information only.', es: 'Asesorados con señales como falta de inscripción o poco avance. Es solo información.' },
  appointments: { en: 'Your meetings with advisees today. It is information only.', es: 'Sus reuniones de hoy con asesorados. Es solo información.' },
  holds: { en: 'Students who cannot register because of a hold. It is information only.', es: 'Estudiantes que no pueden inscribirse por una retención. Es solo información.' },
  overflow: { en: 'More students are waiting than the section can absorb. Opening a section or raising the cap is a change, so the dean approves it.', es: 'Hay más estudiantes en espera de los que cabe en la sección. Abrir una sección o subir el cupo es un cambio, así que lo aprueba el decano.' },
  sections: { en: 'Section counts and open seats for the term. It is information only.', es: 'Conteo de secciones y cupos abiertos del período. Es solo información.' },
  deadline: { en: 'The add/drop deadline affects every student. Moving it is a change, so the dean approves it first.', es: 'La fecha límite de altas y bajas afecta a todos los estudiantes. Moverla es un cambio, así que el decano la aprueba primero.' },
}

/** The page explanation for a role, in a language. */
export const explainPage = (role, lang) => tr(PAGE[role], lang)
/** The explanation for one box, followed by who approves when it is a change. */
export const explainBox = (boxId, lang) => {
  const box = BOXES.find((b) => b.id === boxId)
  return box ? tr(BOX[boxId], lang) : ''
}
export const EXPLAIN_KEYS = { pages: Object.keys(PAGE), boxes: Object.keys(BOX) }
export { ROLES, LANGS }
