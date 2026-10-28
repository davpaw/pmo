import { createIMBaselineInterview, resumeIMBaselineInterview } from './integrations/im-interview-script.js'
import { getSystemEmailRuntimeConfig } from './integrations/system-email-client.js'
import { getFAProviderRuntimeConfig, buildInstitutionalAidSchedulerPlan } from './integrations/fa-provider-client.js'
import { exportSEIMEvent, getSEIMRuntimeConfig } from './integrations/seim-client.js'
import { getKubernetesStatusSummary, getKubernetesRuntimeConfig } from './integrations/kubernetes-client.js'
import { STORAGE_KEYS } from './app-constants.js'
import { getStudentPortalState, readSystemEmailInbox } from './app-state.js'
import { getActiveUser } from './schedule-catalog-state.js'

export const getFinancialAidWorkPortalState = () => {
  try {
    const rawState = window.localStorage.getItem(STORAGE_KEYS.financialAidWorkPortal)
    if (!rawState) {
      return createIMBaselineInterview({
        studentId: 'stu-123',
        studentName: 'Avery Patel',
      }).saveState()
    }

    return JSON.parse(rawState)
  } catch (error) {
    return createIMBaselineInterview({
      studentId: 'stu-123',
      studentName: 'Avery Patel',
    }).saveState()
  }
}

export const saveFinancialAidWorkPortalState = (state) => {
  window.localStorage.setItem(STORAGE_KEYS.financialAidWorkPortal, JSON.stringify(state))
}

export const defaultStudentAidDiscoveryProfile = () => ({
  enrollment: 'full_time',
  program: 'engineering',
  gpa: '3.7',
  residency: 'in_state',
  incomeBand: 'low',
  firstGen: true,
  major: 'computer-science',
  campus: 'on_campus',
})

export const studentAidOpportunityCatalog = [
  {
    id: 'pitt-foundation-scholarship',
    name: 'Pitt Foundation Scholarship',
    type: 'scholarship',
    value: 2500,
    deadline: '2026-10-31',
    eligibility: ['in_state', 'full_time', '3.0+'],
    requirements: ['Essay', 'Official transcript', 'Financial need statement'],
    criteria: { residency: ['in_state', 'out_of_state'], program: ['computer-science', 'engineering', 'business', 'health-sciences'], gpa: 3.0, incomeBand: ['low', 'moderate'] },
    autoApply: true,
  },
  {
    id: 'future-leaders-grant',
    name: 'Future Leaders Grant',
    type: 'grant',
    value: 4000,
    deadline: '2026-11-15',
    eligibility: ['first_gen', 'community_service'],
    requirements: ['Leadership essay', 'Service verification', 'FAFSA or FAFSA equivalent'],
    criteria: { residency: ['in_state', 'out_of_state'], program: ['engineering', 'business', 'education', 'public-policy'], gpa: 3.2, incomeBand: ['low', 'moderate'], firstGen: true },
    autoApply: false,
  },
  {
    id: 'stem-access-award',
    name: 'STEM Access Award',
    type: 'scholarship',
    value: 3200,
    deadline: '2026-09-30',
    eligibility: ['engineering', 'computer_science', 'gpa'],
    requirements: ['STEM resume', 'Recommendation letter', 'Demonstrated financial need'],
    criteria: { residency: ['in_state', 'out_of_state'], program: ['engineering', 'computer-science', 'data-science'], gpa: 3.4, incomeBand: ['low', 'moderate'] },
    autoApply: true,
  },
  {
    id: 'community-bridge-grant',
    name: 'Community Bridge Grant',
    type: 'grant',
    value: 1800,
    deadline: '2026-10-12',
    eligibility: ['commuter', 'work_student'],
    requirements: ['Role summary', 'Budget sheet', 'Enrollment verification'],
    criteria: { residency: ['in_state', 'regional'], program: ['business', 'education', 'liberal-arts'], gpa: 2.8, incomeBand: ['low', 'moderate', 'high'], campus: ['commuter', 'off_campus'] },
    autoApply: false,
  },
  {
    id: 'veterans-success-scholarship',
    name: 'Veterans Success Scholarship',
    type: 'scholarship',
    value: 6000,
    deadline: '2026-12-01',
    eligibility: ['military_affiliation'],
    requirements: ['Certificate of service', 'Academic progress report'],
    criteria: { residency: ['in_state', 'out_of_state'], program: ['all'], gpa: 2.5, incomeBand: ['low', 'moderate', 'high'] },
    autoApply: true,
  },
  {
    id: 'rural-innovation-bursary',
    name: 'Rural Innovation Bursary',
    type: 'grant',
    value: 2200,
    deadline: '2026-10-20',
    eligibility: ['rural_community'],
    requirements: ['Applicant statement', 'Community service detail', 'Enrollment status'],
    criteria: { residency: ['regional', 'in_state'], program: ['agriculture', 'engineering', 'community-health', 'education'], gpa: 2.9, incomeBand: ['low', 'moderate'], campus: ['on_campus', 'commuter'] },
    autoApply: false,
  },
]

