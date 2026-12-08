import { createComplianceService, buildComplianceHome } from '@highered/compliance'
import { html, statusPill } from '@highered/shared-ui'

/**
 * A labelled demo of the aggregate compliance overview (step 8.19.2). It is a synthetic fixture: it reads the
 * synthetic compliance dataset through the existing pure builders, shows totals and obligation rows only (never a
 * person), and is not a platform read. It is the structured comparison an obligation table gives; an AI
 * conversation is not accepted to receive private compliance context. An authenticated compliance read, a policy
 * grant, a proposal or an audit binding needs its own approved plan (decision 8.19.5).
 *
 * The simulated actor holds an oversight role the builder already supports; any other simulated role is refused
 * by the builder and shown as a refusal. No role is registered or aliased here.
 */
export const DEMO_NOW = '2026-10-18T14:00:00Z'
export const DEMO_OVERSIGHT_ACTOR = Object.freeze({ roles: Object.freeze(['institution-admin']) })

export const COMPLIANCE_COPY = Object.freeze({
  'en-US': {
    title: 'Compliance overview', demoTag: 'Demo', demo: 'Demo data. These are synthetic figures for a demonstration; they are not read from the platform.',
    totals: 'Totals', obligations: 'Obligations', overdue: 'Overdue', dueSoon: 'Due soon', complete: 'Complete', outstanding: 'Attestations outstanding',
    table: 'Obligations', name: 'Obligation', regulation: 'Regulation', due: 'Due', assigned: 'Assigned', done: 'Done', left: 'Outstanding', state: 'State',
    policies: 'Policies in effect', findings: 'Open findings', refused: 'The compliance overview is for compliance oversight roles.',
    'state.overdue': 'Overdue', 'state.due-soon': 'Due soon', 'state.complete': 'Complete', 'state.upcoming': 'Upcoming',
  },
  'es-US': {
    title: 'Resumen de cumplimiento', demoTag: 'Demostración', demo: 'Datos de demostración. Son cifras sintéticas; no se leen de la plataforma.',
    totals: 'Totales', obligations: 'Obligaciones', overdue: 'Vencidas', dueSoon: 'Por vencer', complete: 'Completas', outstanding: 'Atestaciones pendientes',
    table: 'Obligaciones', name: 'Obligación', regulation: 'Normativa', due: 'Vence', assigned: 'Asignadas', done: 'Hechas', left: 'Pendientes', state: 'Estado',
    policies: 'Políticas vigentes', findings: 'Hallazgos abiertos', refused: 'El resumen de cumplimiento es para los roles de supervisión de cumplimiento.',
    'state.overdue': 'Vencida', 'state.due-soon': 'Por vencer', 'state.complete': 'Completa', 'state.upcoming': 'Próxima',
  },
})

const TONES = Object.freeze({ overdue: 'danger', 'due-soon': 'warn', complete: 'ok', upcoming: 'neutral' })
const copyFor = (state) => {
  const locale = state.preferences?.locale ?? 'en-US'
  return COMPLIANCE_COPY[locale] ?? COMPLIANCE_COPY[String(locale).split('-')[0] === 'es' ? 'es-US' : 'en-US']
}

/** Which simulated roles see the overview: the oversight actor stands for the demo administrator only. */
export const complianceActorFor = (state) => (state.role === 'admin' ? DEMO_OVERSIGHT_ACTOR : { roles: [state.role] })

export const renderComplianceOverview = (state) => {
  const t = copyFor(state)
  const locale = state.preferences?.locale ?? 'en-US'
  const home = buildComplianceHome(createComplianceService(), { actor: complianceActorFor(state), now: DEMO_NOW })
  if (!home.found) return html`<section class="card" aria-labelledby="cmp-title"><h1 id="cmp-title">${t.title}</h1><p role="status">${t.refused}</p></section>`
  const number = (value) => new Intl.NumberFormat(locale).format(value)
  const date = (iso) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(iso))
  return html`<div class="stack" data-compliance-demo>
    <header class="page-head"><div><h1 id="cmp-title">${t.title}</h1>
      <p role="note">${statusPill({ label: t.demoTag, tone: 'info' })} ${t.demo}</p></div></header>
    <section class="card" aria-labelledby="cmp-totals"><h2 id="cmp-totals">${t.totals}</h2>
      <dl class="stats">
        <div class="stat"><dt>${t.obligations}</dt><dd>${number(home.totals.obligations)}</dd></div>
        <div class="stat ${home.totals.overdue ? 'stat--danger' : ''}"><dt>${t.overdue}</dt><dd>${number(home.totals.overdue)}</dd></div>
        <div class="stat"><dt>${t.dueSoon}</dt><dd>${number(home.totals.dueSoon)}</dd></div>
        <div class="stat"><dt>${t.complete}</dt><dd>${number(home.totals.complete)}</dd></div>
        <div class="stat"><dt>${t.outstanding}</dt><dd>${number(home.totals.outstanding)}</dd></div>
        <div class="stat"><dt>${t.policies}</dt><dd>${number(home.policies.inEffect)}</dd></div>
        <div class="stat"><dt>${t.findings}</dt><dd>${number(home.findings.open)}</dd></div>
      </dl></section>
    <section class="card" aria-labelledby="cmp-table"><h2 id="cmp-table">${t.table}</h2>
      <ul class="stack" role="list">${home.obligations.map((row) => html`<li class="card"><div class="row row--between"><h3>${row.name}</h3>${statusPill({ label: t[`state.${row.state}`], tone: TONES[row.state] })}</div>
        <p class="muted">${row.regulation ?? ''}</p>
        <dl class="stats"><div class="stat"><dt>${t.due}</dt><dd>${date(row.dueAt)}</dd></div><div class="stat"><dt>${t.assigned}</dt><dd>${number(row.assigned)}</dd></div><div class="stat"><dt>${t.done}</dt><dd>${number(row.complete)}</dd></div><div class="stat"><dt>${t.left}</dt><dd>${number(row.outstanding)}</dd></div></dl></li>`)}</ul></section>
  </div>`
}
