import {
  aiInteractionModel,
  integrationModel,
  pointOfViewCatalog,
  rulesEngineModel,
  roleProfiles,
  studentDomainModel,
} from './portal-data.js'
import {
  STUDENT_PORTAL_LANGUAGE_OPTIONS,
  STUDENT_PORTAL_CHANNEL_OPTIONS,
  STUDENT_PORTAL_TIME_CONTEXT_OPTIONS,
  STUDENT_PORTAL_CALENDAR_PHASE_OPTIONS,
  STUDENT_PORTAL_SUPPORT_CONTEXT_OPTIONS,
} from './app-constants.js'
import {
  STUDENT_DOMAIN_GROUPS,
  normalizeStudentPortalState,
  getStudentPortalState,
  saveStudentPortalState,
  buildStudentSuccessCopilotModel,
} from './app-state.js'
import {
  renderPointOfViewCards,
  renderMetricCards,
  renderPillRow,
  renderSchedulePreferenceEditor,
  renderScheduleBEditEditor,
} from './render-helpers.js'
import {
  buildAIRouterExampleViewModel,
  formatIntentLabel,
  escapeHtml,
  renderListItems,
} from './recruiting-editors.js'
import { getFriendlyContractLabel, renderServiceContractSummary } from './lifecycle-render.js'

export const getActiveRolesLabel = (user) => {
  return user.roles
    .map((role) => roleProfiles[role].label)
    .join(', ')
}

export const renderSummaryList = ({ activeRoles, surface, primaryPovs }) => {
  return `
    <dl class="summary-list">
      <div>
        <dt>Active roles</dt>
        <dd>${activeRoles}</dd>
      </div>
      <div>
        <dt>Workspace pattern</dt>
        <dd>${surface}</dd>
      </div>
      <div>
        <dt>Primary POVs</dt>
        <dd>${primaryPovs}</dd>
      </div>
    </dl>
  `
}

export const renderWorkspaceSection = ({ sectionClass, eyebrow, title, contentHtml }) => {
  return `
    <section class="panel ${sectionClass}">
      <div class="section-heading">
        <div>
          <p class="eyebrow">${eyebrow}</p>
          <h3>${title}</h3>
        </div>
      </div>
      ${contentHtml}
    </section>
  `
}

export const renderPointOfViewSection = ({ sectionClass, title, pointOfViews }) => {
  return renderWorkspaceSection({
    sectionClass,
    eyebrow: 'Points of view',
    title,
    contentHtml: `
      <div class="pov-grid compact-pov-grid">
        ${renderPointOfViewCards(pointOfViews)}
      </div>
    `,
  })
}

export const renderRulesEngineSection = ({ sectionClass, blockClass, moduleKey, title, context }) => {
  const outcomeHtml = renderListItems(rulesEngineModel.domainOutcomes[moduleKey] || [])
  const corePatternHtml = renderListItems(rulesEngineModel.corePatterns)
  const authoringControlHtml = renderListItems(rulesEngineModel.authoringControls)
  const feedbackLoopHtml = renderListItems(rulesEngineModel.feedbackLoop)
  const operatorHtml = renderPillRow(rulesEngineModel.operators)

  return renderWorkspaceSection({
    sectionClass,
    eyebrow: 'Shared rules engine',
    title,
    contentHtml: `
      <div class="info-grid module-grid">
        <div class="panel ${blockClass}">
          <h3>Engine pattern</h3>
          <p>${context}</p>
          <p>${rulesEngineModel.summary}</p>
          ${operatorHtml}
          <ul class="policy-list compact-policy-list">${corePatternHtml}</ul>
        </div>
        <div class="panel ${blockClass}">
          <h3>Module outcomes</h3>
          <ul class="policy-list compact-policy-list">${outcomeHtml}</ul>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel ${blockClass}">
          <h3>Authoring controls</h3>
          <ul class="policy-list compact-policy-list">${authoringControlHtml}</ul>
        </div>
        <div class="panel ${blockClass}">
          <h3>Learning loop</h3>
          <ul class="policy-list compact-policy-list">${feedbackLoopHtml}</ul>
        </div>
      </div>
    `,
  })
}

export const getSupportProjectsForModules = (moduleIds = []) => {
  return integrationModel.supportProjects.filter(
    (project) => project.moduleIds?.includes('*') || moduleIds.some((moduleId) => project.moduleIds?.includes(moduleId)),
  )
}

export const getSupportProjectsForModule = (moduleId) => {
  return getSupportProjectsForModules([moduleId])
}

export const renderSupportProjectCards = (moduleId) => {
  return getSupportProjectsForModule(moduleId)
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
}