export const getStudentAidDiscoveryState = () => {
  try {
    const rawState = window.localStorage.getItem(STORAGE_KEYS.studentAidDiscovery)
    if (!rawState) {
      return {
        profile: defaultStudentAidDiscoveryProfile(),
        appliedIds: [],
      }
    }

    const parsed = JSON.parse(rawState)
    return {
      profile: { ...defaultStudentAidDiscoveryProfile(), ...(parsed.profile || {}) },
      appliedIds: Array.isArray(parsed.appliedIds) ? parsed.appliedIds : [],
    }
  } catch (error) {
    return {
      profile: defaultStudentAidDiscoveryProfile(),
      appliedIds: [],
    }
  }
}

export const saveStudentAidDiscoveryState = (state) => {
  window.localStorage.setItem(STORAGE_KEYS.studentAidDiscovery, JSON.stringify(state))
}

export const formatCurrency = (value) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value)

export const getStudentAidMatches = (profile) => {
  return studentAidOpportunityCatalog
    .map((opportunity) => {
      const criteria = opportunity.criteria
      const residencyMatch = criteria.residency.includes('all') || criteria.residency.includes(profile.residency)
      const programMatch = criteria.program.includes('all') || criteria.program.includes(profile.program)
      const gpaMatch = Number(profile.gpa) >= Number(criteria.gpa || 0)
      const incomeMatch = criteria.incomeBand ? criteria.incomeBand.includes(profile.incomeBand) : true
      const firstGenMatch = criteria.firstGen === undefined || profile.firstGen === criteria.firstGen
      const campusMatch = criteria.campus ? criteria.campus.includes(profile.campus) : true
      const isMatch = residencyMatch && programMatch && gpaMatch && incomeMatch && firstGenMatch && campusMatch

      const likelihood = Math.max(
        32,
        Math.min(
          97,
          Math.round(
            (Number(profile.gpa) >= 3.5 ? 24 : 12) +
              (profile.incomeBand === 'low' ? 22 : profile.incomeBand === 'moderate' ? 16 : 10) +
              (profile.firstGen ? 14 : 6) +
              (programMatch ? 16 : 0) +
              (residencyMatch ? 10 : 0),
          ),
        ),
      )

      return {
        ...opportunity,
        isMatch,
        likelihood,
        lastDay: opportunity.deadline,
        valueDisplay: formatCurrency(opportunity.value),
      }
    })
    .filter((opportunity) => opportunity.isMatch)
    .sort((a, b) => b.likelihood - a.likelihood)
}

