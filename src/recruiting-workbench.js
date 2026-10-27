import {
  buildMarketCircleCampaignDraftModel,
  MARKETCIRCLE_CAMPAIGN_WIZARD_STEPS,
  MARKETCIRCLE_COMMAND_TEMPLATES,
  MARKETCIRCLE_WORKFLOW_TEMPLATES,
  buildMarketCircleCampaignDashboardModel,
  buildMarketCircleCampaignPlanModel,
  buildMarketCircleCampaignWizardDefaults,
} from './integrations/marketcircle-client.js'
import {
  NUMBER_FORMAT,
  RECRUITING_DEFAULT_WORKBENCH,
  RECRUITING_PERIOD_CONFIG,
  RECRUITING_SUBDIVISION_CONFIG,
  RECRUITING_MEETING_MODE_CONFIG,
  RECRUITING_SOURCE_CONFIG,
  RECRUITING_RESIDENCY_CONFIG,
} from './campus-map-model.js'
import {
  recruitingWorkbenchOverrides,
  lifecycleSimulationOverrides,
  setRecruitingWorkbenchOverrides,
  setLifecycleSimulationOverrides,
  writeRecruitingWorkbenchOverrides,
  writeLifecycleSimulationOverrides,
} from './app-state.js'
import { clampNumber } from './root-gradebook.js'
import { renderRecruitingControlSelect, escapeHtml } from './recruiting-editors.js'

export const normalizeRecruitingWorkbenchState = (state = {}) => {
  const normalizedState = {
    ...RECRUITING_DEFAULT_WORKBENCH,
    ...state,
  }

  if (!RECRUITING_PERIOD_CONFIG[normalizedState.campaignPeriod]) {
    normalizedState.campaignPeriod = RECRUITING_DEFAULT_WORKBENCH.campaignPeriod
  }

  if (!['suspects', 'prospects'].includes(normalizedState.populationType)) {
    normalizedState.populationType = RECRUITING_DEFAULT_WORKBENCH.populationType
  }

  if (!RECRUITING_SUBDIVISION_CONFIG[normalizedState.subdivisionMode]) {
    normalizedState.subdivisionMode = RECRUITING_DEFAULT_WORKBENCH.subdivisionMode
  }

  if (!RECRUITING_MEETING_MODE_CONFIG[normalizedState.meetingMode]) {
    normalizedState.meetingMode = RECRUITING_DEFAULT_WORKBENCH.meetingMode
  }

  if (!RECRUITING_SOURCE_CONFIG[normalizedState.sourceMix]) {
    normalizedState.sourceMix = RECRUITING_DEFAULT_WORKBENCH.sourceMix
  }

  if (!['all', 'male', 'female', 'nonbinary'].includes(normalizedState.genderFilter)) {
    normalizedState.genderFilter = RECRUITING_DEFAULT_WORKBENCH.genderFilter
  }

  if (!RECRUITING_RESIDENCY_CONFIG[normalizedState.residencyFilter]) {
    normalizedState.residencyFilter = RECRUITING_DEFAULT_WORKBENCH.residencyFilter
  }

  if (!['include', 'only', 'exclude'].includes(normalizedState.legacyFilter)) {
    normalizedState.legacyFilter = RECRUITING_DEFAULT_WORKBENCH.legacyFilter
  }

  if (!['include', 'only', 'exclude'].includes(normalizedState.siblingFilter)) {
    normalizedState.siblingFilter = RECRUITING_DEFAULT_WORKBENCH.siblingFilter
  }

  if (!['metro_area', 'state', 'travel_cluster'].includes(normalizedState.mapAggregation)) {
    normalizedState.mapAggregation = RECRUITING_DEFAULT_WORKBENCH.mapAggregation
  }

  normalizedState.selectedMapRegion = typeof normalizedState.selectedMapRegion === 'string' && normalizedState.selectedMapRegion.trim()
    ? normalizedState.selectedMapRegion
    : RECRUITING_DEFAULT_WORKBENCH.selectedMapRegion

  normalizedState.workflowPrompt = typeof normalizedState.workflowPrompt === 'string' && normalizedState.workflowPrompt.trim()
    ? normalizedState.workflowPrompt
    : RECRUITING_DEFAULT_WORKBENCH.workflowPrompt

  normalizedState.mapQuery = typeof normalizedState.mapQuery === 'string' && normalizedState.mapQuery.trim()
    ? normalizedState.mapQuery
    : RECRUITING_DEFAULT_WORKBENCH.mapQuery

  normalizedState.campaignCommand = typeof normalizedState.campaignCommand === 'string' && normalizedState.campaignCommand.trim()
    ? normalizedState.campaignCommand
    : RECRUITING_DEFAULT_WORKBENCH.campaignCommand
  normalizedState.campaignWizardActive = Boolean(normalizedState.campaignWizardActive)
  normalizedState.campaignWizardStep = clampNumber(
    normalizedState.campaignWizardStep,
    0,
    RECRUITING_CAMPAIGN_WIZARD_STEPS.length - 1,
    RECRUITING_DEFAULT_WORKBENCH.campaignWizardStep,
  )
  normalizedState.campaignName = String(normalizedState.campaignName || RECRUITING_DEFAULT_WORKBENCH.campaignName)
  normalizedState.campaignAudience = String(normalizedState.campaignAudience || RECRUITING_DEFAULT_WORKBENCH.campaignAudience)
  normalizedState.campaignGeography = String(normalizedState.campaignGeography || RECRUITING_DEFAULT_WORKBENCH.campaignGeography)
  normalizedState.campaignChannels = String(normalizedState.campaignChannels || RECRUITING_DEFAULT_WORKBENCH.campaignChannels)
  normalizedState.campaignMaleMessage = String(normalizedState.campaignMaleMessage || RECRUITING_DEFAULT_WORKBENCH.campaignMaleMessage)
  normalizedState.campaignFemaleMessage = String(normalizedState.campaignFemaleMessage || RECRUITING_DEFAULT_WORKBENCH.campaignFemaleMessage)
  normalizedState.campaignMediaSource = String(normalizedState.campaignMediaSource || RECRUITING_DEFAULT_WORKBENCH.campaignMediaSource)
  normalizedState.campaignMediaReels = String(normalizedState.campaignMediaReels || RECRUITING_DEFAULT_WORKBENCH.campaignMediaReels)
  normalizedState.campaignStartDate = String(normalizedState.campaignStartDate || RECRUITING_DEFAULT_WORKBENCH.campaignStartDate)
  normalizedState.campaignEndDate = String(normalizedState.campaignEndDate || RECRUITING_DEFAULT_WORKBENCH.campaignEndDate)
  normalizedState.campaignNotificationMode = ['summary', 'milestones', 'exceptions', 'all'].includes(normalizedState.campaignNotificationMode)
    ? normalizedState.campaignNotificationMode
    : RECRUITING_DEFAULT_WORKBENCH.campaignNotificationMode
  normalizedState.campaignNotificationChannel = ['SMS', 'Email', 'Slack'].includes(normalizedState.campaignNotificationChannel)
    ? normalizedState.campaignNotificationChannel
    : RECRUITING_DEFAULT_WORKBENCH.campaignNotificationChannel
  normalizedState.campaignDashboardRequested = Boolean(normalizedState.campaignDashboardRequested)

  normalizedState.academicFit = clampNumber(normalizedState.academicFit, 0, 100, RECRUITING_DEFAULT_WORKBENCH.academicFit)
  normalizedState.yieldLikelihood = clampNumber(normalizedState.yieldLikelihood, 0, 100, RECRUITING_DEFAULT_WORKBENCH.yieldLikelihood)
  normalizedState.needAidFit = clampNumber(normalizedState.needAidFit, 0, 100, RECRUITING_DEFAULT_WORKBENCH.needAidFit)
  normalizedState.geography = clampNumber(normalizedState.geography, 0, 100, RECRUITING_DEFAULT_WORKBENCH.geography)
  normalizedState.legacyAffinity = clampNumber(normalizedState.legacyAffinity, 0, 100, RECRUITING_DEFAULT_WORKBENCH.legacyAffinity)
  normalizedState.channelReadiness = clampNumber(normalizedState.channelReadiness, 0, 100, RECRUITING_DEFAULT_WORKBENCH.channelReadiness)
  normalizedState.minGpa = Math.min(4, Math.max(0, Number.parseFloat(normalizedState.minGpa) || RECRUITING_DEFAULT_WORKBENCH.minGpa))

  return normalizedState
}

