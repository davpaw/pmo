import { createMessages, toHtml } from '@highered/shared-ui'

/**
 * Words for the standalone policy studio (8.20.5, G-036). Every sentence is one whole message with named values and plural
 * forms, so none is built from fragments. English is the source language; a missing Spanish key falls back to English.
 * The sample policies' names, purposes and related text live in POLICY_COPY because they are data of the sample policies.
 */
const EN = {
  banner: 'Synthetic standalone demonstration; no server policy is published.',
  bannerDetail: 'The policies, owners, dates and past cases on this screen are sample data, not your institution\'s published policy.',
  title: 'Policy studio',
  subAuthor: 'Draft a change, replay it on past cases, then send it for review.',
  subReviewer: 'Review changes written by others. {count} waiting for you.',
  inForce: 'Policies in force',
  guard: 'Guard policy',
  guardGloss: 'Every change needs two reviewers.',
  version: 'Version {n}',
  ownerSince: 'Owner: {owner}. In force since {date}.',
  authorityLine: '{authority}. Purpose: {objective}',
  'authority.statute': 'Law or regulation: set outside the institution',
  'authority.institution': 'Institution policy: applies across the whole institution',
  'authority.unit': 'Unit policy: applies to one department or office',
  'authority.practice': 'Custom: set locally',
  'value.credits': '{label}: {value, plural, one{# credit} other{# credits}}',
  'value.hours': '{label}: {value, plural, one{# hour} other{# hours}}',
  newValue: 'New value ({min} to {max})',
  startDraft: 'Start a draft',
  draftOpen: 'Draft open',
  previewHeading: 'Effect on past cases at today\'s value',
  noChanges: 'No changes are recorded.',
  changed: '{date}: {by} changed the value from {from} to {to} (version {version}).',
  created: '{date}: {by} set the first value, {to} (version {version}).',
  'by.author': 'Policy author',
  'by.reviewer': 'Policy reviewer',
  wordsHeading: 'Propose a draft from your words',
  wordsLabel: 'Describe the change in your own words',
  wordsHint: 'For example: raise the credit overload limit to 20. The studio proposes a draft value and replays it on past cases. Nothing is submitted: you review it and send it for review yourself.',
  wordsButton: 'Propose a draft',
  proposedBadge: 'Proposed from your words',
  proposalNote: 'Your words: “{words}”. Only the value is applied. Conditions such as who it applies to are not modeled, and reviewers see your words. A person still reviews and approves.',
  draftsHeading: 'Drafts',
  noDraftsAuthor: 'No drafts yet. Start one from a policy above.',
  noDraftsReviewer: 'No drafts yet. Reviews appear here once an author submits a draft.',
  'draftTitle.credits': '{name}: {from} to {to, plural, one{# credit} other{# credits}}',
  'draftTitle.hours': '{name}: {from} to {to, plural, one{# hour} other{# hours}}',
  progress: 'Draft progress',
  'step.draft': 'Draft', 'step.simulated': 'Simulated', 'step.in-review': 'In review', 'step.approved': 'Approved', 'step.published': 'Published', 'step.rejected': 'Rejected',
  'direction.looser': 'Looser: more cases get through', 'direction.stricter': 'Stricter: fewer cases get through', 'direction.same': 'No change',
  'check.pass': 'Holds', 'check.unaffected': 'Not touched', 'check.fail': 'Broken', 'check.preexisting': 'Already broken before',
  differ: 'Cases that differ',
  countsOnly: 'Counts only. No names or records are shown.',
  needs: '{count, plural, one{Needs # reviewer.} other{Needs # reviewers.}}',
  'reason.guard': 'This is a guard policy.', 'reason.statute': 'This rule comes from law or regulation.', 'reason.looser': 'The change lets more cases through.', 'reason.stricter': 'A stricter change needs one reviewer.',
  notSimulated: 'Not simulated yet. Replay the change against past cases before it can go to review.',
  checks: 'Safeguard checks',
  purpose: '{authority}. Purpose: {objective}',
  'check.human-in-the-loop.title': 'Changing work never runs without a person approving it',
  'check.human-in-the-loop.detail': 'The change moves a review threshold. Approval is still required.',
  'check.no-self-approval.title': 'The person a request is about cannot approve it',
  'check.no-self-approval.detail': 'No approver rule is touched.',
  'check.consent-holds.title': 'A consent requirement is never dropped',
  'check.consent-holds.detail': 'No consent rule is touched.',
  'check.holds': 'Holds for every whole value from 0 to {top}.',
  'check.broken': '{count, plural, one{Broken for # value in the range 0 to {top}.} other{Broken for # values in the range 0 to {top}.}}',
  blocked: 'A safeguard check failed, so this change cannot be submitted. Change the value and simulate again.',
  depends: 'What depends on this rule',
  governs: 'Work it governs', queues: 'Approver queues', reopen: 'Open cases that would change', reopenOf: '{reopen} of {total}',
  stepReopen: '{count, plural, one{Re-check # open case whose outcome would change.} other{Re-check # open cases whose outcome would change.}}',
  stepRelated: '{count, plural, one{Review # related policy: {names}.} other{Review # related policies: {names}.}}',
  stepRequalify: '{count, plural, one{Requalify # dependent item.} other{Requalify # dependent items.}}',
  nothingElse: 'Nothing else needs re-checking.',
  reviews: 'Reviews',
  rejectedBy: '{by} rejected this: {note}',
  history: 'History',
  save: 'Save value', run: 'Run simulation', again: 'Run simulation again', submit: 'Submit for review',
  fixBlocked: 'Fix the failed safeguard check to unlock review.', runFirst: 'Run the simulation to unlock review.',
  'saveLabel.credits': '{label} ({min} to {max, plural, one{# credit} other{# credits}})',
  'saveLabel.hours': '{label} ({min} to {max, plural, one{# hour} other{# hours}})',
  waiting: '{count, plural, one{Waiting for # more reviewer. You wrote this draft, so you cannot review it.} other{Waiting for # more reviewers. You wrote this draft, so you cannot review it.}}',
  publish: 'Publish version {n}',
  recorded: '{count, plural, one{You have recorded your review. # more needed.} other{You have recorded your review. # more needed.}}',
  reasonLabel: 'Reason (the author and the ledger record it)', approve: 'Approve', reject: 'Reject',
}

