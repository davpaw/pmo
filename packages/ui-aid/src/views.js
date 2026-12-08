import { decisionCard, html } from '@highered/shared-ui'
import { money, renderTimeline } from '@highered/ui-kernel'
import { COST_OF_ATTENDANCE, packageAid, stageChipFor, renderPackage, queueButton } from '@highered/ui-lifecycle'

const AID_GROUPS = Object.freeze([
  ['To package', (app) => ['needs-package', 'on-hold'].includes(app.aid.status)],
  ['Offered', (app) => app.aid.status === 'offered'],
  ['Decided', (app) => ['accepted', 'declined'].includes(app.aid.status)],
])

export const renderAidDetail = (state, app) => {
  const pkg = app.aid.package || packageAid(app)
  const open = ['needs-package', 'on-hold'].includes(app.aid.status) && app.offer.status !== 'declined'
  return decisionCard({
    id: 'aid-detail', title: app.name, headingLevel: 2, status: (([label, tone]) => ({ label, tone }))(stageChipFor(app)),
    body: html`<dl class="impact">
      <div><dt>Cost of attendance</dt><dd>${money(COST_OF_ATTENDANCE)}</dd></div>
      <div><dt>Financial need</dt><dd>${money(app.need)}</dd></div>
      <div><dt>Grade average</dt><dd>${app.gpa.toFixed(1)}</dd></div>
    </dl>
    <h3>${app.aid.package ? 'Package released' : 'Proposed package'}</h3>
    ${renderPackage(pkg)}
    ${app.aid.status === 'on-hold' && html`<p class="notice notice--warn">Held: ${app.aid.note}</p>`}
    ${['accepted', 'declined'].includes(app.aid.status) && html`<p class="notice">The student ${app.aid.status === 'declined' ? 'declined aid' : app.aid.loanAccepted ? 'accepted everything, including the loan' : 'accepted the grant and scholarship, not the loan'}.</p>`}
    <p class="muted">Amounts reach the student only in their account. Email and text carry none.</p>
    ${renderTimeline(app.timeline)}`,
    withForm: open, form: { kind: 'aid-release', data: { id: app.id }, maxlength: 500 },
    reasonId: `aid-note-${app.id}`, reasonName: 'note', reasonLabel: 'Reason (kept in the record)',
    actions: [{ id: 'release', label: 'Release the package', kind: 'approve' }, { id: 'hold', label: 'Hold for review', kind: 'decline' }],
  })
}

export const renderAidQueue = (state) => {
  const apps = state.applications.filter((app) => app.aid.status !== 'none')
  const selected = apps.find((app) => app.id === state.selectedApplicationId)
  return html`<div class="split">
    <section class="queue" aria-labelledby="queue-title">
      <h1 id="queue-title">Aid packages <span class="count">${apps.filter((app) => ['needs-package', 'on-hold'].includes(app.aid.status) && app.offer.status !== 'declined').length}</span></h1>
      ${AID_GROUPS.map(([label, test]) => {
        const group = apps.filter(test)
        return group.length > 0 && html`<h2 class="small">${label}</h2><ul class="plain">${group.map((app) => queueButton(state, app, 'select-application', `Need ${money(app.need)}`))}</ul>`
      })}
      ${apps.length === 0 && html`<p class="muted">Nothing to package yet. Admitted applicants appear here.</p>`}
    </section>
    <section class="detail" aria-label="Aid detail">${selected ? renderAidDetail(state, selected) : html`<div class="card"><p class="muted">Select a student to review their proposed package.</p></div>`}</section>
  </div>`
}