export const getRecruitingWorkbenchState = (userId) => {
  return normalizeRecruitingWorkbenchState(recruitingWorkbenchOverrides[userId])
}

export const saveRecruitingWorkbenchOverride = (userId, nextState) => {
  setRecruitingWorkbenchOverrides({
    ...recruitingWorkbenchOverrides,
    [userId]: normalizeRecruitingWorkbenchState(nextState),
  })
  writeRecruitingWorkbenchOverrides()
}

export const resetRecruitingWorkbenchOverride = (userId) => {
  setRecruitingWorkbenchOverrides(Object.fromEntries(
    Object.entries(recruitingWorkbenchOverrides).filter(([key]) => key !== userId),
  ))
  writeRecruitingWorkbenchOverrides()
}

export const getLifecycleSimulationState = (userId, journeyKey) => {
  const userOverrides = lifecycleSimulationOverrides[userId] || {}
  const journeyOverrides = userOverrides[journeyKey] || {}

  return {
    filterMode: journeyOverrides.filterMode === 'unresolved' ? 'unresolved' : 'all',
    hasSimulated: Boolean(journeyOverrides.hasSimulated),
    promoted: Boolean(journeyOverrides.promoted),
    runCount: clampNumber(journeyOverrides.runCount, 0, 999, 0),
    lastRunLabel: typeof journeyOverrides.lastRunLabel === 'string' && journeyOverrides.lastRunLabel.trim()
      ? journeyOverrides.lastRunLabel
      : 'Not run yet',
  }
}

export const saveLifecycleSimulationState = (userId, journeyKey, nextState) => {
  setLifecycleSimulationOverrides({
    ...lifecycleSimulationOverrides,
    [userId]: {
      ...(lifecycleSimulationOverrides[userId] || {}),
      [journeyKey]: {
        ...getLifecycleSimulationState(userId, journeyKey),
        ...nextState,
      },
    },
  })
  writeLifecycleSimulationOverrides()
}

export const resetLifecycleSimulationState = (userId, journeyKey) => {
  const userOverrides = lifecycleSimulationOverrides[userId] || {}
  const nextUserOverrides = Object.fromEntries(
    Object.entries(userOverrides).filter(([key]) => key !== journeyKey),
  )

  setLifecycleSimulationOverrides({
    ...lifecycleSimulationOverrides,
    [userId]: nextUserOverrides,
  })

  if (!Object.keys(nextUserOverrides).length) {
    setLifecycleSimulationOverrides(Object.fromEntries(
      Object.entries(lifecycleSimulationOverrides).filter(([key]) => key !== userId),
    ))
  }

  writeLifecycleSimulationOverrides()
}

export const getRecruitingFactorEntries = (workbenchState) => {
  const rawFactors = [
    { key: 'academicFit', label: 'Academic fit', value: workbenchState.academicFit },
    { key: 'yieldLikelihood', label: 'Yield likelihood', value: workbenchState.yieldLikelihood },
    { key: 'needAidFit', label: 'Need + aid fit', value: workbenchState.needAidFit },
    { key: 'geography', label: 'Geography', value: workbenchState.geography },
    { key: 'legacyAffinity', label: 'Legacy / affinity', value: workbenchState.legacyAffinity },
    { key: 'channelReadiness', label: 'Channel readiness', value: workbenchState.channelReadiness },
  ]
  const total = rawFactors.reduce((sum, factor) => sum + factor.value, 0) || 1

  return rawFactors
    .map((factor) => ({
      ...factor,
      share: Math.round((factor.value / total) * 1000) / 10,
    }))
    .sort((left, right) => right.share - left.share)
}

