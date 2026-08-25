import './style.css'
import {
  academicsWorkspaceModel,
  aiInteractionModel,
  admissionsWorkspaceModel,
  awardTypes,
  coreObjectModels,
  educatorSupportModel,
  financeModel,
  financeWorkspaceModel,
  globalPlatformModel,
  integrationModel,
  institutionalStrategyModel,
  organizationTopology,
  pointOfViewCatalog,
  platformModuleCatalog,
  portalThemes,
  privacyComplianceModel,
  projectRoadmap,
  roleProfiles,
  sampleUsers,
  sampleUser,
  schedulingModel,
  serviceModel,
  sharedUiConcepts,
  advisingModel,
  securityPolicies,
  getVisibleProjectTree,
} from './portal-data.js'

const app = document.querySelector('#app')
const root = document.documentElement
const STORAGE_KEYS = {
  theme: 'highered-theme',
  scenario: 'highered-scenario',
}

let activeScenarioId = window.localStorage.getItem(STORAGE_KEYS.scenario) || sampleUser.id

const getActiveUser = () => {
  return sampleUsers.find((user) => user.id === activeScenarioId) || sampleUser
}

const themeOptions = portalThemes
  .map((theme) => `<option value="${theme.value}">${theme.label}</option>`)
  .join('')

const scenarioOptions = sampleUsers
  .map((user) => `<option value="${user.id}">${user.persona}</option>`)
  .join('')

const getCurrentRoute = () => {
  const hash = window.location.hash.replace('#', '').trim()
  return hash || 'overview'
}

const parseRoute = (route) => {
  const [sectionId, itemId, childIndex] = route.split('/')

  return {
    route,
    sectionId: route === 'overview' ? null : sectionId,
    itemId: itemId || null,
    childIndex: childIndex === undefined ? null : Number(childIndex),
  }
}

const getSectionByRoute = (user, route) => {
  const visibleSections = getVisibleProjectTree(user)
  const { sectionId } = parseRoute(route)

  return visibleSections.find((section) => section.id === sectionId) || null
}

const getItemByRoute = (user, route) => {
  const section = getSectionByRoute(user, route)
  const { itemId } = parseRoute(route)

  if (!section || !itemId) {
    return null
  }

  return section.items.find((item) => item.id === itemId) || null
}

const getChildByRoute = (user, route) => {
  const item = getItemByRoute(user, route)
  const { childIndex } = parseRoute(route)

  if (!item || childIndex === null || Number.isNaN(childIndex)) {
    return null
  }

  return item.children[childIndex] || null
}

const renderObjectBadges = (objectKeys = []) => {
  return objectKeys
    .map((key) => `<span class="object-badge">${coreObjectModels[key].label}</span>`)
    .join('')
}

const renderObjectCards = (objectKeys = []) => {
  return objectKeys
    .map((key) => {
      const model = coreObjectModels[key]

      return `
        <article class="object-card">
          <div class="object-card-top">
            <h4>${model.label}</h4>
            <span>Core object</span>
          </div>
          <p>${model.summary}</p>
          <div class="object-meta">
            <strong>Hierarchy</strong>
            <p>${model.hierarchy.join(' → ')}</p>
          </div>
          <div class="object-meta">
            <strong>Sub-types</strong>
            <p>${model.subtypes.join(', ')}</p>
          </div>
        </article>
      `
    })
    .join('')
}

const renderTopologyTree = (nodes = []) => {
  return nodes
    .map(
      (node) => `
        <li>
          <div class="topology-node">
            <div>
              <strong>${node.name}</strong>
              <p>${node.type}</p>
            </div>
            ${node.attribute ? `<span class="topology-attribute">${node.attribute}</span>` : ''}
          </div>
          ${node.children?.length ? `<ul class="topology-branch">${renderTopologyTree(node.children)}</ul>` : ''}
        </li>
      `,
    )
    .join('')
}

const renderRelationshipModes = () => {
  return organizationTopology.relationshipModes
    .map(
      (mode) => `
        <article class="relationship-card relationship-${mode.color}">
          <h4>${mode.label}</h4>
          <p>${mode.details}</p>
        </article>
      `,
    )
    .join('')
}

const renderServiceModel = () => {
  return Object.values(serviceModel)
    .map(
      (actor) => `
        <article class="service-card">
          <h4>${actor.label}</h4>
          <span>${actor.role}</span>
          <p>${actor.responsibility}</p>
        </article>
      `,
    )
    .join('')
}

const renderFundingCards = () => {
  return financeModel.fundingSources
    .map(
      (source) => `
        <article class="finance-card">
          <h4>${source.label}</h4>
          <p>${source.description}</p>
        </article>
      `,
    )
    .join('')
}

const renderClassTypeCards = () => {
  return schedulingModel.classTypes
    .map(
      (classType) => `
        <article class="schedule-card">
          <h4>${classType.label}</h4>
          <p>${classType.description}</p>
        </article>
      `,
    )
    .join('')
}

const renderPointOfViewCards = (keys = []) => {
  return keys
    .map((key) => pointOfViewCatalog[key])
    .filter(Boolean)
    .map(
      (pointOfView) => `
        <article class="pov-card">
          <div class="pov-card-top">
            <h4>${pointOfView.label}</h4>
            <span>${pointOfView.audience}</span>
          </div>
          <ul class="pov-list">
            ${pointOfView.prompts.map((prompt) => `<li>${prompt}</li>`).join('')}
          </ul>
        </article>
      `,
    )
    .join('')
}

const renderAiCapabilityCards = () => {
  return aiInteractionModel.capabilities
    .map(
      (capability) => `
        <article class="ai-card">
          <h4>${capability}</h4>
          <p>${aiInteractionModel.studentExperience.summary}</p>
        </article>
      `,
    )
    .join('')
}

