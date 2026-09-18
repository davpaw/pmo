/** Cohort-based application-status correspondence with a simulation/sign-off gate. */

const STORAGE_KEY = 'highered-application-status-cohorts-v1'

export const APPLICATION_STATUS_VIEWS = Object.freeze([
  { id: 'builder', label: 'Status cohorts', description: 'Create a governed group from a current application state.' },
  { id: 'editor', label: 'Correspondence editor', description: 'Map approved cohort fields into a status template.' },
  { id: 'preview', label: 'Document preview', description: 'Inspect a populated sample before it enters workflow.' },
  { id: 'workflow', label: 'Simulation & sign-off', description: 'Prove the cohort and workflow before release.' },
])

export const APPLICATION_STATUS_OPTIONS = Object.freeze([
  { id: 'admitted', label: 'Admitted', count: 214, workflow: 'Offer and next steps', message: 'Your admission decision is available. Review your offer, aid information, and acceptance deadline.', next: 'Open the offer experience and start an advisor or aid question when needed.' },
  { id: 'accepted_offer', label: 'Accepted offer', count: 132, workflow: 'Enrollment handoff', message: 'Thank you for accepting your offer. Your matriculation checklist is ready.', next: 'Create enrollment readiness tasks without starting registration early.' },
  { id: 'waitlisted', label: 'Waitlisted', count: 36, workflow: 'Waitlist continuation', message: 'Your application remains active. We will share a clear update when capacity changes.', next: 'Preserve the application context and provide a transparent timing or alternate-path explanation.' },
  { id: 'denied', label: 'Denied', count: 178, workflow: 'Decision closure', message: 'Your admission decision is available. We can explain next options and reapplication timing where policy allows.', next: 'Close the current cycle respectfully; do not place the person in promotional follow-up without valid consent.' },
  { id: 'more_info', label: 'More information needed', count: 58, workflow: 'Completion request', message: 'We need one or more items before we can complete review. See the exact list and due date.', next: 'Open the missing-item checklist and retain the application in review.' },
  { id: 'withdrawn', label: 'Withdrawn', count: 19, workflow: 'Closure acknowledgement', message: 'Your withdrawal has been recorded. We will not take further action for this application cycle.', next: 'Suppress operational follow-up while preserving the audit record.' },
])

export const CORRESPONDENCE_TEMPLATE_FIELDS = Object.freeze([
  { key: 'first_name', label: 'Applicant first name', placeholder: '{{first_name}}', sample: 'Avery', source: 'Authorized application identity' },
  { key: 'application_status', label: 'Application status', placeholder: '{{application_status}}', sample: 'Admitted', source: 'Decision snapshot' },
  { key: 'program_label', label: 'School / program view', placeholder: '{{program_label}}', sample: 'Engineering', source: 'Cohort filter' },
  { key: 'decision_term', label: 'Decision term', placeholder: '{{decision_term}}', sample: 'Fall 2027', source: 'Term configuration' },
  { key: 'next_step', label: 'Next step', placeholder: '{{next_step}}', sample: 'Review your offer and acceptance deadline.', source: 'Status workflow' },
  { key: 'advisor_contact', label: 'Admissions contact', placeholder: '{{advisor_contact}}', sample: 'Admissions team', source: 'Assigned service route' },
])

const DEFAULT_SUBJECT = 'Your {{application_status}} decision for {{decision_term}}'
const DEFAULT_BODY = 'Hello {{first_name}},\n\nYour application status is {{application_status}} for {{program_label}}. {{next_step}}\n\nQuestions? Contact {{advisor_contact}}.'
const DEFAULT_STATE = Object.freeze({ view: 'builder', status: 'admitted', program: 'all', cohortName: '', createdCohort: '', templateSubject: DEFAULT_SUBJECT, templateBody: DEFAULT_BODY, editorTarget: 'body', simulated: false, signedOff: false, handoffPrepared: false })

const clampText = (value, limit = 70) => String(value || '').trim().slice(0, limit)
const clampDocumentText = (value, limit) => String(value || '').slice(0, limit)

export const normalizeApplicationStatusCohortState = (state = {}) => ({
  view: APPLICATION_STATUS_VIEWS.some((view) => view.id === state.view) ? state.view : DEFAULT_STATE.view,
  status: APPLICATION_STATUS_OPTIONS.some((option) => option.id === state.status) ? state.status : DEFAULT_STATE.status,
  program: ['all', 'engineering', 'nursing', 'business', 'arts'].includes(state.program) ? state.program : 'all',
  cohortName: clampText(state.cohortName),
  createdCohort: clampText(state.createdCohort),
  templateSubject: clampDocumentText(state.templateSubject || DEFAULT_SUBJECT, 180) || DEFAULT_SUBJECT,
  templateBody: clampDocumentText(state.templateBody || DEFAULT_BODY, 3000) || DEFAULT_BODY,
  editorTarget: ['subject', 'body'].includes(state.editorTarget) ? state.editorTarget : 'body',
  simulated: Boolean(state.simulated),
  signedOff: Boolean(state.simulated && state.signedOff),
  handoffPrepared: Boolean(state.simulated && state.signedOff && state.handoffPrepared),
})