export const buildRecruitingWorkbenchViewModel = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)
  const period = RECRUITING_PERIOD_CONFIG[workbenchState.campaignPeriod]
  const subdivision = RECRUITING_SUBDIVISION_CONFIG[workbenchState.subdivisionMode]
  const meetingMode = RECRUITING_MEETING_MODE_CONFIG[workbenchState.meetingMode]
  const sourceMix = RECRUITING_SOURCE_CONFIG[workbenchState.sourceMix]
  const residency = RECRUITING_RESIDENCY_CONFIG[workbenchState.residencyFilter]
  const factorEntries = getRecruitingFactorEntries(workbenchState)
  const topFactors = factorEntries.slice(0, 3)
  const basePopulation = workbenchState.populationType === 'suspects' ? period.suspectBase : period.prospectBase
  const academicMultiplier = 1 + (workbenchState.academicFit - RECRUITING_DEFAULT_WORKBENCH.academicFit) / 180
  const yieldMultiplier = 1 + (workbenchState.yieldLikelihood - RECRUITING_DEFAULT_WORKBENCH.yieldLikelihood) / 220
  const gpaMultiplier = Math.max(0.28, 1 - ((workbenchState.minGpa - 2) * 0.22))
  const genderShare = workbenchState.genderFilter === 'all' ? 1 : workbenchState.genderFilter === 'nonbinary' ? 0.06 : 0.48
  const legacyShare = workbenchState.legacyFilter === 'only' ? 0.16 : workbenchState.legacyFilter === 'exclude' ? 0.84 : 1
  const siblingShare = workbenchState.siblingFilter === 'only' ? 0.08 : workbenchState.siblingFilter === 'exclude' ? 0.92 : 1
  const filterMultiplier = sourceMix.volumeBias * residency.share * gpaMultiplier * genderShare * legacyShare * siblingShare
  const sourceComplexity = sourceMix.complexityBias + (workbenchState.legacyFilter === 'only' ? 0.18 : 0) + (workbenchState.siblingFilter === 'only' ? 0.12 : 0)
  const populationTotal = Math.max(24, Math.round(basePopulation * academicMultiplier * yieldMultiplier * sourceMix.qualityBias * filterMultiplier))
  const promotedProspects = workbenchState.populationType === 'suspects'
    ? Math.round(populationTotal * (0.14 + factorEntries[0].share / 150 + factorEntries[1].share / 300))
    : populationTotal
  const cohortSlices = subdivision.slices + (workbenchState.populationType === 'prospects' ? 1 : 0)
  const recruiterAssignments = Math.max(1, Math.round(promotedProspects * subdivision.recruiterBias * 0.12))
  const alumniHandoffs = Math.max(0, Math.round(promotedProspects * (subdivision.alumniBias + workbenchState.legacyAffinity / 500) * 0.18))
  const travelPlans = Math.max(
    1,
    Math.round(
      cohortSlices
      * meetingMode.travelShare
      * residency.travelBias
      * (1 + workbenchState.geography / 160)
      * (1 + period.travelBias / 3),
    ),
  )
  const virtualAppointments = Math.max(
    6,
    Math.round(promotedProspects * meetingMode.virtualShare * (0.16 + workbenchState.channelReadiness / 220)),
  )
  const localInterviewCandidates = Math.max(0, Math.round(alumniHandoffs * (1 + workbenchState.geography / 200)))
  const inPersonAppointments = Math.max(4, Math.round(promotedProspects * meetingMode.travelShare * 0.22))
  const automationLane = workbenchState.populationType === 'suspects' ? 'Suspect nurture + pre-screen' : 'Prospect scoring + recruiter follow-up'
  const ownershipLane = subdivision.label
  const genderLabel = workbenchState.genderFilter === 'all'
    ? 'all students'
    : workbenchState.genderFilter === 'nonbinary'
    ? 'nonbinary students'
    : `${workbenchState.genderFilter} students`
  const gpaLabel = `${workbenchState.minGpa.toFixed(1)} GPA and above`
  const residencyLabel = residency.label.toLowerCase()
  const mapQuery = workbenchState.mapQuery.trim() || RECRUITING_DEFAULT_WORKBENCH.mapQuery
  const mappedPopulation = Math.max(12, Math.round(promotedProspects * (0.74 + workbenchState.geography / 500)))
  const nycCount = Math.max(4, Math.round(mappedPopulation * 0.34))
  const longIslandCount = Math.max(3, Math.round(mappedPopulation * 0.2))
  const hudsonValleyCount = Math.max(2, Math.round(mappedPopulation * 0.15))
  const northJerseyCount = Math.max(2, Math.round(mappedPopulation * 0.13))
  const connecticutCount = Math.max(1, Math.round(mappedPopulation * 0.1))
  const internationalCount = Math.max(1, mappedPopulation - (nycCount + longIslandCount + hudsonValleyCount + northJerseyCount + connecticutCount))
  const mapTiles = [
    {
      label: 'New York City',
      count: nycCount,
      intensity: 'high',
      note: 'Dense inquiry and event-attendance overlap with strong alumni coverage.',
    },
    {
      label: 'Long Island',
      count: longIslandCount,
      intensity: 'medium',
      note: 'Strong commuter and campus-visit population for local yield plays.',
    },
    {
      label: 'Hudson Valley',
      count: hudsonValleyCount,
      intensity: 'medium',
      note: 'Travel-efficient school visits and recruiter field meetings.',
    },
    {
      label: 'Northern New Jersey',
      count: northJerseyCount,
      intensity: 'medium',
      note: 'Cross-state slice with strong virtual-to-visit conversion patterns.',
    },
    {
      label: 'Connecticut',
      count: connecticutCount,
      intensity: 'low',
      note: 'Smaller cluster with good counselor and family-affinity signals.',
    },
    {
      label: 'International',
      count: internationalCount,
      intensity: 'low',
      note: 'Remote-first follow-up and visa-aware planning rather than field travel.',
    },
  ].map((tile) => ({
    ...tile,
    id: slugifyLabel(tile.label),
  }))
  const selectedMapRegion = mapTiles.find((tile) => tile.id === workbenchState.selectedMapRegion) || mapTiles[0]
  // Hoisted because routingSuggestions below needs it, and it cannot reference
  // selectedRegionDetail from inside the object literal that defines it. It
  // previously read selectedMapRegion.recruiterOwner, which never existed —
  // the resulting TypeError left the whole recruiting workspace blank.
  const selectedRecruiterOwner = selectedMapRegion.intensity === 'high'
    ? 'Metro recruiting pod'
    : selectedMapRegion.intensity === 'medium'
      ? 'Regional recruiter'
      : 'Specialty follow-up pod'
  const selectedRegionDetail = {
    label: selectedMapRegion.label,
    recruiterOwner: selectedRecruiterOwner,
    alumniOwner: selectedMapRegion.label === 'International' ? 'Virtual alumni ambassador team' : 'Nearby alumni interview team',
    territorySummary: selectedMapRegion.note,
    metrics: [
      {
        label: 'Visible prospects',
        value: NUMBER_FORMAT.format(selectedMapRegion.count),
        note: 'Current slice members matching the active map filters.',
      },
      {
        label: 'Recruiter assignments',
        value: NUMBER_FORMAT.format(Math.max(1, Math.round(selectedMapRegion.count * 0.12))),
        note: 'Recommended active recruiter-owned caseload for this region.',
      },
      {
        label: 'Alumni interviews',
        value: NUMBER_FORMAT.format(Math.max(0, Math.round(selectedMapRegion.count * (selectedMapRegion.label === 'International' ? 0.06 : 0.1)))),
        note: 'Nearby or virtual alumni capacity suggested by the region slice.',
      },
      {
        label: 'Meeting plan',
        value: selectedMapRegion.label === 'International'
          ? `${NUMBER_FORMAT.format(Math.max(2, Math.round(selectedMapRegion.count * 0.22)))} virtual holds`
          : `${NUMBER_FORMAT.format(Math.max(1, Math.round(selectedMapRegion.count * 0.04)))} travel clusters`,
        note: selectedMapRegion.label === 'International'
          ? 'Remote-first advising and yield follow-up.'
          : 'Field travel and appointment clustering for this territory.',
      },
    ],
    routingSuggestions: [
      `Assign ${selectedMapRegion.label} to ${selectedRecruiterOwner.toLowerCase()} with ${meetingMode.label.toLowerCase()} outreach.`,
      selectedMapRegion.label === 'International'
        ? 'Keep travel disabled and route meetings into visa-aware virtual follow-up.'
        : 'Offer in-person meetings first where alumni coverage and visit density are strong.',
      workbenchState.legacyFilter === 'only'
        ? 'Preserve family-affinity context on every recruiter and alumni handoff.'
        : 'Use legacy and sibling signals as tiebreakers for higher-touch follow-up.',
      `Carry the ${subdivision.label.toLowerCase()} cohort definition forward so assignments, travel, and reporting stay aligned.`,
    ],
    nextActions: [
      `Open ${selectedMapRegion.label} recruiter assignments.`,
      selectedMapRegion.label === 'International'
        ? 'Queue virtual information sessions and counselor-led follow-up.'
        : 'Generate travel stops and meeting windows from the active map slice.',
      'Send nearby alumni interview candidates into the local outreach queue.',
    ],
  }
  const routeCards = [
    {
      title: 'Recruiter-owned slice',
      count: `${NUMBER_FORMAT.format(recruiterAssignments)} active assignments`,
      detail: `${ownershipLane} drives the primary split for ${Math.round(promotedProspects * subdivision.recruiterBias)} people in ${period.label.toLowerCase()}.`,
    },
    {
      title: 'Alumni interview handoff',
      count: `${NUMBER_FORMAT.format(localInterviewCandidates)} local candidates`,
      detail: `${meetingMode.label} routing favors nearby alumni whenever geography and affinity stay above threshold.`,
    },
    {
      title: 'Travel + virtual plan',
      count: `${NUMBER_FORMAT.format(travelPlans)} travel clusters · ${NUMBER_FORMAT.format(virtualAppointments)} virtual holds`,
      detail: `${automationLane} remains attached so recruiters, workflows, and meeting plans stay synchronized.`,
    },
  ]

  return {
    workbenchState,
    period,
    subdivision,
    meetingMode,
    sourceMix,
    residency,
    filterMultiplier,
    sourceComplexity,
    populationTotal,
    mappedPopulation,
    mapQuery,
    mapTiles,
    selectedMapRegion,
    selectedRegionDetail,
    factorEntries,
    topFactors,
    summaryCards: [
      {
        label: workbenchState.populationType === 'suspects' ? 'Active suspect cohort' : 'Active prospect cohort',
        value: NUMBER_FORMAT.format(populationTotal),
        note: `${period.label} population tuned by source mix, GPA, residency, and yield emphasis.`,
      },
      {
        label: workbenchState.populationType === 'suspects' ? 'Promoted to prospect review' : 'Prospects in scorer',
        value: NUMBER_FORMAT.format(promotedProspects),
        note: workbenchState.populationType === 'suspects'
          ? 'Qualified suspects advance into higher-touch prospect workflows.'
          : 'Prospects stay bound to the active period rubric and routing rules.',
      },
      {
        label: 'Recruiter + alumni coverage',
        value: `${NUMBER_FORMAT.format(recruiterAssignments + alumniHandoffs)}`,
        note: `${NUMBER_FORMAT.format(recruiterAssignments)} recruiter-owned assignments plus ${NUMBER_FORMAT.format(alumniHandoffs)} alumni handoffs.`,
      },
      {
        label: 'Meeting plan load',
        value: `${NUMBER_FORMAT.format(inPersonAppointments)} / ${NUMBER_FORMAT.format(virtualAppointments)}`,
        note: 'In-person and virtual appointment demand adjusts with channel and travel emphasis.',
      },
    ],
    narrative: `${period.label} ${workbenchState.populationType} cohort from ${sourceMix.label.toLowerCase()}, filtered to ${genderLabel}, ${gpaLabel}, and ${residencyLabel}, then split by ${subdivision.label.toLowerCase()} with ${meetingMode.label.toLowerCase()} outreach. Top weighted factors: ${topFactors.map((factor) => factor.label).join(', ')}.`,
    routeCards,
  }
}

