import { lifecycleWorkflowModel } from './portal-data.js'
import { LIFECYCLE_JOURNEY_CONFIG } from './campus-map-model.js'
import { getLifecycleSimulationState, slugifyLabel } from './recruiting-workbench.js'
import { renderMetricCards, renderPillRow } from './render-helpers.js'
import { escapeHtml, renderListItems } from './recruiting-editors.js'
import { renderWorkspaceSection } from './student-domain.js'

export const LIFECYCLE_SIMULATION_BLOCKERS = new Set(['Needs review', 'Build next'])

export const getLifecycleBlockerPlan = (scenario) => {
  const requiresDesign = scenario.result === 'Build next'
  return {
    ...scenario,
    action: requiresDesign ? 'Design the missing branch' : 'Review the exception path',
    owner: requiresDesign ? `${scenario.owner || scenario.stageLabel} workflow owner` : `${scenario.owner || scenario.stageLabel} and policy owner`,
    gate: requiresDesign
      ? 'Add the branch, evidence, and recovery outcome; then rerun this scenario.'
      : 'Confirm the exception owner, notice, recovery timeline, and approval record.',
  }
}

export const buildLifecycleSimulationDashboard = ({ selectedStages, simulationState }) => {
  const scenarioEntries = selectedStages.flatMap((stage) => {
    return (stage.workflow?.scenarios || []).map((scenario) => ({
      ...scenario,
      stageLabel: stage.label,
      workflowLabel: stage.workflow.label,
      module: stage.module,
      owner: stage.owner,
    }))
  })
  const blockerCount = scenarioEntries.filter((scenario) => LIFECYCLE_SIMULATION_BLOCKERS.has(scenario.result)).length
  const alternateCount = scenarioEntries.filter((scenario) => scenario.result !== 'Pass').length
  const currentState = simulationState.promoted && simulationState.hasSimulated && blockerCount === 0
    ? 'Active'
    : simulationState.hasSimulated
      ? blockerCount === 0 ? 'Ready to activate' : 'Simulating'
      : 'Draft'
  const filteredScenarios = simulationState.filterMode === 'unresolved'
    ? scenarioEntries.filter((scenario) => LIFECYCLE_SIMULATION_BLOCKERS.has(scenario.result))
    : scenarioEntries
  const blockers = scenarioEntries
    .filter((scenario) => LIFECYCLE_SIMULATION_BLOCKERS.has(scenario.result))
    .map(getLifecycleBlockerPlan)

  return {
    currentState,
    canPromote: simulationState.hasSimulated && blockerCount === 0,
    childWorkflowCount: selectedStages.filter((stage) => stage.workflow).length,
    scenarioCount: scenarioEntries.length,
    blockerCount,
    alternateCount,
    blockers,
    filteredScenarios,
    metrics: [
      {
        label: 'Child workflows',
        value: `${selectedStages.filter((stage) => stage.workflow).length}`,
        note: 'Versioned workflow steps inside the parent journey.',
      },
      {
        label: 'Simulated paths',
        value: `${scenarioEntries.length}`,
        note: simulationState.hasSimulated ? `Last run: ${simulationState.lastRunLabel}` : 'Run a full simulation to validate branch coverage.',
      },
      {
        label: 'Activation blockers',
        value: `${blockerCount}`,
        note: blockerCount ? 'Named branches need a design decision or accountable sign-off.' : 'No blocking branches remain for this journey.',
      },
      {
        label: 'Parent state',
        value: currentState,
        note: simulationState.promoted && blockerCount === 0 ? 'The parent workflow is live.' : 'Promotion should follow successful simulation coverage.',
      },
    ],
    summary: simulationState.hasSimulated
      ? blockerCount
        ? `${blockerCount} activation blocker${blockerCount === 1 ? ' needs' : 's need'} an accountable next step before activation.`
        : 'All modeled branches passed simulation and are ready for activation.'
      : 'This workflow set is still in draft. Run simulation before making it active.',
  }
}

