import {
  buildMockCalendarIcsDownload,
  buildMockCalendarSyncOutcome,
  buildMockScheduleSubmissionTrace,
  buildMockScheduleDecision,
  buildMockStudentScheduleOptions,
  buildAIRouterTurnModel,
} from './integrations/ai-router-client.js'
import { aiInteractionModel, recruitingWorkspaceModel } from './portal-data.js'
import { NUMBER_FORMAT } from './campus-map-model.js'
import { getRecruitingWorkbenchState, buildRecruitingWorkflowExportModel } from './recruiting-workbench.js'
import { renderMetricCards, renderPillRow } from './render-helpers.js'

export const renderRecruitingControlSelect = (selectedValue, options) => {
  return options
    .map((option) => `<option value="${option.value}" ${selectedValue === option.value ? 'selected' : ''}>${option.label}</option>`)
    .join('')
}

export const renderRecruitingWorkbenchEditor = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)

  return `
    <div class="recruiting-workbench-controls">
      <div class="schedule-preference-editor">
        <label class="theme-switch">
          <span>Campaign period</span>
          <select data-recruiting-control="campaignPeriod">
            ${renderRecruitingControlSelect(workbenchState.campaignPeriod, [
              { value: 'current_class', label: 'Current class' },
              { value: 'next_semester', label: 'Next semester' },
              { value: 'next_year', label: 'Next academic year' },
              { value: 'custom_period', label: 'Academic-calendar custom period' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Population</span>
          <select data-recruiting-control="populationType">
            ${renderRecruitingControlSelect(workbenchState.populationType, [
              { value: 'suspects', label: 'Suspects' },
              { value: 'prospects', label: 'Prospects' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Cohort split</span>
          <select data-recruiting-control="subdivisionMode">
            ${renderRecruitingControlSelect(workbenchState.subdivisionMode, [
              { value: 'program', label: 'Campus or program interest' },
              { value: 'geography', label: 'Geography and travel radius' },
              { value: 'score_band', label: 'Prospect score band' },
              { value: 'affinity', label: 'Aid sensitivity or legacy signal' },
              { value: 'modality', label: 'Channel preference: virtual or in-person' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Meeting mode</span>
          <select data-recruiting-control="meetingMode">
            ${renderRecruitingControlSelect(workbenchState.meetingMode, [
              { value: 'virtual', label: 'Virtual-first' },
              { value: 'mixed', label: 'Mixed' },
              { value: 'in_person', label: 'In-person-first' },
            ])}
          </select>
        </label>
        <button type="button" class="secondary-button" data-reset-recruiting-workbench="${user.id}">Reset recruiting workbench</button>
      </div>
    </div>
  `
}