export const RECRUITING_WORKFLOW_TEMPLATES = MARKETCIRCLE_WORKFLOW_TEMPLATES
export const RECRUITING_COMMAND_TEMPLATES = MARKETCIRCLE_COMMAND_TEMPLATES
export const RECRUITING_CAMPAIGN_WIZARD_STEPS = MARKETCIRCLE_CAMPAIGN_WIZARD_STEPS

export const buildRecruitingCampaignPlanModel = (user) => {
  return buildMarketCircleCampaignPlanModel({
    workbenchState: getRecruitingWorkbenchState(user.id),
    periodConfig: RECRUITING_PERIOD_CONFIG,
  })
}

export const buildRecruitingCampaignWizardDefaults = (campaignPlan) => {
  return buildMarketCircleCampaignWizardDefaults(campaignPlan)
}

export const buildRecruitingCampaignDraftModel = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)
  const campaignPlan = buildRecruitingCampaignPlanModel(user)

  return buildMarketCircleCampaignDraftModel({
    workbenchState,
    campaignPlan,
  })
}

export const buildRecruitingCampaignDashboardModel = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)
  const campaignPlan = buildRecruitingCampaignPlanModel(user)
  const workbench = buildRecruitingWorkbenchViewModel(user)

  return buildMarketCircleCampaignDashboardModel({
    workbenchState,
    campaignPlan,
    workbenchSummaryCards: workbench.summaryCards,
    numberFormatter: NUMBER_FORMAT,
  })
}