export const renderLifecycleBlockerCards = (blockers = []) => {
  if (!blockers.length) {
    return '<p class="lifecycle-blocker-clear"><strong>Activation gate clear.</strong> No unresolved branch requires design or sign-off.</p>'
  }

  return `<div class="catalog-grid compact-catalog-grid lifecycle-blocker-grid">${blockers.map((blocker) => `
    <article class="catalog-card lifecycle-blocker-card simulation-outcome-${slugifyLabel(blocker.result)}">
      <div class="object-card-top"><h4>${escapeHtml(blocker.label)}</h4><span>${escapeHtml(blocker.result)}</span></div>
      <p><strong>${escapeHtml(blocker.action)}</strong></p>
      <p>${escapeHtml(blocker.gate)}</p>
      <dl><div><dt>Accountable owner</dt><dd>${escapeHtml(blocker.owner)}</dd></div><div><dt>Evidence to resolve</dt><dd>${escapeHtml(blocker.note)}</dd></div></dl>
    </article>
  `).join('')}</div>`
}

export const buildLifecycleJourneySummary = (userId, journeyKey) => {
  const journey = LIFECYCLE_JOURNEY_CONFIG[journeyKey]
  const selectedStages = lifecycleWorkflowModel.stages.filter((stage) => journey.stageIds.includes(stage.id))
  const simulationState = getLifecycleSimulationState(userId, journeyKey)
  const dashboard = buildLifecycleSimulationDashboard({ selectedStages, simulationState })

  return {
    ...dashboard,
    journeyKey,
    label: journey.label,
    route: journey.route,
    simulationState,
  }
}

export const renderLifecycleChainDashboard = ({ userId }) => {
  const parentSummary = buildLifecycleJourneySummary(userId, 'student_lifecycle')
  const childSummaries = ['admissions', 'enrollment', 'registration'].map((journeyKey) => buildLifecycleJourneySummary(userId, journeyKey))
  const phaseCardsHtml = childSummaries
    .map(
      (summary, index) => `
        <article class="catalog-card lifecycle-phase-card">
          <div class="object-card-top">
            <h4>${index + 1}. ${summary.label}</h4>
            <span>${summary.blockerCount} blocker${summary.blockerCount === 1 ? '' : 's'}</span>
          </div>
          <p><strong>${summary.currentState}</strong></p>
          <p>${summary.summary}</p>
          <div class="workflow-step-meta">
            <span class="workflow-state-badge workflow-state-${slugifyLabel(summary.currentState)}">${summary.currentState}</span>
            <span>${summary.childWorkflowCount} child workflows</span>
            <span>${summary.scenarioCount} simulated paths</span>
          </div>
          ${summary.route ? `<button type="button" class="secondary-button" data-route="${summary.route}">Open ${summary.label}</button>` : ''}
        </article>
      `,
    )
    .join('')
  const scenarioCardsHtml = parentSummary.filteredScenarios.length
    ? parentSummary.filteredScenarios.slice(0, 6)
      .map(
        (scenario) => `
          <article class="catalog-card lifecycle-simulation-card simulation-outcome-${slugifyLabel(scenario.result)}">
            <div class="object-card-top">
              <h4>${scenario.label}</h4>
              <span>${scenario.stageLabel}</span>
            </div>
            <p><strong>${scenario.workflowLabel}</strong></p>
            <p>${escapeHtml(scenario.note)}</p>
            <span class="workflow-state-badge simulation-result-badge simulation-result-${slugifyLabel(scenario.result)}">${escapeHtml(scenario.result)}</span>
          </article>
        `,
      )
      .join('')
    : `
      <article class="catalog-card lifecycle-simulation-card">
        <div class="object-card-top">
          <h4>Lifecycle ready for activation</h4>
          <span>Student lifecycle</span>
        </div>
        <p><strong>All prioritized branches are currently resolved.</strong></p>
        <p>Run the complete simulation again after making draft changes to any child workflow.</p>
        <span class="workflow-state-badge workflow-state-ready-to-activate">Ready to activate</span>
      </article>
    `

  return renderWorkspaceSection({
    sectionClass: 'platform-panel',
    eyebrow: 'Lifecycle simulation',
    title: 'Institution-wide student lifecycle dashboard',
    contentHtml: `
      <div class="workflow-export-panel lifecycle-simulation-toolbar">
        <p>Admissions, enrollment, and registration are chained as one parent workflow. Run the full simulation, inspect unresolved branches, and promote the parent journey only when every child workflow is ready.</p>
        <div class="workflow-template-row">
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="run" data-lifecycle-journey="student_lifecycle">Run complete lifecycle simulation</button>
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="toggle_filter" data-lifecycle-journey="student_lifecycle">${parentSummary.simulationState.filterMode === 'unresolved' ? 'Show all lifecycle paths' : 'Show only unresolved lifecycle paths'}</button>
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="promote" data-lifecycle-journey="student_lifecycle" ${parentSummary.canPromote ? '' : 'disabled'}>Promote full lifecycle</button>
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="reset" data-lifecycle-journey="student_lifecycle">Reset lifecycle draft</button>
        </div>
      </div>
      <div class="panel admissions-panel-block">
        <h3>Parent workflow state</h3>
        <p>${parentSummary.summary}</p>
        <div class="enrollment-summary-grid">${renderMetricCards(parentSummary.metrics, 'enrollment-summary-card', 'enrollment-summary-label')}</div>
        <div class="simulation-dashboard-meta">
          <span class="workflow-state-badge workflow-state-${slugifyLabel(parentSummary.currentState)}">${parentSummary.currentState}</span>
          <span>${parentSummary.simulationState.runCount} full simulation run${parentSummary.simulationState.runCount === 1 ? '' : 's'}</span>
          <span>${childSummaries.filter((summary) => summary.currentState === 'Active').length} of ${childSummaries.length} child journeys active</span>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid lifecycle-phase-grid">${phaseCardsHtml}</div>
      <div class="panel admissions-panel-block">
        <h3>Activation blockers · ${parentSummary.blockerCount}</h3>
        <p>Each blocker names the branch, accountable owner, and the exact design or sign-off gate. Promotion stays disabled until they are resolved and re-simulated.</p>
      </div>
      ${renderLifecycleBlockerCards(parentSummary.blockers)}
      <div class="panel admissions-panel-block">
        <h3>Coverage scenarios</h3>
        <p>Review happy paths and alternate paths separately from the activation gate.</p>
      </div>
      <div class="catalog-grid compact-catalog-grid">${scenarioCardsHtml}</div>
    `,
  })
}