const renderSimpleCards = (items, className) => {
  return items
    .map(
      (item) => `
        <article class="${className}">
          <p>${item}</p>
        </article>
      `,
    )
    .join('')
}

const renderModuleCatalog = () => {
  return platformModuleCatalog
    .map(
      (group) => `
        <article class="catalog-card">
          <h4>${group.group}</h4>
          <ul class="catalog-list">
            ${group.modules.map((moduleName) => `<li>${moduleName}</li>`).join('')}
          </ul>
        </article>
      `,
    )
    .join('')
}

const renderAdmissionsWorkspace = (section, item, user) => {
  const activeRoles = user.roles
    .map((role) => roleProfiles[role].label)
    .join(', ')

  const pipelineHtml = admissionsWorkspaceModel.pipelineStages
    .map(
      (stage) => `
        <article class="admissions-stage-card">
          <span class="admissions-stage-label">${stage.label}</span>
          <strong>${stage.count}</strong>
          <p>${stage.note}</p>
        </article>
      `,
    )
    .join('')

  const queueHtml = admissionsWorkspaceModel.actionQueues
    .map((entry) => `<li>${entry}</li>`)
    .join('')

  const signalHtml = admissionsWorkspaceModel.yieldSignals
    .map((signal) => `<span class="payment-pill">${signal}</span>`)
    .join('')

  const leverHtml = admissionsWorkspaceModel.offerLevers
    .map((lever) => `<li>${lever}</li>`)
    .join('')

  return `
    <section class="domain-hero module-hero admissions-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="admissions-stage-grid">
      ${pipelineHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel admissions-panel-block">
        <h3>Yield and fit strategy</h3>
        <p>${item.strategyContext.emphasis}</p>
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
            <dt>Student POV</dt>
            <dd>Applicant</dd>
          </div>
        </dl>
      </div>
      <div class="panel admissions-panel-block">
        <h3>Current action queue</h3>
        <ul class="policy-list compact-policy-list">${queueHtml}</ul>
      </div>
    </section>

    <section class="panel admissions-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Decision support</p>
          <h3>Offer optimization</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel admissions-panel-block">
          <h3>Yield signals</h3>
          <div class="award-pill-row">${signalHtml}</div>
        </div>
        <div class="panel admissions-panel-block">
          <h3>Offer levers</h3>
          <ul class="policy-list compact-policy-list">${leverHtml}</ul>
        </div>
      </div>
    </section>

    <section class="panel admissions-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Points of view</p>
          <h3>Applicant and admissions questions</h3>
        </div>
      </div>
      <div class="pov-grid compact-pov-grid">
        ${renderPointOfViewCards(item.pointOfViews)}
      </div>
    </section>

    <section class="panel ai-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Conversational AI</p>
          <h3>Admissions interaction channels</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel ai-subpanel">
          <h3>Supported channels</h3>
          <div class="award-pill-row">${aiInteractionModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')}</div>
        </div>
        <div class="panel ai-subpanel">
          <h3>AI behaviors</h3>
          <ul class="policy-list compact-policy-list">${aiInteractionModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')}</ul>
        </div>
      </div>
    </section>
  `
}