const readState = () => {
  try { return normalizeApplicationStatusCohortState(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || '{}')) } catch { return normalizeApplicationStatusCohortState() }
}

const writeState = (state) => {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(normalizeApplicationStatusCohortState(state))) } catch { /* browser-scoped presentation state */ }
}

export const buildApplicationStatusCohort = (state = {}) => {
  const normalized = normalizeApplicationStatusCohortState(state)
  const status = APPLICATION_STATUS_OPTIONS.find((option) => option.id === normalized.status) || APPLICATION_STATUS_OPTIONS[0]
  const programMultiplier = normalized.program === 'all' ? 1 : normalized.program === 'engineering' ? 0.29 : normalized.program === 'nursing' ? 0.22 : normalized.program === 'business' ? 0.27 : 0.22
  const count = Math.max(3, Math.round(status.count * programMultiplier))
  const programLabel = normalized.program === 'all' ? 'All programs' : normalized.program === 'arts' ? 'Arts & sciences' : `${normalized.program.charAt(0).toUpperCase()}${normalized.program.slice(1)}`
  const defaultName = `${status.label} · ${programLabel}`
  const fieldValues = {
    first_name: 'Avery',
    application_status: status.label,
    program_label: programLabel,
    decision_term: 'Fall 2027',
    next_step: status.next,
    advisor_contact: 'Admissions team',
  }
  return { ...normalized, status, count, programLabel, cohortLabel: normalized.createdCohort || normalized.cohortName || defaultName, fieldValues }
}

export const populateCorrespondenceTemplate = (template = '', fieldValues = {}) => template.replace(/{{([a-z_]+)}}/g, (match, field) => fieldValues[field] || match)

const insertCorrespondenceField = (state, placeholder) => {
  if (!CORRESPONDENCE_TEMPLATE_FIELDS.some((field) => field.placeholder === placeholder)) return state
  const key = state.editorTarget === 'subject' ? 'templateSubject' : 'templateBody'
  return { ...state, [key]: `${state[key]}${state[key].endsWith(' ') ? '' : ' '}${placeholder}`, simulated: false, signedOff: false, handoffPrepared: false }
}

