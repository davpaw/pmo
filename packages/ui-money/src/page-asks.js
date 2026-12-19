import { routeLabel } from '@highered/ui-kernel'
import { createFormatters } from '@highered/shared-ui'
import { SMALL_COUNT } from '@highered/aid-eligibility'
import { aidData, currentRule, eligibilityData, financeData } from './data.js'
import { aidYearsModel } from './aid-years.js'
import { audienceCounts } from './disbursement-part.js'

/**
 * The asks and the answer and change boxes of the money roles (step 8.2.39). The prose that used to sit on the screens is no
 * longer fixed text: About this page and Explain this are answered by the platform (8.2.66, 8.2.67). A box only reads the
 * module's own records and shows at most four figures; a change box (kind 'change') adds no authority: the existing approval,
 * consent and audit boundaries stay (G-037).
 */
const label = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })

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
      values: (state) => { const s = standing(state); return [v(state, 'At risk now', 'En riesgo ahora', count(state, s.before)), v(state, 'Considered', 'Considerados', num(state, s.considered)), v(state, 'Reviews open', 'Revisiones abiertas', num(state, eligibilityData().reviewSummary().total))] },
    } },
  { id: 'exceptions', title: label('money.ask.exc', 'Exceptions waiting', 'Excepciones en espera'), example: label('money.ask.exc.q', 'Which exceptions are waiting?', '¿Qué excepciones están en espera?'), kind: 'answer',
    box: {
      title: label('money.box.exc', 'Exceptions', 'Excepciones'),
      values: (state) => [v(state, 'Open cases', 'Casos abiertos', num(state, 0))],
    } },
  { id: 'rule', title: label('money.ask.rule', 'Change a threshold', 'Cambiar un umbral'), example: label('money.ask.rule.q', 'What if GPA 2.25?', '¿Y si promedio 2.25?'), kind: 'change', grant: 'eligibility.propose',
    box: {
      title: label('money.box.rule', 'Progress rule', 'Regla de progreso'),
      values: (state) => { const rule = currentRule(state); return [v(state, 'GPA now', 'Promedio ahora', num(state, rule.minGpa, { minimumFractionDigits: 2, maximumFractionDigits: 2 })), v(state, 'Pace now', 'Ritmo ahora', `${num(state, rule.minPace)}%`), v(state, 'Limit', 'Límite', `${num(state, state.impactGate.maxNewlyAtRiskPct)}%`)] },
    } },
  { id: 'disbursement', title: label('money.ask.disb', 'Awards waiting', 'Ayudas en espera'), example: label('money.ask.disb.q', 'Why are awards waiting?', '¿Por qué esperan ayudas?'), kind: 'answer', route: 'aid-disbursement',
    box: {
      title: label('money.box.disb', 'Awards waiting', 'Ayudas en espera'),
      values: (state) => { const c = audienceCounts(); const o = aidData().disbursementOverview(); return [v(state, 'On student', 'Del estudiante', num(state, c.student)), v(state, 'On documents', 'De documentos', num(state, c.documents)), v(state, 'Late', 'Tardías', num(state, o.late)), v(state, 'Next expected', 'Próxima', day(state, o.nextExpectedOn))] },
    } },
  { id: 'years', title: label('money.ask.years', 'Aid by year', 'Ayuda por año'), example: label('money.ask.years.q', 'What if 80% renew?', '¿Y si renueva 80 %?'), kind: 'answer', route: 'aid-multi-year',
    box: {
      title: label('money.box.years', 'Next year', 'Año próximo'),
      values: (state) => { const m = aidYearsModel(); return [v(state, 'Renewable', 'Renovables', num(state, m.withOutlook)), v(state, 'If all renew', 'Si todas renuevan', money(state, m.ifRenewedCents))] },
    } },
  { id: 'terms', title: label('money.ask.terms', 'Renewal terms', 'Condiciones de renovación'), example: label('money.ask.terms.q', 'Renewal terms?', '¿Condiciones de renovación?'), kind: 'answer', route: 'aid-terms' },
  { id: 'gate', title: label('money.ask.gate', 'The limit', 'El límite'), example: label('money.ask.gate.q', 'What is the limit?', '¿Cuál es el límite?'), kind: 'answer', route: 'impact-gate',
    box: {
      title: label('money.box.gate', 'Impact limit', 'Límite de impacto'),
      values: (state) => [v(state, 'Limit', 'Límite', `${num(state, state.impactGate.maxNewlyAtRiskPct)}%`), v(state, 'Considered', 'Considerados', num(state, standing(state).considered))],
    } },
])

