import { renderRecruitmentGeoStudio } from './recruitment-geo-studio.js'
import { buildLogMapCohortViewModel } from './integrations/logmap-client.js'
import { recruitingWorkspaceModel } from './portal-data.js'
import {
  buildRecruitingWorkbenchViewModel,
  buildRecruitingCampaignPlanModel,
  buildRecruitingCampaignDraftModel,
  buildRecruitingCampaignDashboardModel,
  renderRecruitingCampaignWizard,
  renderRecruitingNotifications,
  buildRecruitingWorkflowDesignerModel,
} from './recruiting-workbench.js'
import { renderObjectBadges, renderMetricCards, renderPillRow } from './render-helpers.js'
import {
  renderRecruitingWorkbenchEditor,
  renderRecruitingCohortBuilderEditor,
  renderRecruitingFactorSliders,
  renderRecruitingTrendCloud,
  renderRecruitingRouteCards,
  renderRecruitingCohortSourceCards,
  renderRecruitingMapTiles,
  renderRecruitingRegionDetail,
  renderRecruitingMapQueryEditor,
  renderRecruitingWorkflowPromptEditor,
  renderRecruitingCampaignCommandEditor,
  renderRecruitingChannelBindings,
  renderRecruitingWorkflowSteps,
  renderRecruitingWorkflowExportPanel,
  escapeHtml,
  renderListItems,
} from './recruiting-editors.js'
import { renderServiceContractSummary } from './lifecycle-render.js'
import {
  getActiveRolesLabel,
  renderSummaryList,
  renderWorkspaceSection,
  renderPointOfViewSection,
  renderRulesEngineSection,
  renderModuleProjectSection,
} from './student-domain.js'
import { renderCampusMapVisualizer } from './campus-map-render.js'

