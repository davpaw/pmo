import { renderFinanceStudio } from './finance-studio.js'
import { renderAcceptanceStudio } from './enrollment-acceptance-studio.js'
import {
  aiInteractionModel,
  enrollmentWorkspaceModel,
  financeModel,
  financeWorkspaceModel,
  roleProfiles,
  advisingModel,
} from './portal-data.js'
import {
  renderObjectBadges,
  renderFundingCards,
  renderPointOfViewCards,
  renderMetricCards,
  renderPillRow,
} from './render-helpers.js'
import { escapeHtml, renderListItems } from './recruiting-editors.js'
import { renderLifecycleJourney } from './lifecycle-render.js'
import {
  getActiveRolesLabel,
  renderSummaryList,
  renderWorkspaceSection,
  renderPointOfViewSection,
  renderModuleProjectSection,
} from './student-domain.js'

export const renderFinanceWorkspace = (section, item, user) => {
  const activeRoles = user.roles
    .map((role) => roleProfiles[role].label)
    .join(', ')
  const routeByLaunchPadKey = {
    billing: `${section.id}/${item.id}/0`,
    aid_eligibility: `${section.id}/${item.id}/1`,
    work_study_compliance: `${section.id}/${item.id}/2`,
  }

  const balanceHtml = financeWorkspaceModel.balanceSummary
    .map(
      (entry) => `
        <article class="finance-summary-card">
          <span class="finance-summary-label">${entry.label}</span>
          <strong>${entry.value}</strong>
          <p>${escapeHtml(entry.note)}</p>
        </article>
      `,
    )
    .join('')

  const queueHtml = financeWorkspaceModel.workQueues
    .map((entry) => `<li>${entry}</li>`)
    .join('')

  const signalHtml = financeWorkspaceModel.financeSignals
    .map((signal) => `<span class="payment-pill">${signal}</span>`)
    .join('')

  const functionHtml = financeWorkspaceModel.staffFunctions
    .map((fn) => `<li>${fn}</li>`)
    .join('')
  const paymentPostingOutcomeHtml = financeWorkspaceModel.paymentPostingContract.requiredOutcomes
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const paymentPostingFieldHtml = financeWorkspaceModel.paymentPostingContract.journalEntryFields
    .map((field) => `<span class="payment-pill">${field}</span>`)
    .join('')
  const journalAgentDispatchHtml = financeWorkspaceModel.journalProcessingAgent.dispatchModes
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const journalAgentStageHtml = financeWorkspaceModel.journalProcessingAgent.processingStages
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const journalAgentMediationHtml = financeWorkspaceModel.journalProcessingAgent.mediationOutputs
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const journalAgentReasonCodeHtml = financeWorkspaceModel.journalProcessingAgent.unresolvedReasonCodes
    .map((entry) => `<span class="payment-pill">${entry}</span>`)
    .join('')
  const aidEligibilityDecisionHtml = financeWorkspaceModel.aidEligibilityScaffold.decisionStates
    .map((entry) => `<span class="payment-pill">${entry}</span>`)
    .join('')
  const aidEligibilityContextHtml = financeWorkspaceModel.aidEligibilityScaffold.contextFields
    .map((entry) => `<span class="payment-pill">${entry}</span>`)
    .join('')
  const aidEligibilityOperatorHtml = financeWorkspaceModel.aidEligibilityScaffold.operators
    .map((entry) => `<span class="payment-pill">${entry}</span>`)
    .join('')
  const aidEligibilityRuleExampleHtml = financeWorkspaceModel.aidEligibilityScaffold.ruleExamples
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const aidEligibilityOutputHtml = financeWorkspaceModel.aidEligibilityScaffold.requiredOutputs
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const aidSchedulerStepHtml = financeWorkspaceModel.aidEligibilityScaffold.schedulerWorkflow.steps
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const aidSchedulerTransitionHtml = financeWorkspaceModel.aidEligibilityScaffold.schedulerWorkflow.transitions
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const aidSchedulerRecordFieldHtml = financeWorkspaceModel.aidEligibilityScaffold.schedulerWorkflow.executionRecordFields
    .map((entry) => `<span class="payment-pill">${entry}</span>`)
    .join('')
  const billingLaunchPadHtml = financeWorkspaceModel.billingLaunchPad
    .map(
      (entry) => `
        <button type="button" class="action-card" data-route="${routeByLaunchPadKey[entry.route] || `${section.id}/${item.id}`}">
          <span class="action-label">${entry.status}</span>
          <strong>${entry.label}</strong>
          <p>${entry.summary}</p>
          <p><strong>Package</strong> ${entry.packageName}</p>
        </button>
      `,
    )
    .join('')

  const fundingHtml = renderFundingCards()
  const paymentMethods = financeModel.paymentMethods
    .map((method) => `<span class="payment-pill">${method}</span>`)
    .join('')
  const financeStudioHtml = renderFinanceStudio({ escapeHtml })

  return `
    <section class="domain-hero module-hero finance-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="finance-summary-grid">
      ${balanceHtml}
    </section>

    ${financeStudioHtml}

    <section class="info-grid module-grid">
      <div class="panel finance-panel-block">
        <h3>Student funding model</h3>
        <p>${item.financeContext.fundingModel}</p>
        <div class="finance-grid compact-finance-grid">
          ${fundingHtml}
        </div>
      </div>
      <div class="panel finance-panel-block">
        <h3>Payment operations</h3>
        <p>${item.financeContext.paymentModel}</p>
        <div class="award-pill-row">${paymentMethods}</div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Case management</p>
          <h3>Risk, queue, and staff operations</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel finance-panel-block">
          <h3>Current work queue</h3>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
        <div class="panel finance-panel-block">
          <h3>Risk signals</h3>
          <div class="award-pill-row">${signalHtml}</div>
          <dl class="summary-list">
            <div>
              <dt>Active roles</dt>
              <dd>${activeRoles}</dd>
            </div>
            <div>
              <dt>Workspace pattern</dt>
              <dd>${item.experience.surface}</dd>
            </div>
            <div>
              <dt>Primary POVs</dt>
              <dd>Returning Student, Registrar</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Institutional support</p>
          <h3>Finance office workflow</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel finance-panel-block">
          <h3>Operational context</h3>
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${functionHtml}</ul>
        </div>
        <div class="panel finance-panel-block">
          <h3>Advising and AI channels</h3>
          <div class="award-pill-row">${advisingModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')}</div>
          <ul class="policy-list compact-policy-list">${aiInteractionModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')}</ul>
        </div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Payment posting contract</p>
          <h3>Credit account and journal entry are both required</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel finance-panel-block">
          <h3>Posting rule</h3>
          <p>${financeWorkspaceModel.paymentPostingContract.summary}</p>
          <ul class="policy-list compact-policy-list">${paymentPostingOutcomeHtml}</ul>
        </div>
        <div class="panel finance-panel-block">
          <h3>Journal entry scaffold</h3>
          <p>Finance module must receive this minimum entry shape for every posted payment.</p>
          <div class="award-pill-row">${paymentPostingFieldHtml}</div>
        </div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Agent dispatch pattern</p>
          <h3>Journal processing agent with mediation handoff</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel finance-panel-block">
          <h3>Dispatch and processing</h3>
          <p>${financeWorkspaceModel.journalProcessingAgent.summary}</p>
          <p><strong>Dispatch modes</strong></p>
          <ul class="policy-list compact-policy-list">${journalAgentDispatchHtml}</ul>
          <p><strong>Processing stages</strong></p>
          <ul class="policy-list compact-policy-list">${journalAgentStageHtml}</ul>
        </div>
        <div class="panel finance-panel-block">
          <h3>Mediation outputs</h3>
          <ul class="policy-list compact-policy-list">${journalAgentMediationHtml}</ul>
          <p><strong>Unresolved reason codes</strong></p>
          <div class="award-pill-row">${journalAgentReasonCodeHtml}</div>
        </div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Aid eligibility scaffold</p>
          <h3>BidMatch-style rules with Scheduler workflow orchestration</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel finance-panel-block">
          <h3>Rules engine shape</h3>
          <p>${financeWorkspaceModel.aidEligibilityScaffold.summary}</p>
          <p><strong>Decision states</strong></p>
          <div class="award-pill-row">${aidEligibilityDecisionHtml}</div>
          <p><strong>Context fields</strong></p>
          <div class="award-pill-row">${aidEligibilityContextHtml}</div>
          <p><strong>Operators</strong></p>
          <div class="award-pill-row">${aidEligibilityOperatorHtml}</div>
          <ul class="policy-list compact-policy-list">${aidEligibilityRuleExampleHtml}</ul>
        </div>
        <div class="panel finance-panel-block">
          <h3>Workflow orchestration</h3>
          <p>${financeWorkspaceModel.aidEligibilityScaffold.schedulerWorkflow.taskModel}</p>
          <ul class="policy-list compact-policy-list">${aidSchedulerStepHtml}</ul>
          <p><strong>Transitions</strong></p>
          <ul class="policy-list compact-policy-list">${aidSchedulerTransitionHtml}</ul>
          <p><strong>Execution record fields</strong></p>
          <div class="award-pill-row">${aidSchedulerRecordFieldHtml}</div>
          <p><strong>Required outputs</strong></p>
          <ul class="policy-list compact-policy-list">${aidEligibilityOutputHtml}</ul>
        </div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Billing launch pad</p>
          <h3>Scaffolded billing projects by package boundary</h3>
        </div>
      </div>
      <div class="subproject-actions">
        ${billingLaunchPadHtml}
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Points of view</p>
          <h3>Finance questions and self-service</h3>
        </div>
      </div>
      <div class="pov-grid compact-pov-grid">
        ${renderPointOfViewCards(item.pointOfViews)}
      </div>
    </section>

    ${renderModuleProjectSection({
      sectionClass: 'finance-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power finance outreach and authorization',
    })}
  `
}