export const renderStudentAidDiscoveryPage = () => {
  const state = getStudentAidDiscoveryState()
  const profile = state.profile
  const matches = getStudentAidMatches(profile)
  const totalPotential = matches.reduce((sum, item) => sum + item.value, 0)
  const topMatch = matches[0]

  return `
    <section class="hero-panel aid-discovery-hero">
      <div class="hero-copy">
        <p class="eyebrow accent">Funding fit</p>
        <h3>Grant and scholarship finder</h3>
        <p>The AI interview reviews your current profile and surfaces every relevant scholarship, grant, and campus-supported funding option that matches your criteria.</p>
      </div>
      <div class="hero-stat-grid aid-discovery-stats">
        <div class="stat-box">
          <span>Matches</span>
          <strong>${matches.length}</strong>
        </div>
        <div class="stat-box">
          <span>Potential value</span>
          <strong>${formatCurrency(totalPotential)}</strong>
        </div>
        <div class="stat-box">
          <span>Top fit</span>
          <strong>${topMatch ? `${topMatch.likelihood}%` : '0%'}</strong>
        </div>
      </div>
    </section>

    <section class="info-grid module-grid">
      <form id="student-aid-discovery-form" class="panel aid-discovery-form">
        <div class="section-heading">
          <div>
            <p class="eyebrow">AI interview</p>
            <h3>Tell us about your student profile</h3>
          </div>
        </div>

        <div class="aid-discovery-grid">
          <label>
            <span>Enrollment status</span>
            <select name="enrollment">
              <option value="full_time" ${profile.enrollment === 'full_time' ? 'selected' : ''}>Full-time</option>
              <option value="part_time" ${profile.enrollment === 'part_time' ? 'selected' : ''}>Part-time</option>
            </select>
          </label>

          <label>
            <span>Program</span>
            <select name="program">
              <option value="engineering" ${profile.program === 'engineering' ? 'selected' : ''}>Engineering</option>
              <option value="computer-science" ${profile.program === 'computer-science' ? 'selected' : ''}>Computer science</option>
              <option value="business" ${profile.program === 'business' ? 'selected' : ''}>Business</option>
              <option value="education" ${profile.program === 'education' ? 'selected' : ''}>Education</option>
              <option value="liberal-arts" ${profile.program === 'liberal-arts' ? 'selected' : ''}>Liberal arts</option>
              <option value="health-sciences" ${profile.program === 'health-sciences' ? 'selected' : ''}>Health sciences</option>
            </select>
          </label>

          <label>
            <span>Current GPA</span>
            <select name="gpa">
              <option value="3.9" ${profile.gpa === '3.9' ? 'selected' : ''}>3.9+</option>
              <option value="3.7" ${profile.gpa === '3.7' ? 'selected' : ''}>3.7</option>
              <option value="3.4" ${profile.gpa === '3.4' ? 'selected' : ''}>3.4</option>
              <option value="3.0" ${profile.gpa === '3.0' ? 'selected' : ''}>3.0</option>
              <option value="2.8" ${profile.gpa === '2.8' ? 'selected' : ''}>2.8</option>
            </select>
          </label>

          <label>
            <span>Residency</span>
            <select name="residency">
              <option value="in_state" ${profile.residency === 'in_state' ? 'selected' : ''}>In-state</option>
              <option value="out_of_state" ${profile.residency === 'out_of_state' ? 'selected' : ''}>Out-of-state</option>
              <option value="regional" ${profile.residency === 'regional' ? 'selected' : ''}>Regional</option>
            </select>
          </label>

          <label>
            <span>Financial need</span>
            <select name="incomeBand">
              <option value="low" ${profile.incomeBand === 'low' ? 'selected' : ''}>Low income</option>
              <option value="moderate" ${profile.incomeBand === 'moderate' ? 'selected' : ''}>Moderate income</option>
              <option value="high" ${profile.incomeBand === 'high' ? 'selected' : ''}>Higher income</option>
            </select>
          </label>

          <label>
            <span>Campus living</span>
            <select name="campus">
              <option value="on_campus" ${profile.campus === 'on_campus' ? 'selected' : ''}>On campus</option>
              <option value="commuter" ${profile.campus === 'commuter' ? 'selected' : ''}>Commuter</option>
              <option value="off_campus" ${profile.campus === 'off_campus' ? 'selected' : ''}>Off campus</option>
            </select>
          </label>
        </div>

        <label class="toggle-row">
          <input type="checkbox" name="firstGen" ${profile.firstGen ? 'checked' : ''}>
          <span>I am a first-generation student</span>
        </label>

        <div class="workflow-template-row aid-discovery-actions">
          <button type="submit" class="secondary-button selected">Find funding</button>
          <button type="button" class="secondary-button" data-aid-reset="true">Reset profile</button>
        </div>
      </form>

      <div class="panel aid-discovery-summary">
        <div class="section-heading">
          <div>
            <p class="eyebrow">AI forecast</p>
            <h3>Best next action</h3>
          </div>
        </div>
        <p class="ai-summary-line"><strong>${topMatch ? topMatch.name : 'No exact matches yet'}</strong></p>
        <p>${topMatch ? `This is your strongest funding option with a ${topMatch.likelihood}% fit and a ${topMatch.autoApply ? 'one-click auto-apply path' : 'manual application path'}.` : 'Adjust your profile or answer a few more questions to surface scholarship matches.'}</p>
        <ul class="policy-list compact-policy-list">
          <li>${topMatch ? `Deadline: ${topMatch.deadline}` : 'No match deadline yet'}</li>
          <li>${topMatch ? `Value: ${topMatch.valueDisplay}` : 'No dollar estimate yet'}</li>
          <li>${topMatch ? (topMatch.autoApply ? 'Auto-apply available' : 'Manual follow-up required') : 'Application status pending'}</li>
        </ul>
      </div>
    </section>

    <section class="panel aid-discovery-results-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Search results</p>
          <h3>Available funding matches</h3>
        </div>
      </div>

      ${matches.length
        ? `<div class="aid-discovery-results-grid">
            ${matches
              .map(
                (opportunity) => `
                  <article class="aid-discovery-card">
                    <div class="aid-card-head">
                      <div>
                        <p class="eyebrow">${opportunity.type}</p>
                        <h4>${opportunity.name}</h4>
                      </div>
                      <span class="aid-likelihood">${opportunity.likelihood}% fit</span>
                    </div>
                    <div class="aid-card-values">
                      <strong>${opportunity.valueDisplay}</strong>
                      <span>Apply by ${opportunity.deadline}</span>
                    </div>
                    <p>${opportunity.autoApply ? 'Auto-application available with one click.' : 'Manual application required. Student must submit supporting materials.'}</p>
                    <div class="aid-card-meta">
                      <span>Criteria: ${opportunity.criteria.program.includes('all') ? 'Open to most programs' : opportunity.criteria.program.join(', ')}</span>
                      <span>Residency: ${opportunity.criteria.residency.join(', ')}</span>
                    </div>
                    <ul class="aid-requirements-list">
                      ${opportunity.requirements.map((requirement) => `<li>${requirement}</li>`).join('')}
                    </ul>
                    <button type="button" class="secondary-button ${state.appliedIds.includes(opportunity.id) ? 'selected' : ''}" data-aid-apply="${opportunity.id}" ${opportunity.autoApply ? '' : 'disabled'}>
                      ${state.appliedIds.includes(opportunity.id) ? 'Applied' : opportunity.autoApply ? 'Auto-apply' : 'Apply manually'}
                    </button>
                  </article>
                `,
              )
              .join('')}
          </div>`
        : `<div class="panel secondary-panel"><p>No funding options currently match this profile. Update the interview answers to broaden the search.</p></div>`}
    </section>
  `
}

