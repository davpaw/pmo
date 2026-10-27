import { renderRecruitmentFunnel } from './recruitment-funnel.js'
import { renderApplicationStatusCohorts } from './application-status-cohorts.js'
import {
  aiInteractionModel,
  admissionsWorkspaceModel,
  institutionDomainModel,
  institutionalStrategyModel,
  organizationTopology,
} from './portal-data.js'
import { INSTITUTION_DOMAIN_GROUPS } from './app-state.js'
import {
  renderObjectBadges,
  renderTopologyTree,
  renderRelationshipModes,
  renderSimpleCards,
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
  getSupportProjectsForModules,
  renderModuleProjectSection,
  renderDomainModuleWidgets,
} from './student-domain.js'

export const renderInstitutionDomain = (section, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(institutionDomainModel.operationsSummary, 'institution-domain-summary-card', 'institution-domain-summary-label')
  const operatingModeHtml = renderPillRow(institutionDomainModel.operatingModes)
  const leadershipSignalHtml = renderPillRow(institutionDomainModel.leadershipSignals)
  const operatorPromiseHtml = renderListItems(institutionDomainModel.operatorPromises)
  const revenueGoalHtml = renderSimpleCards(institutionalStrategyModel.revenueGoals, 'strategy-card')
  const instructionalGoalHtml = renderSimpleCards(institutionalStrategyModel.instructionalGoals, 'strategy-card')
  const opsDomainHtml = renderSimpleCards(institutionalStrategyModel.operationsDomains, 'strategy-card')
  const institutionProjectHtml = getSupportProjectsForModules(section.items.map((item) => item.id))
    .map(
      (project) => `
        <article class="catalog-card">
          <h4>${project.name}</h4>
          <p><strong>${project.role}</strong></p>
          <p>${project.summary}</p>
          ${renderPillRow(project.modules)}
        </article>
      `,
    )
    .join('')
  const groupedModuleHtml = INSTITUTION_DOMAIN_GROUPS.map((group) => {
    const items = section.items.filter((item) => group.ids.includes(item.id))

    return `
      <article class="catalog-card">
        <h4>${group.title}</h4>
        <ul class="catalog-list">
          ${items.map((item) => `<li><strong>${item.label}</strong>: ${item.experience.intent}</li>`).join('')}
        </ul>
      </article>
    `
  }).join('')
  const institutionModuleWidgetHtml = renderDomainModuleWidgets(section, 'Institution')

  return `
    <section class="domain-hero institution-domain-hero">
      <p class="eyebrow accent">${section.label} portal</p>
      <h3>Operator and governance system</h3>
      <p>${section.summary}</p>
    </section>

    <section class="institution-domain-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel institution-domain-panel-block">
        <h3>Operating modes</h3>
        ${operatingModeHtml}
        ${leadershipSignalHtml}
      </div>
      <div class="panel institution-domain-panel-block">
        <h3>Current operator context</h3>
        <dl class="summary-list">
          <div>
            <dt>Active roles</dt>
            <dd>${activeRoles}</dd>
          </div>
          <div>
            <dt>Visible modules</dt>
            <dd>${section.items.length}</dd>
          </div>
          <div>
            <dt>Primary operating view</dt>
            <dd>Cross-functional institutional oversight</dd>
          </div>
          <div>
            <dt>Guardrail model</dt>
            <dd>Administrative and high-trust separation enforced</dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Module widgets</p>
          <h3>Institution widget for each module</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${institutionModuleWidgetHtml}
      </div>
    </section>

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Operating map</p>
          <h3>Institution modules grouped by responsibility</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${groupedModuleHtml}
      </div>
    </section>

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Institutional objectives</p>
          <h3>Revenue, instruction, and service operations</h3>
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

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Operator promise</p>
          <h3>Governance clarity without breaking flow</h3>
        </div>
      </div>
      <div class="panel institution-domain-panel-block">
        <ul class="policy-list compact-policy-list">${operatorPromiseHtml}</ul>
      </div>
    </section>

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Support stack</p>
          <h3>Projects that can power the institution system</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${institutionProjectHtml}
      </div>
    </section>

    ${renderPointOfViewSection({
      sectionClass: 'institution-domain-panel',
      title: 'Operator and executive questions',
      pointOfViews: ['provost', 'academic-advisor', 'registrar', 'school-nurse', 'resident-advisor'],
    })}

    <section class="domain-guards panel">
      <h3>Access guardrails</h3>
      <ul class="policy-list">
        <li>High-trust administrative workflows remain separated from student self-service by role and domain boundaries.</li>
        <li>Institution-wide actions preserve auditability, approval context, and controlled disclosure requirements.</li>
        <li>Operators can coordinate across modules without collapsing specialized systems into a single brittle interface.</li>
      </ul>
    </section>
  `
}

