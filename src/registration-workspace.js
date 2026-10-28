import { buildMockStudentScheduleOptions } from './integrations/ai-router-client.js'
import { courseCatalogModel, registrationWorkspaceModel, lifecycleWorkflowModel } from './portal-data.js'
import {
  renderObjectBadges,
  renderClassTypeCards,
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
  renderRulesEngineSection,
  renderModuleProjectSection,
} from './student-domain.js'
import { renderApp } from './app-render.js'

export let registrationDecisionStudiosModule = null
export let registrationDecisionStudiosLoad = null

export const loadRegistrationDecisionStudios = () => {
  if (registrationDecisionStudiosModule) {
    return Promise.resolve(registrationDecisionStudiosModule)
  }

  if (!registrationDecisionStudiosLoad) {
    registrationDecisionStudiosLoad = import('./registration-workspace-composition.js')
      .then((module) => {
        registrationDecisionStudiosModule = module
        renderApp()
        return module
      })
      .catch((error) => {
        registrationDecisionStudiosLoad = null
        console.error('Unable to load registration decision studios.', error)
        return null
      })
  }

  return registrationDecisionStudiosLoad
}

export const renderRegistrationDecisionStudios = (input) => {
  if (registrationDecisionStudiosModule) {
    return registrationDecisionStudiosModule.renderRegistrationDecisionStudios(input)
  }

  void loadRegistrationDecisionStudios()
  return `
    <section class="panel workspace-loading-state" aria-live="polite">
      <p class="eyebrow">Loading registration workspace</p>
      <h3>Preparing your planning and seat-request tools</h3>
      <p>Schedule, section, and request detail load only when this workspace is opened.</p>
    </section>
  `
}