const ES = {
  banner: 'Demostración independiente con datos sintéticos; no se publica ninguna política del servidor.',
  bannerDetail: 'Las políticas, responsables, fechas y casos pasados de esta pantalla son datos de muestra, no la política publicada de tu institución.',
  title: 'Estudio de políticas',
  subAuthor: 'Redacta un cambio, reprodúcelo con casos pasados y envíalo a revisión.',
  subReviewer: 'Revisa los cambios escritos por otras personas. Hay {count} esperando tu revisión.',
  inForce: 'Políticas vigentes',
  guard: 'Política de salvaguarda',
  guardGloss: 'Todo cambio necesita dos revisores.',
  version: 'Versión {n}',
  ownerSince: 'Responsable: {owner}. Vigente desde {date}.',
  authorityLine: '{authority}. Finalidad: {objective}',
  'authority.statute': 'Ley o reglamento: lo fija una instancia externa a la institución',
  'authority.institution': 'Política institucional: se aplica en toda la institución',
  'authority.unit': 'Política de unidad: se aplica a un departamento o a una oficina',
  'authority.practice': 'Personalizada: se fija localmente',
  'value.credits': '{label}: {value, plural, one{# crédito} other{# créditos}}',
  'value.hours': '{label}: {value, plural, one{# hora} other{# horas}}',
  newValue: 'Nuevo valor ({min} a {max})',
  startDraft: 'Iniciar un borrador',
  draftOpen: 'Borrador abierto',
  previewHeading: 'Efecto en casos pasados con el valor de hoy',
  noChanges: 'No hay cambios registrados.',
  changed: '{date}: {by} cambió el valor de {from} a {to} (versión {version}).',
  created: '{date}: {by} fijó el primer valor, {to} (versión {version}).',
  'by.author': 'Autoría de políticas',
  'by.reviewer': 'Revisión de políticas',
  wordsHeading: 'Proponer un borrador con tus palabras',
  wordsLabel: 'Describe el cambio con tus propias palabras',
  wordsHint: 'Por ejemplo: subir el límite de sobrecarga de créditos a 20. El estudio propone un valor de borrador y lo reproduce con casos pasados. No se envía nada: tú lo revisas y lo envías a revisión.',
  wordsButton: 'Proponer un borrador',
  proposedBadge: 'Propuesto a partir de tus palabras',
  proposalNote: 'Tus palabras: «{words}». Solo se aplica el valor. Las condiciones, como a quién se aplica, no se modelan, y quienes revisan ven tus palabras. Una persona sigue revisando y aprobando.',
  draftsHeading: 'Borradores',
  noDraftsAuthor: 'Aún no hay borradores. Inicia uno desde una política de arriba.',
  noDraftsReviewer: 'Aún no hay borradores. Las revisiones aparecen aquí cuando una persona autora envía un borrador.',
  'draftTitle.credits': '{name}: de {from} a {to, plural, one{# crédito} other{# créditos}}',
  'draftTitle.hours': '{name}: de {from} a {to, plural, one{# hora} other{# horas}}',
  progress: 'Progreso del borrador',
  'step.draft': 'Borrador', 'step.simulated': 'Simulado', 'step.in-review': 'En revisión', 'step.approved': 'Aprobado', 'step.published': 'Publicado', 'step.rejected': 'Rechazado',
  'direction.looser': 'Más permisivo: pasan más casos', 'direction.stricter': 'Más estricto: pasan menos casos', 'direction.same': 'Sin cambios',
  'check.pass': 'Se cumple', 'check.unaffected': 'Sin afectar', 'check.fail': 'Incumplida', 'check.preexisting': 'Ya estaba incumplida',
  differ: 'Casos que difieren',
  countsOnly: 'Solo recuentos. No se muestran nombres ni expedientes.',
  needs: '{count, plural, one{Necesita # revisor.} other{Necesita # revisores.}}',
  'reason.guard': 'Es una política de salvaguarda.', 'reason.statute': 'Esta regla procede de una ley o reglamento.', 'reason.looser': 'El cambio deja pasar más casos.', 'reason.stricter': 'Un cambio más estricto necesita un revisor.',
  notSimulated: 'Aún no se ha simulado. Reproduce el cambio con casos pasados antes de enviarlo a revisión.',
  checks: 'Comprobaciones de salvaguarda',
  purpose: '{authority}. Finalidad: {objective}',
  'check.human-in-the-loop.title': 'El trabajo que cambia nunca se ejecuta sin que una persona lo apruebe',
  'check.human-in-the-loop.detail': 'El cambio mueve un umbral de revisión. La aprobación sigue siendo necesaria.',
  'check.no-self-approval.title': 'La persona a la que se refiere una solicitud no puede aprobarla',
  'check.no-self-approval.detail': 'No se toca ninguna regla de aprobación.',
  'check.consent-holds.title': 'Un requisito de consentimiento nunca se elimina',
  'check.consent-holds.detail': 'No se toca ninguna regla de consentimiento.',
  'check.holds': 'Se cumple para cada valor entero de 0 a {top}.',
  'check.broken': '{count, plural, one{Se incumple para # valor en el rango de 0 a {top}.} other{Se incumple para # valores en el rango de 0 a {top}.}}',
  blocked: 'Una comprobación de salvaguarda falló, por lo que este cambio no se puede enviar. Cambia el valor y simula de nuevo.',
  depends: 'Qué depende de esta regla',
  governs: 'Trabajo que regula', queues: 'Colas de aprobación', reopen: 'Casos abiertos que cambiarían', reopenOf: '{reopen} de {total}',
  stepReopen: '{count, plural, one{Vuelve a comprobar # caso abierto cuyo resultado cambiaría.} other{Vuelve a comprobar # casos abiertos cuyo resultado cambiaría.}}',
  stepRelated: '{count, plural, one{Revisa # política relacionada: {names}.} other{Revisa # políticas relacionadas: {names}.}}',
  stepRequalify: '{count, plural, one{Recalifica # elemento dependiente.} other{Recalifica # elementos dependientes.}}',
  nothingElse: 'No hace falta volver a comprobar nada más.',
  reviews: 'Revisiones',
  rejectedBy: '{by} lo rechazó: {note}',
  history: 'Historial',
  save: 'Guardar valor', run: 'Ejecutar simulación', again: 'Ejecutar la simulación de nuevo', submit: 'Enviar a revisión',
  fixBlocked: 'Corrige la comprobación de salvaguarda fallida para habilitar la revisión.', runFirst: 'Ejecuta la simulación para habilitar la revisión.',
  'saveLabel.credits': '{label} ({min} a {max, plural, one{# crédito} other{# créditos}})',
  'saveLabel.hours': '{label} ({min} a {max, plural, one{# hora} other{# horas}})',
  waiting: '{count, plural, one{Falta # revisor más. Tú escribiste este borrador, así que no puedes revisarlo.} other{Faltan # revisores más. Tú escribiste este borrador, así que no puedes revisarlo.}}',
  publish: 'Publicar la versión {n}',
  recorded: '{count, plural, one{Has registrado tu revisión. Falta # más.} other{Has registrado tu revisión. Faltan # más.}}',
  reasonLabel: 'Motivo (lo registran la persona autora y el libro de auditoría)', approve: 'Aprobar', reject: 'Rechazar',
}