export const renderAdmissionsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const recruitmentFunnelHtml = renderRecruitmentFunnel({ escapeHtml })
  const applicationStatusCohortsHtml = renderApplicationStatusCohorts({ escapeHtml })

  const pipelineHtml = renderMetricCards(
    admissionsWorkspaceModel.pipelineStages.map((stage) => ({
      label: stage.label,
      value: stage.count,
      note: stage.note,
    })),
    'admissions-stage-card',
    'admissions-stage-label',
  )

  const queueHtml = renderListItems(admissionsWorkspaceModel.actionQueues)
  const signalHtml = renderPillRow(admissionsWorkspaceModel.yieldSignals)
  const leverHtml = renderListItems(admissionsWorkspaceModel.offerLevers)
  const directAdmissionsSummaryHtml = renderMetricCards(
    admissionsWorkspaceModel.directAdmissionsSummary,
    'admissions-stage-card',
    'admissions-stage-label',
  )
  const decisionRulesHtml = renderMetricCards(
    admissionsWorkspaceModel.decisionRules,
    'admissions-stage-card',
    'admissions-stage-label',
  )
  const ruleBuilderSummaryHtml = renderMetricCards(
    admissionsWorkspaceModel.ruleBuilderSummary,
    'admissions-stage-card',
    'admissions-stage-label',
  )
  const criteriaHtml = renderListItems(admissionsWorkspaceModel.directAdmissionsCriteria)
  const directActionsHtml = renderListItems(admissionsWorkspaceModel.directAdmissionsActions)
  const rulesConsoleChecksHtml = renderListItems(admissionsWorkspaceModel.rulesConsoleChecks)
  const counselorWorkbenchesHtml = renderListItems(admissionsWorkspaceModel.counselorWorkbenches)
  const ruleTypeHtml = renderPillRow(admissionsWorkspaceModel.ruleTypes)
  const ruleFieldHtml = renderPillRow(admissionsWorkspaceModel.ruleBuilderFields)
  const ruleOperatorHtml = renderPillRow(admissionsWorkspaceModel.ruleBuilderOperators)
  const authoredRuleHtml = admissionsWorkspaceModel.authoredRules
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
  const decisionTraceHtml = renderListItems(admissionsWorkspaceModel.sampleDecisionTrace.explanation)
  const scholarshipRulesHtml = renderListItems(admissionsWorkspaceModel.scholarshipRules)
  const crmFlowsHtml = renderListItems(admissionsWorkspaceModel.crmIntegrationFlows)
  const partnerIntegrationHtml = admissionsWorkspaceModel.partnerIntegrations
    .map(
      (partner) => `
        <article class="catalog-card">
          <h4>${partner.name}</h4>
          <p><strong>${partner.role}</strong></p>
          <p>${partner.summary}</p>
          ${renderPillRow(partner.features)}
        </article>
      `,
    )
    .join('')
  const meltSignalsHtml = renderListItems(admissionsWorkspaceModel.meltPreventionSignals)
  const meltActionsHtml = renderListItems(admissionsWorkspaceModel.meltPreventionActions)
  const instantOfferJourneyHtml = renderMetricCards(
    admissionsWorkspaceModel.instantOfferJourney,
    'admissions-stage-card',
    'admissions-stage-label',
  )
  const studentNextStepsHtml = renderListItems(admissionsWorkspaceModel.studentNextSteps)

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

    ${recruitmentFunnelHtml}

    ${applicationStatusCohortsHtml}

    <section class="info-grid module-grid">
      <div class="panel admissions-panel-block">
        <h3>Yield and fit strategy</h3>
        <p>${item.strategyContext.emphasis}</p>
        ${renderSummaryList({
          activeRoles,
          surface: item.experience.surface,
          primaryPovs: 'Applicant',
        })}
      </div>
      <div class="panel admissions-panel-block">
        <h3>Current action queue</h3>
        <ul class="policy-list compact-policy-list">${queueHtml}</ul>
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Student journey',
      title: 'From application through admissions decision',
      contentHtml: renderLifecycleJourney({
        journeyKey: 'admissions',
        userId: user.id,
        title: 'Admissions',
        intro: 'Admissions begins when recruiting converts interest into an application and continues until the institution returns an offer, a denial, a waitlist result, or a request for more information. Each step runs as its own child workflow and should be simulated before that version goes live.',
        stageIds: ['apply', 'recruit', 'admissions_workflow', 'institution_decision'],
        statusStates: ['Prospect', 'Applicant', 'In review', 'More info needed', 'Waitlisted', 'Offered', 'Denied'],
        branchRules: [
          'If more information is needed, the student stays in the admissions workflow until the missing items are supplied and re-reviewed.',
          'If the student is waitlisted, the record remains active and can move to an offer later without starting over.',
          'If the application is denied, the institution closes the current cycle while preserving future recruiting context.',
        ],
      }),
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Direct admissions',
      title: 'Profile-based admit engine',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${directAdmissionsSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Qualification rules</h3>
            <ul class="policy-list compact-policy-list">${criteriaHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Automated offer flow</h3>
            <ul class="policy-list compact-policy-list">${directActionsHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Operator console',
      title: 'Decision rules and counselor review',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${decisionRulesHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Rules console</h3>
            <ul class="policy-list compact-policy-list">${rulesConsoleChecksHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Counselor workbench</h3>
            <ul class="policy-list compact-policy-list">${counselorWorkbenchesHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'admissions-panel',
      blockClass: 'admissions-panel-block',
      moduleKey: 'admissions',
      title: 'Reusable admissions decision engine',
      context: 'Use ordered active rules like the pricing-engine pattern: evaluate applicant context, apply guardrails, return a decision trace, and learn from yield outcomes.',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Rule builder',
      title: 'Author and preview admissions automation rules',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${ruleBuilderSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Rule builder controls</h3>
            <p>Modeled after the bidmatch pattern: define ordered active rules using field, operator, value, and outcome actions rather than hard-coded admissions logic.</p>
            <strong>Rule types</strong>
            ${ruleTypeHtml}
            <strong>Available fields</strong>
            ${ruleFieldHtml}
            <strong>Operators</strong>
            ${ruleOperatorHtml}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Decision trace preview</h3>
            <p><strong>Applicant</strong> ${admissionsWorkspaceModel.sampleDecisionTrace.applicant}</p>
            <p><strong>Matched rules</strong></p>
            ${renderPillRow(admissionsWorkspaceModel.sampleDecisionTrace.matchedRules)}
            <p><strong>Final outcome</strong> ${admissionsWorkspaceModel.sampleDecisionTrace.finalOutcome}</p>
            <ul class="policy-list compact-policy-list">${decisionTraceHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${authoredRuleHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Decision support',
      title: 'Offer optimization',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Yield signals</h3>
            ${signalHtml}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Offer levers</h3>
            <ul class="policy-list compact-policy-list">${leverHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Scholarship automation</h3>
            <ul class="policy-list compact-policy-list">${scholarshipRulesHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Integrations',
      title: 'CRM and inquiry sync',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Real-time lead movement</h3>
            <ul class="policy-list compact-policy-list">${crmFlowsHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Late-cycle melt signals</h3>
            <ul class="policy-list compact-policy-list">${meltSignalsHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>AI-guided outreach</h3>
            <ul class="policy-list compact-policy-list">${meltActionsHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${partnerIntegrationHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Student journey',
      title: 'Instant offer experience',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${instantOfferJourneyHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Student next steps</h3>
            <ul class="policy-list compact-policy-list">${studentNextStepsHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Experience model</h3>
            <p>Let students move from profile match to offer review, questions, and commitment without losing context across screen, SMS, or voice.</p>
            ${renderPillRow(['Instant decision', 'Scholarship visibility', 'Advisor escalation', 'Transcript-backed AI'])}
          </div>
        </div>
      `,
    })}

    ${renderPointOfViewSection({
      sectionClass: 'admissions-panel',
      title: 'Applicant and admissions questions',
      pointOfViews: item.pointOfViews,
    })}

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

    ${renderModuleProjectSection({
      sectionClass: 'admissions-panel',
      moduleId: item.id,
      title: 'Projects that can power recruitment and applicant support',
    })}
  `
}