export const renderRecruitingCampaignWizardStepFields = (workbenchState, campaignDashboard, currentStepId) => {
  if (currentStepId === 'foundation') {
    return `
      <div class="schedule-preference-editor">
        <label class="scenario-switch">
          <span>Campaign name</span>
          <input type="text" value="${workbenchState.campaignName}" data-recruiting-control="campaignName" />
        </label>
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
        <label class="scenario-switch">
          <span>Audience</span>
          <input type="text" value="${workbenchState.campaignAudience}" data-recruiting-control="campaignAudience" />
        </label>
        <label class="theme-switch">
          <span>Geography</span>
          <select data-recruiting-control="campaignGeography">
            ${renderRecruitingControlSelect(workbenchState.campaignGeography, [
              { value: 'In-state', label: 'In-state' },
              { value: 'Regional', label: 'Regional' },
              { value: 'National', label: 'National' },
              { value: 'Custom territory', label: 'Custom territory' },
            ])}
          </select>
        </label>
      </div>
    `
  }

  if (currentStepId === 'channels') {
    return `
      <div class="schedule-preference-editor">
        <label class="scenario-switch">
          <span>Channels</span>
          <input type="text" value="${workbenchState.campaignChannels}" data-recruiting-control="campaignChannels" />
        </label>
        <label class="scenario-switch">
          <span>Male message</span>
          <input type="text" value="${workbenchState.campaignMaleMessage}" data-recruiting-control="campaignMaleMessage" />
        </label>
        <label class="scenario-switch">
          <span>Female message</span>
          <input type="text" value="${workbenchState.campaignFemaleMessage}" data-recruiting-control="campaignFemaleMessage" />
        </label>
        <label class="scenario-switch">
          <span>Media source</span>
          <input type="text" value="${workbenchState.campaignMediaSource}" data-recruiting-control="campaignMediaSource" />
        </label>
        <label class="scenario-switch">
          <span>Media reels</span>
          <input type="text" value="${workbenchState.campaignMediaReels}" data-recruiting-control="campaignMediaReels" />
        </label>
      </div>
    `
  }

  if (currentStepId === 'schedule') {
    return `
      <div class="schedule-preference-editor">
        <label class="scenario-switch">
          <span>Start date</span>
          <input type="text" value="${workbenchState.campaignStartDate}" data-recruiting-control="campaignStartDate" />
        </label>
        <label class="scenario-switch">
          <span>End date</span>
          <input type="text" value="${workbenchState.campaignEndDate}" data-recruiting-control="campaignEndDate" />
        </label>
        <label class="theme-switch">
          <span>Notify on</span>
          <select data-recruiting-control="campaignNotificationMode">
            ${renderRecruitingControlSelect(workbenchState.campaignNotificationMode, [
              { value: 'summary', label: 'Daily summary' },
              { value: 'milestones', label: 'Milestones' },
              { value: 'exceptions', label: 'Exceptions' },
              { value: 'all', label: 'All outcomes' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Delivery channel</span>
          <select data-recruiting-control="campaignNotificationChannel">
            ${renderRecruitingControlSelect(workbenchState.campaignNotificationChannel, [
              { value: 'SMS', label: 'SMS' },
              { value: 'Email', label: 'Email' },
              { value: 'Slack', label: 'Slack' },
            ])}
          </select>
        </label>
      </div>
    `
  }

  return `
    <div class="workflow-export-panel">
      <div class="calendar-action-row">
        <button type="button" class="secondary-button" data-recruiting-wizard-action="request_dashboard">Request dashboard</button>
        <button type="button" class="secondary-button" data-recruiting-wizard-action="reset">Reset campaign draft</button>
      </div>
      <pre class="json-preview">${escapeHtml(campaignDashboard.metadataPreview)}</pre>
    </div>
  `
}

export const renderRecruitingCampaignWizard = (user, campaignDashboard) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)
  const activeStep = RECRUITING_CAMPAIGN_WIZARD_STEPS[workbenchState.campaignWizardStep] || RECRUITING_CAMPAIGN_WIZARD_STEPS[0]
  const progressHtml = RECRUITING_CAMPAIGN_WIZARD_STEPS
    .map((step, index) => `<span class="payment-pill ${index === workbenchState.campaignWizardStep ? 'active-wizard-pill' : ''}">${index + 1}. ${step.label}</span>`)
    .join('')

  if (!workbenchState.campaignWizardActive) {
    return `
      <div class="workflow-export-panel">
        <p>Start with <strong>New campaign</strong> and the system will prompt for the metadata needed to complete the campaign.</p>
        <div class="calendar-action-row">
          <button type="button" class="secondary-button" data-recruiting-wizard-action="start">New campaign</button>
          <button type="button" class="secondary-button" data-recruiting-wizard-action="fill_from_command">Use parsed command</button>
          <button type="button" class="secondary-button" data-recruiting-wizard-action="request_dashboard">Request dashboard</button>
        </div>
      </div>
    `
  }

  return `
    <div class="workflow-export-panel">
      <div class="award-pill-row wizard-pill-row">${progressHtml}</div>
      <div class="panel campaign-wizard-panel">
        <p class="eyebrow accent">${activeStep.label}</p>
        <h3>${activeStep.prompt}</h3>
        ${renderRecruitingCampaignWizardStepFields(workbenchState, campaignDashboard, activeStep.id)}
      </div>
      <div class="calendar-action-row">
        <button type="button" class="secondary-button" data-recruiting-wizard-action="back" ${workbenchState.campaignWizardStep === 0 ? 'disabled' : ''}>Back</button>
        <button type="button" class="secondary-button" data-recruiting-wizard-action="next">${workbenchState.campaignWizardStep === RECRUITING_CAMPAIGN_WIZARD_STEPS.length - 1 ? 'Finish review' : 'Next prompt'}</button>
      </div>
    </div>
  `
}

