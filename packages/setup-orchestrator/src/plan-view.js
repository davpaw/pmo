import { html } from '@highered/shared-ui'
import { buildOnboardingPlan, planToView } from '../../customer-onboarding/src/index.js'

/**
 * The new-customer plan inside the setup screen: a few questions about the college, then
 * each phase with its steps, who does them, how long they take, and what is not built yet.
 */
export const readPlanInputs = (form) => {
  const data = new FormData(form)
  return {
    institutionName: String(data.get('institutionName') || ''),
    students: Number(data.get('students')) || undefined,
    apiSystems: Number(data.get('apiSystems')),
    documents: Number(data.get('documents')),
    useAIRouter: data.get('useAIRouter') === 'on',
    scheduler: data.get('scheduler') === 'on',
  }
}

export const renderPlanView = (inputs = {}) => {
  const plan = buildOnboardingPlan(inputs)
  const view = planToView(plan)
  const profile = plan.profile
  return html`
    <section class="setup-shell plan-shell">
      <header>
        <p class="eyebrow">New customer</p>
        <h1>Setup plan and timeline</h1>
        <p class="muted">${view.summary.note}</p>
      </header>

      <form class="decision-card" data-action="plan-inputs">
        <label>College name<input name="institutionName" value="${profile.institutionName}" /></label>
        <label>Students<input name="students" type="number" min="1" max="500000" value="${profile.students}" /></label>
        <label>College API systems to register<input name="apiSystems" type="number" min="0" max="50" value="${profile.apiSystems}" /></label>
        <label>Catalog and policy documents<input name="documents" type="number" min="0" max="100000" value="${profile.documents}" /></label>
        <label class="check"><input name="scheduler" type="checkbox" ${profile.scheduler ? 'checked' : ''} /> Recurring imports with Scheduler</label>
        <label class="check"><input name="useAIRouter" type="checkbox" ${profile.useAIRouter ? 'checked' : ''} /> AIRouter as a model option</label>
        <button type="submit">Update plan</button>
      </form>

      <div class="plan-summary" role="status">
        <p><strong>${view.summary.typical}</strong> expected, ${view.summary.best} at best, ${view.summary.worst} at worst</p>
        <p>${view.summary.attention} of staff attention, ${view.summary.approvals} approvals, ${view.summary.steps} steps</p>
        ${view.summary.gaps ? html`<p>${view.summary.gaps} steps have no working tool yet.</p>` : ''}
      </div>

      ${view.phases.map((phase) => html`
        <details class="plan-phase" ${phase.number <= 2 ? 'open' : ''}>
          <summary><span>${phase.number}. ${phase.title}</span><span class="muted">${phase.window}</span></summary>
          <ol class="plan-steps">
            ${phase.steps.map((step) => html`
              <li class="plan-step ${step.critical ? 'critical' : ''} ${step.support === 'gap' ? 'gap' : ''}">
                <strong>${step.title}</strong>
                <span class="muted">${step.ownerLabel}${step.approval ? ', approval needed' : ''} · ${step.time} (${step.range}) · ${step.tool || ''}</span>
                ${step.how ? html`<span class="muted">${step.how}</span>` : ''}
                ${step.gap ? html`<span class="plan-gap">Not built yet: ${step.gap}</span>` : ''}
              </li>
            `)}
          </ol>
        </details>
      `)}
    </section>
  `
}