export const FRIENDLY_CONTRACT_FIELD_LABELS = {
  operation: 'Assistant flow',
  reason: 'Purpose',
  systemPrompt: 'Assistant guidelines',
  history: 'Conversation history',
  task: 'Student need',
  clientProfile: 'Student profile',
  preferredModel: 'Response style',
  budgetRemaining: 'Budget headroom',
  dailySpend: 'Today spend',
  dailyBudget: 'Daily budget target',
  context: 'Current context',
  requestedArtifacts: 'Requested outputs',
  route: 'Delivery context',
  text: 'Student-facing answer',
  provider: 'AI provider',
  selected_provider: 'Chosen assistant path',
  fallback_used: 'Fallback used',
  intent: 'Recommended next step',
  artifacts: 'Structured outputs',
  commandText: 'Campaign instructions',
  campaignContext: 'Campaign context',
  campaignDraft: 'Draft campaign',
  dashboardPreview: 'Campaign snapshot',
  notificationsPreview: 'Operator updates',
  missingFields: 'Still needed',
}

export const FRIENDLY_CONTRACT_VALUE_LABELS = {
  student_answer: 'Student answer',
  schedule_guidance: 'Schedule guidance',
  handoff_recommendation: 'Support handoff',
  campaign_draft: 'Campaign draft',
  dashboard_preview: 'Dashboard preview',
  notifications_preview: 'Operator notifications',
  missing_fields: 'Missing details',
  intent: 'Next-step intent',
  student_portal: 'Student portal',
  registration_workspace: 'Registration workspace',
  student_support: 'Student support',
  campaign_command_center: 'Campaign command center',
  campaign_wizard: 'Guided campaign setup',
  campaign_dashboard: 'Campaign dashboard',
  guided_turn: 'Guided assistant turn',
  command_parse: 'Command interpretation',
  guided_draft: 'Guided setup',
  dashboard_preview: 'Dashboard preview',
  service_response: 'Service result',
  mock: 'Prototype preview',
  live: 'Live service',
  'mock-fallback': 'Preview after live fallback',
  string: 'Text',
  array: 'List',
  object: 'Structured details',
  number: 'Number',
  boolean: 'Yes / no',
}

export const getFriendlyContractLabel = (value = '') => {
  if (FRIENDLY_CONTRACT_VALUE_LABELS[value]) {
    return FRIENDLY_CONTRACT_VALUE_LABELS[value]
  }

  if (FRIENDLY_CONTRACT_FIELD_LABELS[value]) {
    return FRIENDLY_CONTRACT_FIELD_LABELS[value]
  }

  return value
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (match) => match.toUpperCase())
}

