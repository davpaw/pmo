import { renderModuleScreenMockups } from './module-screen-mockups.js'
import { checkAttachments, loadOrder } from './contracts/module-attachment.js'
import {
  aiInteractionModel,
  awardTypes,
  courseCatalogModel,
  educatorSupportModel,
  financeModel,
  globalPlatformModel,
  integrationModel,
  institutionalStrategyModel,
  platformModuleCatalog,
  privacyComplianceModel,
  modulePackageRegistry,
  projectRoadmap,
  roleProfiles,
  schedulingModel,
  sharedUiConcepts,
  advisingModel,
  architectureContractModel,
  securityPolicies,
  segregationCheck,
  getVisibleProjectTree,
  projectTree,
} from './portal-data.js'
import { SCHEDULING_MODULE_IDS, STUDENT_FACING_MODULE_IDS, DOMAIN_CATALOG_GROUPS } from './app-state.js'
import { getActiveUser } from './schedule-catalog-state.js'
import {
  parseRoute,
  getSectionByRoute,
  getItemByRoute,
  getChildByRoute,
  renderObjectBadges,
  renderObjectCards,
  renderRelationshipModes,
  renderServiceModel,
  renderFundingCards,
  renderClassTypeCards,
  renderPointOfViewCards,
  renderAiCapabilityCards,
  renderSimpleCards,
  renderModuleCatalog,
  renderCatalogCards,
  renderPillRow,
} from './render-helpers.js'
import { escapeHtml } from './recruiting-editors.js'
import { renderLifecycleChainDashboard } from './lifecycle-render.js'
import { renderModuleProjectSection, renderStudentDomain } from './student-domain.js'
import { renderInstitutionDomain } from './institution-domain.js'
import { WORKSPACE_RENDERERS } from './campus-life-workspaces.js'