export const renderRecruitingWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const recruitmentGeoStudioHtml = renderRecruitmentGeoStudio({ escapeHtml })
  const campaignPlan = buildRecruitingCampaignPlanModel(user)
  const campaignDraft = buildRecruitingCampaignDraftModel(user)
  const campaignDashboard = buildRecruitingCampaignDashboardModel(user)
  const workbench = buildRecruitingWorkbenchViewModel(user)
  const logMapModel = buildLogMapCohortViewModel({ workbench, workbenchState: workbench.workbenchState })
  const workflowDesigner = buildRecruitingWorkflowDesignerModel(user)
  const workflowExportPanelHtml = renderRecruitingWorkflowExportPanel(user)
  const summaryHtml = renderMetricCards(recruitingWorkspaceModel.campaignSummary, 'admissions-stage-card', 'admissions-stage-label')
  const campaignCommandSummaryHtml = renderMetricCards(campaignPlan.summaryCards, 'admissions-stage-card', 'admissions-stage-label')
  const campaignDashboardSummaryHtml = renderMetricCards(campaignDashboard.summaryCards, 'admissions-stage-card', 'admissions-stage-label')
  const workbenchSummaryHtml = renderMetricCards(workbench.summaryCards, 'admissions-stage-card', 'admissions-stage-label')
  const workflowInferenceHtml = renderMetricCards(workflowDesigner.inferenceCards, 'admissions-stage-card', 'admissions-stage-label')
  const periodHtml = renderPillRow(recruitingWorkspaceModel.campaignPeriods)
  const queueHtml = renderListItems(recruitingWorkspaceModel.actionQueues)
  const principleHtml = renderListItems(recruitingWorkspaceModel.operatingPrinciples)
  const campaignCardsHtml = recruitingWorkspaceModel.sampleCampaigns
    .map(
      (campaign) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${campaign.label}</h4>
            <span>${campaign.period}</span>
          </div>
          <p><strong>Target</strong> ${campaign.target}</p>
          <p><strong>Owner</strong> ${campaign.owner}</p>
          <p><strong>Team</strong></p>
          ${renderPillRow(campaign.team)}
          <p><strong>Suspects</strong> ${campaign.suspects}</p>
          <p><strong>Prospects</strong> ${campaign.prospects}</p>
          <p>${escapeHtml(campaign.note)}</p>
        </article>
      `,
    )
    .join('')
  const suspectSourceHtml = renderPillRow(recruitingWorkspaceModel.suspectSources)
  const prospectSourceHtml = renderPillRow(recruitingWorkspaceModel.prospectSources)
  const suspectWorkflowHtml = renderListItems(recruitingWorkspaceModel.suspectWorkflow)
  const prospectWorkflowHtml = renderListItems(recruitingWorkspaceModel.prospectWorkflow)
  const cohortSummaryHtml = renderMetricCards(recruitingWorkspaceModel.cohortSummary, 'admissions-stage-card', 'admissions-stage-label')
  const cohortBuilderSummaryHtml = renderMetricCards(recruitingWorkspaceModel.cohortBuilderSummary, 'admissions-stage-card', 'admissions-stage-label')
  const cohortSourceCardsHtml = renderRecruitingCohortSourceCards(recruitingWorkspaceModel.cohortSourceCards)
  const cohortHygieneHtml = renderListItems(recruitingWorkspaceModel.cohortHygieneRules)
  const cohortIntelligenceHtml = renderListItems(recruitingWorkspaceModel.cohortIntelligenceFactors)
  const cohortMapPromptHtml = renderListItems(recruitingWorkspaceModel.cohortMapPrompts)
  const cohortMapPrincipleHtml = renderListItems(recruitingWorkspaceModel.cohortMapPrinciples)
  const subdivisionHtml = renderListItems(recruitingWorkspaceModel.cohortSubdivisionModes)
  const weightedFactorHtml = recruitingWorkspaceModel.weightedFactors
    .map(
      (factor) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${factor.label}</h4>
            <span>${factor.weight}</span>
          </div>
          <p>${factor.note}</p>
        </article>
      `,
    )
    .join('')
  const trendCloudPromptHtml = renderListItems(recruitingWorkspaceModel.trendCloudPrompts)
  const assignmentModeHtml = renderPillRow(recruitingWorkspaceModel.assignmentModes)
  const interviewRoutingHtml = renderListItems(recruitingWorkspaceModel.interviewRoutingRules)
  const travelPlanningSummaryHtml = renderMetricCards(recruitingWorkspaceModel.travelPlanningSummary, 'admissions-stage-card', 'admissions-stage-label')
  const travelPlanningFlowHtml = renderListItems(recruitingWorkspaceModel.travelPlanningFlow)
  const rubricSummaryHtml = renderMetricCards(recruitingWorkspaceModel.rubricSummary, 'admissions-stage-card', 'admissions-stage-label')
  const rubricVersionRuleHtml = renderListItems(recruitingWorkspaceModel.rubricVersionRules)
  const periodRubricHtml = recruitingWorkspaceModel.periodRubrics
    .map(
      (rubric) => `
        <article class="catalog-card">
          <h4>${rubric.period}</h4>
          <p><strong>${rubric.emphasis}</strong></p>
          <p>${rubric.note}</p>
        </article>
      `,
    )
    .join('')
  const trendCloudHtml = renderRecruitingTrendCloud(workbench.factorEntries)
  const routeCardsHtml = renderRecruitingRouteCards(workbench.routeCards)
  const mapTileHtml = renderRecruitingMapTiles(workbench.mapTiles, workbench.selectedMapRegion.id)
  const selectedRegionDetailHtml = renderRecruitingRegionDetail(workbench.selectedRegionDetail)
  const channelBindingHtml = renderRecruitingChannelBindings(campaignPlan.channelBindings)
  const campaignNotificationHtml = renderRecruitingNotifications(campaignDashboard.notifications)
  const workflowStepHtml = renderRecruitingWorkflowSteps(workflowDesigner.steps)
  const workflowSignalHtml = renderPillRow(workflowDesigner.inferredSignals)
  const workflowBranchHtml = renderListItems(workflowDesigner.branches)
  const logMapSummaryHtml = renderMetricCards(logMapModel.summaryCards, 'admissions-stage-card', 'admissions-stage-label')

  return `
    <section class="domain-hero module-hero admissions-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="admissions-stage-grid">
      ${summaryHtml}
    </section>

    ${recruitmentGeoStudioHtml}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Campaign command center',
      title: 'Turn plain-English recruiting commands into campaign drafts',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${campaignCommandSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Command intake</h3>
            <p>Campaign and plan management should accept natural-language instructions for audience, channel, asset, and timing setup.</p>
            ${renderRecruitingCampaignCommandEditor(user)}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Inferred campaign rules</h3>
            <ul class="policy-list compact-policy-list">${renderListItems(campaignPlan.audienceRules)}</ul>
            <pre class="json-preview">${escapeHtml(campaignPlan.preview)}</pre>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Campaign planning input</h3>
            <p>The workspace turns natural-language campaign instructions into a structured planning payload.</p>
            <pre class="json-preview">${escapeHtml(JSON.stringify(campaignPlan.request, null, 2))}</pre>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Drafted campaign result</h3>
            <p>The planning service returns a normalized draft, any missing details, and readiness signals for the dashboard.</p>
            <pre class="json-preview">${escapeHtml(JSON.stringify(campaignPlan.response, null, 2))}</pre>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Campaign intake design</h3>
            <p>The command center now shows the guided intake design, requested outputs, and a postable service example.</p>
            ${renderServiceContractSummary(campaignPlan)}
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>New campaign workflow</h3>
            ${renderRecruitingCampaignWizard(user, campaignDashboard)}
            <h3>Guided setup input</h3>
            <pre class="json-preview">${escapeHtml(JSON.stringify(campaignDraft.request, null, 2))}</pre>
            <h3>Guided setup result</h3>
            <pre class="json-preview">${escapeHtml(JSON.stringify(campaignDraft.response, null, 2))}</pre>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Requestable dashboard</h3>
            <p>Campaign dashboards should be available on demand and summarize launch readiness, touch volume, and expected response signals.</p>
            ${campaignDashboard.dashboardRequested ? `
              <section class="admissions-stage-grid">
                ${campaignDashboardSummaryHtml}
              </section>
              <div class="award-pill-row">${campaignDashboard.channelPills.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')}</div>
            ` : '<p>Dashboard not requested yet. Start a new campaign or press request dashboard to generate it.</p>'}
            <h3>Dashboard planning input</h3>
            <pre class="json-preview">${escapeHtml(JSON.stringify(campaignDashboard.request, null, 2))}</pre>
            <h3>Dashboard planning result</h3>
            <pre class="json-preview">${escapeHtml(JSON.stringify(campaignDashboard.response, null, 2))}</pre>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Guided setup design</h3>
            <p>The guided wizard has its own design for draft assembly and missing-detail detection.</p>
            ${renderServiceContractSummary(campaignDraft)}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Dashboard design</h3>
            <p>The dashboard step stays separate so campaign metrics can be refreshed without rebuilding the original plan.</p>
            ${renderServiceContractSummary(campaignDashboard)}
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${channelBindingHtml}
        </div>
        <div class="panel admissions-panel-block">
          <h3>Notification delivery</h3>
          <p>Certain campaign results should be pushed to operators without waiting for someone to open the dashboard.</p>
          <div class="catalog-grid compact-catalog-grid">${campaignNotificationHtml}</div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Recruiting workbench',
      title: 'Shape a live cohort before routing it into outreach',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${workbenchSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Cohort controls</h3>
            <p>${workbench.narrative}</p>
            ${renderRecruitingWorkbenchEditor(user)}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Cohort builder filters</h3>
            <p>Mix paid, inbound, and prior-interaction sources, then refine by GPA, gender, residency, legacy, and sibling signals.</p>
            ${renderRecruitingCohortBuilderEditor(user)}
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Weighted factor tuning</h3>
            <p>Adjust rubric emphasis and routing signals to simulate how the next cohort should be pursued.</p>
            ${renderRecruitingFactorSliders(user)}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Map query</h3>
            <p>Ask for the slice in plain English, then let the map reflect the governed cohort definition.</p>
            ${renderRecruitingMapQueryEditor(user)}
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Trend cloud preview</h3>
            <p>These are the strongest weighted factors shaping the active cohort definition.</p>
            ${trendCloudHtml}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Routing recommendations</h3>
            <div class="catalog-grid compact-catalog-grid">${routeCardsHtml}</div>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Map-ready prompts</h3>
            <ul class="policy-list compact-policy-list">${cohortMapPromptHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>LogMap handoff rules</h3>
            <ul class="policy-list compact-policy-list">${cohortMapPrincipleHtml}</ul>
          </div>
        </div>
        <section class="admissions-stage-grid">
          ${logMapSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Recruiting territory map</h3>
            <p><strong>Active question</strong> ${workbench.mapQuery}</p>
            ${mapTileHtml}
          </div>
          <div class="panel admissions-panel-block">
            <h3>LogMap preview</h3>
            <p>HigherEd owns the cohort truth, filters, dedupe, and permissions. LogMap owns geospatial rendering and map interactions.</p>
            ${renderServiceContractSummary(logMapModel)}
          </div>
        </div>
        <div class="panel admissions-panel-block">
          <h3>Selected region plan</h3>
          <p>Pick any visible region on the map to inspect recruiter ownership, alumni routing, and travel or virtual follow-up suggestions.</p>
          ${selectedRegionDetailHtml}
        </div>
        ${renderCampusMapVisualizer()}
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Prompt-to-flow design',
      title: 'Describe the workflow and let AI draft the operating graph',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Plain-English prompt</h3>
            <p>Use natural language to describe recruiting intent, routing rules, channels, and approvals before refining the flow.</p>
            ${renderRecruitingWorkflowPromptEditor(user)}
          </div>
          <div class="panel admissions-panel-block">
            <h3>AI inferred flow signals</h3>
            ${workflowSignalHtml}
            <ul class="policy-list compact-policy-list">${trendCloudPromptHtml}</ul>
          </div>
        </div>
        <section class="admissions-stage-grid">
          ${workflowInferenceHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Draft branch logic</h3>
            <ul class="policy-list compact-policy-list">${workflowBranchHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Execution fit</h3>
            <ul class="policy-list compact-policy-list">
              <li>Each drafted step stays compatible with scheduler-style task orchestration and routed ownership.</li>
              <li>Prospect scoring remains tied to the active academic-period rubric and its historical version.</li>
              <li>Recruiter, alumni, and travel work inherit the same cohort definition so field execution stays synchronized.</li>
            </ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${workflowStepHtml}
        </div>
        <div class="panel admissions-panel-block">
          <h3>Scheduler handoff preview</h3>
          <p>Export the drafted recruiting flow as structured JSON for downstream workflow orchestration.</p>
          ${workflowExportPanelHtml}
        </div>
      `,
    })}

    <section class="info-grid module-grid">
      <div class="panel admissions-panel-block">
        <h3>Campaign operating model</h3>
        <p>${item.strategyContext.emphasis}</p>
        ${periodHtml}
        ${renderSummaryList({
          activeRoles,
          surface: item.experience.surface,
          primaryPovs: 'Provost, Registrar, Recruiting Lead',
        })}
      </div>
      <div class="panel admissions-panel-block">
        <h3>Current action queue</h3>
        <ul class="policy-list compact-policy-list">${queueHtml}</ul>
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Campaign design',
      title: 'Run 1-to-many campaigns by academic period',
      contentHtml: `
        <div class="panel admissions-panel-block">
          <ul class="policy-list compact-policy-list">${principleHtml}</ul>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${campaignCardsHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Sourcing split',
      title: 'Keep suspects and prospects on different workflows',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Suspect inputs</h3>
            ${suspectSourceHtml}
            <ul class="policy-list compact-policy-list">${suspectWorkflowHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Prospect inputs</h3>
            ${prospectSourceHtml}
            <ul class="policy-list compact-policy-list">${prospectWorkflowHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Cohort builder',
      title: 'Blend sources, clean data, and build a governed recruiting slice',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${cohortBuilderSummaryHtml}
        </section>
        <div class="catalog-grid compact-catalog-grid">
          ${cohortSourceCardsHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Data hygiene</h3>
            <ul class="policy-list compact-policy-list">${cohortHygieneHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Intelligence factors</h3>
            <ul class="policy-list compact-policy-list">${cohortIntelligenceHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Cohort analysis',
      title: 'Subdivide cohorts and inspect weighted factors',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${cohortSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Subdivision modes</h3>
            <ul class="policy-list compact-policy-list">${subdivisionHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Trend cloud prompts</h3>
            <ul class="policy-list compact-policy-list">${trendCloudPromptHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${weightedFactorHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Assignment and outreach',
      title: 'Route cohort slices to recruiters, alumni, and travel plans',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${travelPlanningSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Assignment modes</h3>
            ${assignmentModeHtml}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Routing rules</h3>
            <ul class="policy-list compact-policy-list">${interviewRoutingHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Travel and meeting flow</h3>
            <ul class="policy-list compact-policy-list">${travelPlanningFlowHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Scoring governance',
      title: 'Score prospects against period-specific admission rubrics',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${rubricSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Rubric versioning rules</h3>
            <ul class="policy-list compact-policy-list">${rubricVersionRuleHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Academic-period rubric shifts</h3>
            <div class="catalog-grid compact-catalog-grid">${periodRubricHtml}</div>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'admissions-panel',
      blockClass: 'admissions-panel-block',
      moduleKey: 'recruiting',
      title: 'Use the shared rules engine for cohort scoring and assignment',
      context: 'Recruiting should score suspects and prospects with versioned academic-period rules, then route people into campaigns, cohort slices, and outreach ownership without losing historical traceability.',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'admissions-panel',
      title: 'Provost, registrar, recruiter, and alumni questions',
      pointOfViews: item.pointOfViews,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'admissions-panel',
      moduleId: item.id,
      title: 'Projects that can power recruiting, cohort routing, and outreach operations',
    })}
  `
}