export const renderRegistrationWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(registrationWorkspaceModel.registrationSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const modeHtml = renderPillRow(registrationWorkspaceModel.registrationModes)
  const signalHtml = renderPillRow(registrationWorkspaceModel.registrationSignals)
  const aiFlowHtml = renderMetricCards(registrationWorkspaceModel.aiRegistrationFlow, 'enrollment-summary-card', 'enrollment-summary-label')
  const ruleBuilderSummaryHtml = renderMetricCards(registrationWorkspaceModel.ruleBuilderSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const overrideSummaryHtml = renderMetricCards(registrationWorkspaceModel.overrideSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const workflowSummaryHtml = renderMetricCards(registrationWorkspaceModel.workflowSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const workflowAuthoringSummaryHtml = renderMetricCards(registrationWorkspaceModel.workflowAuthoringSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const waitlistSummaryHtml = renderMetricCards(registrationWorkspaceModel.waitlistSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const comparisonSignalHtml = renderPillRow(registrationWorkspaceModel.comparisonSignals)
  const restrictionHtml = renderPillRow(registrationWorkspaceModel.studentRestrictions)
  const calendarSyncSummaryHtml = renderMetricCards(registrationWorkspaceModel.calendarSyncSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const calendarDestinationHtml = renderPillRow(registrationWorkspaceModel.calendarDestinations)
  const calendarAuthSignalHtml = renderPillRow(registrationWorkspaceModel.calendarAuthSignals)
  const overrideSignalHtml = renderPillRow(registrationWorkspaceModel.overrideSignals)
  const workflowTaskFieldHtml = renderPillRow(registrationWorkspaceModel.workflowTaskFields)
  const workflowExecutionTypeHtml = renderPillRow(registrationWorkspaceModel.workflowExecutionTypes)
  const waitlistSignalHtml = renderPillRow(registrationWorkspaceModel.waitlistSignals)
  const statusProgressionHtml = renderPillRow(lifecycleWorkflowModel.statusStates)
  const restrictionEditorHtml = registrationWorkspaceModel.restrictionEditorOptions
    .map(
      (option) => `
        <article class="catalog-card">
          <h4>${option.label}</h4>
          <p><strong>${option.value}</strong></p>
          <p>${option.note}</p>
        </article>
      `,
    )
    .join('')
  const restrictionHandlingHtml = renderListItems(registrationWorkspaceModel.restrictionHandling)
  const scheduleComparisonHtml = registrationWorkspaceModel.scheduleComparison
    .map(
      (schedule) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${schedule.label}</h4>
            <span>${schedule.status}</span>
          </div>
          <p><strong>${schedule.fit}</strong></p>
          <p>${schedule.risk}</p>
          <p><strong>Fallback order</strong> ${schedule.fallbackOrder}</p>
          <p><strong>Restriction outcome</strong> ${schedule.restrictionOutcome}</p>
          ${renderPillRow(schedule.classes)}
          <ul class="policy-list compact-policy-list">${renderListItems(schedule.notes)}</ul>
        </article>
      `,
    )
    .join('')
  const searchPromptHtml = renderListItems(registrationWorkspaceModel.searchPrompts)
  const queueHtml = renderListItems(registrationWorkspaceModel.requestQueues)
  const rulesOutcomeHtml = renderListItems(registrationWorkspaceModel.rulesOutcomes)
  const scheduleAutomationHtml = renderListItems(registrationWorkspaceModel.scheduleAutomationModes)
  const inventoryBehaviorHtml = renderListItems(registrationWorkspaceModel.inventoryBehavior)
  const overrideQueueHtml = renderListItems(registrationWorkspaceModel.overrideQueues)
  const overrideWorkflowHtml = renderListItems(registrationWorkspaceModel.overrideWorkflows)
  const workflowPrincipleHtml = renderListItems(registrationWorkspaceModel.workflowPrinciples)
  const workflowBranchHtml = renderListItems(registrationWorkspaceModel.workflowBranches)
  const workflowAuthoringPromptHtml = renderListItems(registrationWorkspaceModel.workflowAuthoringPrompts)
  const workflowAiInferenceHtml = renderListItems(registrationWorkspaceModel.workflowAiInferences)
  const workflowRefinementModeHtml = renderListItems(registrationWorkspaceModel.workflowRefinementModes)
  const waitlistAuthoringPromptHtml = renderListItems(registrationWorkspaceModel.waitlistAuthoringPrompts)
  const waitlistAiInferenceHtml = renderListItems(registrationWorkspaceModel.waitlistAiInferences)
  const waitlistBranchHtml = renderListItems(registrationWorkspaceModel.waitlistBranches)
  const waitlistTimerHtml = renderListItems(registrationWorkspaceModel.waitlistTimers)
  const approvalGuardrailHtml = renderListItems(registrationWorkspaceModel.approvalGuardrails)
  const calendarDeliveryModeHtml = renderListItems(registrationWorkspaceModel.calendarDeliveryModes)
  const calendarDeliveryFlowHtml = renderListItems(registrationWorkspaceModel.calendarDeliveryFlow)
  const calendarSyncStateHtml = renderListItems(registrationWorkspaceModel.calendarSyncStates)
  const calendarPayloadSummaryHtml = renderMetricCards(registrationWorkspaceModel.calendarPayloadSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const calendarPayloadFieldHtml = renderPillRow(registrationWorkspaceModel.calendarPayloadFields)
  const calendarRecurringPatternHtml = renderListItems(registrationWorkspaceModel.calendarRecurringPatterns)
  const calendarResyncRuleHtml = renderListItems(registrationWorkspaceModel.calendarResyncRules)
  const calendarProviderStateHtml = registrationWorkspaceModel.calendarProviderStates
    .map(
      (provider) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${provider.provider}</h4>
            <span>${provider.status}</span>
          </div>
          <p><strong>${provider.accountType}</strong></p>
          <p><strong>Next action</strong> ${provider.action}</p>
          <p>${provider.note}</p>
        </article>
      `,
    )
    .join('')
  const calendarExceptionScenarioHtml = registrationWorkspaceModel.calendarExceptionScenarios
    .map(
      (scenario) => `
        <article class="catalog-card">
          <h4>${scenario.label}</h4>
          <p><strong>Trigger</strong> ${scenario.trigger}</p>
          <p>${scenario.calendarAction}</p>
        </article>
      `,
    )
    .join('')
  const sampleCalendarPayloadHtml = registrationWorkspaceModel.sampleCalendarPayloads
    .map(
      (payload) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${payload.label}</h4>
            <span>${payload.status}</span>
          </div>
          <p><strong>${payload.pattern}</strong></p>
          ${renderPillRow(payload.details)}
        </article>
      `,
    )
    .join('')
  const ruleTypeHtml = renderPillRow(registrationWorkspaceModel.ruleTypes)
  const ruleFieldHtml = renderPillRow(registrationWorkspaceModel.ruleBuilderFields)
  const ruleOperatorHtml = renderPillRow(registrationWorkspaceModel.ruleBuilderOperators)
  const authoredRuleHtml = registrationWorkspaceModel.authoredRules
    .map(
      (rule) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${rule.priority}. ${rule.name}</h4>
            <span>${rule.active ? 'Active' : 'Inactive'}</span>
          </div>
          <p><strong>${rule.type}</strong></p>
          <p>${rule.condition}</p>
          <p>${rule.outcome}</p>
        </article>
      `,
    )
    .join('')
  const decisionTraceHtml = renderListItems(registrationWorkspaceModel.sampleDecisionTrace.explanation)
  const overrideScenarioHtml = registrationWorkspaceModel.overrideScenarios
    .map(
      (scenario) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${scenario.label}</h4>
            <span>${scenario.status}</span>
          </div>
          <p><strong>${scenario.owner}</strong></p>
          <p>${escapeHtml(scenario.note)}</p>
          <p><strong>Calendar impact</strong> ${scenario.calendarImpact}</p>
        </article>
      `,
    )
    .join('')
  const overrideTraceHtml = renderListItems(registrationWorkspaceModel.sampleOverrideTrace.explanation)
  const workflowStepHtml = registrationWorkspaceModel.workflowFlowSteps
    .map(
      (step) => `
        <article class="catalog-card">
          <h4>${step.label}</h4>
          <p><strong>${step.type}</strong></p>
          <p>${step.note}</p>
        </article>
      `,
    )
    .join('')
  const workflowHistoryHtml = registrationWorkspaceModel.workflowExecutionHistory
    .map(
      (entry) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${entry.step}</h4>
            <span>${entry.status}</span>
          </div>
          <p><strong>${entry.trigger}</strong></p>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('')
  const workflowDesignerOutputHtml = renderMetricCards(registrationWorkspaceModel.workflowDesignerOutputs, 'enrollment-summary-card', 'enrollment-summary-label')
  const waitlistStepHtml = registrationWorkspaceModel.waitlistFlowSteps
    .map(
      (step) => `
        <article class="catalog-card">
          <h4>${step.label}</h4>
          <p><strong>${step.type}</strong></p>
          <p>${step.note}</p>
        </article>
      `,
    )
    .join('')
  const waitlistScenarioHtml = registrationWorkspaceModel.waitlistScenarios
    .map(
      (scenario) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${scenario.label}</h4>
            <span>${scenario.status}</span>
          </div>
          <p>${escapeHtml(scenario.note)}</p>
        </article>
      `,
    )
    .join('')
  const waitlistHistoryHtml = registrationWorkspaceModel.waitlistExecutionHistory
    .map(
      (entry) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${entry.step}</h4>
            <span>${entry.status}</span>
          </div>
          <p><strong>${entry.trigger}</strong></p>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('')
  const searchFacetHtml = renderPillRow(courseCatalogModel.searchFacets)
  const sectionAttributeHtml = renderPillRow(courseCatalogModel.sectionAttributes)
  const scheduleViewHtml = renderListItems(courseCatalogModel.scheduleViews)
  const rulesEngineHtml = renderListItems(courseCatalogModel.rulesEngineChecks)
  const classTypeHtml = renderClassTypeCards()
  const registrationStudioOptions = buildMockStudentScheduleOptions(user, {
    task: 'registration_guidance',
    context: {
      schedulePreferences: user.schedulePreferences || {},
      draftScheduleEdits: user.scheduleEdits || {},
    },
  })
  const registrationDecisionStudiosHtml = renderRegistrationDecisionStudios({
    user,
    scheduleOptions: registrationStudioOptions,
    courses: courseCatalogModel.catalogCourses,
    escapeHtml,
  })
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student, Registrar',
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

    ${registrationDecisionStudiosHtml}



    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Student journey',
      title: 'From enrollment into registration and status',
      contentHtml: renderLifecycleJourney({
        journeyKey: 'registration',
        userId: user.id,
        title: 'Registration',
        intro: 'Registration is its own downstream process. Once the student is enrolled, they request classes, the schedule runs through rules and inventory checks, and the resulting status is published back to the student and staff. Every draft workflow should be simulated across success, fallback, and block paths before activation.',
        stageIds: ['register', 'registration_workflow', 'student_status'],
        statusStates: ['Enrolled', 'Registering', 'Waitlisted', 'Registered', 'Active student'],
        branchRules: [
          'If a requested section fails rules or has no seat, the system should try the next valid schedule or a waitlist path before giving up.',
          'If the student adds schedule restrictions, every revision must pass through the same registration workflow before submission.',
          'Final student status should clearly show whether the learner is registered, partially registered, waitlisted, or blocked.',
        ],
      }),
    })}

    <section class="info-grid module-grid">
      <div class="panel enrollment-panel-block">
        <h3>Registration modes</h3>
        <p>${item.schedulingContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel enrollment-panel-block">
        <h3>Search and status signals</h3>
        ${signalHtml}
        <p><strong>Status progression</strong></p>
        ${statusProgressionHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'AI-first registration',
      title: 'Schedule builder, student edits, and guided prompts',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${aiFlowHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Search facets</h3>
            ${searchFacetHtml}
            ${sectionAttributeHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Common student prompts</h3>
            <ul class="policy-list compact-policy-list">${searchPromptHtml}</ul>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Student restrictions</h3>
            ${restrictionHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Constraint handling</h3>
            <ul class="policy-list compact-policy-list">${restrictionHandlingHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${restrictionEditorHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Student comparison',
      title: 'Compare schedules A, B, and C before submission',
      contentHtml: `
        <div class="panel enrollment-panel-block">
          <h3>Comparison signals</h3>
          ${comparisonSignalHtml}
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${scheduleComparisonHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Task orchestration',
      title: 'Construct registration as explicit tasks and branching flows',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${workflowSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Task fields</h3>
            ${workflowTaskFieldHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Execution types</h3>
            ${workflowExecutionTypeHtml}
          </div>
        </div>
        <section class="enrollment-summary-grid">
          ${workflowAuthoringSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Author in plain English</h3>
            <ul class="policy-list compact-policy-list">${workflowAuthoringPromptHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>What AI should infer</h3>
            <ul class="policy-list compact-policy-list">${workflowAiInferenceHtml}</ul>
          </div>
        </div>
        <section class="enrollment-summary-grid">
          ${workflowDesignerOutputHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Flow principles</h3>
            <ul class="policy-list compact-policy-list">${workflowPrincipleHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Branch logic</h3>
            <ul class="policy-list compact-policy-list">${workflowBranchHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${workflowStepHtml}
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Refine in the flow designer</h3>
          <ul class="policy-list compact-policy-list">${workflowRefinementModeHtml}</ul>
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Execution history preview</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${workflowHistoryHtml}
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Waitlist orchestration',
      title: 'Author AI-driven waitlist offers, timers, and acceptance flows',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${waitlistSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Waitlist signals</h3>
            ${waitlistSignalHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Author in plain English</h3>
            <ul class="policy-list compact-policy-list">${waitlistAuthoringPromptHtml}</ul>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>What AI should infer</h3>
            <ul class="policy-list compact-policy-list">${waitlistAiInferenceHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Branch and expiry logic</h3>
            <ul class="policy-list compact-policy-list">${waitlistBranchHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${waitlistStepHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Timer behavior</h3>
            <ul class="policy-list compact-policy-list">${waitlistTimerHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Execution history preview</h3>
            <div class="catalog-grid compact-catalog-grid">
              ${waitlistHistoryHtml}
            </div>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${waitlistScenarioHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Overrides and approvals',
      title: 'Guide advisor and registrar decisions when schedules need exceptions',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${overrideSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Approval signals</h3>
            ${overrideSignalHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Override workflows</h3>
            <ul class="policy-list compact-policy-list">${overrideWorkflowHtml}</ul>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Review queues</h3>
            <ul class="policy-list compact-policy-list">${overrideQueueHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Approval guardrails</h3>
            <ul class="policy-list compact-policy-list">${approvalGuardrailHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${overrideScenarioHtml}
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Override trace preview</h3>
          <p><strong>Student</strong> ${registrationWorkspaceModel.sampleOverrideTrace.student}</p>
          <p><strong>Requested by</strong> ${registrationWorkspaceModel.sampleOverrideTrace.requestedBy}</p>
          <p><strong>Approver chain</strong></p>
          ${renderPillRow(registrationWorkspaceModel.sampleOverrideTrace.approvers)}
          <p><strong>Final outcome</strong> ${registrationWorkspaceModel.sampleOverrideTrace.finalOutcome}</p>
          <ul class="policy-list compact-policy-list">${overrideTraceHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Final delivery',
      title: 'Download or sync the confirmed schedule to personal or school calendars',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${calendarSyncSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Calendar destinations</h3>
            ${calendarDestinationHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Delivery flow</h3>
            <ul class="policy-list compact-policy-list">${calendarDeliveryFlowHtml}</ul>
          </div>
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Supported handoff modes</h3>
          <ul class="policy-list compact-policy-list">${calendarDeliveryModeHtml}</ul>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Auth and policy signals</h3>
            ${calendarAuthSignalHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Sync-state handling</h3>
            <ul class="policy-list compact-policy-list">${calendarSyncStateHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${calendarProviderStateHtml}
        </div>
        <section class="enrollment-summary-grid">
          ${calendarPayloadSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Payload fields</h3>
            ${calendarPayloadFieldHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Recurring pattern handling</h3>
            <ul class="policy-list compact-policy-list">${calendarRecurringPatternHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${calendarExceptionScenarioHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Cancel and resync rules</h3>
            <ul class="policy-list compact-policy-list">${calendarResyncRuleHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Sample published events</h3>
            <div class="catalog-grid compact-catalog-grid">
              ${sampleCalendarPayloadHtml}
            </div>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Rules and fallback',
      title: 'Validate schedules before automated submission',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Rules checks</h3>
            <ul class="policy-list compact-policy-list">${rulesEngineHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Typical outcomes</h3>
            <ul class="policy-list compact-policy-list">${rulesOutcomeHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'enrollment-workspace-panel',
      blockClass: 'enrollment-panel-block',
      moduleKey: 'registration',
      title: 'Reusable registration rules engine',
      context: 'Apply deterministic schedule-validation rules against live instructional supply so option A, B, and C can be checked, submitted, and explained consistently.',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Rule builder',
      title: 'Author and preview registration automation rules',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${ruleBuilderSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Rule builder controls</h3>
            <p>Define ordered rules for eligibility, conflicts, fallback order, inventory handling, and SMS notifications so the AI can submit schedules safely on the student’s behalf.</p>
            <strong>Rule types</strong>
            ${ruleTypeHtml}
            <strong>Available fields</strong>
            ${ruleFieldHtml}
            <strong>Operators</strong>
            ${ruleOperatorHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Decision trace preview</h3>
            <p><strong>Student</strong> ${registrationWorkspaceModel.sampleDecisionTrace.applicant}</p>
            <p><strong>Matched rules</strong></p>
            ${renderPillRow(registrationWorkspaceModel.sampleDecisionTrace.matchedRules)}
            <p><strong>Final outcome</strong> ${registrationWorkspaceModel.sampleDecisionTrace.finalOutcome}</p>
            <ul class="policy-list compact-policy-list">${decisionTraceHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${authoredRuleHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Automation and inventory',
      title: 'Fallback submission, notifications, and downstream demand impact',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Request queue</h3>
            <ul class="policy-list compact-policy-list">${queueHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Schedule views</h3>
            <ul class="policy-list compact-policy-list">${scheduleViewHtml}</ul>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Schedule automation</h3>
            <ul class="policy-list compact-policy-list">${scheduleAutomationHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Supported class structures</h3>
            <div class="schedule-grid compact-schedule-grid">
              ${classTypeHtml}
            </div>
          </div>
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Inventory behavior</h3>
          <ul class="policy-list compact-policy-list">${inventoryBehaviorHtml}</ul>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'enrollment-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power AI schedule building, orchestration, and student notifications',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'enrollment-workspace-panel',
      title: 'Schedule-building and submission questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}