export const renderEnrollmentWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const acceptanceStudioHtml = renderAcceptanceStudio({ escapeHtml })
  const summaryHtml = renderMetricCards(enrollmentWorkspaceModel.matriculationSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const modeHtml = renderPillRow(enrollmentWorkspaceModel.matriculationModes)
  const signalHtml = renderPillRow(enrollmentWorkspaceModel.readinessSignals)
  const studentPromptHtml = renderListItems(enrollmentWorkspaceModel.studentPrompts)
  const queueHtml = renderListItems(enrollmentWorkspaceModel.requestQueues)
  const readinessOutcomeHtml = renderListItems(enrollmentWorkspaceModel.readinessOutcomes)
  const handoffMilestoneHtml = renderListItems(enrollmentWorkspaceModel.handoffMilestones)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Registrar',
  })

  return `
    <section class="domain-hero module-hero enrollment-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="enrollment-summary-grid">
      ${summaryHtml}
    </section>

    ${acceptanceStudioHtml}

    <section class="info-grid module-grid">
      <div class="panel enrollment-panel-block">
        <h3>Matriculation modes</h3>
        <p>${item.matriculationContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel enrollment-panel-block">
        <h3>Readiness and status signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Student journey',
      title: 'From offer decision into enrollment',
      contentHtml: renderLifecycleJourney({
        journeyKey: 'enrollment',
        userId: user.id,
        title: 'Enrollment',
        intro: 'Enrollment starts after the institution makes an offer and the student decides whether to accept or reject it. If the student accepts, the institution acknowledges the commitment and begins matriculation. Each child workflow should prove its paths in simulation before activation.',
        stageIds: ['student_decision', 'acknowledge', 'enroll', 'enrollment_workflow'],
        statusStates: ['Offered', 'Offer accepted', 'Offer declined', 'Enrolling', 'Enrolled'],
        branchRules: [
          'If the student rejects the offer, the institution acknowledges the outcome and closes the current enrollment path.',
          'If the student accepts the offer, congratulatory and next-step messages should launch immediately.',
          'The student becomes enrolled only after required readiness items, identity steps, and financial commitments are satisfied or waived.',
        ],
      }),
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Offer acceptance',
      title: 'Student decision and commitment prompts',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Student questions</h3>
            <ul class="policy-list compact-policy-list">${studentPromptHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Matriculation handoff</h3>
            <ul class="policy-list compact-policy-list">${handoffMilestoneHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Readiness decisioning',
      title: 'Checks before matriculation is confirmed',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Student and institution queue</h3>
            <ul class="policy-list compact-policy-list">${queueHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Typical outcomes</h3>
            <ul class="policy-list compact-policy-list">${readinessOutcomeHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'enrollment-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power offer acceptance, orchestration, and matriculation',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'enrollment-workspace-panel',
      title: 'Matriculation and verification questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}