const renderFinanceWorkspace = (section, item, user) => {
  const activeRoles = user.roles
    .map((role) => roleProfiles[role].label)
    .join(', ')

  const balanceHtml = financeWorkspaceModel.balanceSummary
    .map(
      (entry) => `
        <article class="finance-summary-card">
          <span class="finance-summary-label">${entry.label}</span>
          <strong>${entry.value}</strong>
          <p>${entry.note}</p>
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

  const fundingHtml = renderFundingCards()
  const paymentMethods = financeModel.paymentMethods
    .map((method) => `<span class="payment-pill">${method}</span>`)
    .join('')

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
          <p class="eyebrow">Points of view</p>
          <h3>Finance questions and self-service</h3>
        </div>
      </div>
      <div class="pov-grid compact-pov-grid">
        ${renderPointOfViewCards(item.pointOfViews)}
      </div>
    </section>
  `
}

const renderAcademicsWorkspace = (section, item, user) => {
  const activeRoles = user.roles
    .map((role) => roleProfiles[role].label)
    .join(', ')

  const progressHtml = academicsWorkspaceModel.progressSummary
    .map(
      (entry) => `
        <article class="academics-summary-card">
          <span class="academics-summary-label">${entry.label}</span>
          <strong>${entry.value}</strong>
          <p>${entry.note}</p>
        </article>
      `,
    )
    .join('')

  const decisionHtml = academicsWorkspaceModel.decisionQuestions
    .map((question) => `<li>${question}</li>`)
    .join('')

  const advisingQueueHtml = academicsWorkspaceModel.advisingQueues
    .map((entry) => `<li>${entry}</li>`)
    .join('')

  const planningSignalHtml = academicsWorkspaceModel.planningSignals
    .map((signal) => `<span class="payment-pill">${signal}</span>`)
    .join('')

  const educatorToolHtml = academicsWorkspaceModel.educatorTools
    .map((tool) => `<li>${tool}</li>`)
    .join('')

  const classTypeHtml = renderClassTypeCards()
  const aiChannels = aiInteractionModel.channels
    .map((channel) => `<span class="payment-pill">${channel}</span>`)
    .join('')

  return `
    <section class="domain-hero module-hero academics-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="academics-summary-grid">
      ${progressHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel academics-panel-block">
        <h3>Student decision support</h3>
        <ul class="policy-list compact-policy-list">${decisionHtml}</ul>
      </div>
      <div class="panel academics-panel-block">
        <h3>Planning signals</h3>
        <div class="award-pill-row">${planningSignalHtml}</div>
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
            <dt>Student POVs</dt>
            <dd>New Student, Returning Student</dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Advising model</p>
          <h3>Advisor-led and self-service planning</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Advising channels</h3>
          <p>${item.advisingContext.emphasis}</p>
          <div class="award-pill-row">${advisingModel.modes.map((mode) => `<span class="payment-pill">${mode}</span>`).join('')}</div>
          <div class="award-pill-row">${advisingModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')}</div>
        </div>
        <div class="panel academics-panel-block">
          <h3>Advising queue</h3>
          <ul class="policy-list compact-policy-list">${advisingQueueHtml}</ul>
        </div>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Instructional supply</p>
          <h3>Schedule and class-type fit</h3>
        </div>
      </div>
      <div class="panel academics-panel-block">
        <p>${item.schedulingContext.emphasis}</p>
        <div class="schedule-grid compact-schedule-grid">
          ${classTypeHtml}
        </div>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Educator support</p>
          <h3>Teaching and student communication tools</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Faculty assistance</h3>
          <p>${item.educatorContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${educatorToolHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>AI and self-service</h3>
          <div class="award-pill-row">${aiChannels}</div>
          <ul class="policy-list compact-policy-list">${aiInteractionModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')}</ul>
        </div>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Points of view</p>
          <h3>Planning and advising questions</h3>
        </div>
      </div>
      <div class="pov-grid compact-pov-grid">
        ${renderPointOfViewCards(item.pointOfViews)}
      </div>
    </section>
  `
}

const renderOverview = () => {
  const user = getActiveUser()
  const roadmapHtml = projectRoadmap
    .map(
      (item) => `
        <article class="roadmap-card">
          <div class="roadmap-meta">${item.status}</div>
          <h3>${item.title}</h3>
          <p>${item.summary}</p>
        </article>
      `,
    )
    .join('')

  const policyHtml = securityPolicies
    .map((policy) => `<li>${policy}</li>`)
    .join('')

  const conceptHtml = sharedUiConcepts
    .map(
      (concept) => `
        <article class="concept-card">
          <h4>${concept.title}</h4>
          <p>${concept.summary}</p>
        </article>
      `,
    )
    .join('')

  const objectHtml = renderObjectCards(['person', 'organization'])
  const serviceHtml = renderServiceModel()
  const awardsHtml = awardTypes.map((award) => `<span class="award-pill">${award}</span>`).join('')
  const fundingHtml = renderFundingCards()
  const paymentMethodHtml = financeModel.paymentMethods
    .map((method) => `<span class="payment-pill">${method}</span>`)
    .join('')
  const classTypeHtml = renderClassTypeCards()
  const constraintHtml = schedulingModel.schedulingConstraints
    .map((constraint) => `<li>${constraint}</li>`)
    .join('')
  const locationHtml = schedulingModel.locationTypes
    .map((location) => `<span class="payment-pill">${location}</span>`)
    .join('')
  const studentPointOfViewHtml = renderPointOfViewCards(['applicant', 'new-student', 'returning-student'])
  const staffPointOfViewHtml = renderPointOfViewCards([
    'academic-advisor',
    'provost',
    'school-nurse',
    'registrar',
    'resident-advisor',
  ])
  const aiCapabilityHtml = renderAiCapabilityCards()
  const aiChannelHtml = aiInteractionModel.channels
    .map((channel) => `<span class="payment-pill">${channel}</span>`)
    .join('')
  const aiPatternHtml = aiInteractionModel.patterns.map((pattern) => `<li>${pattern}</li>`).join('')
  const revenueGoalHtml = renderSimpleCards(institutionalStrategyModel.revenueGoals, 'strategy-card')
  const instructionalGoalHtml = renderSimpleCards(institutionalStrategyModel.instructionalGoals, 'strategy-card')
  const opsDomainHtml = renderSimpleCards(institutionalStrategyModel.operationsDomains, 'strategy-card')
  const advisingChannelHtml = advisingModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')
  const advisingModeHtml = advisingModel.modes.map((mode) => `<span class="payment-pill">${mode}</span>`).join('')
  const advisingCapabilityHtml = advisingModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
  const educatorCapabilityHtml = educatorSupportModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
  const moduleCatalogHtml = renderModuleCatalog()
  const integrationTypeHtml = integrationModel.integrationTypes.map((type) => `<span class="payment-pill">${type}</span>`).join('')
  const integrationPrincipleHtml = integrationModel.principles.map((principle) => `<li>${principle}</li>`).join('')
  const globalCapabilityHtml = renderSimpleCards(globalPlatformModel.capabilities, 'strategy-card')
  const globalDimensionHtml = globalPlatformModel.localizationDimensions.map((dimension) => `<span class="payment-pill">${dimension}</span>`).join('')
  const globalScenarioHtml = globalPlatformModel.operatingScenarios.map((scenario) => `<li>${scenario}</li>`).join('')
  const privacyFrameworkHtml = privacyComplianceModel.frameworks
    .map(
      (framework) => `
        <article class="catalog-card">
          <h4>${framework.label}</h4>
          <p>${framework.focus}</p>
        </article>
      `,
    )
    .join('')
  const privacyCapabilityHtml = privacyComplianceModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
  const privacyRiskHtml = privacyComplianceModel.highRiskAreas.map((area) => `<span class="payment-pill">${area}</span>`).join('')

  return `
    <section class="hero-panel">
      <div class="hero-copy">
        <p class="eyebrow accent">Student + Institution</p>
        <h3>One shell, many identities</h3>
        <p>
          The opening portal adapts to guest, recruit, enrollee, student, staff, and educator contexts while preserving role boundaries and operational safety.
        </p>
      </div>
      <div class="hero-stat-grid">
        <div class="stat-box">
          <span>Active roles</span>
          <strong>${user.roles.length}</strong>
        </div>
        <div class="stat-box">
          <span>Status</span>
          <strong>${user.status.studyLoad}</strong>
        </div>
        <div class="stat-box">
          <span>Work-study</span>
          <strong>${user.status.workStudy ? 'Yes' : 'No'}</strong>
        </div>
      </div>
    </section>

    <section class="info-grid">
      <div class="panel">
        <h3>Security posture</h3>
        <ul class="policy-list">
          ${policyHtml}
        </ul>
      </div>
      <div class="panel">
        <h3>Current access summary</h3>
        <dl class="summary-list">
          <div>
            <dt>Financial aid</dt>
            <dd>${user.status.financialAid}</dd>
          </div>
          <div>
            <dt>Role overlap</dt>
            <dd>${user.roles.includes('staff') && user.roles.includes('student-part') ? 'Staff + Part-time student' : 'Single primary role'}</dd>
          </div>
          <div>
            <dt>Segregation check</dt>
            <dd>Self-grade override blocked</dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="roadmap">
      <div class="section-heading">
        <p class="eyebrow">Roadmap</p>
        <h3>Subproject scaffolding</h3>
      </div>
      <div class="roadmap-grid">
        ${roadmapHtml}
      </div>
    </section>

    <section class="workspace-principles">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Experience model</p>
          <h3>Shared concepts, local workspaces</h3>
        </div>
      </div>
      <div class="concept-grid">
        ${conceptHtml}
      </div>
      <div class="object-grid">
        ${objectHtml}
      </div>
    </section>

    <section class="panel value-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Service model</p>
          <h3>Provider, customer, employee, outcome</h3>
        </div>
      </div>
      <div class="service-grid">
        ${serviceHtml}
      </div>
      <div class="award-strip">
        <strong>Rule-based outcomes</strong>
        <div class="award-pill-row">${awardsHtml}</div>
      </div>
    </section>

    <section class="panel finance-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Funding model</p>
          <h3>How students pay</h3>
        </div>
      </div>
      <div class="finance-grid">
        ${fundingHtml}
      </div>
      <div class="award-strip">
        <strong>Payment methods</strong>
        <div class="award-pill-row">${paymentMethodHtml}</div>
      </div>
    </section>

    <section class="panel schedule-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Scheduling model</p>
          <h3>How institutions offer classes</h3>
        </div>
      </div>
      <div class="schedule-grid">
        ${classTypeHtml}
      </div>
      <div class="info-grid module-grid">
        <div class="panel schedule-subpanel">
          <h3>Scheduling constraints</h3>
          <ul class="policy-list compact-policy-list">${constraintHtml}</ul>
        </div>
        <div class="panel schedule-subpanel">
          <h3>Locations and calendar</h3>
          <div class="award-pill-row">${locationHtml}</div>
          <ul class="policy-list compact-policy-list">
            ${schedulingModel.calendarDimensions.map((dimension) => `<li>${dimension}</li>`).join('')}
          </ul>
        </div>
      </div>
    </section>

    <section class="panel pov-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Points of view</p>
          <h3>Questions differ by audience</h3>
        </div>
      </div>
      <div class="pov-section">
        <strong>Student and applicant perspectives</strong>
        <div class="pov-grid">${studentPointOfViewHtml}</div>
      </div>
      <div class="pov-section">
        <strong>Employee and operator perspectives</strong>
        <div class="pov-grid">${staffPointOfViewHtml}</div>
      </div>
    </section>

    <section class="panel ai-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">AI interaction model</p>
          <h3>UI-forward, conversational by default</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel ai-subpanel">
          <h3>${aiInteractionModel.studentExperience.label}</h3>
          <p>${aiInteractionModel.studentExperience.summary}</p>
          <div class="award-pill-row">${aiChannelHtml}</div>
        </div>
        <div class="panel ai-subpanel">
          <h3>Interaction patterns</h3>
          <ul class="policy-list compact-policy-list">${aiPatternHtml}</ul>
        </div>
      </div>
      <div class="ai-grid">
        ${aiCapabilityHtml}
      </div>
    </section>

    <section class="panel strategy-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Institutional objectives</p>
          <h3>Revenue, quality, and service operations</h3>
        </div>
      </div>
      <div class="strategy-section">
        <strong>Enrollment and revenue</strong>
        <div class="strategy-grid">${revenueGoalHtml}</div>
      </div>
      <div class="strategy-section">
        <strong>Instruction and progress</strong>
        <div class="strategy-grid">${instructionalGoalHtml}</div>
      </div>
      <div class="strategy-section">
        <strong>Finance and operations</strong>
        <div class="strategy-grid">${opsDomainHtml}</div>
      </div>
    </section>

    <section class="panel strategy-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Advising model</p>
          <h3>Advisor-led and self-service support</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel strategy-subpanel">
          <h3>Modes and channels</h3>
          <div class="award-pill-row">${advisingModeHtml}</div>
          <div class="award-pill-row">${advisingChannelHtml}</div>
        </div>
        <div class="panel strategy-subpanel">
          <h3>Session continuity</h3>
          <ul class="policy-list compact-policy-list">${advisingCapabilityHtml}</ul>
        </div>
      </div>
      <div class="panel strategy-subpanel">
        <h3>Educator assistance</h3>
        <ul class="policy-list compact-policy-list">${educatorCapabilityHtml}</ul>
      </div>
    </section>

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Platform scope</p>
          <h3>Roughly thirty institutional modules</h3>
        </div>
      </div>
      <div class="catalog-grid">
        ${moduleCatalogHtml}
      </div>
    </section>

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Integration fabric</p>
          <h3>Bespoke application integration is critical</h3>
        </div>
      </div>
      <p class="platform-summary">${integrationModel.summary}</p>
      <div class="award-pill-row">${integrationTypeHtml}</div>
      <ul class="policy-list">${integrationPrincipleHtml}</ul>
    </section>

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Global readiness</p>
          <h3>Worldwide use by design</h3>
        </div>
      </div>
      <p class="platform-summary">${globalPlatformModel.summary}</p>
      <div class="strategy-grid">
        ${globalCapabilityHtml}
      </div>
      <div class="award-pill-row">${globalDimensionHtml}</div>
      <ul class="policy-list">${globalScenarioHtml}</ul>
    </section>

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Privacy and compliance</p>
          <h3>FERPA, HIPAA, and DPR-ready student systems</h3>
        </div>
      </div>
      <p class="platform-summary">${privacyComplianceModel.summary}</p>
      <div class="catalog-grid compact-catalog-grid">
        ${privacyFrameworkHtml}
      </div>
      <ul class="policy-list">${privacyCapabilityHtml}</ul>
      <div class="award-pill-row">${privacyRiskHtml}</div>
    </section>
  `
}

const renderDomain = (sectionId) => {
  const user = getActiveUser()
  const visibleSections = getVisibleProjectTree(user)
  const section = visibleSections.find((item) => item.id === sectionId)

  if (!section) {
    return renderOverview()
  }

  const itemCards = section.items
    .map(
      (item) => `
        <article class="domain-card">
          <div class="domain-card-top">
            <h4>${item.label}</h4>
            <span>Portal module</span>
          </div>
          <ul class="domain-children">
            ${item.children
              .map(
                (child) => `
                  <li>${child}</li>
                `,
              )
              .join('')}
          </ul>
        </article>
      `,
    )
    .join('')

  const showTopology = section.id === 'institution'

  return `
    <section class="domain-hero">
      <p class="eyebrow accent">${section.label} portal</p>
      <h3>${section.label}</h3>
      <p>${section.summary}</p>
    </section>

    <section class="domain-grid">
      ${itemCards}
    </section>

    ${showTopology
      ? `
        <section class="panel topology-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Entity topology</p>
              <h3>Soft-coupled organization model</h3>
            </div>
          </div>
          <p class="topology-summary">${organizationTopology.summary}</p>
          <div class="topology-grid">
            <div class="topology-tree-wrap">
              <ul class="topology-tree">
                ${renderTopologyTree(organizationTopology.hierarchy)}
              </ul>
            </div>
            <div class="relationship-grid">
              ${renderRelationshipModes()}
            </div>
          </div>
        </section>
      `
      : ''}

    <section class="domain-guards panel">
      <h3>Access guardrails</h3>
      <ul class="policy-list">
        <li>Role and status scoping automatically determine which project modules are visible.</li>
        <li>Institution operations remain isolated from student self-service grade actions.</li>
        <li>Subprojects can be added beneath this domain without changing the outer shell.</li>
      </ul>
    </section>
  `
}

const renderModule = (route) => {
  const user = getActiveUser()
  const section = getSectionByRoute(user, route)
  const item = getItemByRoute(user, route)

  if (!section || !item) {
    return renderOverview()
  }

  if (item.workspaceVariant === 'admissions') {
    return renderAdmissionsWorkspace(section, item, user)
  }

  if (item.workspaceVariant === 'finances') {
    return renderFinanceWorkspace(section, item, user)
  }

  if (item.workspaceVariant === 'academics') {
    return renderAcademicsWorkspace(section, item, user)
  }

  const childList = item.children
    .map(
      (child, index) => `
        <article class="module-step">
          <div class="module-step-top">
            <h4>${child}</h4>
            <button type="button" class="inline-link" data-route="${section.id}/${item.id}/${index}">Open</button>
          </div>
          <p>${item.label} workflow surface ready for future subproject implementation.</p>
        </article>
      `,
    )
    .join('')

  const activeRoles = user.roles
    .map((role) => roleProfiles[role].label)
    .join(', ')

  const objectCards = renderObjectCards(item.objects)
  const orgModes = item.objects.includes('organization') ? renderRelationshipModes() : ''
  const awardSummary = awardTypes.slice(0, 4).join(', ')
  const isFinanceModule = item.id === 'finances'
  const isSchedulingModule = ['enrollment', 'academics', 'programs'].includes(item.id)
  const financeCapabilities = isFinanceModule
    ? financeModel.financeCapabilities.map((capability) => `<li>${capability}</li>`).join('')
    : ''
  const financeFunding = isFinanceModule
    ? renderFundingCards()
    : ''
  const financePayments = isFinanceModule
    ? financeModel.paymentMethods.map((method) => `<span class="payment-pill">${method}</span>`).join('')
    : ''
  const scheduleCards = isSchedulingModule ? renderClassTypeCards() : ''
  const scheduleConstraints = isSchedulingModule
    ? schedulingModel.schedulingConstraints.map((constraint) => `<li>${constraint}</li>`).join('')
    : ''
  const scheduleLocations = isSchedulingModule
    ? schedulingModel.locationTypes.map((location) => `<span class="payment-pill">${location}</span>`).join('')
    : ''
  const pointOfViewCards = item.pointOfViews?.length ? renderPointOfViewCards(item.pointOfViews) : ''
  const isStudentFacingModule = ['admissions', 'enrollment', 'academics', 'finances', 'support', 'records'].includes(item.id)
  const aiChannels = isStudentFacingModule
    ? aiInteractionModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')
    : ''
  const aiCapabilities = isStudentFacingModule
    ? aiInteractionModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
    : ''
  const hasStrategyContext = Boolean(item.strategyContext || item.operationsContext || item.educatorContext || item.advisingContext)
  const advisingChannels = item.advisingContext
    ? advisingModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')
    : ''
  const advisingModes = item.advisingContext
    ? advisingModel.modes.map((mode) => `<span class="payment-pill">${mode}</span>`).join('')
    : ''
  const educatorCapabilities = item.educatorContext
    ? educatorSupportModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
    : ''
  const domainCatalog = platformModuleCatalog.filter((group) =>
    section.id === 'student'
      ? ['Student Lifecycle', 'Academic Delivery', 'Campus Life'].includes(group.group)
      : ['Academic Delivery', 'Campus Life', 'Institutional Operations'].includes(group.group),
  )
  const domainCatalogHtml = domainCatalog
    .map(
      (group) => `
        <article class="catalog-card">
          <h4>${group.group}</h4>
          <ul class="catalog-list">
            ${group.modules.map((moduleName) => `<li>${moduleName}</li>`).join('')}
          </ul>
        </article>
      `,
    )
    .join('')
  const globalDimensions = globalPlatformModel.localizationDimensions
    .map((dimension) => `<span class="payment-pill">${dimension}</span>`)
    .join('')
  const privacyAreas = privacyComplianceModel.highRiskAreas
    .map((area) => `<span class="payment-pill">${area}</span>`)
    .join('')

  return `
    <section class="domain-hero module-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${section.summary}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="info-grid module-grid">
      <div class="panel">
        <h3>Module scope</h3>
        <dl class="summary-list">
          <div>
            <dt>Domain</dt>
            <dd>${section.label}</dd>
          </div>
          <div>
            <dt>Active roles</dt>
            <dd>${activeRoles}</dd>
          </div>
          <div>
            <dt>Subproject count</dt>
            <dd>${item.children.length}</dd>
          </div>
          <div>
            <dt>Workspace pattern</dt>
            <dd>${item.experience.surface}</dd>
          </div>
        </dl>
      </div>
      <div class="panel">
        <h3>Experience blueprint</h3>
        <ul class="policy-list">
          <li>${item.experience.intent}</li>
          <li>${item.experience.interactionModel}</li>
          <li>This module can diverge visually from others while preserving shared shell behavior.</li>
          <li>Institution services ultimately resolve toward rule-based outcomes such as ${awardSummary}.</li>
        </ul>
      </div>
    </section>

    <section class="panel module-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Object model</p>
          <h3>${item.label} key entities</h3>
        </div>
      </div>
      <div class="object-grid compact-object-grid">
        ${objectCards}
      </div>
    </section>

    ${item.objects.includes('organization')
      ? `
        <section class="panel module-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Relationship modes</p>
              <h3>${item.label} organization behaviors</h3>
            </div>
          </div>
          <div class="relationship-grid compact-relationship-grid">
            ${orgModes}
          </div>
        </section>
      `
      : ''}

    ${isFinanceModule
      ? `
        <section class="panel finance-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Student finance</p>
              <h3>Funding and payment rails</h3>
            </div>
          </div>
          <div class="info-grid module-grid">
            <div class="panel finance-subpanel">
              <h3>Funding sources</h3>
              <p>${item.financeContext.fundingModel}</p>
              <div class="finance-grid compact-finance-grid">
                ${financeFunding}
              </div>
            </div>
            <div class="panel finance-subpanel">
              <h3>Payment operations</h3>
              <p>${item.financeContext.paymentModel}</p>
              <div class="award-pill-row">${financePayments}</div>
              <ul class="policy-list compact-policy-list">
                ${financeCapabilities}
              </ul>
            </div>
          </div>
        </section>
      `
      : ''}

    ${isSchedulingModule
      ? `
        <section class="panel schedule-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Instructional supply</p>
              <h3>${item.label} scheduling model</h3>
            </div>
          </div>
          <div class="info-grid module-grid">
            <div class="panel schedule-subpanel">
              <h3>Scheduling lens</h3>
              <p>${item.schedulingContext.emphasis}</p>
              <ul class="policy-list compact-policy-list">
                ${scheduleConstraints}
              </ul>
            </div>
            <div class="panel schedule-subpanel">
              <h3>Delivery footprint</h3>
              <div class="award-pill-row">${scheduleLocations}</div>
              <ul class="policy-list compact-policy-list">
                ${schedulingModel.calendarDimensions.map((dimension) => `<li>${dimension}</li>`).join('')}
              </ul>
            </div>
          </div>
          <div class="schedule-grid compact-schedule-grid">
            ${scheduleCards}
          </div>
        </section>
      `
      : ''}

    ${item.pointOfViews?.length
      ? `
        <section class="panel pov-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Points of view</p>
              <h3>${item.label} user questions</h3>
            </div>
          </div>
          <div class="pov-grid compact-pov-grid">
            ${pointOfViewCards}
          </div>
        </section>
      `
      : ''}

    ${isStudentFacingModule
      ? `
        <section class="panel ai-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Conversational AI</p>
              <h3>${item.label} interaction channels</h3>
            </div>
          </div>
          <div class="info-grid module-grid">
            <div class="panel ai-subpanel">
              <h3>Supported channels</h3>
              <div class="award-pill-row">${aiChannels}</div>
            </div>
            <div class="panel ai-subpanel">
              <h3>AI behaviors</h3>
              <ul class="policy-list compact-policy-list">${aiCapabilities}</ul>
            </div>
          </div>
        </section>
      `
      : ''}

    ${hasStrategyContext
      ? `
        <section class="panel strategy-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Institutional strategy</p>
              <h3>${item.label} operating model</h3>
            </div>
          </div>
          <div class="info-grid module-grid">
            ${item.strategyContext
              ? `<div class="panel strategy-subpanel">
                  <h3>Revenue and yield</h3>
                  <p>${item.strategyContext.emphasis}</p>
                  <ul class="policy-list compact-policy-list">${institutionalStrategyModel.revenueGoals.map((goal) => `<li>${goal}</li>`).join('')}</ul>
                </div>`
              : ''}
            ${item.operationsContext
              ? `<div class="panel strategy-subpanel">
                  <h3>Operational support</h3>
                  <p>${item.operationsContext.emphasis}</p>
                  <ul class="policy-list compact-policy-list">${institutionalStrategyModel.operationsDomains.map((domain) => `<li>${domain}</li>`).join('')}</ul>
                </div>`
              : ''}
            ${item.educatorContext
              ? `<div class="panel strategy-subpanel">
                  <h3>Educator support</h3>
                  <p>${item.educatorContext.emphasis}</p>
                  <ul class="policy-list compact-policy-list">${educatorCapabilities}</ul>
                </div>`
              : ''}
            ${item.advisingContext
              ? `<div class="panel strategy-subpanel">
                  <h3>Advising experience</h3>
                  <p>${item.advisingContext.emphasis}</p>
                  <div class="award-pill-row">${advisingModes}</div>
                  <div class="award-pill-row">${advisingChannels}</div>
                  <ul class="policy-list compact-policy-list">${advisingModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')}</ul>
                </div>`
              : ''}
          </div>
        </section>
      `
      : ''}

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Module ecosystem</p>
          <h3>${item.label} related platform modules</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${domainCatalogHtml}
      </div>
      <div class="panel strategy-subpanel">
        <h3>Integration expectation</h3>
        <p>${integrationModel.summary}</p>
        <div class="award-pill-row">${integrationModel.integrationTypes.map((type) => `<span class="payment-pill">${type}</span>`).join('')}</div>
      </div>
      <div class="panel strategy-subpanel">
        <h3>Global deployment expectation</h3>
        <p>${globalPlatformModel.summary}</p>
        <div class="award-pill-row">${globalDimensions}</div>
      </div>
      <div class="panel strategy-subpanel">
        <h3>Protected-data expectation</h3>
        <p>${privacyComplianceModel.summary}</p>
        <div class="award-pill-row">${privacyAreas}</div>
      </div>
    </section>

    <section class="panel module-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Guardrails</p>
          <h3>${item.label} workspace map</h3>
        </div>
      </div>
      <ul class="policy-list">
        <li>Module visibility is derived from the current scenario’s effective role set.</li>
        <li>Future actions in this area inherit the portal’s separation-of-duties controls.</li>
        <li>Nested work can be implemented beneath this module without changing shell routing.</li>
      </ul>
      <div class="module-step-grid">
        ${childList}
      </div>
    </section>
  `
}

const renderSubproject = (route) => {
  const user = getActiveUser()
  const section = getSectionByRoute(user, route)
  const item = getItemByRoute(user, route)
  const child = getChildByRoute(user, route)
  const { childIndex } = parseRoute(route)

  if (!section || !item || !child) {
    return renderOverview()
  }

  const previousChild = childIndex > 0 ? item.children[childIndex - 1] : null
  const nextChild = childIndex < item.children.length - 1 ? item.children[childIndex + 1] : null

  return `
    <section class="domain-hero module-hero">
      <p class="eyebrow accent">${item.label} subproject</p>
      <h3>${child}</h3>
      <p>${section.label} / ${item.label}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="info-grid module-grid">
      <div class="panel">
        <h3>Subproject profile</h3>
        <dl class="summary-list">
          <div>
            <dt>Domain</dt>
            <dd>${section.label}</dd>
          </div>
          <div>
            <dt>Module</dt>
            <dd>${item.label}</dd>
          </div>
          <div>
            <dt>Sequence</dt>
            <dd>${childIndex + 1} of ${item.children.length}</dd>
          </div>
          <div>
            <dt>Workspace pattern</dt>
            <dd>${item.experience.surface}</dd>
          </div>
        </dl>
      </div>
      <div class="panel">
        <h3>Implementation notes</h3>
        <ul class="policy-list">
          <li>This placeholder is ready for a dedicated page, service, or nested frontend flow.</li>
          <li>Access stays inherited from the parent module and current scenario permissions.</li>
          <li>${item.experience.interactionModel}</li>
          <li>Completion logic can culminate in a degree, certification, grade, or other rules-based award type.</li>
        </ul>
      </div>
    </section>

    <section class="panel module-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Object model</p>
          <h3>${child} entity context</h3>
        </div>
      </div>
      <div class="object-grid compact-object-grid">
        ${renderObjectCards(item.objects)}
      </div>
    </section>

    <section class="panel subproject-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Next steps</p>
          <h3>${child} launch pad</h3>
        </div>
      </div>
      <div class="subproject-actions">
        <button type="button" class="action-card" data-route="${section.id}/${item.id}">
          <span class="action-label">Back to module</span>
          <strong>${item.label}</strong>
        </button>
        ${previousChild
          ? `<button type="button" class="action-card" data-route="${section.id}/${item.id}/${childIndex - 1}">
              <span class="action-label">Previous subproject</span>
              <strong>${previousChild}</strong>
            </button>`
          : ''}
        ${nextChild
          ? `<button type="button" class="action-card" data-route="${section.id}/${item.id}/${childIndex + 1}">
              <span class="action-label">Next subproject</span>
              <strong>${nextChild}</strong>
            </button>`
          : ''}
      </div>
    </section>
  `
}

const renderNavigation = (currentRoute) => {
  const user = getActiveUser()
  const visibleSections = getVisibleProjectTree(user)

  return visibleSections
    .map(
      (section) => `
        <section class="nav-group">
          <div class="group-header">
            <span class="group-label">${section.label}</span>
            <small>${section.summary}</small>
          </div>
          <ul class="menu-list">
            <li class="menu-item">
              <button type="button" class="menu-button ${currentRoute === section.id ? 'active' : ''}" data-route="${section.id}">
                <span>${section.label} overview</span>
                <span class="menu-arrow">→</span>
              </button>
            </li>
            ${section.items
              .map(
                (item) => `
                  <li class="menu-item">
                    <button type="button" class="menu-button ${currentRoute === `${section.id}/${item.id}` ? 'active' : ''}" data-route="${section.id}/${item.id}">
                      <span>${item.label}</span>
                      <span class="menu-arrow">→</span>
                    </button>
                    <ul class="nested-menu">
                      ${item.children
                        .map(
                          (child, index) => `
                            <li>
                              <button type="button" class="nested-link ${currentRoute === `${section.id}/${item.id}/${index}` ? 'active' : ''}" data-route="${section.id}/${item.id}/${index}">${child}</button>
                            </li>
                          `,
                        )
                        .join('')}
                    </ul>
                  </li>
                `,
              )
              .join('')}
          </ul>
        </section>
      `,
    )
    .join('')
}

const renderApp = () => {
  const user = getActiveUser()
  const visibleSections = getVisibleProjectTree(user)
  const currentRoute = getCurrentRoute()
  const { sectionId, itemId, childIndex } = parseRoute(currentRoute)
  const content = currentRoute === 'overview'
    ? renderOverview()
    : childIndex !== null
      ? renderSubproject(currentRoute)
      : itemId
      ? renderModule(currentRoute)
      : renderDomain(sectionId)
  const roleList = user.roles
    .map((role) => `<span class="role-pill role-${role}">${roleProfiles[role].label}</span>`)
    .join('')

  app.innerHTML = `
    <div class="portal-shell">
      <aside class="sidebar">
        <div class="brand-block">
          <div class="brand-mark">H</div>
          <div>
            <p class="eyebrow">Opening portal</p>
            <h1>HigherEd</h1>
          </div>
        </div>

        <div class="user-card">
          <div class="avatar">${user.name
            .split(' ')
            .map((part) => part[0])
            .slice(0, 2)
            .join('')}</div>
          <div>
            <strong>${user.name}</strong>
            <p>${user.persona}</p>
          </div>
        </div>

        <div class="role-strip">${roleList}</div>

        <section class="scenario-card panel">
          <p class="eyebrow">Session scenario</p>
          <label class="scenario-switch" for="scenario-select">
            <span>Current user</span>
            <select id="scenario-select">${scenarioOptions}</select>
          </label>
          <dl class="scenario-summary">
            <div>
              <dt>Access domains</dt>
              <dd>${visibleSections.length}</dd>
            </div>
            <div>
              <dt>Study load</dt>
              <dd>${user.status.studyLoad}</dd>
            </div>
          </dl>
        </section>

        <nav class="portal-nav" aria-label="Main navigation">
          <section class="nav-group overview-group">
            <div class="group-header">
              <span class="group-label">Overview</span>
            </div>
            <button type="button" class="menu-button ${currentRoute === 'overview' ? 'active' : ''}" data-route="overview">
              <span>Opening portal</span>
              <span class="menu-arrow">→</span>
            </button>
          </section>
          ${renderNavigation(currentRoute)}
        </nav>
      </aside>

      <main class="content-panel">
        <header class="topbar">
          <div>
            <p class="eyebrow">Role-aware access</p>
            <h2>Academic access portal</h2>
          </div>
          <label class="theme-switch">
            <span>Theme</span>
            <select id="theme-select">${themeOptions}</select>
          </label>
        </header>

        ${content}
      </main>
    </div>
  `

  const themeSelect = document.querySelector('#theme-select')
  const scenarioSelect = document.querySelector('#scenario-select')

  const applyTheme = (value) => {
    root.setAttribute('data-theme', value)
    window.localStorage.setItem(STORAGE_KEYS.theme, value)
  }

  const currentTheme = root.getAttribute('data-theme') || window.localStorage.getItem(STORAGE_KEYS.theme) || 'midnight'
  if (themeSelect) {
    themeSelect.value = currentTheme
    themeSelect.addEventListener('change', (event) => applyTheme(event.target.value))
  }

  if (scenarioSelect) {
    scenarioSelect.value = user.id
    scenarioSelect.addEventListener('change', (event) => {
      activeScenarioId = event.target.value
      window.localStorage.setItem(STORAGE_KEYS.scenario, activeScenarioId)

      const nextUser = getActiveUser()
      const nextRoute = getCurrentRoute()

      if (
        window.location.hash
        && nextRoute !== 'overview'
        && !getSectionByRoute(nextUser, nextRoute)
      ) {
        window.location.hash = 'overview'
        return
      }

      if (
        window.location.hash
        && parseRoute(nextRoute).itemId
        && !getItemByRoute(nextUser, nextRoute)
      ) {
        window.location.hash = 'overview'
        return
      }

      if (
        window.location.hash
        && parseRoute(nextRoute).childIndex !== null
        && !getChildByRoute(nextUser, nextRoute)
      ) {
        window.location.hash = 'overview'
        return
      }

      renderApp()
    })
  }

  document.querySelectorAll('[data-route]').forEach((button) => {
    button.addEventListener('click', () => {
      const route = button.dataset.route
      window.location.hash = route
    })
  })
}

root.setAttribute('data-theme', window.localStorage.getItem(STORAGE_KEYS.theme) || 'midnight')
window.addEventListener('hashchange', renderApp)
renderApp()
