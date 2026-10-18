import { html } from '@highered/shared-ui'
import { money, renderTimeline } from '@highered/pilot-kernel'
import { COST_OF_ATTENDANCE, packageAid, stageChip, renderPackage, queueButton } from '@highered/pilot-lifecycle'

const AID_GROUPS = Object.freeze([
  ['To package', (app) => ['needs-package', 'on-hold'].includes(app.aid.status)],
  ['Offered', (app) => app.aid.status === 'offered'],
  ['Decided', (app) => ['accepted', 'declined'].includes(app.aid.status)],
])

export const renderAidDetail = (state, app) => {
  const pkg = app.aid.package || packageAid(app)
  const open = ['needs-package', 'on-hold'].includes(app.aid.status) && app.offer.status !== 'declined'
  return html`<article class="card" aria-labelledby="aid-detail-title">
    <div class="row row--between"><h2 id="aid-detail-title">${app.name}</h2>${stageChip(app)}</div>
    <dl class="impact">
      <div><dt>Cost of attendance</dt><dd>${money(COST_OF_ATTENDANCE)}</dd></div>
      <div><dt>Financial need</dt><dd>${money(app.need)}</dd></div>
      <div><dt>Grade average</dt><dd>${app.gpa.toFixed(1)}</dd></div>
    </dl>
    <h3>${app.aid.package ? 'Package released' : 'Proposed package'}</h3>
    ${renderPackage(pkg)}
    ${app.aid.status === 'on-hold' && html`<p class="notice notice--warn">Held: ${app.aid.note}</p>`}
    ${['accepted', 'declined'].includes(app.aid.status) && html`<p class="notice">The student ${app.aid.status === 'declined' ? 'declined aid' : app.aid.loanAccepted ? 'accepted everything, including the loan' : 'accepted the grant and scholarship, not the loan'}.</p>`}
    ${open ? html`<form data-form="aid-release" data-id="${app.id}" class="decide">
      <label for="aid-note-${app.id}">Reason (kept in the record)</label>
      <textarea id="aid-note-${app.id}" name="note" rows="3" maxlength="500" required></textarea>
      <div class="row">
        <button type="submit" class="btn btn--primary" name="decision" value="release">Release the package</button>
        <button type="submit" class="btn" name="decision" value="hold">Hold for review</button>
      </div>
    </form>` : ''}
    <p class="muted">Amounts reach the student only in their account. Email and text carry none.</p>
    ${renderTimeline(app.timeline)}
  </article>`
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