export const renderApplicationStatusCohorts = ({ escapeHtml }) => {
  const cohort = buildApplicationStatusCohort(readState())
  const builder = `
    <div class="application-status-controls"><label>Application status<select data-application-status-filter="status">${APPLICATION_STATUS_OPTIONS.map((status) => `<option value="${status.id}" ${cohort.status.id === status.id ? 'selected' : ''}>${escapeHtml(status.label)} · ${status.count}</option>`).join('')}</select></label><label>Program view<select data-application-status-filter="program">${[['all', 'All programs'], ['engineering', 'Engineering'], ['nursing', 'Nursing'], ['business', 'Business'], ['arts', 'Arts & sciences']].map(([value, label]) => `<option value="${value}" ${cohort.program === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label><label>Save cohort as<input maxlength="70" value="${escapeHtml(cohort.cohortName)}" placeholder="e.g. Admitted engineering cohort" data-application-status-name /></label><button type="button" class="primary-button" data-application-status-create>Create status cohort</button></div>
    <div class="application-status-summary"><article><strong>${cohort.count}</strong><span>people in this status cohort</span><small>${escapeHtml(cohort.status.label)} · ${escapeHtml(cohort.programLabel)}</small></article><article><strong>${escapeHtml(cohort.status.workflow)}</strong><span>next workflow</span><small>Decision context travels with the cohort.</small></article><article><strong>Transactional</strong><span>notification class</span><small>Status correspondence is policy-required; marketing opt-in does not suppress it.</small></article></div>
    <div class="application-status-next"><div><p class="eyebrow">Cohort action</p><h4>${escapeHtml(cohort.cohortLabel)}</h4><p>${escapeHtml(cohort.status.next)}</p></div><button type="button" class="secondary-button" data-application-status-view="editor">Edit correspondence</button></div>
  `
  const editor = `
    <div class="correspondence-editor-grid"><div class="correspondence-field-library"><div><p class="eyebrow">Approved cohort fields</p><h4>Map only known placeholders</h4><p>Choose a placement target, then add a field. Data resolves only when an authorized workflow renders the final document.</p></div><label>Place selected field in<select data-application-status-editor-target><option value="body" ${cohort.editorTarget === 'body' ? 'selected' : ''}>Document body</option><option value="subject" ${cohort.editorTarget === 'subject' ? 'selected' : ''}>Subject line</option></select></label>${CORRESPONDENCE_TEMPLATE_FIELDS.map((field) => `<button type="button" class="secondary-button" data-application-status-insert="${field.placeholder}"><span>${escapeHtml(field.label)}</span><code>${escapeHtml(field.placeholder)}</code></button>`).join('')}</div><div class="correspondence-document-editor"><label>Subject<input maxlength="180" value="${escapeHtml(cohort.templateSubject)}" data-application-status-template-subject /></label><label>Document body<textarea maxlength="3000" data-application-status-template-body>${escapeHtml(cohort.templateBody)}</textarea></label><div class="correspondence-editor-actions"><button type="button" class="secondary-button" data-application-status-view="preview">Preview populated document</button><button type="button" class="primary-button" data-application-status-view="workflow">Verify in workflow</button></div></div></div>
    <div class="correspondence-mapping-table">${CORRESPONDENCE_TEMPLATE_FIELDS.map((field) => `<article><code>${escapeHtml(field.placeholder)}</code><span>${escapeHtml(field.label)}</span><small>${escapeHtml(field.source)}</small></article>`).join('')}</div>
    <div class="application-status-note"><strong>Template edits reset verification.</strong><span>Changing a field, subject, or body creates a new draft that must be simulated and signed off again before it can be submitted for approval.</span></div>
  `
  const preview = `
    <div class="application-correspondence-preview"><div><p class="eyebrow">Populated sample · not a recipient record</p><h4>${escapeHtml(populateCorrespondenceTemplate(cohort.templateSubject, cohort.fieldValues))}</h4><p>${escapeHtml(populateCorrespondenceTemplate(cohort.templateBody, cohort.fieldValues)).replace(/\n/g, '<br />')}</p></div><span>${cohort.count} recipients in the proposed cohort</span></div>
    <div class="application-status-steps"><article><strong>1. Status receipt</strong><span>Publish the current decision and its effective term from the authoritative application record.</span></article><article><strong>2. Clear next step</strong><span>${escapeHtml(cohort.status.next)}</span></article><article><strong>3. Owned exception</strong><span>Missing contact route, language preference, or policy mismatch creates a staffed exception rather than a silent miss.</span></article></div>
    <div class="application-status-actions"><button type="button" class="secondary-button" data-application-status-view="editor">Return to editor</button><button type="button" class="primary-button" data-application-status-view="workflow">Verify in workflow</button></div>
    <div class="application-status-note"><strong>Preview only.</strong><span>The sample uses synthetic values. Names, addresses, individualized decision rationale, and final correspondence stay in the authorized approval workflow.</span></div>
  `
  const workflow = `
    <div class="application-simulation-summary"><div><p class="eyebrow">${cohort.simulated ? 'Simulation complete' : 'Simulation required'}</p><h4>${cohort.simulated ? 'The proposed cohort passed the correspondence safety checks.' : 'Verify the cohort before anyone signs off on outgoing correspondence.'}</h4><p>Simulation uses a snapshot of status, program, term, communication route, template version, and exception rules. It never sends a message or mutates an application.</p></div><span class="${cohort.simulated ? 'is-ready' : ''}">${cohort.simulated ? '5 checks passed' : 'Draft only'}</span></div>
    <div class="application-simulation-checks"><article><strong>Status integrity</strong><span>Every recipient still matches ${escapeHtml(cohort.status.label)} at the simulation snapshot.</span><em>${cohort.simulated ? 'Pass' : 'Pending'}</em></article><article><strong>Template and policy</strong><span>Approved message version and term-specific deadline resolve for the workflow.</span><em>${cohort.simulated ? 'Pass' : 'Pending'}</em></article><article><strong>Route and language</strong><span>Missing preferred route or required language service enters a staffed exception queue.</span><em>${cohort.simulated ? 'Pass' : 'Pending'}</em></article><article><strong>Lifecycle handoff</strong><span>${escapeHtml(cohort.status.workflow)} accepts the cohort without changing enrollment or registration state.</span><em>${cohort.simulated ? 'Pass' : 'Pending'}</em></article><article><strong>Suppression logic</strong><span>Transactional decision notices remain distinct from promotional campaigns and their opt-out lists.</span><em>${cohort.simulated ? 'Pass' : 'Pending'}</em></article></div>
    <div class="application-status-actions"><button type="button" class="secondary-button" data-application-status-simulate>${cohort.simulated ? 'Run simulation again' : 'Run cohort simulation'}</button><button type="button" class="${cohort.signedOff ? 'secondary-button selected' : 'primary-button'}" data-application-status-signoff ${cohort.simulated && !cohort.signedOff ? '' : 'disabled'}>${cohort.signedOff ? 'Operator sign-off recorded' : 'Sign off correspondence'}</button><button type="button" class="${cohort.handoffPrepared ? 'secondary-button selected' : 'primary-button'}" data-application-status-handoff ${cohort.signedOff && !cohort.handoffPrepared ? '' : 'disabled'}>${cohort.handoffPrepared ? 'Submitted for approval' : 'Submit to approval workflow'}</button></div>
    <div class="application-status-api"><code>POST /v1/admissions/status-cohorts/{cohortVersion}/correspondence-approval</code><span>Requires successful simulation, authorized sign-off, template version, status snapshot, placeholder mapping, and audit receipt. Approval does not deliver correspondence.</span></div>
  `
  const content = cohort.view === 'editor' ? editor : cohort.view === 'preview' ? preview : cohort.view === 'workflow' ? workflow : builder
  return `
    <section class="panel application-status-cohorts" data-application-status-cohorts>
      <div class="section-heading"><div><p class="eyebrow">Application status</p><h3>Turn a decision cohort into a trustworthy next step</h3><p>Create the status group, inspect student-facing correspondence, simulate it, then sign off before the workflow can prepare delivery.</p></div></div>
      <div class="application-status-tabs" role="tablist" aria-label="Application status cohort views">${APPLICATION_STATUS_VIEWS.map((view) => `<button type="button" role="tab" class="${cohort.view === view.id ? 'is-active' : ''}" aria-selected="${cohort.view === view.id}" data-application-status-view="${view.id}"><strong>${escapeHtml(view.label)}</strong><small>${escapeHtml(view.description)}</small></button>`).join('')}</div>
      <div class="application-status-window" role="tabpanel">${content}</div>
    </section>
  `
}

export const bindApplicationStatusCohorts = (renderApp) => {
  document.querySelectorAll('[data-application-status-view]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), view: button.dataset.applicationStatusView })
    renderApp()
  }))
  document.querySelectorAll('[data-application-status-filter]').forEach((control) => control.addEventListener('change', () => {
    writeState({ ...readState(), [control.dataset.applicationStatusFilter]: control.value, createdCohort: '', simulated: false, signedOff: false, handoffPrepared: false })
    renderApp()
  }))
  document.querySelectorAll('[data-application-status-name]').forEach((input) => input.addEventListener('input', () => {
    writeState({ ...readState(), cohortName: input.value, createdCohort: '', simulated: false, signedOff: false, handoffPrepared: false })
  }))
  document.querySelectorAll('[data-application-status-editor-target]').forEach((select) => select.addEventListener('change', () => {
    writeState({ ...readState(), editorTarget: select.value })
    renderApp()
  }))
  document.querySelectorAll('[data-application-status-template-subject], [data-application-status-template-body]').forEach((control) => control.addEventListener('input', () => {
    const state = readState()
    writeState({
      ...state,
      templateSubject: document.querySelector('[data-application-status-template-subject]')?.value ?? state.templateSubject,
      templateBody: document.querySelector('[data-application-status-template-body]')?.value ?? state.templateBody,
      simulated: false,
      signedOff: false,
      handoffPrepared: false,
    })
  }))
  document.querySelectorAll('[data-application-status-insert]').forEach((button) => button.addEventListener('click', () => {
    writeState(insertCorrespondenceField(readState(), button.dataset.applicationStatusInsert))
    renderApp()
  }))
  document.querySelectorAll('[data-application-status-create]').forEach((button) => button.addEventListener('click', () => {
    const state = readState()
    writeState({ ...state, createdCohort: state.cohortName || buildApplicationStatusCohort(state).cohortLabel, simulated: false, signedOff: false, handoffPrepared: false })
    renderApp()
  }))
  document.querySelectorAll('[data-application-status-simulate]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), simulated: true, signedOff: false, handoffPrepared: false })
    renderApp()
  }))
  document.querySelectorAll('[data-application-status-signoff]').forEach((button) => button.addEventListener('click', () => {
    if (readState().simulated) writeState({ ...readState(), signedOff: true })
    renderApp()
  }))
  document.querySelectorAll('[data-application-status-handoff]').forEach((button) => button.addEventListener('click', () => {
    const state = readState()
    if (state.simulated && state.signedOff) writeState({ ...state, handoffPrepared: true })
    renderApp()
  }))
}
