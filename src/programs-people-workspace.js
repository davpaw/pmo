import {
  aiInteractionModel,
  courseCatalogModel,
  educatorSupportModel,
  operationsWorkspaceModel,
  organizationTopology,
  peopleWorkspaceModel,
  programsWorkspaceModel,
  roleProfiles,
  schedulingModel,
  advisingModel,
  supportWorkspaceModel,
} from './portal-data.js'
import {
  renderObjectBadges,
  renderTopologyTree,
  renderRelationshipModes,
  renderClassTypeCards,
  renderMetricCards,
  renderPillRow,
} from './render-helpers.js'
import { renderListItems } from './recruiting-editors.js'
import {
  getActiveRolesLabel,
  renderSummaryList,
  renderWorkspaceSection,
  renderPointOfViewSection,
  renderRulesEngineSection,
  renderModuleProjectSection,
} from './student-domain.js'

export const renderProgramsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(programsWorkspaceModel.portfolioSummary, 'programs-summary-card', 'programs-summary-label')
  const templateSummaryHtml = renderMetricCards(programsWorkspaceModel.templateSummary, 'programs-summary-card', 'programs-summary-label')
  const governanceModeHtml = renderPillRow(programsWorkspaceModel.governanceModes)
  const portfolioSignalHtml = renderPillRow(programsWorkspaceModel.portfolioSignals)
  const completionFrameworkHtml = renderPillRow(programsWorkspaceModel.completionFrameworks)
  const queueHtml = renderListItems(programsWorkspaceModel.governanceQueues)
  const completionGovernanceHtml = renderListItems(programsWorkspaceModel.completionGovernance)
  const templateBuildingBlockHtml = programsWorkspaceModel.templateBuildingBlocks
    .map(
      (block) => `
        <article class="catalog-card">
          <h4>${block.label}</h4>
          <p>${block.description}</p>
        </article>
      `,
    )
    .join('')
  const templateRuleSetHtml = renderListItems(programsWorkspaceModel.templateRuleSets)
  const requirementExampleHtml = renderListItems(programsWorkspaceModel.requirementGroupExamples)
  const accreditationHtml = renderListItems(programsWorkspaceModel.accreditationControls)
  const classTypeHtml = renderClassTypeCards()
  const scheduleConstraintHtml = renderListItems(schedulingModel.schedulingConstraints)
  const scheduleViewHtml = renderListItems(courseCatalogModel.scheduleViews)
  const versioningHtml = renderListItems(courseCatalogModel.versioningPrinciples)
  const educatorCapabilityHtml = renderListItems(educatorSupportModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Provost, Academic Advisor',
  })

  return `
    <section class="domain-hero module-hero programs-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="programs-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel programs-panel-block">
        <h3>Program governance modes</h3>
        <p>${item.educatorContext.emphasis}</p>
        ${governanceModeHtml}
      </div>
      <div class="panel programs-panel-block">
        <h3>Portfolio and quality signals</h3>
        ${portfolioSignalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'programs-workspace-panel',
      eyebrow: 'Portfolio governance',
      title: 'Curriculum, accreditation, and intervention queue',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel programs-panel-block">
            <h3>Governance queue</h3>
            <ul class="policy-list compact-policy-list">${queueHtml}</ul>
          </div>
          <div class="panel programs-panel-block">
            <h3>Completion frameworks</h3>
            ${completionFrameworkHtml}
            <ul class="policy-list compact-policy-list">${completionGovernanceHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'programs-workspace-panel',
      eyebrow: 'Program templates',
      title: 'Configure requirement groups, evidence, and completion rules',
      contentHtml: `
        <section class="programs-summary-grid">
          ${templateSummaryHtml}
        </section>
        <div class="catalog-grid compact-catalog-grid">
          ${templateBuildingBlockHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel programs-panel-block">
            <h3>Rule behavior</h3>
            <ul class="policy-list compact-policy-list">${templateRuleSetHtml}</ul>
          </div>
          <div class="panel programs-panel-block">
            <h3>Requirement examples</h3>
            <ul class="policy-list compact-policy-list">${requirementExampleHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'programs-workspace-panel',
      blockClass: 'programs-panel-block',
      moduleKey: 'programs',
      title: 'Reusable template rule engine',
      context: 'Program templates should compile into executable rule sets so records, advising, and registration all resolve the same completion logic from one source.',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'programs-workspace-panel',
      eyebrow: 'Academic structure',
      title: 'Sequencing, scheduling fit, and catalog discipline',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel programs-panel-block">
            <h3>Scheduling constraints</h3>
            <p>${item.schedulingContext.emphasis}</p>
            <ul class="policy-list compact-policy-list">${scheduleConstraintHtml}</ul>
          </div>
          <div class="panel programs-panel-block">
            <h3>Version-safe publishing</h3>
            <ul class="policy-list compact-policy-list">${versioningHtml}</ul>
          </div>
        </div>
        <div class="panel programs-panel-block">
          <h3>Supported class structures</h3>
          <div class="schedule-grid compact-schedule-grid">
            ${classTypeHtml}
          </div>
          <ul class="policy-list compact-policy-list">${scheduleViewHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'programs-workspace-panel',
      eyebrow: 'Quality and evidence',
      title: 'Accreditation, pedagogy, and learning outcomes',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel programs-panel-block">
            <h3>Accreditation controls</h3>
            <ul class="policy-list compact-policy-list">${accreditationHtml}</ul>
          </div>
          <div class="panel programs-panel-block">
            <h3>Educator support</h3>
            <ul class="policy-list compact-policy-list">${educatorCapabilityHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'programs-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power curriculum, evidence, and program governance',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'programs-workspace-panel',
      title: 'Program owner and advisor questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

export const renderPeopleWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(peopleWorkspaceModel.peopleSummary, 'people-summary-card', 'people-summary-label')
  const adminModeHtml = renderPillRow(peopleWorkspaceModel.adminModes)
  const assignmentSignalHtml = renderPillRow(peopleWorkspaceModel.assignmentSignals)
  const queueHtml = renderListItems(peopleWorkspaceModel.workQueues)
  const controlHtml = renderListItems(peopleWorkspaceModel.controlPoints)
  const roleListHtml = Object.entries(roleProfiles)
    .map(([role, profile]) => `<span class="role-pill role-${role}">${profile.label}</span>`)
    .join('')
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Academic Advisor, Registrar, Provost',
  })

  return `
    <section class="domain-hero module-hero people-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="people-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel people-panel-block">
        <h3>Administrative modes</h3>
        ${adminModeHtml}
      </div>
      <div class="panel people-panel-block">
        <h3>Assignment and governance signals</h3>
        ${assignmentSignalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'people-workspace-panel',
      eyebrow: 'Role model',
      title: 'Roles, affiliations, and visible identity contexts',
      contentHtml: `
        <div class="panel people-panel-block">
          <div class="award-pill-row">${roleListHtml}</div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'people-workspace-panel',
      eyebrow: 'Organization topology',
      title: 'Person-to-organization relationships and inheritance',
      contentHtml: `
        <p class="topology-summary">${organizationTopology.summary}</p>
        <div class="topology-grid">
          <div class="topology-tree-wrap">
            <ul class="topology-tree">
              ${renderTopologyTree(organizationTopology.hierarchy)}
            </ul>
          </div>
          <div class="relationship-grid compact-relationship-grid">
            ${renderRelationshipModes()}
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'people-workspace-panel',
      eyebrow: 'Administrative queue',
      title: 'Assignments, conflicts, and access reviews',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel people-panel-block">
            <h3>Current work queue</h3>
            <ul class="policy-list compact-policy-list">${queueHtml}</ul>
          </div>
          <div class="panel people-panel-block">
            <h3>Control points</h3>
            <ul class="policy-list compact-policy-list">${controlHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'people-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power role assignment and identity governance',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'people-workspace-panel',
      title: 'Identity and role-governance questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

export const renderOperationsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)

  const summaryHtml = renderMetricCards(operationsWorkspaceModel.operationsSummary, 'operations-summary-card', 'operations-summary-label')
  const operatingModeHtml = renderPillRow(operationsWorkspaceModel.operatingModes)
  const constraintSignalHtml = renderPillRow(operationsWorkspaceModel.constraintSignals)
  const queueHtml = renderListItems(operationsWorkspaceModel.workQueues)
  const controlHtml = renderListItems(operationsWorkspaceModel.serviceControls)
  const scheduleConstraintHtml = renderListItems(schedulingModel.schedulingConstraints)
  const scheduleLocationHtml = renderPillRow(schedulingModel.locationTypes)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Registrar, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero operations-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="operations-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel operations-panel-block">
        <h3>Operating modes</h3>
        <p>${item.operationsContext.emphasis}</p>
        ${operatingModeHtml}
      </div>
      <div class="panel operations-panel-block">
        <h3>Constraint and service signals</h3>
        ${constraintSignalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'operations-workspace-panel',
      eyebrow: 'Work management',
      title: 'Scheduling, facilities, and service queue',
      contentHtml: `
        <div class="panel operations-panel-block">
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'operations-workspace-panel',
      eyebrow: 'Scheduling and space',
      title: 'Space, calendar, and delivery constraints',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel operations-panel-block">
            <h3>Scheduling constraints</h3>
            <ul class="policy-list compact-policy-list">${scheduleConstraintHtml}</ul>
          </div>
          <div class="panel operations-panel-block">
            <h3>Operational footprint</h3>
            ${scheduleLocationHtml}
            <ul class="policy-list compact-policy-list">${schedulingModel.calendarDimensions.map((dimension) => `<li>${dimension}</li>`).join('')}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'operations-workspace-panel',
      eyebrow: 'Execution controls',
      title: 'Ownership, escalation, and budget-aware service delivery',
      contentHtml: `
        <div class="panel operations-panel-block">
          <ul class="policy-list compact-policy-list">${controlHtml}</ul>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'operations-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power scheduling, facilities, and operational coordination',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'operations-workspace-panel',
      title: 'Operations and service questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

export const renderSupportWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(supportWorkspaceModel.intakeSummary, 'support-summary-card', 'support-summary-label')
  const modeHtml = renderPillRow(supportWorkspaceModel.intakeModes)
  const signalHtml = renderPillRow(supportWorkspaceModel.routingSignals)
  const queueHtml = renderListItems(supportWorkspaceModel.supportQueues)
  const continuityHtml = renderListItems(supportWorkspaceModel.continuityControls)
  const channelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Returning Student, School Nurse, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero support-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="support-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel support-panel-block">
        <h3>Intake and handoff modes</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel support-panel-block">
        <h3>Routing and continuity signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'support-workspace-panel',
      eyebrow: 'Case flow',
      title: 'Triage, specialist routing, and follow-up queue',
      contentHtml: `
        <div class="panel support-panel-block">
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'support-workspace-panel',
      eyebrow: 'Conversation stack',
      title: 'Channel coverage, memory, and guided help',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel support-panel-block">
            <h3>Supported channels</h3>
            ${channelHtml}
          </div>
          <div class="panel support-panel-block">
            <h3>AI behaviors</h3>
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'support-workspace-panel',
      eyebrow: 'Knowledge and continuity',
      title: 'Institutional memory across sessions and teams',
      contentHtml: `
        <div class="panel support-panel-block">
          <ul class="policy-list compact-policy-list">${continuityHtml}</ul>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'support-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power support intake, knowledge, and orchestration',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'support-workspace-panel',
      title: 'Student and care-team questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}