export const renderRecruitingNotifications = (notifications) => {
  return notifications
    .map(
      (entry) => `
        <article class="catalog-card workflow-step-card">
          <div class="object-card-top">
            <h4>${entry.title}</h4>
            <span>${entry.delivery}</span>
          </div>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('')
}

export const buildRecruitingWorkflowDesignerModel = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)
  const prompt = (workbenchState.workflowPrompt || '').trim() || RECRUITING_DEFAULT_WORKBENCH.workflowPrompt
  const normalizedPrompt = prompt.toLowerCase()
  const period = RECRUITING_PERIOD_CONFIG[workbenchState.campaignPeriod]
  const subdivision = RECRUITING_SUBDIVISION_CONFIG[workbenchState.subdivisionMode]
  const meetingMode = RECRUITING_MEETING_MODE_CONFIG[workbenchState.meetingMode]

  const includes = (terms) => terms.some((term) => normalizedPrompt.includes(term))

  const signals = {
    suspects: includes(['suspect', 'lead feed', 'source list', 'purchased']),
    prospects: includes(['prospect', 'applicant', 'early decision', 'inquiry', 'direct admit']),
    scoring: includes(['score', 'rubric', 'academic fit', 'scholarship', 'criteria']),
    geography: includes(['geography', 'region', 'midwest', 'radius', 'territory', 'travel']),
    alumni: includes(['alumni', 'legacy', 'interview team', 'ambassador']),
    virtual: {
      hidden: true,
      enabled: includes(['virtual', 'sms', 'text', 'remote', 'video']),
    },
    travel: includes(['travel', 'school visit', 'roadshow', 'in-person', 'campus visit']),
    appointment: includes(['appointment', 'meeting', 'interview', 'visit']),
    scholarship: includes(['scholarship', 'aid', 'need', 'package']),
    approval: includes(['approve', 'review', 'provost', 'registrar', 'exception']),
  }

  const steps = [
    {
      label: 'Campaign intake',
      owner: 'Provost + registrar',
      detail: `Create a ${period.label.toLowerCase()} campaign brief from the prompt and bind targets, team, and source scope.`,
      output: 'Period-bound campaign shell with ownership and target metrics.',
    },
  ]

  if (signals.suspects || workbenchState.populationType === 'suspects') {
    steps.push({
      label: 'Source normalization',
      owner: 'Recruiting operations',
      detail: 'Normalize suspect feeds, dedupe person and organization records, and apply light-fit filters before high-touch routing.',
      output: 'Suspect cohort with source lineage and minimum-fit screen.',
    })
  }

  if (signals.prospects || workbenchState.populationType === 'prospects') {
    steps.push({
      label: 'Prospect qualification',
      owner: 'Recruiting lead',
      detail: 'Promote qualified people into prospect review using inquiry, early-decision, direct-admit, and affinity signals.',
      output: 'Recruiter-ready prospect slice tied to the campaign period.',
    })
  }

  if (signals.scoring || signals.scholarship || workbenchState.populationType === 'prospects') {
    steps.push({
      label: 'Rubric scoring',
      owner: 'Admissions scorer',
      detail: 'Score the cohort against the active period rubric, including academic fit, yield, and aid sensitivity where requested.',
      output: 'Versioned score band with scholarship and review flags.',
    })
  }

  steps.push({
    label: 'Cohort subdivision',
    owner: 'Recruiting lead',
    detail: `Split the cohort by ${subdivision.label.toLowerCase()} so outreach ownership, travel, and reporting stay aligned.`,
    output: `${subdivision.slices} reusable cohort slices ready for assignment.`,
  })

  steps.push({
    label: 'Recruiter routing',
    owner: 'Recruiting manager',
    detail: 'Assign each slice to a recruiter or workflow lane based on score, capacity, and regional coverage.',
    output: 'Recruiter queue with coverage rules and escalation path.',
  })

  if (signals.alumni) {
    steps.push({
      label: 'Alumni handoff',
      owner: 'Alumni captain',
      detail: 'Route nearby legacy or affinity-heavy slices to geographically close alumni for in-person interviews.',
      output: 'Interview team assignments with accept/decline status.',
    })
  }

  if (signals.travel || workbenchState.meetingMode === 'in_person') {
    steps.push({
      label: 'Travel planning',
      owner: 'Field recruiter',
      detail: 'Cluster school visits, local meetings, and counselor stops into a travel plan derived from the same cohort definition.',
      output: 'Travel plan with appointment windows and regional stops.',
    })
  }

  if (signals.virtual.enabled || workbenchState.meetingMode !== 'in_person') {
    steps.push({
      label: 'Virtual outreach',
      owner: 'Digital engagement',
      detail: `Offer ${meetingMode.label.toLowerCase()} appointments, SMS nudges, and reminders when in-person coverage is weak or delayed.`,
      output: 'Virtual hold queue with reminders and channel preference.',
    })
  }

  if (signals.appointment) {
    steps.push({
      label: 'Meeting orchestration',
      owner: 'Scheduler service',
      detail: 'Create meeting holds, protect recruiter calendars, and preserve transcripts and outcomes back on the cohort record.',
      output: 'Confirmed appointments with transcript and disposition hooks.',
    })
  }

  steps.push({
    label: 'Outcome review',
    owner: signals.approval ? 'Provost or registrar review' : 'Recruiting lead',
    detail: 'Review unresolved high-fit prospects, empty assignment lanes, and period exceptions before release to the next workflow.',
    output: 'Decision-ready queue with traceable exceptions.',
  })

  const branches = [
    workbenchState.populationType === 'suspects'
      ? 'If a suspect clears baseline fit, promote to prospect review; otherwise keep the person in broad nurture.'
      : 'If a prospect misses the current score threshold, hold for re-score or redirect to lower-touch outreach.',
    signals.alumni
      ? 'If geography and affinity are strong, hand the slice to a nearby alumni team before recruiter travel is booked.'
      : 'If local alumni coverage is absent, keep ownership with the recruiter or a virtual outreach workflow.',
    signals.travel || workbenchState.meetingMode === 'in_person'
      ? 'If in-person demand exceeds travel capacity, spill lower-priority meetings into virtual scheduling.'
      : 'If virtual response stalls, escalate the highest-fit students into counselor or recruiter follow-up.',
  ]

  const inferenceCards = [
    {
      label: 'Drafted tasks',
      value: `${steps.length}`,
      note: 'AI breaks the prompt into scheduler-ready workflow stages with explicit owners and outputs.',
    },
    {
      label: 'Branch paths',
      value: `${branches.length}`,
      note: 'Each flow includes promotion, routing, and meeting-mode fallback logic for human review.',
    },
    {
      label: 'Notification lanes',
      value: `${signals.virtual.enabled ? 'SMS + email' : 'Email + task queue'}`,
      note: 'Outbound communication mode is inferred from the prompt and the selected meeting model.',
    },
    {
      label: 'Approval scope',
      value: signals.approval ? 'Provost / registrar' : 'Recruiting lead',
      note: 'Governance escalates automatically when the prompt mentions higher-trust review or exceptions.',
    },
  ]

  const inferredSignals = [
    period.label,
    workbenchState.populationType === 'suspects' ? 'Suspect workflow' : 'Prospect workflow',
    subdivision.label,
    meetingMode.label,
    ...(signals.alumni ? ['Alumni routing'] : []),
    ...(signals.travel ? ['Travel planning'] : []),
    ...(signals.virtual.hidden ? [] : ['SMS / virtual nudges']),
    ...(signals.scoring ? ['Rubric scoring'] : []),
  ]

  return {
    prompt,
    branches,
    steps,
    inferenceCards,
    inferredSignals,
  }
}

export const slugifyLabel = (value = '') => {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export const inferRecruitingStepExecutionType = (step) => {
  if (step.label === 'Virtual outreach' || step.label === 'Alumni handoff') {
    return 'sms'
  }

  if (step.label === 'Outcome review' || step.label === 'Meeting orchestration') {
    return 'task'
  }

  if (step.label === 'Campaign intake') {
    return 'text'
  }

  return 'api'
}

export const buildRecruitingStepConfig = ({ step, workbenchState, workbench, workflowDesigner }) => {
  const executionType = inferRecruitingStepExecutionType(step)

  if (executionType === 'text') {
    return {
      message: `Create ${workbench.period.label.toLowerCase()} recruiting campaign for ${workbenchState.populationType} with ${workbench.subdivision.label.toLowerCase()} routing.`,
    }
  }

  if (executionType === 'sms') {
    return {
      to: workbenchState.populationType === 'suspects' ? '{{suspect.primary_phone}}' : '{{prospect.primary_phone}}',
      message: step.label === 'Alumni handoff'
        ? 'New local interview candidate ready for alumni review: {{person.full_name}}'
        : 'You still have recruiting next steps. Pick a meeting time or reply for help.',
      human_workflow: step.label === 'Alumni handoff',
      timeout_seconds: step.label === 'Alumni handoff' ? 7200 : 1800,
      remediation_action: step.label === 'Alumni handoff' ? 'email' : 'retry',
      remediation_email: step.label === 'Alumni handoff' ? 'alumni-ops@example.edu' : undefined,
      retry_times: step.label === 'Virtual outreach' ? 2 : undefined,
    }
  }

  if (executionType === 'task') {
    return {
      task_id: step.label === 'Meeting orchestration' ? 'scheduler-appointment-orchestration-template' : 'provost-registrar-review-template',
      handoff_context: {
        campaign_period: workbench.period.label,
        population_type: workbenchState.populationType,
        prompt: workflowDesigner.prompt,
      },
    }
  }

  return {
    url: step.label === 'Rubric scoring'
      ? 'https://example.edu/api/recruiting/rubric-score'
      : step.label === 'Recruiter routing'
      ? 'https://example.edu/api/recruiting/route-cohort'
      : step.label === 'Travel planning'
      ? 'https://example.edu/api/recruiting/travel-plan'
      : 'https://example.edu/api/recruiting/workflow-step',
    method: 'POST',
    intent_expression: step.label === 'Recruiter routing' ? 'cohort.score_band exists' : undefined,
    payload_template: {
      campaign_period: workbenchState.campaignPeriod,
      population_type: workbenchState.populationType,
      subdivision_mode: workbenchState.subdivisionMode,
      step: step.label,
    },
  }
}

export const buildSchedulerFlowGraphFromRecruiting = ({ user, workbenchState, workbench, workflowDesigner }) => {
  const decisionStepId = 'step-routing-decision'
  const laneY = {
    alumni: 48,
    core: 148,
    field: 272,
    digital: 396,
  }
  const labelToLane = {
    'Campaign intake': 'core',
    'Source normalization': 'core',
    'Prospect qualification': 'core',
    'Rubric scoring': 'core',
    'Cohort subdivision': 'core',
    'Recruiter routing': 'core',
    'Routing decision': 'core',
    'Alumni handoff': 'alumni',
    'Travel planning': 'field',
    'Virtual outreach': 'digital',
    'Meeting orchestration': 'field',
    'Outcome review': 'core',
  }
  const branchOrderedLabels = ['Alumni handoff', 'Travel planning', 'Virtual outreach', 'Meeting orchestration']
  const coreStepsBeforeDecision = []
  const branchSteps = []
  let finalReviewStep = null

  workflowDesigner.steps.forEach((step) => {
    if (step.label === 'Outcome review') {
      finalReviewStep = step
      return
    }

    if (branchOrderedLabels.includes(step.label)) {
      branchSteps.push(step)
      return
    }

    coreStepsBeforeDecision.push(step)
  })

  const recruiterRoutingIndex = coreStepsBeforeDecision.findIndex((step) => step.label === 'Recruiter routing')
  const firstChannelStep = branchSteps[0]
  const shouldInsertDecision = recruiterRoutingIndex !== -1 && firstChannelStep && workflowDesigner.branches.length

  const orderedSteps = [...coreStepsBeforeDecision]

  if (shouldInsertDecision) {
    orderedSteps.splice(recruiterRoutingIndex + 1, 0, {
      label: 'Routing decision',
      owner: 'Recruiting manager',
      detail: 'Evaluate routing conditions to decide whether the cohort enters high-touch field lanes or a lighter digital path.',
      output: 'YES and NO branch exits for downstream outreach handling.',
      isSyntheticDecision: true,
    })
  }

  orderedSteps.push(...branchOrderedLabels
    .map((label) => branchSteps.find((step) => step.label === label))
    .filter(Boolean))

  if (finalReviewStep) {
    orderedSteps.push(finalReviewStep)
  }

  const decisionColumnIndex = orderedSteps.findIndex((step) => step.label === 'Routing decision')
  const yesPathLabels = branchOrderedLabels.filter((label) => orderedSteps.some((step) => step.label === label))
  const yesPathStartLabel = yesPathLabels[0] || (finalReviewStep ? finalReviewStep.label : null)
  const noPathStartLabel = orderedSteps.some((step) => step.label === 'Virtual outreach')
    ? 'Virtual outreach'
    : finalReviewStep?.label || null

  const flowSteps = orderedSteps.map((step, index) => {
    const lane = labelToLane[step.label] || 'core'
    const branchOffset = shouldInsertDecision && index > decisionColumnIndex ? 1 : 0
    const positionX = 140 + ((index + branchOffset) * 240)
    const positionY = laneY[lane]

    return {
      id: step.isSyntheticDecision ? decisionStepId : `step-${index + 1}-${slugifyLabel(step.label)}`,
      name: step.label,
      execution_type: step.isSyntheticDecision ? 'decision' : inferRecruitingStepExecutionType(step),
      config: step.isSyntheticDecision
        ? {
            decision_mode: 'or',
            decision_conditions: workflowDesigner.branches,
            intent_expression: 'cohort.priority_score >= 80',
          }
        : buildRecruitingStepConfig({ step, workbenchState, workbench, workflowDesigner }),
      order_index: index,
      position_x: positionX,
      position_y: positionY,
      lane,
    }
  })

  const normalizedSteps = flowSteps.map((step, index) => ({
    ...step,
    task_id: `recruiting-${user.id}`,
    order_index: index,
  }))

  const connections = []

  const getStepByName = (name) => normalizedSteps.find((step) => step.name === name)
  const connect = (sourceStepId, targetStepId, label) => {
    if (!sourceStepId || !targetStepId || sourceStepId === targetStepId) {
      return
    }

    const connectionId = `connection-${slugifyLabel(sourceStepId)}-${slugifyLabel(targetStepId)}-${slugifyLabel(label)}`

    if (connections.some((connection) => connection.id === connectionId)) {
      return
    }

    connections.push({
      id: connectionId,
      source_step_id: sourceStepId,
      target_step_id: targetStepId,
      label,
    })
  }

  const preDecisionNames = shouldInsertDecision
    ? coreStepsBeforeDecision.map((step) => step.label).concat('Routing decision')
    : orderedSteps.map((step) => step.label)

  preDecisionNames.forEach((name, index) => {
    const currentStep = getStepByName(name)
    const nextStep = getStepByName(preDecisionNames[index + 1])

    if (currentStep && nextStep) {
      connect(currentStep.id, nextStep.id, 'then')
    }
  })

  if (shouldInsertDecision) {
    const decisionStep = getStepByName('Routing decision')
    const yesTarget = yesPathStartLabel ? getStepByName(yesPathStartLabel) : finalReviewStep ? getStepByName(finalReviewStep.label) : null
    const noTarget = noPathStartLabel ? getStepByName(noPathStartLabel) : finalReviewStep ? getStepByName(finalReviewStep.label) : null

    connect(decisionStep?.id, yesTarget?.id, 'YES')
    connect(decisionStep?.id, noTarget?.id, 'NO')
  }

  yesPathLabels.forEach((label, index) => {
    const currentStep = getStepByName(label)
    const nextStep = getStepByName(yesPathLabels[index + 1])

    if (currentStep && nextStep) {
      connect(currentStep.id, nextStep.id, 'then')
    }
  })

  if (finalReviewStep) {
    const finalReviewNode = getStepByName(finalReviewStep.label)
    const branchTerminalCandidates = [
      yesPathLabels[yesPathLabels.length - 1],
      noPathStartLabel,
    ].filter(Boolean)

    branchTerminalCandidates.forEach((label) => {
      const sourceStep = getStepByName(label)

      if (sourceStep && finalReviewNode && sourceStep.id !== finalReviewNode.id) {
        connect(sourceStep.id, finalReviewNode.id, label === noPathStartLabel && label !== yesPathLabels[yesPathLabels.length - 1] ? 'merge' : 'then')
      }
    })
  }

  return {
    steps: normalizedSteps.map(({ task_id, lane, ...step }) => step),
    connections,
    layoutHints: {
      decision_step_id: shouldInsertDecision ? decisionStepId : null,
      lane_y: laneY,
      yes_path_labels: yesPathLabels,
      no_path_entry_label: noPathStartLabel,
      merge_target_label: finalReviewStep?.label || null,
    },
  }
}

export const buildRecruitingWorkflowExportModel = (user) => {
  const campaignPlan = buildRecruitingCampaignPlanModel(user)
  const campaignDraft = buildRecruitingCampaignDraftModel(user)
  const campaignDashboard = buildRecruitingCampaignDashboardModel(user)
  const workbenchState = getRecruitingWorkbenchState(user.id)
  const workbench = buildRecruitingWorkbenchViewModel(user)
  const workflowDesigner = buildRecruitingWorkflowDesignerModel(user)
  const campaignId = `recruiting-${workbenchState.campaignPeriod}-${workbenchState.populationType}-${user.id}`
  const availableFrom = new Date()
  const availableUntil = new Date(availableFrom.getTime() + (180 * 24 * 60 * 60 * 1000))
  const schedulerFlowGraph = buildSchedulerFlowGraphFromRecruiting({ user, workbenchState, workbench, workflowDesigner })
  const factorWeights = workbench.factorEntries.map((factor) => ({
    factor_key: factor.key,
    label: factor.label,
    weight_input: factor.value,
    normalized_share: factor.share,
  }))
  const branches = workflowDesigner.branches.map((branch, index) => ({
    id: `branch_${index + 1}`,
    condition: branch,
  }))
  const exportPayload = {
    schema_version: '2026-08-26.recruiting-workflow.v2',
    workflow_type: 'recruiting_campaign_orchestration',
    source: 'HigherEd recruiting workspace',
    generated_at: new Date().toISOString(),
    campaign_command: {
      input: campaignPlan.command,
      draft: campaignPlan.draftPayload,
      marketcircle_request: campaignPlan.request,
      marketcircle_response: campaignPlan.response,
    },
    marketcircle_operations: {
      command_parse: {
        request: campaignPlan.request,
        response: campaignPlan.response,
      },
      draft_initialize: {
        request: campaignDraft.request,
        response: campaignDraft.response,
      },
      dashboard_preview: {
        request: campaignDashboard.request,
        response: campaignDashboard.response,
      },
    },
    campaign: {
      id: campaignId,
      period_key: workbenchState.campaignPeriod,
      period_label: workbench.period.label,
      population_type: workbenchState.populationType,
      subdivision_mode: workbenchState.subdivisionMode,
      subdivision_label: workbench.subdivision.label,
      meeting_mode: workbenchState.meetingMode,
      meeting_mode_label: workbench.meetingMode.label,
      narrative: workbench.narrative,
    },
    governance: {
      primary_owners: ['Provost', 'Registrar'],
      execution_owner: workflowDesigner.inferenceCards.find((card) => card.label === 'Approval scope')?.value || 'Recruiting lead',
      record_objects: ['person', 'organization', 'campaign', 'cohort', 'workflow'],
    },
    cohort: {
      active_population: Number.parseInt(String(workbench.summaryCards[0].value).replace(/,/g, ''), 10),
      promoted_or_scored_population: Number.parseInt(String(workbench.summaryCards[1].value).replace(/,/g, ''), 10),
      factor_weights: factorWeights,
      inferred_signals: workflowDesigner.inferredSignals,
    },
    routing: {
      route_cards: workbench.routeCards,
      branch_rules: branches,
      notifications: [
        {
          channel: workflowDesigner.inferredSignals.includes('SMS / virtual nudges') ? 'sms' : 'email',
          trigger: 'No meeting scheduled after routing',
          audience: workbenchState.populationType === 'suspects' ? 'suspect cohort' : 'prospect cohort',
        },
        {
          channel: 'task_queue',
          trigger: 'High-fit unresolved candidate',
          audience: 'recruiting team',
        },
      ],
    },
    scheduler_task_create: {
      name: `${workbench.period.label} ${workbenchState.populationType} orchestration`,
      description: workflowDesigner.prompt,
      owner: 'Provost + Registrar',
      security_level: 'standard',
      status: 'draft',
      execution_type: 'task',
      available_from: availableFrom.toISOString(),
      available_until: availableUntil.toISOString(),
      steps: [],
    },
    scheduler_flow_graph: {
      steps: schedulerFlowGraph.steps,
      connections: schedulerFlowGraph.connections,
    },
    scheduler_handoff: {
      engine: 'scheduler',
      endpoint_shape: 'ScheduledTaskCreate + FlowGraphUpdate',
      prompt: workflowDesigner.prompt,
      inferred_execution_types: [...new Set(schedulerFlowGraph.steps.map((step) => step.execution_type))],
      task_count: schedulerFlowGraph.steps.length,
      connection_count: schedulerFlowGraph.connections.length,
      layout_hints: schedulerFlowGraph.layoutHints,
    },
  }

  return {
    fileName: `${campaignId}-workflow.json`,
    payload: exportPayload,
    preview: JSON.stringify(exportPayload, null, 2),
  }
}