export const renderFinancialAidWorkPortal = () => {
  const interview = resumeIMBaselineInterview(getFinancialAidWorkPortalState())
  const currentStep = interview.steps[interview.currentStepIndex] || interview.steps[0]
  const completedFields = Object.keys(interview.answers)
  const remainingFields = interview.steps.filter((step) => !completedFields.includes(step.field) && !interview.skippedFields.includes(step.field))
  const stepTimeMap = {
    dependency_status: 3,
    household_income: 5,
    household_size: 3,
    residency: 4,
    enrollment_load: 3,
    program_cost: 5,
    estimated_family_contribution: 5,
    special_circumstances: 8,
    verification_status: 4,
    documents_needed: 6,
    aid_tracking_notes: 4,
  }

  const faqChecklist = [
    { label: 'Dependency status', status: completedFields.includes('dependency_status') ? 'done' : 'pending', note: 'Financial aid profile' },
    { label: 'Household income', status: completedFields.includes('household_income') ? 'done' : 'pending', note: 'Current aid year' },
    { label: 'Special circumstances', status: completedFields.includes('special_circumstances') ? 'done' : 'pending', note: 'Review required' },
    { label: 'Verification checklist', status: completedFields.includes('verification_status') ? 'done' : 'pending', note: 'Document routing' },
    { label: 'Signed forms', status: completedFields.includes('documents_needed') ? 'done' : 'pending', note: 'Ready for filing' },
  ]

  const faSteps = interview.steps.map((step, index) => {
    const status = interview.answers[step.field]
      ? 'done'
      : interview.skippedFields.includes(step.field)
        ? 'skipped'
        : index === interview.currentStepIndex
          ? 'current'
          : 'upcoming'

    return {
      ...step,
      status,
      estimateMinutes: stepTimeMap[step.field] || 4,
    }
  })

  const completedStepCount = faSteps.filter((step) => step.status === 'done').length
  const remainingStepCount = faSteps.filter((step) => step.status !== 'done').length

  const user = getActiveUser()
  const systemEmailConfig = getSystemEmailRuntimeConfig()
  const faProviderConfig = getFAProviderRuntimeConfig()
  const seimConfig = getSEIMRuntimeConfig()
  const k8sConfig = getKubernetesRuntimeConfig()
  const k8sSummary = getKubernetesStatusSummary({
    clusterName: k8sConfig.clusterName,
    namespace: k8sConfig.namespace,
    context: k8sConfig.context,
  })
  const portalState = getStudentPortalState(user.id)
  const decisionInbox = readSystemEmailInbox()
  const latestDecision = decisionInbox.length
    ? decisionInbox[0]
    : portalState.inboxMessages[0]
  const decisionSummary = latestDecision?.preview || latestDecision?.subject || 'No decision email processed yet.'
  const seimExport = exportSEIMEvent({
    taskName: 'financial-aid-ops-dashboard',
    status: 'running',
    severity: 'info',
    details: {
      mailbox: systemEmailConfig.mailbox,
      cluster: k8sConfig.clusterName,
      namespace: k8sConfig.namespace,
    },
  })
  const runningTasks = [
    {
      name: 'Federal aid sync',
      state: faProviderConfig.mode === 'live' ? 'Running' : 'Mock mode',
      owner: 'IT operations',
      nextRun: 'Every 60 minutes',
    },
    {
      name: 'System inbox polling',
      state: systemEmailConfig.mode === 'live' ? 'Running' : 'Monitoring disabled',
      owner: 'Institutional aid ops',
      nextRun: `${systemEmailConfig.pollingIntervalMinutes} minutes`,
    },
    {
      name: 'IM intake review',
      state: interview.completion.percent >= 100 ? 'Ready for review' : 'In progress',
      owner: 'Aid desk',
      nextRun: `${Math.max(0, 100 - interview.completion.percent)}% remaining`,
    },
    {
      name: 'Document verification',
      state: completedFields.includes('documents_needed') ? 'Queued for review' : 'Waiting on documents',
      owner: 'Records team',
      nextRun: 'Next check-in 30 min',
    },
    {
      name: 'Outbound SIEM export',
      state: seimExport.mode === 'live' ? 'Streaming' : 'Mock transport',
      owner: 'Security operations',
      nextRun: 'Every 5 minutes',
    },
    {
      name: 'Kubernetes workload status',
      state: `${k8sSummary.readyCount}/${k8sSummary.totalCount} ready`,
      owner: 'Platform engineering',
      nextRun: 'Continuous',
    },
  ]

  return `
    <section class="hero-panel fa-work-hero">
      <div class="hero-copy">
        <p class="eyebrow accent">IT operations</p>
        <h3>Financial aid operations dashboard</h3>
        <p>IT-facing operations view for aid setup, inbox monitoring, system configuration, review queues, and scheduled tasks. This dashboard is built for staff and operational owners rather than the student portal.</p>
      </div>
      <div class="hero-stat-grid fa-hero-stats">
        <div class="stat-box">
          <span>Setup progress</span>
          <strong>${interview.completion.percent}%</strong>
        </div>
        <div class="stat-box">
          <span>Running tasks</span>
          <strong>${runningTasks.length}</strong>
        </div>
        <div class="stat-box">
          <span>Est. time left</span>
          <strong>${remainingFields.reduce((sum, step) => sum + (stepTimeMap[step.field] || 4), 0)} min</strong>
        </div>
      </div>
    </section>

    <section class="info-grid module-grid">
      <div class="panel fa-work-panel">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Current task</p>
            <h3>Institutional Methodology intake</h3>
          </div>
        </div>
        <p><strong>${currentStep ? currentStep.prompt : 'All IM steps are complete.'}</strong></p>
        <p>${currentStep ? currentStep.followUp : 'The baseline interview has been completed and can be reviewed with the campus aid team.'}</p>
        <div class="fa-step-progress">
          <div class="fa-progress-bar">
            <span style="width: ${interview.completion.percent}%"></span>
          </div>
          <small>${completedStepCount} complete · ${remainingStepCount} remaining</small>
        </div>
        <div class="award-pill-row fa-inline-pills">
          <span class="payment-pill">IM baseline</span>
          <span class="payment-pill">Document review</span>
          <span class="payment-pill">Aid packaging</span>
        </div>
      </div>

      <div class="panel fa-work-panel">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Checklist</p>
            <h3>Document tracking</h3>
          </div>
        </div>
        <ul class="fa-checklist">
          ${faqChecklist
            .map(
              (item) => `
                <li class="fa-checklist-item ${item.status === 'done' ? 'is-done' : ''}">
                  <span class="fa-checkmark">${item.status === 'done' ? '✓' : '•'}</span>
                  <div>
                    <strong>${item.label}</strong>
                    <small>${item.note}</small>
                  </div>
                </li>
              `,
            )
            .join('')}
        </ul>
      </div>

      <div class="panel fa-work-panel">
        <div class="section-heading">
          <div>
            <p class="eyebrow">System inbox</p>
            <h3>Decision mailbox</h3>
          </div>
        </div>
        <p><strong>Configured account:</strong> ${systemEmailConfig.mailbox}</p>
        <p><strong>Mode:</strong> ${systemEmailConfig.mode}</p>
        <p>${decisionSummary}</p>
        <div class="workflow-template-row fa-work-actions">
          <button type="button" class="secondary-button selected" data-fa-email-action="process">Process inbox</button>
        </div>
      </div>
    </section>

    <section class="panel fa-work-panel fa-wizard-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Dashboard</p>
          <h3>Running tasks</h3>
        </div>
      </div>

      <div class="fa-step-list">
        ${runningTasks
          .map(
            (task) => `
              <div class="fa-step-row is-current">
                <div class="fa-step-marker">•</div>
                <div class="fa-step-body">
                  <div class="fa-step-head">
                    <strong>${task.name}</strong>
                    <span>${task.state}</span>
                  </div>
                  <p>Owner: ${task.owner}</p>
                  <div class="fa-step-meta">
                    <span>Next run: ${task.nextRun}</span>
                  </div>
                </div>
              </div>
            `,
          )
          .join('')}
      </div>
    </section>

    <section class="info-grid module-grid">
      <div class="panel fa-work-panel">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Configuration</p>
            <h3>System settings</h3>
          </div>
        </div>
        <dl class="summary-list">
          <div>
            <dt>Internal email account</dt>
            <dd>${systemEmailConfig.mailbox}</dd>
          </div>
          <div>
            <dt>Email polling</dt>
            <dd>${systemEmailConfig.pollingIntervalMinutes} minutes</dd>
          </div>
          <div>
            <dt>FA provider endpoint</dt>
            <dd>${faProviderConfig.endpoint || 'Not configured'}</dd>
          </div>
          <div>
            <dt>Provider mode</dt>
            <dd>${faProviderConfig.mode}</dd>
          </div>
          <div>
            <dt>Scheduler cadence</dt>
            <dd>${buildInstitutionalAidSchedulerPlan({ studentId: user.id }).cadence}</dd>
          </div>
          <div>
            <dt>SIEM export</dt>
            <dd>${seimConfig.endpoint}</dd>
          </div>
          <div>
            <dt>Kubernetes cluster</dt>
            <dd>${k8sConfig.kubeConfig}</dd>
          </div>
        </dl>
      </div>

      <div class="panel fa-work-panel">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Operational status</p>
            <h3>Latest task health</h3>
          </div>
        </div>
        <ul class="policy-list compact-policy-list">
          <li>Success path: ${systemEmailConfig.mode === 'live' ? 'Monitoring active' : 'Mocked until configuration is set'}</li>
          <li>Provider feed: ${faProviderConfig.enabled ? 'Enabled and ready' : 'Disabled in configuration'}</li>
          <li>Decision queue: ${decisionInbox.length ? `${decisionInbox.length} messages available` : 'No new decisions yet'}</li>
          <li>IM intake: ${interview.completion.percent >= 100 ? 'Complete and ready for sign-off' : 'Awaiting further input'}</li>
          <li>SIEM export: ${seimExport.exported ? 'Outbound event queued' : 'No outbound export configured'}</li>
          <li>Kubernetes: ${k8sSummary.status === 'stable' ? 'All workloads ready' : 'Watchlist active'} (${k8sSummary.readyCount}/${k8sSummary.totalCount} ready)</li>
        </ul>
      </div>
    </section>

    <section class="panel fa-work-panel fa-wizard-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Wizard steps</p>
          <h3>Progress by step</h3>
        </div>
      </div>

      <div class="fa-step-list">
        ${faSteps
          .map(
            (step, index) => `
              <div class="fa-step-row ${step.status === 'done' ? 'is-done' : step.status === 'current' ? 'is-current' : ''}">
                <div class="fa-step-marker">${step.status === 'done' ? '✓' : step.status === 'current' ? '→' : step.status === 'skipped' ? '–' : index + 1}</div>
                <div class="fa-step-body">
                  <div class="fa-step-head">
                    <strong>${step.field.replace(/_/g, ' ')}</strong>
                    <span>${step.status === 'done' ? 'Completed' : step.status === 'current' ? 'In progress' : step.status === 'skipped' ? 'Skipped' : 'Pending'}</span>
                  </div>
                  <p>${step.prompt}</p>
                  <div class="fa-step-meta">
                    <span>${step.estimateMinutes} min</span>
                    <span>${step.status === 'done' ? 'answered' : step.status === 'skipped' ? 'deferred' : 'next up'}</span>
                  </div>
                </div>
              </div>
            `,
          )
          .join('')}
      </div>

      <div class="workflow-template-row fa-work-actions">
        <button type="button" class="secondary-button" data-fa-work-action="back">Go back</button>
        <button type="button" class="secondary-button" data-fa-work-action="skip">Skip step</button>
        <button type="button" class="secondary-button selected" data-fa-work-action="save">Save & resume</button>
      </div>
    </section>
  `
}