/** Per sample policy wording. Fields the fixture already carries in English are overridden for Spanish only. */
export const POLICY_COPY = Object.freeze({
  en: {
    'pol-overload': { owner: 'Provost office', replayTitle: 'Replay on {total} past load requests', now: 'Now: requests held for review', after: 'After: requests held for review', preview: 'At the current limit, {count} of {total} past load requests were held for review.' },
    'pol-transfer': { summary: 'Transfers above the limit need review.', owner: 'Registrar', replayTitle: 'Replay on {total} past transfer requests', now: 'Now: transfers held for review', after: 'After: transfers held for review', preview: 'At the current limit, {count} of {total} past transfer requests were held for review.' },
    'pol-waitlist': { owner: 'Enrollment office', replayTitle: 'Replay on {total} past waitlist offers', now: 'Now: offers that lapse', after: 'After: offers that lapse', preview: 'At the current window, {count} of {total} past waitlist offers lapsed.' },
  },
  es: {
    'pol-overload': {
      name: 'Revisión de sobrecarga de créditos', summary: 'Una carga superior al límite necesita la aprobación de un asesor.', objective: 'Proteger a los estudiantes de cargas que probablemente no terminen.', label: 'Límite de créditos antes de la revisión',
      guardrailTitle: 'Una carga superior a 21 créditos siempre queda retenida para revisión', owner: 'Oficina del decanato académico',
      workUnits: ['Solicitud de sobrecarga de créditos'], roles: ['Asesor'], related: [], artifacts: [['Aviso', 'Mensaje de retención para revisión al estudiante'], ['Cola', 'Cola de revisión de asesores']],
      replayTitle: 'Reproducción con {total} solicitudes de carga pasadas', now: 'Ahora: solicitudes retenidas para revisión', after: 'Después: solicitudes retenidas para revisión', preview: 'Con el límite actual, {count} de {total} solicitudes de carga pasadas quedaron retenidas para revisión.',
    },
    'pol-transfer': {
      name: 'Revisión de créditos por transferencia', summary: 'Las transferencias por encima del límite necesitan revisión.', objective: 'Evitar que créditos de la titulación entren en el expediente sin revisar.', label: 'Créditos aceptados sin revisión',
      owner: 'Registro académico', workUnits: ['Evaluación de créditos por transferencia'], roles: ['Registro académico'], related: ['Revisión de sobrecarga de créditos'], artifacts: [['Informe', 'Informe de articulación de transferencias']],
      replayTitle: 'Reproducción con {total} solicitudes de transferencia pasadas', now: 'Ahora: transferencias retenidas para revisión', after: 'Después: transferencias retenidas para revisión', preview: 'Con el límite actual, {count} de {total} solicitudes de transferencia pasadas quedaron retenidas para revisión.',
    },
    'pol-waitlist': {
      name: 'Plazo de oferta de lista de espera', summary: 'Una oferta caduca si la persona no responde a tiempo.', objective: 'Dar a los estudiantes tiempo suficiente para responder antes de liberar una plaza.', label: 'Horas para responder a una oferta',
      guardrailTitle: 'Ninguna oferta caduca antes de 12 horas', owner: 'Oficina de matrícula',
      workUnits: ['Oferta de lista de espera'], roles: ['Registro académico'], related: [], artifacts: [['Aviso', 'Mensaje de recordatorio de la oferta']],
      replayTitle: 'Reproducción con {total} ofertas de lista de espera pasadas', now: 'Ahora: ofertas que caducan', after: 'Después: ofertas que caducan', preview: 'Con el plazo actual, {count} de {total} ofertas de lista de espera pasadas caducaron.',
    },
  },
})