export const renderRecruitingCohortBuilderEditor = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)

  return `
    <div class="recruiting-workbench-controls">
      <div class="schedule-preference-editor">
        <label class="theme-switch">
          <span>Source mix</span>
          <select data-recruiting-control="sourceMix">
            ${renderRecruitingControlSelect(workbenchState.sourceMix, [
              { value: 'blended', label: 'Blended sources' },
              { value: 'paid', label: 'Paid source data' },
              { value: 'inbound', label: 'Inbound interest' },
              { value: 'interaction', label: 'Past interactions' },
              { value: 'relationship', label: 'Relationship intelligence' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Gender</span>
          <select data-recruiting-control="genderFilter">
            ${renderRecruitingControlSelect(workbenchState.genderFilter, [
              { value: 'all', label: 'All students' },
              { value: 'male', label: 'Male students' },
              { value: 'female', label: 'Female students' },
              { value: 'nonbinary', label: 'Nonbinary students' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Minimum GPA</span>
          <select data-recruiting-control="minGpa">
            ${renderRecruitingControlSelect(String(workbenchState.minGpa), [
              { value: '2.5', label: '2.5 and above' },
              { value: '3', label: '3.0 and above' },
              { value: '3.25', label: '3.25 and above' },
              { value: '3.5', label: '3.5 and above' },
              { value: '3.75', label: '3.75 and above' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Residency</span>
          <select data-recruiting-control="residencyFilter">
            ${renderRecruitingControlSelect(workbenchState.residencyFilter, [
              { value: 'all', label: 'All residency groups' },
              { value: 'local', label: 'Local' },
              { value: 'in_state', label: 'In-state' },
              { value: 'out_of_state', label: 'Out-of-state' },
              { value: 'international', label: 'International' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Legacy signal</span>
          <select data-recruiting-control="legacyFilter">
            ${renderRecruitingControlSelect(workbenchState.legacyFilter, [
              { value: 'include', label: 'Include legacy' },
              { value: 'only', label: 'Legacy only' },
              { value: 'exclude', label: 'Exclude legacy' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Sibling signal</span>
          <select data-recruiting-control="siblingFilter">
            ${renderRecruitingControlSelect(workbenchState.siblingFilter, [
              { value: 'include', label: 'Include sibling signal' },
              { value: 'only', label: 'Sibling only' },
              { value: 'exclude', label: 'Exclude sibling signal' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Map grouping</span>
          <select data-recruiting-control="mapAggregation">
            ${renderRecruitingControlSelect(workbenchState.mapAggregation, [
              { value: 'metro_area', label: 'Metro area' },
              { value: 'state', label: 'State' },
              { value: 'travel_cluster', label: 'Travel cluster' },
            ])}
          </select>
        </label>
      </div>
    </div>
  `
}

export const renderRecruitingFactorSliders = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)

  return `
    <div class="recruiting-slider-grid">
      ${[
        ['academicFit', 'Academic fit'],
        ['yieldLikelihood', 'Yield likelihood'],
        ['needAidFit', 'Need + aid fit'],
        ['geography', 'Geography'],
        ['legacyAffinity', 'Legacy / affinity'],
        ['channelReadiness', 'Channel readiness'],
      ]
        .map(
          ([key, label]) => `
            <label class="range-row">
              <span>${label}</span>
              <strong>${workbenchState[key]}</strong>
              <input type="range" min="0" max="100" step="1" value="${workbenchState[key]}" data-recruiting-control="${key}" />
            </label>
          `,
        )
        .join('')}
    </div>
  `
}

export const renderRecruitingTrendCloud = (factorEntries) => {
  return `
    <div class="trend-cloud">
      ${factorEntries
        .map(
          (factor, index) => `
            <span class="trend-chip" style="font-size: ${0.94 + ((factorEntries.length - index) * 0.07)}rem">
              ${factor.label} · ${factor.share}%
            </span>
          `,
        )
        .join('')}
    </div>
  `
}

export const renderRecruitingRouteCards = (routeCards) => {
  return routeCards
    .map(
      (card) => `
        <article class="catalog-card route-card">
          <div class="object-card-top">
            <h4>${card.title}</h4>
            <span>${card.count}</span>
          </div>
          <p>${card.detail}</p>
        </article>
      `,
    )
    .join('')
}

export const renderRecruitingCohortSourceCards = (cards) => {
  return cards
    .map(
      (card) => `
        <article class="catalog-card route-card">
          <div class="object-card-top">
            <h4>${card.label}</h4>
            <span>${card.examples.length} examples</span>
          </div>
          <p>${card.summary}</p>
          ${renderPillRow(card.examples)}
        </article>
      `,
    )
    .join('')
}

export const renderRecruitingMapTiles = (tiles = [], selectedRegionId = '') => {
  return `
    <div class="recruiting-map-grid">
      ${tiles
        .map(
          (tile) => `
            <button type="button" class="recruiting-map-tile recruiting-map-tile-${tile.intensity} ${selectedRegionId === tile.id ? 'active' : ''}" data-recruiting-map-tile="${tile.id}">
              <span>${tile.label}</span>
              <strong>${NUMBER_FORMAT.format(tile.count)}</strong>
              <p>${tile.note}</p>
            </button>
          `,
        )
        .join('')}
    </div>
  `
}