export const DIRECTOR_ASKS = Object.freeze([
  { id: 'queue', title: label('money.dask.queue', 'What needs me?', '¿Qué necesita mi decisión?'), example: label('money.dask.queue.q', 'What needs my decision?', '¿Qué necesita mi decisión?'), kind: 'answer',
    box: {
      title: label('money.dbox.queue', 'Waiting for you', 'Esperan su decisión'),
      relevant: (state) => pending(state).length > 0,
      values: (state) => { const first = pending(state).map((p) => Date.parse(p.requestedAt) + (Number(/^(\d+)d$/.exec(String(p.due ?? ''))?.[1]) || 7) * 86_400_000).sort((a, b) => a - b)[0]; return [v(state, 'Waiting', 'En espera', num(state, pending(state).length)), v(state, 'Due first', 'Vence primero', first ? new Intl.DateTimeFormat(localeOf(state), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(first)) : '-')] },
    } },
  { id: 'gate', title: label('money.dask.gate', 'Set the limit', 'Fijar el límite'), example: label('money.dask.gate.q', 'What does the impact limit allow?', '¿Qué permite el límite de impacto?'), kind: 'change', grant: 'rules.eligibility', route: 'impact-gate',
    box: {
      title: label('money.dbox.gate', 'Impact limit', 'Límite de impacto'),
      values: (state) => { const considered = standing(state).considered; return [v(state, 'Limit', 'Límite', `${num(state, state.impactGate.maxNewlyAtRiskPct)}%`), v(state, 'Allows', 'Permite', num(state, Math.floor((state.impactGate.maxNewlyAtRiskPct / 100) * considered)))] },
    } },
  { id: 'eligibility', title: label('money.dask.elig', 'At-risk students', 'En riesgo'), example: label('money.dask.elig.q', 'Who is at risk?', '¿Quién está en riesgo?'), kind: 'answer', route: 'eligibility',
    box: {
      title: label('money.dbox.elig', 'Students at risk', 'Estudiantes en riesgo'),
      values: (state) => { const s = standing(state); return [v(state, 'At risk now', 'En riesgo ahora', count(state, s.before)), v(state, 'Considered', 'Considerados', num(state, s.considered))] },
    } },
  { id: 'terms', title: label('money.dask.terms', 'Renewal terms', 'Condiciones de renovación'), example: label('money.dask.terms.q', 'What are the renewal terms?', '¿Cuáles son las condiciones de renovación?'), kind: 'answer', route: 'aid-terms' },
])

export const ACCOUNTS_ASKS = Object.freeze([
  { id: 'owe', title: label('money.aask.owe', 'Who owes?', '¿Quién debe?'), example: label('money.aask.owe.q', 'How many owe?', '¿Cuántas cuentas deben?'), kind: 'answer',
    box: {
      title: label('money.abox.owe', 'What is owed', 'Lo adeudado'),
      values: (state) => { const s = financeData().receivables(state.planTerms); return [v(state, 'With a balance', 'Con saldo', count(state, s.accountsOwing)), v(state, 'Total owed', 'Total adeudado', money(state, s.outstandingCents)), v(state, 'Plans in place', 'Planes vigentes', count(state, s.activePlans)), v(state, 'Could get a plan', 'Podrían tener plan', count(state, s.eligibleForPlan))] },
    } },
  { id: 'records', title: label('money.aask.rec', 'Why records differ', 'Por qué difieren'), example: label('money.aask.rec.q', 'Why do records disagree?', '¿Por qué no coinciden?'), kind: 'answer', route: 'reconciliation',
    box: {
      title: label('money.abox.rec', 'Records that differ', 'Registros que difieren'),
      values: (state) => { const r = financeData().reconciliation(); return [v(state, 'Accounts', 'Cuentas', num(state, r.accounts)), v(state, 'With a mismatch', 'Con discrepancia', count(state, r.accountsWithExceptions))] },
    } },
  { id: 'fit', title: label('money.aask.fit', 'Plan fit', 'Ajuste del plan'), example: label('money.aask.fit.q', 'Would a plan fit?', '¿Cabría un plan?'), kind: 'answer', route: 'plan-check' },
  { id: 'terms', title: label('money.aask.terms', 'Change plan terms', 'Cambiar condiciones'), example: label('money.aask.terms.q', 'What if minimum 250?', '¿Y si mínimo 250?'), kind: 'change', grant: 'rules.plans', route: 'plan-terms',
    box: {
      title: label('money.abox.terms', 'Plan terms', 'Condiciones del plan'),
      values: (state) => [v(state, 'Installments', 'Cuotas', num(state, state.planTerms.maxInstallments)), v(state, 'Minimum', 'Mínimo', money(state, state.planTerms.minBalanceCents)), v(state, 'Could get a plan', 'Podrían tener plan', count(state, financeData().receivables(state.planTerms).eligibleForPlan))],
    } },
])