export const renderMarketCircleSchemaCards = (entries = []) => {
  return entries
    .map(
      (entry) => `
        <article class="catalog-card contract-schema-card">
          <div class="object-card-top">
            <h4>${getFriendlyContractLabel(entry.field)}</h4>
            <span>${entry.required}</span>
          </div>
          <p><strong>${getFriendlyContractLabel(entry.type)}</strong></p>
          <p>${entry.description}</p>
        </article>
      `,
    )
    .join('')
}

export const renderServiceContractSummary = (model) => {
  const routePills = [
    model.operationContract?.label,
    getFriendlyContractLabel(model.request?.route?.surface),
    getFriendlyContractLabel(model.request?.route?.interaction),
    getFriendlyContractLabel(model.clientConfig?.mode),
  ].filter(Boolean)
  const connectionSummary = model.clientConfig
    ? `
      <div class="contract-connection-summary">
        <p><strong>Connection mode</strong> ${getFriendlyContractLabel(model.clientConfig.mode)}</p>
        <p><strong>Service destination</strong> ${model.clientConfig.endpoint}</p>
        <p><strong>Access setup</strong> ${model.clientConfig.authConfigured ? 'Configured' : 'Not configured'}</p>
      </div>
    `
    : ''

  return `
    <div class="workflow-export-panel">
      <p>${model.request?.reason || 'No contract request metadata supplied yet.'}</p>
      ${renderPillRow((model.request?.requestedArtifacts || []).map((item) => getFriendlyContractLabel(item)))}
      ${routePills.length ? renderPillRow(routePills) : ''}
      ${connectionSummary}
      <div class="catalog-grid compact-catalog-grid contract-schema-grid">
        ${renderMarketCircleSchemaCards(model.operationContract.requestSchema)}
      </div>
      <div class="catalog-grid compact-catalog-grid contract-schema-grid">
        ${renderMarketCircleSchemaCards(model.operationContract.responseSchema)}
      </div>
      <pre class="json-preview">${escapeHtml(model.curlExample)}</pre>
    </div>
  `
}