export const renderRecruitingRegionDetail = (detail) => {
  if (!detail) {
    return ''
  }

  return `
    <div class="workflow-export-panel">
      <div class="object-card-top">
        <h3>${detail.label}</h3>
        <span>${detail.recruiterOwner}</span>
      </div>
      <p>${detail.territorySummary}</p>
      <div class="enrollment-summary-grid">${renderMetricCards(detail.metrics, 'enrollment-summary-card', 'enrollment-summary-label')}</div>
      <div class="info-grid module-grid">
        <div class="panel admissions-panel-block">
          <h3>Recruiter and alumni routing</h3>
          <p><strong>Recruiter owner</strong> ${detail.recruiterOwner}</p>
          <p><strong>Alumni owner</strong> ${detail.alumniOwner}</p>
          <ul class="policy-list compact-policy-list">${renderListItems(detail.routingSuggestions)}</ul>
        </div>
        <div class="panel admissions-panel-block">
          <h3>Suggested next actions</h3>
          <ul class="policy-list compact-policy-list">${renderListItems(detail.nextActions)}</ul>
        </div>
      </div>
    </div>
  `
}

export const renderRecruitingMapQueryEditor = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)

  return `
    <div class="workflow-prompt-editor">
      <label class="workflow-prompt-label" for="recruiting-map-query">Ask for a map slice in plain English</label>
      <textarea id="recruiting-map-query" data-recruiting-control="mapQuery" rows="4">${workbenchState.mapQuery}</textarea>
      <div class="workflow-template-row">
        ${recruitingWorkspaceModel.cohortMapPrompts
          .map(
            (prompt, index) => `
              <button type="button" class="secondary-button" data-recruiting-map-prompt="${index}">Load map example ${index + 1}</button>
            `,
          )
          .join('')}
      </div>
    </div>
  `
}

export const renderRecruitingWorkflowPromptEditor = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)

  return `
    <div class="workflow-prompt-editor">
      <label class="workflow-prompt-label" for="recruiting-workflow-prompt">Describe the recruiting workflow in plain English</label>
      <textarea id="recruiting-workflow-prompt" data-recruiting-control="workflowPrompt" rows="6">${workbenchState.workflowPrompt}</textarea>
      <div class="workflow-template-row">
        <button type="button" class="secondary-button" data-recruiting-template="suspect_nurture">Load suspect nurture example</button>
        <button type="button" class="secondary-button" data-recruiting-template="prospect_yield">Load prospect yield example</button>
        <button type="button" class="secondary-button" data-recruiting-template="regional_travel">Load travel example</button>
      </div>
    </div>
  `
}

export const renderRecruitingCampaignCommandEditor = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)

  return `
    <div class="workflow-prompt-editor">
      <label class="workflow-prompt-label" for="recruiting-campaign-command">Describe the campaign or plan command</label>
      <textarea id="recruiting-campaign-command" data-recruiting-control="campaignCommand" rows="6">${workbenchState.campaignCommand}</textarea>
      <div class="workflow-template-row">
        <button type="button" class="secondary-button" data-recruiting-command-template="statewide_yield">Load statewide example</button>
        <button type="button" class="secondary-button" data-recruiting-command-template="inquiry_nurture">Load inquiry example</button>
        <button type="button" class="secondary-button" data-recruiting-command-template="legacy_push">Load legacy example</button>
      </div>
    </div>
  `
}

export const renderRecruitingChannelBindings = (channelBindings) => {
  return channelBindings
    .map(
      (binding) => `
        <article class="catalog-card workflow-step-card">
          <div class="object-card-top">
            <h4>${binding.channel}</h4>
            <span>${binding.asset}</span>
          </div>
          <p>Channel asset binding inferred from the natural-language campaign command.</p>
        </article>
      `,
    )
    .join('')
}

