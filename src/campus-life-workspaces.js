import { renderHousingMatchStudio } from './housing-match-studio.js'
import { renderHousingArrivalStudio } from './housing-arrival-studio.js'
import { renderHousingNotificationDesigner } from './housing-notification-designer.js'
import { renderDiningPlanStudio } from './dining-plan-studio.js'
import { renderDiningOperationsStudio } from './dining-operations-studio.js'
import { renderDietaryAccommodationStudio } from './dietary-accommodation-studio.js'
import {
  aiInteractionModel,
  dormWorkspaceModel,
  foodPlanWorkspaceModel,
  integrationModel,
  parkingWorkspaceModel,
  privacyComplianceModel,
  safetyWorkspaceModel,
  advisingModel,
  studentHealthWorkspaceModel,
  studentIdWorkspaceModel,
} from './portal-data.js'
import { renderObjectBadges, renderMetricCards, renderPillRow } from './render-helpers.js'
import { escapeHtml, renderListItems } from './recruiting-editors.js'
import {
  getActiveRolesLabel,
  renderSummaryList,
  renderWorkspaceSection,
  renderPointOfViewSection,
  renderModuleProjectSection,
} from './student-domain.js'
import { renderAdmissionsWorkspace } from './institution-domain.js'
import { renderRecruitingWorkspace } from './recruiting-workspace.js'
import { renderFinanceWorkspace, renderEnrollmentWorkspace } from './finance-enrollment-workspace.js'
import { renderRegistrationWorkspace } from './registration-workspace.js'
import { renderRecordsWorkspace } from './records-teacher-workspace.js'
import { renderAcademicsWorkspace } from './academics-workspace.js'
import {
  renderProgramsWorkspace,
  renderPeopleWorkspace,
  renderOperationsWorkspace,
  renderSupportWorkspace,
} from './programs-people-workspace.js'