export const renderOverview = () => {
  const user = getActiveUser()
  const roadmapHtml = projectRoadmap
    .map(
      (item) => `
        <article class="roadmap-card">
          <div class="roadmap-meta roadmap-${item.status.toLowerCase().replace(/\s+/g, '-')}">${item.status}</div>
          <h3>${item.title}</h3>
          <p>${item.summary}</p>
        </article>
      `,
    )
    .join('')

  const modulePackageHtml = modulePackageRegistry
    .map(
      (modulePackage) => `
        <article class="concept-card">
          <h4>${modulePackage.title}</h4>
          <p><strong>${modulePackage.packageName}</strong></p>
          <p>${modulePackage.summary}</p>
          <p><strong>Scope</strong> ${modulePackage.scope}</p>
          <p><strong>Branding</strong> ${modulePackage.branding}</p>
          <p><strong>Replaceable</strong> ${modulePackage.replaceable ? 'Yes' : 'No'}</p>
          <p><strong>Depends on</strong> ${modulePackage.dependsOn.length ? modulePackage.dependsOn.join(', ') : 'None'}</p>
          <p><strong>Admin scope</strong> ${modulePackage.adminConfig.level}</p>
          <p><strong>Auto brand</strong> ${modulePackage.adminConfig.canAutoBrand ? 'Enabled' : 'Disabled'}</p>
          <p><strong>Reference site</strong> ${modulePackage.adminConfig.canCaptureReferenceSite ? 'Allowed' : 'Blocked'}</p>
          <p><strong>Overrides</strong> theme ${modulePackage.adminConfig.canOverrideTheme ? 'yes' : 'no'}, typography ${modulePackage.adminConfig.canOverrideTypography ? 'yes' : 'no'}, logos ${modulePackage.adminConfig.canOverrideLogos ? 'yes' : 'no'}, colors ${modulePackage.adminConfig.canOverrideColorPalette ? 'yes' : 'no'}, motto ${modulePackage.adminConfig.canOverrideMotto ? 'yes' : 'no'}</p>
        </article>
      `,
    )
    .join('')

  const attachmentProblems = checkAttachments(modulePackageRegistry)
  const attachmentOrder = loadOrder(modulePackageRegistry)
  const attachmentRow = (modulePackage) => `<li><strong>${modulePackage.title}</strong> <span class="award-pill">${attachmentOrder.indexOf(modulePackage.packageName) + 1}</span>${modulePackage.dependsOn.length ? ` needs ${modulePackage.dependsOn.map((name) => name.replace('@highered/', '')).join(', ')}` : ''}</li>`
  const attachmentColumn = (scope, heading) => {
    const rows = modulePackageRegistry.filter((modulePackage) => modulePackage.scope === scope)
    return `<div class="panel"><h3>${heading} (${rows.length})</h3><ul class="policy-list compact-policy-list">${rows.map(attachmentRow).join('')}</ul></div>`
  }
  const attachmentHtml = `
    <section class="panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Nested subprojects</p>
          <h3>Child modules attached under the Student and Institution shells</h3>
        </div>
      </div>
      <p>${attachmentProblems.length ? `${attachmentProblems.length} attachment problem(s): ${attachmentProblems.join('; ')}` : `${modulePackageRegistry.length} modules attach in dependency order. No cross-side dependencies, no cycles. A child that fails to start is isolated and the modules that need it wait.`} The number beside each module is its place in the load order.</p>
      <div class="info-grid module-grid">
        ${attachmentColumn('shared', 'Shared')}
        ${attachmentColumn('student', 'Student')}
        ${attachmentColumn('institution', 'Institution')}
      </div>
    </section>
  `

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
  const architectureRequirementHtml = architectureContractModel.coreRequirements.map((requirement) => `<li>${requirement}</li>`).join('')
  const architectureLayerHtml = architectureContractModel.layerStack
    .map(
      (layer) => `
        <article class="catalog-card">
          <h4>${layer.label}</h4>
          <p>${layer.summary}</p>
        </article>
      `,
    )
    .join('')
  const architectureSwapRuleHtml = architectureContractModel.swappabilityRules.map((rule) => `<li>${rule}</li>`).join('')
  const integrationProjectHtml = integrationModel.supportProjects
    .map(
      (project) => `
        <article class="catalog-card">
          <h4>${project.name}</h4>
          <p><strong>${project.role}</strong></p>
          <p>${project.summary}</p>
          <div class="award-pill-row">${project.modules.map((module) => `<span class="payment-pill">${module}</span>`).join('')}</div>
        </article>
      `,
    )
    .join('')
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
  const lifecycleChainDashboardHtml = renderLifecycleChainDashboard({ userId: user.id })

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
            <dd>${segregationCheck}</dd>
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

    ${attachmentHtml}

    <section class="panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Package architecture</p>
          <h3>Student and institution modules as npm workspaces</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel">
          <h3>Shared config</h3>
          <p>The shared personalization package owns theme, density, and accessibility defaults so every module stays consistent.</p>
          <p>Every module can accept an admin reference website and auto-brand suggestion, but the scope of overrides is controlled per package.</p>
        </div>
        <div class="panel">
          <h3>Separation boundary</h3>
          <p>The learner side is isolated from business finance and institution operations so replacing one module does not force a portal rewrite.</p>
          <p>Each workspace package can be versioned, swapped, and tested independently through npm.</p>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${modulePackageHtml}
      </div>
    </section>

    <section class="panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Architecture contract</p>
          <h3>Server ← API layer ← Agents (consumers)</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel">
          <h3>Core requirements</h3>
          <ul class="policy-list compact-policy-list">${architectureRequirementHtml}</ul>
        </div>
        <div class="panel">
          <h3>Swappability rules</h3>
          <ul class="policy-list compact-policy-list">${architectureSwapRuleHtml}</ul>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${architectureLayerHtml}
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

    ${lifecycleChainDashboardHtml}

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
      <div class="catalog-grid compact-catalog-grid">
        ${integrationProjectHtml}
      </div>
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

export const renderDomain = (sectionId) => {
  const user = getActiveUser()
  const visibleSections = getVisibleProjectTree(user)
  const section = visibleSections.find((item) => item.id === sectionId)
    || (sectionId === 'student' ? projectTree.find((item) => item.id === 'student') : null)
    || (sectionId === 'institution' ? projectTree.find((item) => item.id === 'institution') : null)

  if (!section) {
    return renderOverview()
  }

  if (section.id === 'student') {
    return renderStudentDomain(section, user)
  }

  if (section.id === 'institution') {
    return renderInstitutionDomain(section, user)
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

  return `
    <section class="domain-hero">
      <p class="eyebrow accent">${section.label} portal</p>
      <h3>${section.label}</h3>
      <p>${section.summary}</p>
    </section>

    <section class="domain-grid">
      ${itemCards}
    </section>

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

export const renderModule = (route) => {
  const user = getActiveUser()
  const section = getSectionByRoute(user, route)
  const item = getItemByRoute(user, route)

  if (!section || !item) {
    return renderOverview()
  }

  const customRenderer = item.workspaceVariant ? WORKSPACE_RENDERERS[item.workspaceVariant] : null
  if (customRenderer) {
    return `${renderModuleScreenMockups({ section, item, user, escapeHtml })}${customRenderer(section, item, user)}`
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
  const isSchedulingModule = SCHEDULING_MODULE_IDS.has(item.id)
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
    ? renderPillRow(schedulingModel.locationTypes)
    : ''
  const scheduleFacets = isSchedulingModule
    ? renderPillRow(courseCatalogModel.searchFacets)
    : ''
  const scheduleAttributes = isSchedulingModule
    ? renderPillRow(courseCatalogModel.sectionAttributes)
    : ''
  const scheduleRules = isSchedulingModule
    ? courseCatalogModel.rulesEngineChecks.map((check) => `<li>${check}</li>`).join('')
    : ''
  const scheduleDynamics = isSchedulingModule
    ? courseCatalogModel.dynamicEntities.map((entity) => `<li>${entity}</li>`).join('')
    : ''
  const pointOfViewCards = item.pointOfViews?.length ? renderPointOfViewCards(item.pointOfViews) : ''
  const isStudentFacingModule = STUDENT_FACING_MODULE_IDS.has(item.id)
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
  const visibleCatalogGroups = DOMAIN_CATALOG_GROUPS[section.id] || []
  const domainCatalog = platformModuleCatalog.filter((group) => visibleCatalogGroups.includes(group.group))
  const domainCatalogHtml = renderCatalogCards(domainCatalog)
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

    ${renderModuleScreenMockups({ section, item, user, escapeHtml })}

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
              ${scheduleLocations}
              <ul class="policy-list compact-policy-list">
                ${schedulingModel.calendarDimensions.map((dimension) => `<li>${dimension}</li>`).join('')}
              </ul>
            </div>
            <div class="panel schedule-subpanel">
              <h3>Catalog search and section metadata</h3>
              ${scheduleFacets}
              ${scheduleAttributes}
            </div>
            <div class="panel schedule-subpanel">
              <h3>Dynamic entities and seat rules</h3>
              <ul class="policy-list compact-policy-list">
                ${scheduleDynamics}
                ${scheduleRules}
              </ul>
            </div>
          </div>
          <div class="schedule-grid compact-schedule-grid">
            ${scheduleCards}
          </div>
        </section>
      `
      : ''}

    ${renderModuleProjectSection({
      sectionClass: 'module-panel',
      moduleId: item.id,
      title: `Projects that can support ${item.label}`,
    })}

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

export const renderSubproject = (route) => {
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

export const renderNavigation = (currentRoute) => {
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