// The per-policy sentences join each language's catalog under `p.<policy id>.<field>` so they are whole messages too.
const withPolicyMessages = (base, language) => {
  const out = { ...base }
  for (const [id, overlay] of Object.entries(POLICY_COPY[language])) {
    for (const field of ['replayTitle', 'now', 'after', 'preview']) out[`p.${id}.${field}`] = overlay[field]
  }
  return out
}
const CATALOGS = Object.freeze({ 'en-US': withPolicyMessages(EN, 'en'), 'es-US': withPolicyMessages(ES, 'es') })

const isSpanish = (preferences) => String(preferences?.language ?? preferences?.locale ?? 'en').toLowerCase().startsWith('es')

/** Whole-message lookup for the studio, in the person's language. Values must be strings or numbers. */
export const studioMessages = (preferences = {}) => {
  const catalog = createMessages(CATALOGS, preferences)
  const locale = catalog.locale
  const es = isSpanish(preferences)
  const plain = new Intl.NumberFormat(locale)
  return Object.freeze({
    m: catalog.message,
    /** The same message as plain text, for use as a value inside another message or an attribute (escaped again where it is drawn). */
    s: (id, values) => toHtml(catalog.message(id, values)).replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&'),
    number: (value) => plain.format(value),
    es,
    /** A policy's wording: the fixture's own English, the English overlay, or the Spanish overlay. */
    policyText(policy) {
      const overlay = POLICY_COPY[es ? 'es' : 'en'][policy.id] || {}
      return {
        name: overlay.name || policy.name,
        summary: overlay.summary || policy.summary,
        objective: overlay.objective || policy.objective,
        label: overlay.label || policy.param.label,
        guardrailTitle: overlay.guardrailTitle || policy.guardrail?.title,
        owner: overlay.owner,
        workUnits: overlay.workUnits || policy.dependents.workUnits,
        roles: overlay.roles || policy.dependents.roles,
        related: overlay.related || policy.dependents.policies,
        artifacts: overlay.artifacts ? overlay.artifacts.map(([type, title]) => ({ type, title })) : policy.dependents.artifacts,
      }
    },
  })
}
