import { routeLabel } from '@highered/ui-kernel'
import { createFormatters } from '@highered/shared-ui'
import { SMALL_COUNT } from '@highered/aid-eligibility'
import { aidData, currentRule, eligibilityData, financeData } from './data.js'
import { aidYearsModel } from './aid-years.js'
import { audienceCounts } from './disbursement-part.js'

/**
 * The page explanations, the asks and the answer and change boxes of the money roles (step 8.2.39). Prose that used to sit on the
 * screens is here, returned by "About this page" (route `explain`) or a box's Explain, in en-US and es-US. A box only reads the
 * module's own records and shows at most four figures; a change box (kind 'change') adds no authority: the existing approval,
 * consent and audit boundaries stay (G-037).
 */
const label = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })

export const EXPLAIN = Object.freeze({
  eligibility: label('money.explain.eligibility',
    'At risk means a student’s GPA or pace is below the thresholds. Pace is the share of attempted credits completed. Newly at risk means meeting today’s thresholds but falling below the proposed ones. Counts are modeled from current standing and name no student; a count under 5 is a floor. Opening one review happens in the platform and needs a stated reason. Thresholds are illustrative and never an award decision.',
    'En riesgo significa que el promedio o el ritmo de un estudiante está bajo los umbrales. El ritmo es la parte de los créditos intentados que se completó. En riesgo nuevo significa cumplir los umbrales de hoy pero quedar bajo los propuestos. Los recuentos son modelados, no nombran a nadie y menos de 5 es una cota mínima. Abrir una revisión se hace en la plataforma y requiere un motivo. Los umbrales son ilustrativos y nunca una decisión de ayuda.'),
  exceptions: label('money.explain.exceptions',
    'An exception is a request to appeal an eligibility rule, or set it aside, for one student. You compare the published rule, the official standing and the evidence, then record your decision and reason. Automated checks may flag a case, but a flag never decides it and the assistant only suggests. Cases come from the connected workspace; this demonstration holds none, so the example is not real.',
    'Una excepción es una solicitud para apelar una regla de elegibilidad, o dejarla de lado, para un estudiante. Usted compara la regla publicada, la situación oficial y las pruebas, y registra su decisión y motivo. Las comprobaciones automáticas pueden señalar un caso, pero una señal nunca decide y el asistente solo sugiere. Los casos llegan del espacio conectado; esta demostración no tiene ninguno, así que el ejemplo no es real.'),
  disbursement: label('money.explain.disbursement',
    'Every award is in exactly one stage, so the stages add up to the total, and the same awards are counted again by how firm their date is. Late means not paid yet with the expected date passed. Counts only: a student sees their own dates. A breakdown by term, fund or program, a trend and case lists are not available. A reminder is recorded only after you read and confirm it; nothing is delivered.',
    'Cada ayuda está en una sola etapa, así que las etapas suman el total, y las mismas ayudas se cuentan otra vez según lo firme de su fecha. Tardía es no pagada con la fecha prevista ya pasada. Solo recuentos: cada estudiante ve sus fechas. No hay desglose por período, fondo o programa, ni tendencia ni listas de casos. Un recordatorio se registra solo tras leerlo y confirmarlo; no se entrega nada.'),
  multiYear: label('money.explain.multiYear',
    'Totals for every student together, by aid year, from the demonstration records as counts and totals only. This page counts awards less those a student declined, which the Disbursement page includes. Loans are totalled over every year listed. The year ahead is modeled, not promised: renewable aid renews only while a student meets its terms. The rate you type is never saved to an award.',
    'Totales de todos los estudiantes juntos, por año de ayuda, de los registros de demostración como recuentos y totales. Esta página cuenta las ayudas sin las que un estudiante rechazó, que Desembolso sí incluye. Los préstamos se suman en todos los años. El año próximo es un modelo, no una promesa: la ayuda renovable se renueva solo mientras se cumplan sus condiciones. La tasa que escriba nunca se guarda en una ayuda.'),
  aidTerms: label('money.explain.aidTerms',
    'These are the satisfactory-progress terms in force. This page shows them and changes nothing; they are set in the institution policy data, and the aid director decides whether a change is asked for. Credits attempted include withdrawn, failed and repeated courses. If the degree audit cannot measure a requirement for a student, it is skipped, never counted as failed. An award may have its own renewal terms.',
    'Estas son las condiciones de progreso satisfactorio vigentes. Esta página las muestra y no cambia nada; se fijan en los datos de política de la institución y el director de ayuda decide si se pide un cambio. Los créditos intentados incluyen cursos retirados, reprobados y repetidos. Si la auditoría de grado no puede medir un requisito, se omite y nunca cuenta como incumplido. Una ayuda puede tener condiciones de renovación propias.'),
  gate: label('money.explain.gate',
    'The limit is the most students one proposed eligibility change may newly put at risk, as a share of the students who have coursework. Newly at risk means meeting the thresholds now but falling below the proposed ones. Counts are modeled and a count under 5 is a floor. Only the aid director changes the limit, so a reviewer cannot loosen the check on their own proposal. A saved change records who made it and when.',
    'El límite es el máximo de estudiantes que un cambio de elegibilidad puede poner en riesgo por primera vez, como parte de quienes tienen cursos. En riesgo nuevo significa cumplir los umbrales ahora pero quedar bajo los propuestos. Los recuentos son modelados y menos de 5 es una cota mínima. Solo el director de ayuda cambia el límite, así que un revisor no puede aflojar la revisión de su propia propuesta. Un cambio guardado registra quién y cuándo.'),
  decisions: label('money.explain.decisions',
    'Requests to change aid eligibility arrive here from aid reviewers, each checked against the impact gate first. Each is due 7 days after it is sent, soonest first. You decide with a reason that the requester can see. Only you can approve or decline; the assistant can explain a request and draft a reason, but it cannot decide.',
    'Aquí llegan las solicitudes de los revisores para cambiar la elegibilidad, cada una revisada antes contra la puerta de impacto. Vence a los 7 días de enviarse, la más próxima primero. Usted decide con un motivo que ve quien la pidió. Solo usted aprueba o rechaza; el asistente puede explicar y redactar un motivo, pero no decide.'),
  accounts: label('money.explain.accounts',
    'A summary of what students owe, as counts and totals only; no account is named. Opening a group of accounts asks for a stated reason first. Ageing and the trend against last term appear only when the server supplies them. The plan terms in force decide how many accounts could be offered a plan; the Plan terms page models a change before you save it.',
    'Un resumen de lo que adeudan los estudiantes, solo recuentos y totales; no se nombra ninguna cuenta. Abrir un grupo de cuentas pide antes un motivo. La antigüedad y la tendencia frente al período anterior aparecen solo cuando el servidor las envía. Las condiciones del plan vigentes deciden cuántas cuentas podrían recibir un plan; la página Condiciones del plan modela un cambio antes de guardarlo.'),
  reconciliation: label('money.explain.reconciliation',
    'Where the ledger, the aid paid out and the payment plans do not agree. Counts and totals only. Each check says how many accounts it affects and the amount; the figures are read when you check again, which changes no record. Net owed is charges less aid, payments and other credits. An account in credit is a state to review, not a mismatch. Ask why the records disagree for the likely cause and a draft note.',
    'Dónde no coinciden el libro, la ayuda pagada y los planes de pago. Solo recuentos y totales. Cada revisión dice cuántas cuentas afecta y el monto; las cifras se leen al revisar de nuevo, lo que no cambia ningún registro. El neto adeudado son los cargos menos ayuda, pagos y otros créditos. Una cuenta con crédito es un estado por revisar, no una discrepancia. Pregunte por qué no coinciden para ver la causa probable y un borrador de nota.'),
  planCheck: label('money.explain.planCheck',
    'Try a balance and a number of installments against the payment plan terms. This decides nothing and sends nothing: the student asks for a plan and this office decides it. A sentence such as “a 900 dollar balance in 3 installments” only fills the two fields; you check and decide.',
    'Pruebe un saldo y un número de cuotas con las condiciones del plan de pago. Esto no decide ni envía nada: el estudiante pide un plan y esta oficina lo decide. Una frase como «un saldo de 900 dólares en 3 cuotas» solo llena los dos campos; usted comprueba y decide.'),
  planTerms: label('money.explain.planTerms',
    'These terms decide which accounts can be offered a payment plan. A student asks for a plan and this office decides it; changing the terms never starts or ends a plan. Student accounts saves a change directly, with no other approver, and it is recorded with who made it and the old and new values. The effect is modeled from current balances and decides nothing.',
    'Estas condiciones deciden qué cuentas pueden recibir un plan de pago. El estudiante pide un plan y esta oficina lo decide; cambiar las condiciones nunca inicia ni termina un plan. Cuentas estudiantiles guarda un cambio directamente, sin otro aprobador, y queda registrado quién lo hizo y los valores anterior y nuevo. El efecto se modela con los saldos actuales y no decide nada.'),
})