export const renderModuleProjectSection = ({ sectionClass, moduleId, eyebrow = 'Implementation support', title = 'Projects that can power this workspace' }) => {
  const projectCards = renderSupportProjectCards(moduleId)

  if (!projectCards) {
    return ''
  }

  return renderWorkspaceSection({
    sectionClass,
    eyebrow,
    title,
    contentHtml: `
      <div class="catalog-grid compact-catalog-grid">
        ${projectCards}
      </div>
    `,
  })
}

export const renderDomainModuleWidgets = (section, domainLabel) => {
  return section.items
    .map((item) => {
      const pointOfViews = (item.pointOfViews || [])
        .map((povKey) => pointOfViewCatalog[povKey]?.label || povKey)
        .slice(0, 3)

      return `
        <article class="catalog-card module-widget-card">
          <div class="object-card-top">
            <h4>${item.label} widget</h4>
            <span>${domainLabel}</span>
          </div>
          <p><strong>${item.experience.surface}</strong></p>
          <p>${item.experience.intent}</p>
          ${pointOfViews.length ? `<p class="muted">POVs: ${pointOfViews.join(', ')}</p>` : ''}
          <button type="button" class="secondary-button" data-route="${section.id}/${item.id}">Open ${item.label}</button>
        </article>
      `
    })
    .join('')
}