export const renderLifecycleJourney = ({
  journeyKey,
  userId,
  title,
  intro,
  stageIds = [],
  workflowStates = lifecycleWorkflowModel.workflowStates,
  statusStates = lifecycleWorkflowModel.statusStates,
  branchRules = lifecycleWorkflowModel.branchRules,
  orchestrationRules = lifecycleWorkflowModel.orchestrationRules,
  simulationChecklist = lifecycleWorkflowModel.simulationChecklist,
}) => {
  const selectedStages = lifecycleWorkflowModel.stages.filter((stage) => stageIds.includes(stage.id))
  const simulationState = getLifecycleSimulationState(userId, journeyKey)
  const simulationDashboard = buildLifecycleSimulationDashboard({ selectedStages, simulationState })
  const stageCardsHtml = selectedStages
    .map(
      (stage, index) => `
        <article class="catalog-card workflow-step-card">
          <div class="object-card-top">
            <h4>${index + 1}. ${stage.label}</h4>
            <span>${stage.owner}</span>
          </div>
          <p><strong>${stage.outcome}</strong></p>
          <p>${stage.note}</p>
          ${stage.workflow ? `<div class="workflow-step-meta"><span class="workflow-meta-label">Child workflow</span><strong>${stage.workflow.label}</strong><span class="workflow-state-badge workflow-state-${slugifyLabel(stage.workflow.state)}">${stage.workflow.state}</span><p>${stage.workflow.coverage}</p></div>` : ''}
        </article>
      `,
    )
    .join('')
  const childWorkflowCardsHtml = selectedStages
    .map((stage) => {
      if (!stage.workflow) {
        return ''
      }

      return `
        <article class="catalog-card lifecycle-simulation-card">
          <div class="object-card-top">
            <h4>${stage.workflow.label}</h4>
            <span>${stage.module}</span>
          </div>
          <p><strong>${stage.label}</strong> is controlled as its own workflow version.</p>
          <p>${stage.workflow.coverage}</p>
          <span class="workflow-state-badge workflow-state-${slugifyLabel(stage.workflow.state)}">${stage.workflow.state}</span>
        </article>
      `
    })
    .join('')
  const simulationScenarioCardsHtml = simulationDashboard.filteredScenarios.length
    ? simulationDashboard.filteredScenarios
      .map(
        (scenario) => `
          <article class="catalog-card lifecycle-simulation-card simulation-outcome-${slugifyLabel(scenario.result)}">
            <div class="object-card-top">
              <h4>${scenario.label}</h4>
              <span>${scenario.stageLabel}</span>
            </div>
            <p><strong>${scenario.path}</strong></p>
            <p>${escapeHtml(scenario.note)}</p>
            <span class="workflow-state-badge simulation-result-badge simulation-result-${slugifyLabel(scenario.result)}">${escapeHtml(scenario.result)}</span>
          </article>
        `,
      )
      .join('')
    : `
      <article class="catalog-card lifecycle-simulation-card">
        <div class="object-card-top">
          <h4>All blocking paths cleared</h4>
          <span>${title}</span>
        </div>
        <p><strong>No unresolved simulation branches remain.</strong></p>
        <p>Show all paths to review happy-path and fallback-path coverage again.</p>
      </article>
    `

  return `
    <div class="workflow-export-panel">
      <p>${intro}</p>
      <div class="workflow-export-panel lifecycle-simulation-toolbar">
        <div class="workflow-template-row">
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="run" data-lifecycle-journey="${journeyKey}">Run full simulation</button>
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="toggle_filter" data-lifecycle-journey="${journeyKey}">${simulationState.filterMode === 'unresolved' ? 'Show all simulated paths' : 'Show only unresolved paths'}</button>
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="promote" data-lifecycle-journey="${journeyKey}" ${simulationDashboard.canPromote ? '' : 'disabled'}>Promote to active</button>
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="reset" data-lifecycle-journey="${journeyKey}">Reset draft</button>
        </div>
      </div>
      <div class="panel admissions-panel-block">
        <h3>Simulation dashboard</h3>
        <p>${simulationDashboard.summary}</p>
        <div class="enrollment-summary-grid">${renderMetricCards(simulationDashboard.metrics, 'enrollment-summary-card', 'enrollment-summary-label')}</div>
        <div class="simulation-dashboard-meta">
          <span class="workflow-state-badge workflow-state-${slugifyLabel(simulationDashboard.currentState)}">${simulationDashboard.currentState}</span>
          <span>${simulationState.runCount} simulation run${simulationState.runCount === 1 ? '' : 's'}</span>
          <span>${simulationDashboard.alternateCount} alternate branch${simulationDashboard.alternateCount === 1 ? '' : 'es'} modeled</span>
        </div>
      </div>
      <div class="panel admissions-panel-block lifecycle-blocker-summary">
        <h3>Activation blockers · ${simulationDashboard.blockerCount}</h3>
        <p>Design work and policy sign-off are separate gates. Each branch below identifies which one is needed and who is accountable.</p>
      </div>
      ${renderLifecycleBlockerCards(simulationDashboard.blockers)}
      <div class="info-grid module-grid">
        <div class="panel admissions-panel-block">
          <h3>Workflow lifecycle</h3>
          <p>This journey runs as a workflow of workflows. Each step has its own draft, simulation, and activation path.</p>
          ${renderPillRow(workflowStates)}
        </div>
        <div class="panel admissions-panel-block">
          <h3>Simulation gate</h3>
          <ul class="policy-list compact-policy-list">${renderListItems(simulationChecklist)}</ul>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">${stageCardsHtml}</div>
      <div class="panel admissions-panel-block">
        <h3>Workflow orchestration</h3>
        <ul class="policy-list compact-policy-list">${renderListItems(orchestrationRules)}</ul>
      </div>
      <div class="catalog-grid compact-catalog-grid">${childWorkflowCardsHtml}</div>
      <div class="panel admissions-panel-block">
        <h3>Simulation scenarios</h3>
        <p>Every branch should be simulated before the institution promotes a workflow version from draft to active.</p>
      </div>
      <div class="catalog-grid compact-catalog-grid">${simulationScenarioCardsHtml}</div>
      <div class="panel admissions-panel-block">
        <h3>${title} statuses</h3>
        ${renderPillRow(statusStates)}
      </div>
      <div class="panel admissions-panel-block">
        <h3>Workflow branches</h3>
        <ul class="policy-list compact-policy-list">${renderListItems(branchRules)}</ul>
      </div>
    </div>
  `
}