export const renderStudentHealthWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const careSummaryHtml = renderMetricCards(studentHealthWorkspaceModel.careSummary, 'health-summary-card', 'health-summary-label')
  const queueHtml = renderListItems(studentHealthWorkspaceModel.careQueues)
  const signalHtml = renderPillRow(studentHealthWorkspaceModel.careSignals)
  const modeHtml = renderPillRow(studentHealthWorkspaceModel.visitModes)
  const privacyHtml = renderListItems(studentHealthWorkspaceModel.privacyControls)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Returning Student, School Nurse',
  })

  return `
    <section class="domain-hero module-hero health-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="health-summary-grid">
      ${careSummaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel health-panel-block">
        <h3>Care delivery modes</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel health-panel-block">
        <h3>Risk and continuity signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'health-workspace-panel',
      eyebrow: 'Clinical operations',
      title: 'Triage and follow-up queue',
      contentHtml: `
        <div class="panel health-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'health-workspace-panel',
      eyebrow: 'Protected records',
      title: 'HIPAA, FERPA, and privacy handling',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel health-panel-block">
            <h3>Applicable frameworks</h3>
            ${frameworkHtml}
            <p>${privacyComplianceModel.summary}</p>
          </div>
          <div class="panel health-panel-block">
            <h3>Privacy controls</h3>
            <ul class="policy-list compact-policy-list">${privacyHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'health-workspace-panel',
      eyebrow: 'AI and outreach',
      title: 'Guided support without overexposure',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel health-panel-block">
            <h3>Allowed channels</h3>
            ${advisingChannelHtml}
          </div>
          <div class="panel health-panel-block">
            <h3>AI behaviors</h3>
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'health-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power protected outreach and care coordination',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'health-workspace-panel',
      title: 'Student and clinical questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

export const renderSafetyWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(safetyWorkspaceModel.responseSummary, 'safety-summary-card', 'safety-summary-label')
  const queueHtml = renderListItems(safetyWorkspaceModel.incidentQueues)
  const modeHtml = renderPillRow(safetyWorkspaceModel.responseModes)
  const signalHtml = renderPillRow(safetyWorkspaceModel.safetySignals)
  const privacyHtml = renderListItems(safetyWorkspaceModel.privacyControls)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const integrationHtml = renderPillRow(['Badge systems', 'Door access', 'Residence systems', 'Student Health', 'Facilities', 'Mass notifications'])
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'School Nurse, Resident Advisor, Registrar',
  })
  const assistantConversation = [
    { speaker: 'AI assistant', text: 'A suspicious package near the Student Union requires containment and a campus-wide notification check. I’ve already mapped the likely notification audience and dispatch owner.' },
    { speaker: 'Operator', text: 'Confirm the nearby building exits and tell me who needs the alert.' },
    { speaker: 'AI assistant', text: 'Alert the union staff, nearby residence staff, and campus police. Prepare a message for affected students and the building manager, then route to issue review.' },
  ]
  const notificationCards = [
    { label: 'Security alert', detail: 'Hillman Library door access anomaly • Sent to desk staff and patrol', time: '2 min ago' },
    { label: 'Dispatch update', detail: 'Campus police unit 4 assigned to suspicious package • ETA 6 min', time: '3 min ago' },
    { label: 'Comms ready', detail: 'Student union notification draft approved and queued for SMS + browser push', time: '5 min ago' },
  ]
  const issueAssistanceCards = [
    { title: 'Guided issue summary', action: 'Open case', note: 'Answer: what happened, who was notified, how the response is progressing' },
    { title: 'Notification assistance', action: 'Draft alert', note: 'Prepare building, staff, and student-facing messages with the right urgency' },
    { title: 'Disposition review', action: 'Escalate', note: 'Check risk, severity, and whether follow-up or leadership approval is required' },
  ]

  return `
    <section class="domain-hero module-hero safety-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="safety-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel safety-panel-block">
        <h3>AI-assisted incident response</h3>
        <div class="safety-assistant-chat">
          ${assistantConversation.map((message) => `
            <div class="safety-assistant-message ${message.speaker === 'AI assistant' ? 'assistant' : 'operator'}">
              <span>${message.speaker}</span>
              <p>${message.text}</p>
            </div>
          `).join('')}
        </div>
      </div>
      <div class="panel safety-panel-block">
        <h3>Transaction-ready notifications</h3>
        <div class="safety-notification-stack">
          ${notificationCards.map((card) => `
            <div class="safety-notification-card">
              <strong>${card.label}</strong>
              <p>${card.detail}</p>
              <small>${card.time}</small>
            </div>
          `).join('')}
        </div>
      </div>
    </section>

    <section class="info-grid module-grid">
      <div class="panel safety-panel-block">
        <h3>Issue assistance</h3>
        <div class="safety-issue-grid">
          ${issueAssistanceCards.map((card) => `
            <article class="safety-issue-card">
              <h4>${card.title}</h4>
              <p>${card.note}</p>
              <button type="button" class="secondary-button selected">${card.action}</button>
            </article>
          `).join('')}
        </div>
      </div>
      <div class="panel safety-panel-block">
        <h3>Response modes</h3>
        <p>${item.operationsContext.emphasis}</p>
        ${modeHtml}
      </div>
    </section>

    <section class="info-grid module-grid">
      <div class="panel safety-panel-block">
        <h3>Response signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
      <div class="panel safety-panel-block">
        <h3>Case routing overview</h3>
        <ul class="policy-list compact-policy-list">${queueHtml}</ul>
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'safety-workspace-panel',
      eyebrow: 'Incident response',
      title: 'Dispatch and follow-up queue',
      contentHtml: `
        <div class="panel safety-panel-block">
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'safety-workspace-panel',
      eyebrow: 'Controlled information sharing',
      title: 'Privacy and disclosure discipline',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel safety-panel-block">
            <h3>Applicable privacy posture</h3>
            <p>${privacyComplianceModel.summary}</p>
            ${frameworkHtml}
          </div>
          <div class="panel safety-panel-block">
            <h3>Control points</h3>
            <ul class="policy-list compact-policy-list">${privacyHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'safety-workspace-panel',
      eyebrow: 'Platform integrations',
      title: 'Access, facilities, and student support links',
      contentHtml: `
        ${integrationHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'safety-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power external safety and response coordination',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'safety-workspace-panel',
      title: 'Safety and response questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

export const renderDormWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const housingMatchStudioHtml = renderHousingMatchStudio({ escapeHtml })
  const housingArrivalStudioHtml = renderHousingArrivalStudio({ escapeHtml })
  const housingNotificationDesignerHtml = renderHousingNotificationDesigner({ escapeHtml })
  const summaryHtml = renderMetricCards(dormWorkspaceModel.housingSummary, 'dorm-summary-card', 'dorm-summary-label')
  const queueHtml = renderListItems(dormWorkspaceModel.housingQueues)
  const signalHtml = renderPillRow(dormWorkspaceModel.housingSignals)
  const modeHtml = renderPillRow(dormWorkspaceModel.housingModes)
  const serviceHtml = renderPillRow(dormWorkspaceModel.connectedServices)
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const housingQuestionCardHtml = dormWorkspaceModel.housingQuestionCards
    .map(
      (card) => `
        <article class="pov-card">
          <div class="pov-card-top">
            <h4>${card.label}</h4>
            <span>${card.audience}</span>
          </div>
          <ul class="pov-list">
            ${card.prompts.map((prompt) => `<li>${prompt}</li>`).join('')}
          </ul>
        </article>
      `,
    )
    .join('')
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Maintenance, Roommate Pairing, Floor/Neighbor Issues, Security, Lock Outs, Room Selection, Cost, Amenities, Location, Class Mix, Affiliation, Building Age, Reviews, Transportation, Room Size, Room Layout',
  })

  return `
    <section class="domain-hero module-hero dorm-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="dorm-summary-grid">
      ${summaryHtml}
    </section>

    ${housingMatchStudioHtml}

    ${housingArrivalStudioHtml}

    ${housingNotificationDesignerHtml}

    <section class="info-grid module-grid">
      <div class="panel dorm-panel-block">
        <h3>Housing modes</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel dorm-panel-block">
        <h3>Occupancy and support signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'dorm-workspace-panel',
      eyebrow: 'Housing operations',
      title: 'Assignments and resident queue',
      contentHtml: `
        <div class="panel dorm-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'dorm-workspace-panel',
      eyebrow: 'Connected campus services',
      title: 'Residence life integration points',
      contentHtml: `
        ${serviceHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'dorm-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power room, map, and resident support workflows',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'dorm-workspace-panel',
      eyebrow: 'Student and resident support',
      title: 'Self-service and guided follow-up',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel dorm-panel-block">
            <h3>Interaction channels</h3>
            ${advisingChannelHtml}
          </div>
          <div class="panel dorm-panel-block">
            <h3>AI behaviors</h3>
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'dorm-workspace-panel',
      eyebrow: 'Points of view',
      title: 'Housing and residence questions',
      contentHtml: `
        <div class="pov-grid compact-pov-grid">
          ${housingQuestionCardHtml}
        </div>
      `,
    })}
  `
}

export const renderFoodPlanWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const diningPlanStudioHtml = renderDiningPlanStudio({ escapeHtml })
  const diningOperationsStudioHtml = renderDiningOperationsStudio({ escapeHtml })
  const dietaryAccommodationStudioHtml = renderDietaryAccommodationStudio({ escapeHtml })
  const summaryHtml = renderMetricCards(foodPlanWorkspaceModel.mealSummary, 'food-summary-card', 'food-summary-label')
  const planHtml = renderPillRow(foodPlanWorkspaceModel.planTypes)
  const signalHtml = renderPillRow(foodPlanWorkspaceModel.serviceSignals)
  const queueHtml = renderListItems(foodPlanWorkspaceModel.serviceQueues)
  const serviceHtml = renderPillRow(foodPlanWorkspaceModel.connectedServices)
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero food-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="food-summary-grid">
      ${summaryHtml}
    </section>

    ${diningPlanStudioHtml}

    ${diningOperationsStudioHtml}

    ${dietaryAccommodationStudioHtml}

    <section class="info-grid module-grid">
      <div class="panel food-panel-block">
        <h3>Meal-plan choices</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${planHtml}
      </div>
      <div class="panel food-panel-block">
        <h3>Usage and service signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'food-workspace-panel',
      eyebrow: 'Dining operations',
      title: 'Plan and exception queue',
      contentHtml: `
        <div class="panel food-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'food-workspace-panel',
      eyebrow: 'Connected campus services',
      title: 'Dining integration points',
      contentHtml: `
        ${serviceHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'food-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power dining support and campus integrations',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'food-workspace-panel',
      eyebrow: 'Student support',
      title: 'Self-service and guided follow-up',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel food-panel-block">
            <h3>Interaction channels</h3>
            ${advisingChannelHtml}
          </div>
          <div class="panel food-panel-block">
            <h3>AI behaviors</h3>
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderPointOfViewSection({
      sectionClass: 'food-workspace-panel',
      title: 'Dining and meal-plan questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

export const renderStudentIdWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(studentIdWorkspaceModel.identitySummary, 'id-summary-card', 'id-summary-label')
  const credentialHtml = renderPillRow(studentIdWorkspaceModel.credentialTypes)
  const signalHtml = renderPillRow(studentIdWorkspaceModel.entitlementSignals)
  const queueHtml = renderListItems(studentIdWorkspaceModel.supportQueues)
  const serviceHtml = renderPillRow(studentIdWorkspaceModel.connectedServices)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero id-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="id-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel id-panel-block">
        <h3>Credential types</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${credentialHtml}
      </div>
      <div class="panel id-panel-block">
        <h3>Entitlement signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'id-workspace-panel',
      eyebrow: 'Identity operations',
      title: 'Provisioning and replacement queue',
      contentHtml: `
        <div class="panel id-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'id-workspace-panel',
      eyebrow: 'Connected campus services',
      title: 'Identity integration points',
      contentHtml: `
        ${serviceHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'id-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power identity and external system coordination',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'id-workspace-panel',
      eyebrow: 'Protected access',
      title: 'Identity, disclosure, and audit discipline',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel id-panel-block">
            <h3>Privacy posture</h3>
            <p>${privacyComplianceModel.summary}</p>
            ${frameworkHtml}
          </div>
          <div class="panel id-panel-block">
            <h3>AI and support channels</h3>
            ${advisingChannelHtml}
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderPointOfViewSection({
      sectionClass: 'id-workspace-panel',
      title: 'Identity and access questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

export const renderParkingWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(parkingWorkspaceModel.parkingSummary, 'parking-summary-card', 'parking-summary-label')
  const permitHtml = renderPillRow(parkingWorkspaceModel.permitTypes)
  const signalHtml = renderPillRow(parkingWorkspaceModel.parkingSignals)
  const queueHtml = renderListItems(parkingWorkspaceModel.parkingQueues)
  const serviceHtml = renderPillRow(parkingWorkspaceModel.connectedServices)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero parking-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="parking-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel parking-panel-block">
        <h3>Permit types</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${permitHtml}
      </div>
      <div class="panel parking-panel-block">
        <h3>Capacity and access signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'parking-workspace-panel',
      eyebrow: 'Parking operations',
      title: 'Permit and citation queue',
      contentHtml: `
        <div class="panel parking-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'parking-workspace-panel',
      eyebrow: 'Connected campus services',
      title: 'Parking integration points',
      contentHtml: `
        ${serviceHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'parking-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power transport, parking, and mobile access',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'parking-workspace-panel',
      eyebrow: 'Protected handling',
      title: 'Identity, billing, and enforcement discipline',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel parking-panel-block">
            <h3>Privacy posture</h3>
            <p>${privacyComplianceModel.summary}</p>
            ${frameworkHtml}
          </div>
          <div class="panel parking-panel-block">
            <h3>AI and support channels</h3>
            ${advisingChannelHtml}
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderPointOfViewSection({
      sectionClass: 'parking-workspace-panel',
      title: 'Parking and access questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

export const WORKSPACE_RENDERERS = {
  admissions: renderAdmissionsWorkspace,
  recruiting: renderRecruitingWorkspace,
  enrollment: renderEnrollmentWorkspace,
  registration: renderRegistrationWorkspace,
  finances: renderFinanceWorkspace,
  academics: renderAcademicsWorkspace,
  people: renderPeopleWorkspace,
  programs: renderProgramsWorkspace,
  operations: renderOperationsWorkspace,
  records: renderRecordsWorkspace,
  support: renderSupportWorkspace,
  'student-health': renderStudentHealthWorkspace,
  safety: renderSafetyWorkspace,
  dorms: renderDormWorkspace,
  'food-plans': renderFoodPlanWorkspace,
  'student-id': renderStudentIdWorkspace,
  parking: renderParkingWorkspace,
}