export const renderStudentDomain = (section, user) => {
  let studentPortalState = getStudentPortalState(user.id)
  let studentCopilotModel = buildStudentSuccessCopilotModel(user, studentPortalState)

  if (studentCopilotModel.shouldAutoEscalate && studentPortalState.escalationStatus !== 'queued') {
    const escalationTimestamp = new Date().toISOString()
    studentPortalState = normalizeStudentPortalState({
      ...studentPortalState,
      escalationStatus: 'queued',
      escalationQueuedAt: escalationTimestamp,
      escalationChannel: studentPortalState.channel || 'in_app',
      lastUpdatedAt: escalationTimestamp,
    })
    saveStudentPortalState(user.id, studentPortalState)
    studentCopilotModel = buildStudentSuccessCopilotModel(user, studentPortalState)
  }

  const isRtlLanguage = studentPortalState.language === 'ar'
  const copilotDirection = isRtlLanguage ? 'rtl' : 'ltr'
  const languageOptionHtml = STUDENT_PORTAL_LANGUAGE_OPTIONS
    .map((option) => `<option value="${option.value}" ${studentPortalState.language === option.value ? 'selected' : ''}>${option.label}</option>`)
    .join('')
  const channelOptionHtml = STUDENT_PORTAL_CHANNEL_OPTIONS
    .map((option) => `<option value="${option.value}" ${studentPortalState.channel === option.value ? 'selected' : ''}>${option.label}</option>`)
    .join('')
  const timeContextOptionHtml = STUDENT_PORTAL_TIME_CONTEXT_OPTIONS
    .map((option) => `<option value="${option.value}" ${studentPortalState.timeContext === option.value ? 'selected' : ''}>${option.label}</option>`)
    .join('')
  const calendarPhaseOptionHtml = STUDENT_PORTAL_CALENDAR_PHASE_OPTIONS
    .map((option) => `<option value="${option.value}" ${studentCopilotModel.effectiveCalendarPhase === option.value ? 'selected' : ''}>${option.label}</option>`)
    .join('')
  const supportContextOptionHtml = STUDENT_PORTAL_SUPPORT_CONTEXT_OPTIONS
    .map((option) => `
      <label class="student-success-check">
        <input type="checkbox" data-student-portal-support value="${option.value}" ${studentPortalState.supportContexts.includes(option.value) ? 'checked' : ''} />
        <span>${option.label}</span>
      </label>
    `)
    .join('')
  const memoryChipHtml = studentPortalState.memories.length
    ? studentPortalState.memories
      .map((entry, index) => `
        <button type="button" class="student-success-memory-chip" data-student-portal-action="remove-memory" data-memory-index="${index}">${entry}</button>
      `)
      .join('')
    : `<p class="muted">${studentCopilotModel.memoryPlaceholder}</p>`
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(studentDomainModel.journeySummary, 'student-domain-summary-card', 'student-domain-summary-label')
  const interactionModeHtml = renderPillRow(studentDomainModel.interactionModes)
  const dailySignalHtml = renderPillRow(studentDomainModel.dailySignals)
  const questionSummaryHtml = renderMetricCards(studentDomainModel.questionSummary, 'student-domain-summary-card', 'student-domain-summary-label')
  const questionCategoryHtml = renderPillRow(studentDomainModel.questionCategories)
  const liveStatusSignalHtml = renderPillRow(studentDomainModel.liveStatusSignals)
  const aiRouterHandoffSummaryHtml = renderMetricCards(aiInteractionModel.aiRouterHandoffSummary, 'student-domain-summary-card', 'student-domain-summary-label')
  const aiRouterRequestFieldHtml = renderPillRow(aiInteractionModel.aiRouterRequestFields)
  const aiRouterContextFieldHtml = renderListItems(aiInteractionModel.aiRouterContextFields)
  const aiRouterIntentOutcomeHtml = renderListItems(aiInteractionModel.aiRouterIntentOutcomes)
  const aiRouterBoundaryRuleHtml = renderListItems(aiInteractionModel.aiRouterBoundaryRules)
  const aiRouterRequestSchemaHtml = aiInteractionModel.aiRouterRequestSchema
    .map(
      (field) => `
        <article class="catalog-card">
          <h4>${field.field}</h4>
          <p><strong>${field.type}</strong> · ${field.required}</p>
          <p>${field.description}</p>
        </article>
      `,
    )
    .join('')
  const aiRouterResponseSchemaHtml = aiInteractionModel.aiRouterResponseSchema
    .map(
      (field) => `
        <article class="catalog-card">
          <h4>${field.field}</h4>
          <p><strong>${field.type}</strong> · ${field.required}</p>
          <p>${field.description}</p>
        </article>
      `,
    )
    .join('')
  const aiRouterExample = buildAIRouterExampleViewModel(user)
  const urgencyRankingRuleHtml = renderListItems(studentDomainModel.urgencyRankingRules)
  const homeRoutingBehaviorHtml = renderListItems(studentDomainModel.homeRoutingBehaviors)
  const studentPromiseHtml = renderListItems(studentDomainModel.studentPromises)
  const visibleModules = section.items.length
  const personaQuickActions = studentDomainModel.personaQuickActions[user.id] || []
  const statusQuickActions = studentDomainModel.statusTriggeredQuickActions.filter((item) => {
    const statusValue = user.status[item.key]

    if (item.match === 'positive') {
      return Number(statusValue || 0) > 0
    }

    if (item.match === 'multiple') {
      return Number(statusValue || 0) > 1
    }

    if (item.match === 'present') {
      return Boolean(statusValue)
    }

    return statusValue === item.match
  }).map((item) => {
    let dynamicPriority = item.priority || 0

    if (item.key === 'waitlistOffers' && typeof user.status.waitlistExpiryHours === 'number') {
      dynamicPriority += Math.max(0, 24 - user.status.waitlistExpiryHours)
    }

    if (item.key === 'activeHolds') {
      const severityBoost = {
        high: 20,
        medium: 10,
        low: 5,
        none: 0,
      }
      dynamicPriority += severityBoost[user.status.holdSeverity] || 0
    }

    if (item.key === 'todaySchedule' && typeof user.status.nextEventMinutes === 'number') {
      dynamicPriority += Math.max(0, 90 - user.status.nextEventMinutes)
    }

    if (item.key === 'openTasks') {
      dynamicPriority += Math.min(Number(user.status.openTasks || 0) * 3, 18)
    }

    let reason = 'Shown now because it is one of the most important current student actions.'

    if (item.key === 'waitlistOffers') {
      if (typeof user.status.waitlistExpiryHours === 'number') {
        reason = `Shown first because your waitlist offer expires in ${user.status.waitlistExpiryHours} hour${user.status.waitlistExpiryHours === 1 ? '' : 's'}.`
      } else {
        reason = 'Shown first because a waitlist offer may expire quickly.'
      }
    }

    if (item.key === 'activeHolds') {
      const holdCount = Number(user.status.activeHolds || 0)
      reason = `Shown early because ${holdCount} hold${holdCount === 1 ? '' : 's'} ${holdCount === 1 ? 'is' : 'are'} blocking downstream actions, with ${user.status.holdSeverity || 'unknown'} severity.`
    }

    if (item.key === 'financialAid') {
      reason = 'Shown now because your aid is still pending and may need follow-up before other money questions are resolved.'
    }

    if (item.key === 'openTasks') {
      const taskCount = Number(user.status.openTasks || 0)
      reason = `Shown now because you have ${taskCount} open task${taskCount === 1 ? '' : 's'} that may affect today’s progress.`
    }

    if (item.key === 'todaySchedule') {
      if (typeof user.status.nextEventMinutes === 'number') {
        reason = `Shown now because your next scheduled event is in ${user.status.nextEventMinutes} minute${user.status.nextEventMinutes === 1 ? '' : 's'}.`
      } else {
        reason = 'Shown now because there is a current day-specific event or obligation to review.'
      }
    }

    return {
      ...item,
      dynamicPriority,
      reason,
    }
  }).sort((left, right) => right.dynamicPriority - left.dynamicPriority)
  const studentProjectHtml = getSupportProjectsForModules(section.items.map((item) => item.id))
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
  const studentModuleWidgetHtml = renderDomainModuleWidgets(section, 'Student')

  const groupedModuleHtml = STUDENT_DOMAIN_GROUPS.map((group) => {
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
  const moduleQuestionAlignmentHtml = section.items
    .map((item) => {
      const mapping = studentDomainModel.moduleQuestionMappings[item.id]

      if (!mapping) {
        return ''
      }

      return `
        <article class="catalog-card">
          <h4>${item.label}</h4>
          <p><strong>Shared questions</strong></p>
          ${renderPillRow(mapping.sharedQuestions)}
          <p><strong>Top actions</strong></p>
          ${renderPillRow(mapping.topActions)}
          <p>${mapping.note}</p>
        </article>
      `
    })
    .join('')
  const commonQuestionCardHtml = studentDomainModel.commonQuestionCards
    .map(
      (question) => `
        <article class="catalog-card">
          <h4>${question.label}</h4>
          <p><strong>${question.route}</strong></p>
          <p><strong>Next action</strong> ${question.action}</p>
          <p>${question.note}</p>
        </article>
      `,
    )
    .join('')
  const personaQuickActionHtml = personaQuickActions
    .map(
      (item) => `
        <article class="catalog-card">
          <h4>${item.label}</h4>
          <p><strong>${item.route}</strong></p>
          <p><strong>Quick action</strong> ${item.action}</p>
        </article>
      `,
    )
    .join('')
  const aiRouterExamplePayloadHtml = `
    <article class="catalog-card">
      <h4>${aiRouterExample.payload.question}</h4>
      <p><strong>Scenario</strong> ${user.persona}</p>
      <p><strong>Student need</strong> ${getFriendlyContractLabel(aiRouterExample.payload.task)}</p>
      <p><strong>Student profile</strong> ${aiRouterExample.payload.clientProfile}</p>
      <p><strong>Response style</strong> ${getFriendlyContractLabel(aiRouterExample.payload.preferredModel)}</p>
      <p><strong>Current context</strong></p>
      ${renderPillRow(aiRouterExample.payload.context)}
    </article>
  `
  const aiRouterExampleResponseHtml = `
    <article class="catalog-card">
      <h4>Student assistant answer</h4>
      <p>${aiRouterExample.response.text}</p>
      <p><strong>AI provider</strong> ${aiRouterExample.response.provider}</p>
      <p><strong>Chosen assistant path</strong> ${aiRouterExample.response.selectedProvider}</p>
      <p><strong>Why this answer path</strong> ${aiRouterExample.response.route.reason || 'No reason supplied.'}</p>
      <p><strong>Intent</strong></p>
      ${renderPillRow([
        formatIntentLabel(aiRouterExample.response.intent.type),
        aiRouterExample.response.intent.action ? formatIntentLabel(aiRouterExample.response.intent.action) : 'No workflow action',
        aiRouterExample.response.intent.confidence ? `${formatIntentLabel(aiRouterExample.response.intent.confidence)} confidence` : 'Confidence not supplied',
        aiRouterExample.response.fallbackUsed ? 'Fallback used' : 'Preferred route used',
      ])}
    </article>
  `
  const schedulePreferenceEditorHtml = user.schedulePreferences
    ? `
      <div class="panel student-domain-panel-block">
        <h3>Try restriction edits</h3>
        <p>Change schedule boundaries and recalculate A, B, and C instantly.</p>
        ${renderSchedulePreferenceEditor(user)}
      </div>
    `
    : ''
  const scheduleEditEditorHtml = aiRouterExample.scheduleOptions.length
    ? `
      <div class="panel student-domain-panel-block">
        <h3>Edit Schedule B and re-check</h3>
        <p>Stage a student edit, run the rules again, and watch the fallback target change.</p>
        ${renderScheduleBEditEditor(user)}
      </div>
    `
    : ''
  const aiRouterScheduleOptionHtml = aiRouterExample.scheduleOptions
    .map(
      (schedule) => `
        <article class="schedule-card">
          <h4>${schedule.label}</h4>
          <p><strong>${schedule.fit}</strong> · ${schedule.risk}</p>
          <p><strong>Status</strong> ${schedule.status}</p>
          <p><strong>Fallback order</strong> ${schedule.fallbackOrder}</p>
          <p><strong>Restriction outcome</strong> ${schedule.restrictionOutcome}</p>
          ${schedule.editSummary?.length ? `<p><strong>Student edits</strong></p>${renderPillRow(schedule.editSummary)}` : ''}
          <p><strong>Classes</strong></p>
          ${renderPillRow(schedule.classes)}
          <p><strong>Notes</strong></p>
          <ul class="policy-list compact-policy-list">${renderListItems(schedule.notes)}</ul>
          <p><strong>Next step</strong> ${schedule.downstreamAction}</p>
        </article>
      `,
    )
    .join('')
  const aiRouterScheduleDecisionHtml = aiRouterExample.scheduleDecision
    ? `
      <div class="panel student-domain-panel-block">
        <h3>Governed fallback decision</h3>
        <p><strong>Preferred option</strong> ${aiRouterExample.scheduleDecision.preferredLabel}</p>
        <p><strong>Submission target</strong> ${aiRouterExample.scheduleDecision.submittedLabel}</p>
        <p><strong>Fallback state</strong> ${aiRouterExample.scheduleDecision.fallbackTriggered ? 'Triggered' : 'Not triggered'}</p>
        <ul class="policy-list compact-policy-list">${renderListItems(aiRouterExample.scheduleDecision.explanation)}</ul>
      </div>
    `
    : ''
  const aiRouterSubmissionTraceHtml = aiRouterExample.scheduleSubmissionTrace
    ? aiRouterExample.scheduleSubmissionTrace.timeline
      .map(
        (entry) => `
          <article class="catalog-card">
            <h4>${entry.step}</h4>
            <p><strong>Status</strong> ${entry.status}</p>
            <p><strong>Channel</strong> ${entry.channel}</p>
            <p>${entry.detail}</p>
          </article>
        `,
      )
      .join('')
    : ''
  const aiRouterSmsTraceHtml = aiRouterExample.scheduleSubmissionTrace
    ? aiRouterExample.scheduleSubmissionTrace.smsTimeline
      .map(
        (entry, index) => `
          <article class="catalog-card">
            <h4>SMS ${index + 1}</h4>
            <p><strong>Status</strong> ${entry.status}</p>
            <p><strong>Audience</strong> ${entry.audience}</p>
            <p>${entry.message}</p>
          </article>
        `,
      )
      .join('')
    : ''
  const aiRouterCalendarDestinationHtml = aiRouterExample.calendarSyncOutcome?.destinations
    ?.map(
      (destination) => `
        <article class="catalog-card">
          <h4>${destination.destination}</h4>
          <p><strong>Status</strong> ${destination.status}</p>
          <p>${destination.detail}</p>
        </article>
      `,
    )
    .join('') || ''
  const aiRouterCalendarPayloadHtml = aiRouterExample.calendarSyncOutcome?.eventPayload
    ?.map(
      (entry) => `
        <article class="catalog-card">
          <h4>${entry.label}</h4>
          <p><strong>${entry.eventType}</strong></p>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('') || ''
  const aiRouterCalendarSummaryHtml = aiRouterExample.calendarSyncOutcome
    ? `
      <div class="panel student-domain-panel-block">
        <h3>Calendar follow-through</h3>
        <p><strong>Overall status</strong> ${aiRouterExample.calendarSyncOutcome.overallStatus}</p>
        <p><strong>${aiRouterExample.calendarSyncOutcome.exportSummary.format}</strong> ${aiRouterExample.calendarSyncOutcome.exportSummary.status}</p>
        <p>${aiRouterExample.calendarSyncOutcome.exportSummary.note}</p>
        <div class="calendar-action-row">
          <button
            type="button"
            class="secondary-button"
            data-download-ics="${aiRouterExample.calendarIcsDownload ? 'ready' : 'blocked'}"
            ${aiRouterExample.calendarIcsDownload ? '' : 'disabled'}
          >
            Download ICS file
          </button>
          ${aiRouterExample.calendarIcsDownload ? `<span>${aiRouterExample.calendarIcsDownload.eventCount} recurring event${aiRouterExample.calendarIcsDownload.eventCount === 1 ? '' : 's'} from ${aiRouterExample.calendarIcsDownload.sourceSchedule}</span>` : '<span>Available after one schedule completes governed submission.</span>'}
        </div>
      </div>
    `
    : ''
  const aiRouterCalendarPreviewHtml = aiRouterExample.calendarIcsDownload
    ? `
      <div class="panel student-domain-panel-block">
        <h3>ICS preview</h3>
        <p>Preview the generated calendar file before downloading it.</p>
        <p><strong>File</strong> ${aiRouterExample.calendarIcsDownload.fileName}</p>
        <pre>${escapeHtml(aiRouterExample.calendarIcsDownload.preview)}</pre>
      </div>
    `
    : ''
  const aiRouterExampleRequestJson = JSON.stringify(aiRouterExample.requestBody, null, 2)
  const aiRouterExampleResponseJson = JSON.stringify(aiRouterExample.responseBody, null, 2)
  const statusQuickActionHtml = statusQuickActions
    .map(
      (item) => `
        <article class="catalog-card">
          <h4>${item.label}</h4>
          <p><strong>${item.route}</strong></p>
          <p><strong>Urgency</strong> ${item.urgencyLabel} · score ${item.dynamicPriority}</p>
          <p><strong>Priority action</strong> ${item.action}</p>
          <p><strong>Why now</strong> ${item.reason}</p>
          <p>${item.note}</p>
        </article>
      `,
    )
    .join('')

  return `
    <section class="domain-hero student-domain-hero">
      <p class="eyebrow accent">${section.label} portal</p>
      <h3>UI-forward student system</h3>
      <p>${section.summary}</p>
    </section>

    <section class="student-domain-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel student-domain-panel-block">
        <h3>Interaction modes</h3>
        <p>${aiInteractionModel.studentExperience.summary}</p>
        ${interactionModeHtml}
        ${dailySignalHtml}
      </div>
      <div class="panel student-domain-panel-block">
        <h3>Current student context</h3>
        <dl class="summary-list">
          <div>
            <dt>Active roles</dt>
            <dd>${activeRoles}</dd>
          </div>
          <div>
            <dt>Visible modules</dt>
            <dd>${visibleModules}</dd>
          </div>
          <div>
            <dt>Study load</dt>
            <dd>${user.status.studyLoad}</dd>
          </div>
          <div>
            <dt>Financial aid</dt>
            <dd>${user.status.financialAid}</dd>
          </div>
          <div>
            <dt>Active holds</dt>
            <dd>${user.status.activeHolds ?? 0}</dd>
          </div>
          <div>
            <dt>Waitlist offers</dt>
            <dd>${user.status.waitlistOffers ?? 0}</dd>
          </div>
          <div>
            <dt>Open tasks</dt>
            <dd>${user.status.openTasks ?? 0}</dd>
          </div>
          <div>
            <dt>Today context</dt>
            <dd>${user.status.todaySchedule || 'No immediate event'}</dd>
          </div>
          <div>
            <dt>Hold severity</dt>
            <dd>${user.status.holdSeverity || 'none'}</dd>
          </div>
          <div>
            <dt>Waitlist expiry</dt>
            <dd>${typeof user.status.waitlistExpiryHours === 'number' ? `${user.status.waitlistExpiryHours} hours` : 'None'}</dd>
          </div>
          <div>
            <dt>Next event</dt>
            <dd>${typeof user.status.nextEventMinutes === 'number' ? `${user.status.nextEventMinutes} minutes` : 'No timed event'}</dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Student home</p>
          <h3>Start from the questions students ask most</h3>
        </div>
      </div>
      <section class="student-domain-summary-grid">
        ${questionSummaryHtml}
      </section>
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Question categories</h3>
          ${questionCategoryHtml}
        </div>
        <div class="panel student-domain-panel-block">
          <h3>Routing behavior</h3>
          ${liveStatusSignalHtml}
          <ul class="policy-list compact-policy-list">${homeRoutingBehaviorHtml}</ul>
        </div>
      </div>
      <div class="panel student-domain-panel-block">
        <h3>Urgency ranking rules</h3>
        <ul class="policy-list compact-policy-list">${urgencyRankingRuleHtml}</ul>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${commonQuestionCardHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Student success copilot</p>
          <h3>AI-forward, conversational, and context-aware by default</h3>
        </div>
      </div>
      <div class="info-grid module-grid" dir="${copilotDirection}">
        <div class="panel student-domain-panel-block student-success-panel ${isRtlLanguage ? 'student-success-rtl' : ''}">
          <h3>Conversation setup</h3>
          <label class="scenario-switch">
            <span>Response language</span>
            <select data-student-portal-control="language">${languageOptionHtml}</select>
          </label>
          <label class="scenario-switch">
            <span>Primary channel</span>
            <select data-student-portal-control="channel">${channelOptionHtml}</select>
          </label>
          <label class="scenario-switch">
            <span>Time-of-day context</span>
            <select data-student-portal-control="timeContext">${timeContextOptionHtml}</select>
          </label>
          <label class="scenario-switch">
            <span>Academic calendar moment</span>
            <select data-student-portal-control="calendarPhase" ${studentPortalState.autoCalendarPhase ? 'disabled' : ''}>${calendarPhaseOptionHtml}</select>
          </label>
          <label class="student-success-check student-success-check-inline">
            <input type="checkbox" data-student-portal-control="autoCalendarPhase" ${studentPortalState.autoCalendarPhase ? 'checked' : ''} />
            <span>${studentCopilotModel.phaseDetectedLabel}: ${STUDENT_PORTAL_CALENDAR_PHASE_OPTIONS.find((option) => option.value === studentCopilotModel.effectiveCalendarPhase)?.label || 'Add/drop window'}</span>
          </label>
          <label class="scenario-switch">
            <span>Student question</span>
            <textarea rows="4" data-student-portal-control="activeQuestion" placeholder="What should I do next to stay on track this week?">${escapeHtml(studentPortalState.activeQuestion)}</textarea>
          </label>
          <div class="student-success-chip-row">
            ${studentDomainModel.commonQuestionCards
              .slice(0, 5)
              .map((question) => `<button type="button" class="secondary-button" data-student-portal-action="seed-question" data-seed-question="${question.label.replace(/"/g, '&quot;')}">${question.label}</button>`)
              .join('')}
          </div>
        </div>
        <div class="panel student-domain-panel-block student-success-panel ${isRtlLanguage ? 'student-success-rtl' : ''}">
          <h3>Memory and context foundation</h3>
          <p>Persist recurring constraints so answers stay useful across dayparts, channels, and academic phases.</p>
          <div class="student-success-check-grid">${supportContextOptionHtml}</div>
          <label class="scenario-switch">
            <span>Add memory note</span>
            <input type="text" data-student-portal-control="memoryDraft" value="${escapeHtml(studentPortalState.memoryDraft)}" placeholder="I work Monday-Thursday mornings and commute from off campus." />
          </label>
          <div class="workflow-template-row">
            <button type="button" class="secondary-button" data-student-portal-action="add-memory">Add memory</button>
            <button type="button" class="secondary-button" data-student-portal-action="clear-memory" ${studentPortalState.memories.length ? '' : 'disabled'}>Clear memory</button>
          </div>
          <div class="student-success-chip-row">${memoryChipHtml}</div>
        </div>
      </div>
      <div class="panel student-domain-panel-block student-success-response ${isRtlLanguage ? 'student-success-rtl' : ''}" dir="${copilotDirection}">
        <h3>Conversational guidance</h3>
        <p><strong>${studentCopilotModel.greeting}</strong></p>
        <p>${studentCopilotModel.summaryLead}</p>
        <ul class="policy-list compact-policy-list">${renderListItems(studentCopilotModel.planActions)}</ul>
        <p><strong>${studentCopilotModel.riskLabel}</strong> ${studentCopilotModel.riskModel.score}/100 · ${studentCopilotModel.localizedRiskLevel}</p>
        <ul class="policy-list compact-policy-list">${renderListItems(studentCopilotModel.riskModel.triggers)}</ul>
        <ul class="policy-list compact-policy-list">${renderListItems(studentCopilotModel.riskModel.escalationPlan)}</ul>
        <p><strong>${studentCopilotModel.escalationStatusLabel}</strong></p>
        <div class="workflow-template-row">
          <button type="button" class="secondary-button" data-student-portal-action="queue-escalation" ${studentPortalState.escalationStatus === 'queued' ? 'disabled' : ''}>${studentCopilotModel.queueEscalationLabel}</button>
          <button type="button" class="secondary-button" data-student-portal-action="clear-escalation" ${studentPortalState.escalationStatus === 'queued' ? '' : 'disabled'}>${studentCopilotModel.clearEscalationLabel}</button>
        </div>
        ${studentPortalState.escalationQueuedAt ? `<p><strong>${studentCopilotModel.escalatedLabel}</strong> ${new Date(studentPortalState.escalationQueuedAt).toLocaleString()} via ${escapeHtml(studentPortalState.escalationChannel || 'in_app')}.</p>` : ''}
        <p>${studentCopilotModel.memoryLine}</p>
        ${studentPortalState.lastUpdatedAt ? `<p><strong>Last updated</strong> ${new Date(studentPortalState.lastUpdatedAt).toLocaleString()}</p>` : ''}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Live priorities</p>
          <h3>Status-aware actions for ${user.persona}</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${statusQuickActionHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Quick actions</p>
          <h3>Prioritized for ${user.persona}</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${personaQuickActionHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Module widgets</p>
          <h3>Student widget for each module</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${studentModuleWidgetHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Journey map</p>
          <h3>Student modules grouped by need</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${groupedModuleHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Question alignment</p>
          <h3>Every student module should answer the same question catalog consistently</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${moduleQuestionAlignmentHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Student promise</p>
          <h3>Self-service first, guided when needed</h3>
        </div>
      </div>
      <div class="panel student-domain-panel-block">
        <ul class="policy-list compact-policy-list">${studentPromiseHtml}</ul>
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Support stack</p>
          <h3>Projects that can power the student system</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${studentProjectHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Conversational guidance</p>
          <h3>Route student questions through a governed assistant</h3>
        </div>
      </div>
      <section class="student-domain-summary-grid">
        ${aiRouterHandoffSummaryHtml}
      </section>
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Conversation setup</h3>
          ${aiRouterRequestFieldHtml}
        </div>
        <div class="panel student-domain-panel-block">
          <h3>HigherEd context payload</h3>
          <ul class="policy-list compact-policy-list">${aiRouterContextFieldHtml}</ul>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Expected AI outcomes</h3>
          <ul class="policy-list compact-policy-list">${aiRouterIntentOutcomeHtml}</ul>
        </div>
        <div class="panel student-domain-panel-block">
          <h3>Boundary rules</h3>
          <ul class="policy-list compact-policy-list">${aiRouterBoundaryRuleHtml}</ul>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${aiRouterRequestSchemaHtml}
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${aiRouterResponseSchemaHtml}
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${aiRouterExamplePayloadHtml}
        ${aiRouterExampleResponseHtml}
      </div>
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Assistant handoff design</h3>
          <p>The student UI now shows the guided answer design, connection mode, and a postable example for the active conversation flow.</p>
          ${renderServiceContractSummary(aiRouterExample.turnModel)}
        </div>
      </div>
      ${schedulePreferenceEditorHtml ? `<div class="info-grid module-grid">${schedulePreferenceEditorHtml}</div>` : ''}
      ${scheduleEditEditorHtml ? `<div class="info-grid module-grid">${scheduleEditEditorHtml}</div>` : ''}
      ${aiRouterScheduleDecisionHtml ? `<div class="info-grid module-grid">${aiRouterScheduleDecisionHtml}</div>` : ''}
      ${aiRouterScheduleOptionHtml ? `<div class="catalog-grid compact-catalog-grid">${aiRouterScheduleOptionHtml}</div>` : ''}
      ${aiRouterSubmissionTraceHtml ? `
        <div class="panel student-domain-panel-block">
          <h3>Submission trace</h3>
          <p>Simulate final rules checks, fallback movement, and governed handoff.</p>
          <div class="catalog-grid compact-catalog-grid">${aiRouterSubmissionTraceHtml}</div>
        </div>
      ` : ''}
      ${aiRouterSmsTraceHtml ? `
        <div class="panel student-domain-panel-block">
          <h3>SMS progress loop</h3>
          <p>Keep the student updated as validation, fallback, and submission states change.</p>
          <div class="catalog-grid compact-catalog-grid">${aiRouterSmsTraceHtml}</div>
        </div>
      ` : ''}
      ${aiRouterCalendarSummaryHtml ? `<div class="info-grid module-grid">${aiRouterCalendarSummaryHtml}</div>` : ''}
      ${aiRouterCalendarDestinationHtml ? `
        <div class="panel student-domain-panel-block">
          <h3>Calendar destinations</h3>
          <p>Offer school, Microsoft, Google, or one-time export paths without publishing draft schedules.</p>
          <div class="catalog-grid compact-catalog-grid">${aiRouterCalendarDestinationHtml}</div>
        </div>
      ` : ''}
      ${aiRouterCalendarPreviewHtml ? `<div class="info-grid module-grid">${aiRouterCalendarPreviewHtml}</div>` : ''}
      ${aiRouterCalendarPayloadHtml ? `
        <div class="panel student-domain-panel-block">
          <h3>Calendar payload</h3>
          <p>Build recurring class events only from the confirmed schedule and preserve sync traceability.</p>
          <div class="catalog-grid compact-catalog-grid">${aiRouterCalendarPayloadHtml}</div>
        </div>
      ` : ''}
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Example student question payload</h3>
          <pre class="json-preview">${aiRouterExampleRequestJson}</pre>
        </div>
        <div class="panel student-domain-panel-block">
          <h3>Example assistant reply payload</h3>
          <pre class="json-preview">${aiRouterExampleResponseJson}</pre>
        </div>
      </div>
    </section>

    ${renderPointOfViewSection({
      sectionClass: 'student-domain-panel',
      title: 'Student questions across the lifecycle',
      pointOfViews: ['applicant', 'new-student', 'returning-student'],
    })}

    <section class="domain-guards panel">
      <h3>Access guardrails</h3>
      <ul class="policy-list">
        <li>Role and status scoping automatically determine which student modules and actions are visible.</li>
        <li>Protected academic, health, and financial workflows preserve domain-specific privacy boundaries.</li>
        <li>Students can move between self-service, AI guidance, and staffed help without losing context.</li>
      </ul>
    </section>
  `
}