const localeOf = (state) => createFormatters(state?.preferences || {}).locale
const spanish = (state) => localeOf(state).toLowerCase().startsWith('es')
const num = (state, value, options) => new Intl.NumberFormat(localeOf(state), options).format(value)
/** A count under the small-count limit is a floor, never exact, so a count cannot point at one student. */
const count = (state, value) => (typeof value !== 'number' || (value > 0 && value < SMALL_COUNT) ? (spanish(state) ? `menos de ${num(state, SMALL_COUNT)}` : `fewer than ${num(state, SMALL_COUNT)}`) : num(state, value))
const money = (state, cents) => new Intl.NumberFormat(localeOf(state), { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(cents / 100)
const day = (state, iso) => (iso ? new Intl.DateTimeFormat(localeOf(state), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`)) : (spanish(state) ? 'Ninguna' : 'None'))
const v = (state, en, es, value) => ({ label: spanish(state) ? es : en, value })
const pending = (state) => (state.proposals || []).filter((p) => p.approverRole === state.role && p.status === 'pending')

const standing = (state) => { const rule = currentRule(state); return eligibilityData().simulate(rule, rule) }

export const REVIEWER_ASKS = Object.freeze([
  { id: 'risk', title: label('money.ask.risk', 'At-risk students', 'En riesgo'), example: label('money.ask.risk.q', 'Who is at risk?', '¿Quién está en riesgo?'), kind: 'answer',
    box: {
      title: label('money.box.risk', 'Students at risk', 'Estudiantes en riesgo'),
      explain: label('money.box.risk.x', 'At risk means a student does not meet the progress rule at the last check. Counts only; no student is named.', 'En riesgo significa que un estudiante no cumple la regla de progreso en la última revisión. Solo recuentos; no se nombra a nadie.'),
      values: (state) => { const s = standing(state); return [v(state, 'At risk now', 'En riesgo ahora', count(state, s.before)), v(state, 'Considered', 'Considerados', num(state, s.considered)), v(state, 'Reviews open', 'Revisiones abiertas', num(state, eligibilityData().reviewSummary().total))] },
    } },
  { id: 'exceptions', title: label('money.ask.exc', 'Exceptions waiting', 'Excepciones en espera'), example: label('money.ask.exc.q', 'Which exceptions are waiting?', '¿Qué excepciones están en espera?'), kind: 'answer',
    box: {
      title: label('money.box.exc', 'Exceptions', 'Excepciones'),
      explain: label('money.box.exc.x', 'An exception lets one student keep aid despite a failed rule. You decide each one, with a written reason.', 'Una excepción deja a un estudiante conservar su ayuda pese a una regla incumplida. Usted decide cada una, con un motivo escrito.'),
      values: (state) => [v(state, 'Open cases', 'Casos abiertos', num(state, 0))],
    } },
  { id: 'rule', title: label('money.ask.rule', 'Change a threshold', 'Cambiar un umbral'), example: label('money.ask.rule.q', 'What if GPA 2.25?', '¿Y si promedio 2.25?'), kind: 'change', grant: 'eligibility.propose',
    box: {
      title: label('money.box.rule', 'Progress rule', 'Regla de progreso'),
      explain: label('money.box.rule.x', 'A change is previewed against the limit, sent to the aid director and decided there. Nothing applies to a student before then.', 'Un cambio se prueba contra el límite, se envía al director de ayuda y se decide allí. Nada se aplica a un estudiante antes.'),
      values: (state) => { const rule = currentRule(state); return [v(state, 'GPA now', 'Promedio ahora', num(state, rule.minGpa, { minimumFractionDigits: 2, maximumFractionDigits: 2 })), v(state, 'Pace now', 'Ritmo ahora', `${num(state, rule.minPace)}%`), v(state, 'Limit', 'Límite', `${num(state, state.impactGate.maxNewlyAtRiskPct)}%`)] },
    } },
  { id: 'disbursement', title: label('money.ask.disb', 'Awards waiting', 'Ayudas en espera'), example: label('money.ask.disb.q', 'Why are awards waiting?', '¿Por qué esperan ayudas?'), kind: 'answer', route: 'aid-disbursement',
    box: {
      title: label('money.box.disb', 'Awards waiting', 'Ayudas en espera'),
      explain: label('money.box.disb.x', 'Awards wait on the student to accept or on aid documents. Late means unpaid with the expected date passed.', 'Las ayudas esperan que el estudiante acepte o los documentos de ayuda. Tardía es no pagada con la fecha prevista pasada.'),
      values: (state) => { const c = audienceCounts(); const o = aidData().disbursementOverview(); return [v(state, 'On student', 'Del estudiante', num(state, c.student)), v(state, 'On documents', 'De documentos', num(state, c.documents)), v(state, 'Late', 'Tardías', num(state, o.late)), v(state, 'Next expected', 'Próxima', day(state, o.nextExpectedOn))] },
    } },
  { id: 'years', title: label('money.ask.years', 'Aid by year', 'Ayuda por año'), example: label('money.ask.years.q', 'What if 80% renew?', '¿Y si renueva 80 %?'), kind: 'answer', route: 'aid-multi-year',
    box: {
      title: label('money.box.years', 'Next year', 'Año próximo'),
      explain: label('money.box.years.x', 'A modeled total, not a promise. It never changes an award.', 'Un total modelado, no una promesa. Nunca cambia una ayuda.'),
      values: (state) => { const m = aidYearsModel(); return [v(state, 'Renewable', 'Renovables', num(state, m.withOutlook)), v(state, 'If all renew', 'Si todas renuevan', money(state, m.ifRenewedCents))] },
    } },
  { id: 'terms', title: label('money.ask.terms', 'Renewal terms', 'Condiciones de renovación'), example: label('money.ask.terms.q', 'Renewal terms?', '¿Condiciones de renovación?'), kind: 'answer', route: 'aid-terms' },
  { id: 'gate', title: label('money.ask.gate', 'The limit', 'El límite'), example: label('money.ask.gate.q', 'What is the limit?', '¿Cuál es el límite?'), kind: 'answer', route: 'impact-gate',
    box: {
      title: label('money.box.gate', 'Impact limit', 'Límite de impacto'),
      explain: label('money.box.gate.x', 'The most students one change may newly put at risk. Only the aid director changes it.', 'El máximo de estudiantes que un cambio puede poner en riesgo nuevo. Solo lo cambia el director de ayuda.'),
      values: (state) => [v(state, 'Limit', 'Límite', `${num(state, state.impactGate.maxNewlyAtRiskPct)}%`), v(state, 'Considered', 'Considerados', num(state, standing(state).considered))],
    } },
])

export const DIRECTOR_ASKS = Object.freeze([
  { id: 'queue', title: label('money.dask.queue', 'What needs me?', '¿Qué necesita mi decisión?'), example: label('money.dask.queue.q', 'What needs my decision?', '¿Qué necesita mi decisión?'), kind: 'answer',
    box: {
      title: label('money.dbox.queue', 'Waiting for you', 'Esperan su decisión'),
      explain: label('money.dbox.queue.x', 'Each request is due 7 days after it was sent. You decide with a reason; the assistant cannot decide.', 'Cada solicitud vence 7 días después de enviarse. Usted decide con un motivo; el asistente no decide.'),
      relevant: (state) => pending(state).length > 0,
      values: (state) => { const first = pending(state).map((p) => Date.parse(p.requestedAt) + (Number(/^(\d+)d$/.exec(String(p.due ?? ''))?.[1]) || 7) * 86_400_000).sort((a, b) => a - b)[0]; return [v(state, 'Waiting', 'En espera', num(state, pending(state).length)), v(state, 'Due first', 'Vence primero', first ? new Intl.DateTimeFormat(localeOf(state), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(first)) : '-')] },
    } },
  { id: 'gate', title: label('money.dask.gate', 'Set the limit', 'Fijar el límite'), example: label('money.dask.gate.q', 'What does the impact limit allow?', '¿Qué permite el límite de impacto?'), kind: 'change', grant: 'rules.eligibility', route: 'impact-gate',
    box: {
      title: label('money.dbox.gate', 'Impact limit', 'Límite de impacto'),
      explain: label('money.dbox.gate.x', 'Saving a new limit is recorded with who and when. It applies to new proposals only.', 'Guardar un límite nuevo registra quién y cuándo. Se aplica solo a propuestas nuevas.'),
      values: (state) => { const considered = standing(state).considered; return [v(state, 'Limit', 'Límite', `${num(state, state.impactGate.maxNewlyAtRiskPct)}%`), v(state, 'Allows', 'Permite', num(state, Math.floor((state.impactGate.maxNewlyAtRiskPct / 100) * considered)))] },
    } },
  { id: 'eligibility', title: label('money.dask.elig', 'At-risk students', 'En riesgo'), example: label('money.dask.elig.q', 'Who is at risk?', '¿Quién está en riesgo?'), kind: 'answer', route: 'eligibility',
    box: {
      title: label('money.dbox.elig', 'Students at risk', 'Estudiantes en riesgo'),
      explain: label('money.dbox.elig.x', 'Counts only; no student is named. A proposal waiting for you is shown on this page.', 'Solo recuentos; no se nombra a nadie. Una propuesta que espera su decisión se muestra en esta página.'),
      values: (state) => { const s = standing(state); return [v(state, 'At risk now', 'En riesgo ahora', count(state, s.before)), v(state, 'Considered', 'Considerados', num(state, s.considered))] },
    } },
  { id: 'terms', title: label('money.dask.terms', 'Renewal terms', 'Condiciones de renovación'), example: label('money.dask.terms.q', 'What are the renewal terms?', '¿Cuáles son las condiciones de renovación?'), kind: 'answer', route: 'aid-terms' },
])

export const ACCOUNTS_ASKS = Object.freeze([
  { id: 'owe', title: label('money.aask.owe', 'Who owes?', '¿Quién debe?'), example: label('money.aask.owe.q', 'How many owe?', '¿Cuántas cuentas deben?'), kind: 'answer',
    box: {
      title: label('money.abox.owe', 'What is owed', 'Lo adeudado'),
      explain: label('money.abox.owe.x', 'Counts and totals only; no account is named. Opening accounts asks for a reason.', 'Solo recuentos y totales; no se nombra ninguna cuenta. Abrir cuentas pide un motivo.'),
      values: (state) => { const s = financeData().receivables(state.planTerms); return [v(state, 'With a balance', 'Con saldo', count(state, s.accountsOwing)), v(state, 'Total owed', 'Total adeudado', money(state, s.outstandingCents)), v(state, 'Plans in place', 'Planes vigentes', count(state, s.activePlans)), v(state, 'Could get a plan', 'Podrían tener plan', count(state, s.eligibleForPlan))] },
    } },
  { id: 'records', title: label('money.aask.rec', 'Why records differ', 'Por qué difieren'), example: label('money.aask.rec.q', 'Why do records disagree?', '¿Por qué no coinciden?'), kind: 'answer', route: 'reconciliation',
    box: {
      title: label('money.abox.rec', 'Records that differ', 'Registros que difieren'),
      explain: label('money.abox.rec.x', 'Accounts where the ledger, aid and plans disagree. Checking again changes no record.', 'Cuentas donde el libro, la ayuda y los planes no coinciden. Revisar de nuevo no cambia registros.'),
      values: (state) => { const r = financeData().reconciliation(); return [v(state, 'Accounts', 'Cuentas', num(state, r.accounts)), v(state, 'With a mismatch', 'Con discrepancia', count(state, r.accountsWithExceptions))] },
    } },
  { id: 'fit', title: label('money.aask.fit', 'Plan fit', 'Ajuste del plan'), example: label('money.aask.fit.q', 'Would a plan fit?', '¿Cabría un plan?'), kind: 'answer', route: 'plan-check' },
  { id: 'terms', title: label('money.aask.terms', 'Change plan terms', 'Cambiar condiciones'), example: label('money.aask.terms.q', 'What if minimum 250?', '¿Y si mínimo 250?'), kind: 'change', grant: 'rules.plans', route: 'plan-terms',
    box: {
      title: label('money.abox.terms', 'Plan terms', 'Condiciones del plan'),
      explain: label('money.abox.terms.x', 'A saved change is recorded with who made it and the old and new values. A student still asks for a plan.', 'Un cambio guardado registra quién lo hizo y los valores anterior y nuevo. El estudiante sigue pidiendo el plan.'),
      values: (state) => [v(state, 'Installments', 'Cuotas', num(state, state.planTerms.maxInstallments)), v(state, 'Minimum', 'Mínimo', money(state, state.planTerms.minBalanceCents)), v(state, 'Could get a plan', 'Podrían tener plan', count(state, financeData().receivables(state.planTerms).eligibleForPlan))],
    } },
])