export const renderRecruitingWorkflowSteps = (steps) => {
  return steps
    .map(
      (step, index) => `
        <article class="catalog-card workflow-step-card">
          <div class="object-card-top">
            <h4>${index + 1}. ${step.label}</h4>
            <span>${step.owner}</span>
          </div>
          <p>${step.detail}</p>
          <p><strong>Output</strong> ${step.output}</p>
        </article>
      `,
    )
    .join('')
}

export const renderRecruitingWorkflowExportPanel = (user) => {
  const exportModel = buildRecruitingWorkflowExportModel(user)

  return `
    <div class="workflow-export-panel">
      <div class="calendar-action-row">
        <button type="button" class="secondary-button" data-download-recruiting-workflow="ready">Download scheduler JSON</button>
        <span>${exportModel.fileName}</span>
      </div>
      <pre class="json-preview">${escapeHtml(exportModel.preview)}</pre>
    </div>
  `
}

export const buildAIRouterExampleViewModel = (user) => {
  const turnModel = buildAIRouterTurnModel(user)
  const { requestBody, responseBody, response } = turnModel
  const scheduleOptions = buildMockStudentScheduleOptions(user, requestBody)
  const scheduleDecision = buildMockScheduleDecision(scheduleOptions)
  const scheduleSubmissionTrace = buildMockScheduleSubmissionTrace(user, requestBody, scheduleOptions)
  const calendarSyncOutcome = buildMockCalendarSyncOutcome(user, requestBody, scheduleOptions, scheduleSubmissionTrace)
  const calendarIcsDownload = buildMockCalendarIcsDownload(user, scheduleOptions, scheduleSubmissionTrace)
  const { context = {} } = requestBody
  const liveStatus = context.liveStatus || {}
  const schedulePreferences = context.schedulePreferences || {}
  const draftScheduleEdits = context.draftScheduleEdits || {}
  const summaryContext = [
    `${context.persona} persona`,
    `${context.visibleModules?.length || 0} visible student modules`,
    `${liveStatus.activeHolds || 0} active hold${liveStatus.activeHolds === 1 ? '' : 's'}`,
    `${liveStatus.waitlistOffers || 0} waitlist offer${liveStatus.waitlistOffers === 1 ? '' : 's'}`,
    schedulePreferences.earliestClassTime ? `No class before ${schedulePreferences.earliestClassTime}` : null,
    schedulePreferences.latestClassTime ? `No class after ${schedulePreferences.latestClassTime}` : null,
    schedulePreferences.excludedDays?.length ? `No classes on ${schedulePreferences.excludedDays.join(', ')}` : null,
    schedulePreferences.workBlocks?.length ? `Work blocks: ${schedulePreferences.workBlocks.join(', ')}` : null,
    draftScheduleEdits.scheduleB?.bioTime ? `Draft Schedule B BIO-220: ${draftScheduleEdits.scheduleB.bioTime}` : null,
    draftScheduleEdits.scheduleB?.statsMode === 'friday_live' ? 'Draft Schedule B STAT-210: Friday live' : null,
    draftScheduleEdits.scheduleB?.addEveningLab ? 'Draft Schedule B includes evening lab' : null,
    `Allowed next actions: ${(context.allowedActions || []).join(', ')}`,
  ]
    .filter(Boolean)

  if (liveStatus.todaySchedule) {
    summaryContext.splice(4, 0, `Today: ${liveStatus.todaySchedule}`)
  }

  return {
    turnModel,
    requestBody,
    responseBody,
    response,
    scheduleOptions,
    scheduleDecision,
    scheduleSubmissionTrace,
    calendarSyncOutcome,
    calendarIcsDownload,
    payload: {
      question: requestBody.history[0]?.content || aiInteractionModel.aiRouterExamplePayload.question,
      task: requestBody.task,
      clientProfile: requestBody.clientProfile,
      preferredModel: requestBody.preferredModel,
      context: summaryContext,
    },
  }
}

export const formatIntentLabel = (value = '') => {
  return value
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export const escapeHtml = (value = '') => {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export const renderListItems = (items = []) => {
  return items.map((item) => `<li>${item}</li>`).join('')
}
