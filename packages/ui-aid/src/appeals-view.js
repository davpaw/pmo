import { button, createFormatters, decisionCard, eyebrow, html } from '@highered/shared-ui'
import { appealsMessage, plainOf } from './appeals-copy.js'
import { daysLeft, isIndependent, visibleTo } from './appeals-model.js'

const evidenceItem = (state, appeal, item, opened) => {
  const m = (id, values) => appealsMessage(state, id, values)
  const roleName = (id) => plainOf(m(`role.${id}`))
  const allowed = visibleTo(item, state.role)
  const list = plainOf(createFormatters(state.preferences).list(item.visibleTo.map(roleName)))
  return html`<li id="${item.id}"><strong>${item.label}</strong>
    <p class="muted">${m('evidence.visibleTo', { roles: list })}</p>
    ${!allowed ? html`<p class="notice notice--warn">${m('evidence.restricted')}</p>`
      : opened ? html`<p class="notice">${m('evidence.opened')}</p>`
      : button({ label: m('evidence.open'), data: { action: 'open-appeal-evidence', id: appeal.id, evidence: item.id } })}
  </li>`
}

const noticeFor = (state, decision) => appealsMessage(state, decision ? `notice.${decision.outcome}` : 'notice.pending')

/** The review of one appeal: statement, evidence by role, award, drafted note, precedent counts and a decision form. */
export const renderAppealCase = (state, appeal, current) => {
  const m = (id, values) => appealsMessage(state, id, values)
  const roleName = (id) => m(`role.${id}`)
  const format = createFormatters(state.preferences)
  const left = daysLeft(appeal, current.asOf)
  const independent = isIndependent(appeal, state.role)
  const decision = current.decision
  const evidenceLabel = (id) => appeal.evidence.find((item) => item.id === id)?.label ?? id
  return html`<article class="stack" aria-labelledby="appeal-case-title">
    <header><h2 id="appeal-case-title">${m('case.heading')}</h2>
      <p class="muted">${m('appeals.sample')}</p>
      <dl class="impact">
        <div><dt>${m('case.student')}</dt><dd>${appeal.student}</dd></div>
        <div><dt>${m('case.reviewer')}</dt><dd>${roleName(appeal.reviewer)}</dd></div>
        <div><dt>${m('case.preparer')}</dt><dd>${roleName(appeal.preparedBy)}</dd></div>
        <div><dt>${m('case.deadline', { date: plainOf(format.date(appeal.deadline)) })}</dt><dd>${left < 0 ? m('case.overdue') : m('case.daysLeft', { count: left })}</dd></div>
      </dl></header>
    <section class="card" aria-labelledby="appeal-statement"><h3 id="appeal-statement">${m('statement.heading')}</h3><p>${appeal.statement}</p></section>
    <section class="card" aria-labelledby="appeal-award"><h3 id="appeal-award">${m('award.heading')}</h3>
      <dl class="impact"><div><dt>${m('award.original')}</dt><dd>${format.currency(appeal.award.original)}</dd></div><div><dt>${m('award.proposed')}</dt><dd>${format.currency(appeal.award.proposed)}</dd></div></dl>
      <p class="muted">${m('award.note')}</p></section>
    <section class="card" aria-labelledby="appeal-evidence"><h3 id="appeal-evidence">${m('evidence.heading')}</h3>
      <ul class="plain">${appeal.evidence.map((item) => evidenceItem(state, appeal, item, current.opened.includes(item.id)))}</ul>
      <p class="muted">${m('evidence.audit')}</p></section>
    <section class="card" aria-labelledby="appeal-note"><h3 id="appeal-note">${m('note.heading')}</h3>
      <p class="notice">${m('note.status')}</p>
      <h4>${m('note.claims')}</h4>
      <ul>${appeal.note.claims.map((claim) => html`<li>${claim.text} <a href="#${claim.evidence}">${m('note.supportedBy', { evidence: evidenceLabel(claim.evidence) })}</a></li>`)}</ul>
      <h4>${m('note.missing')}</h4><ul>${appeal.note.missing.map((item) => html`<li>${item}</li>`)}</ul>
      <h4>${m('note.rule')}</h4><p>${appeal.note.rule}</p>
      <h4>${m('note.draftReason')}</h4><p>${appeal.note.draftReason}</p></section>
    <section class="card" aria-labelledby="appeal-precedent"><h3 id="appeal-precedent">${m('precedent.heading')}</h3>
      <p>${m('precedent.counts', appeal.precedent)}</p><p class="muted">${m('precedent.anonymous')}</p></section>
    <section class="card" aria-labelledby="appeal-notice"><h3 id="appeal-notice">${m('notice.heading')}</h3><p>${noticeFor(state, decision)}</p></section>
    ${decision
      ? html`<section class="card" aria-labelledby="appeal-decision"><h3 id="appeal-decision">${m('decision.heading')}</h3>
          <p role="status">${m('decision.recorded', { outcome: plainOf(m(`decision.${decision.outcome}`)), reason: decision.reason })}</p><p class="muted">${m('decision.demoOnly')}</p></section>`
      : independent
        ? decisionCard({
          id: 'appeal-decision-card', title: m('decision.heading'), headingLevel: 3,
          body: html`<p class="muted">${m('decision.notRecorded')}</p>`,
          withForm: true, form: { kind: 'aid-appeal', data: { id: appeal.id }, maxlength: 500 },
          reasonId: 'appeal-reason', reasonName: 'note', reasonLabel: m('decision.reason'),
          actions: [{ id: 'approved', label: m('decision.approve'), kind: 'approve' }, { id: 'declined', label: m('decision.decline'), kind: 'decline' }],
        })
        : html`<p class="notice notice--warn" role="status">${m('decision.notIndependent')}</p>`}
  </article>`
}

export const renderAidAppeals = (state) => {
  const m = (id, values) => appealsMessage(state, id, values)
  const current = state.appealCase
  return html`<div class="stack">
    <div>${eyebrow({ text: plainOf(m('appeals.eyebrow')) })}<h1>${m('appeals.title')}</h1><p class="muted">${m('appeals.intro')}</p><p class="muted">${m('appeals.noAward')}</p></div>
    ${current ? renderAppealCase(state, current.appeal, current) : html`<section class="card"><p>${m('appeals.empty')}</p></section>`}
  </div>`
}
