import { syncCampusIncidentToJira } from './integrations/jira-client.js'
import {
  CAMPUS_SCHOOL_PRESETS,
  getCampusVisualizerModel,
  buildCampusIncidentJiraMetadata,
  CAMPUS_VISUALIZER_MODEL,
  campusMapState,
} from './campus-map-model.js'
import { getActiveUser } from './schedule-catalog-state.js'
import { escapeHtml } from './recruiting-editors.js'

export const buildCampusMapAnswer = (state = campusMapState, campusModel = getCampusVisualizerModel(state.campusKey || 'pitt')) => {
  const normalized = String(state.queryText || '').toLowerCase()
  const user = getActiveUser()
  const canViewIncidents = user.roles.some((role) => ['staff', 'institution-admin', 'educator'].includes(role))
  const selectedIncident = canViewIncidents
    ? (campusModel.incidents || []).find((incident) => incident.id === state.selectedIncidentId) || (campusModel.incidents || [])[0]
    : null

  if (selectedIncident) {
    const incidentMeta = buildCampusIncidentJiraMetadata(selectedIncident)
  const jiraSyncModel = syncCampusIncidentToJira(selectedIncident)

    return {
      title: selectedIncident.title,
      summary: selectedIncident.summary,
      details: [
        `Current status: ${selectedIncident.status}`,
        `Location: ${selectedIncident.location}`,
        `Jira sync: ${incidentMeta.issueKey} • ${incidentMeta.syncStatus}`,
        `Dispatch: ${incidentMeta.dispatchStatus} • ${incidentMeta.dispatchOwner}`,
        `Jira endpoint: ${jiraSyncModel.response.mode === 'live' ? jiraSyncModel.response.endpoint : 'mock mode'}`,
      ],
      list: [
        { label: 'What happened', value: selectedIncident.summary },
        { label: 'Jira ticket', value: `${incidentMeta.issueKey} • ${incidentMeta.project}` },
        { label: 'Dispatch', value: `${incidentMeta.dispatchOwner} • ${incidentMeta.dispatchStatus}` },
        { label: 'Sync payload', value: jiraSyncModel.response.message },
        { label: 'Comms', value: selectedIncident.comms.join(' • ') },
        { label: 'People involved', value: selectedIncident.people.join(' • ') },
      ],
    }
  }

  if (normalized.includes('joe smith')) {
    return {
      title: 'Joe Smith is on the Oakland campus',
      summary: 'Joe Smith is currently in Hillman Library in the Oakland Core, which is the strongest location signal for his academic cohort on the Pittsburgh campus.',
      details: [
        'Current zone: Oakland Core',
        'Building: Hillman Library',
        'Status: Present on campus',
        'Recommended next action: route advisor text and map the student to their lab group',
      ],
      list: [
        { label: 'Person', value: 'Joe Smith' },
        { label: 'Location', value: 'Hillman Library' },
        { label: 'Campus', value: 'University of Pittsburgh, Oakland' },
      ],
    }
  }

  if ((normalized.includes('offer') && (normalized.includes('not accepted') || normalized.includes('haven\'t accepted') || normalized.includes('not yet accepted'))) || normalized.includes('offers that haven\'t accepted')) {
    return {
      title: 'Pitt prospects with offers not yet accepted',
      summary: 'Five prospects have active offers, but none have accepted yet. The densest unresolved cluster is centered around the Oakland admissions and student union routes.',
      details: [
        'Active unresolved offers: 5',
        'Action priority: follow up with admissions and SMS outreach within 48 hours',
        'Most likely to convert: students near the Oakland campus and in-state applicants',
      ],
      list: CAMPUS_VISUALIZER_MODEL.groupResults.map((person) => ({ label: person.name, value: `${person.location} • ${person.cohort}` })),
    }
  }

  if (normalized.includes('international') && normalized.includes('10 miles')) {
    return {
      title: 'International students in the 10-mile radius',
      summary: 'Three international students are within a 10-mile radius of the Oakland campus, with the strongest cluster near Posvar Hall and the east side of campus.',
      details: [
        'Visible international students: 3',
        'Travel pattern: local transit and roommate pickups',
        'Suggested intervention: Pitt shuttle and welcome SMS',
      ],
      list: [
        { label: 'Shreya Chen', value: 'Posvar Hall • 7.4 miles' },
        { label: 'Aditi Rao', value: 'Oakland West • 8.1 miles' },
        { label: 'Kofi Mensah', value: 'Student Union • 9.6 miles' },
      ],
    }
  }

  if (normalized.includes('pennsylvania') || normalized.includes('branch campus') || normalized.includes('pennsylvania branch')) {
    return {
      title: 'Admitted students across Pennsylvania branch campuses',
      summary: 'Pennsylvania applications are concentrated across Oakland, Johnstown, Greensburg, Bradford, Erie, and Harrisburg sites, with the strongest yield signal in in-state and regional community ties.',
      details: [
        'Visible admitted students: 12',
        'Yield readiness: medium to high',
        'Action: prioritize alumni calls and local follow-up at branch campuses',
      ],
      list: [
        { label: 'Pennsylvania cluster', value: '12 admitted students' },
        { label: 'Strongest route', value: 'Oakland and regional branch corridor' },
      ],
    }
  }

  return {
    title: 'Current Pitt cohort slice',
    summary: `The ${state.viewMode} view is showing the active ${state.cohort} cohort with a focus on the current University of Pittsburgh map query.`,
    details: [
      'Data hygiene passed',
      'Map slice is ready for a live route or follow-up action',
      'AI and direct UI can both drive the same result set',
    ],
    list: CAMPUS_VISUALIZER_MODEL.people.slice(0, 3).map((person) => ({ label: person.name, value: `${person.zone} • ${person.status}` })),
  }
}

export const renderCampusMapVisualizer = () => {
  const state = campusMapState
  const campusModel = getCampusVisualizerModel(state.campusKey || 'pitt')
  const user = getActiveUser()
  const canViewIncidents = user.roles.some((role) => ['staff', 'institution-admin', 'educator'].includes(role))
  const filteredIncidents = canViewIncidents
    ? (campusModel.incidents || []).filter((incident) => state.incidentSeverity === 'all' || incident.severity === state.incidentSeverity)
    : []
  const selectedIncident = filteredIncidents.find((incident) => incident.id === state.selectedIncidentId) || filteredIncidents[0] || null
  const incidentMeta = selectedIncident ? buildCampusIncidentJiraMetadata(selectedIncident) : null
  const jiraSyncModel = selectedIncident ? syncCampusIncidentToJira(selectedIncident) : null
  const answer = buildCampusMapAnswer(state, campusModel)
  const dispatchQueue = (campusModel.incidents || []).filter((incident) => Boolean(incident.dispatch)).map((incident) => {
    const metadata = buildCampusIncidentJiraMetadata(incident)
    const lastSyncedAt = state.lastJiraSyncByIncident?.[incident.id]

    return {
      id: incident.id,
      title: incident.title,
      issueKey: metadata.issueKey,
      status: metadata.dispatchStatus,
      owner: metadata.dispatchOwner,
      eta: metadata.dispatchEta,
      priority: metadata.priority,
      isSelected: selectedIncident?.id === incident.id,
      lastSyncedAt,
    }
  })
  const schoolOptions = Object.entries(CAMPUS_SCHOOL_PRESETS)
    .map(([key, config]) => `<option value="${key}" ${state.campusKey === key ? 'selected' : ''}>${config.label}</option>`)
    .join('')
  const viewButtons = campusModel.views
    .map(
      (view) => `
        <button type="button" class="secondary-button ${state.viewMode === view.value ? 'selected' : ''}" data-campus-view="${view.value}">
          ${view.label}
        </button>
      `,
    )
    .join('')
  const modeButtons = campusModel.queryModes
    .map(
      (mode) => `
        <button type="button" class="secondary-button ${state.queryMode === mode.value ? 'selected' : ''}" data-campus-query-mode="${mode.value}">
          ${mode.label}
        </button>
      `,
    )
    .join('')
  const cohortOptions = campusModel.cohorts
    .map((cohort) => `<option value="${cohort.value}" ${state.cohort === cohort.value ? 'selected' : ''}>${cohort.label}</option>`)
    .join('')
  const presetButtons = campusModel.presets
    .map((preset) => `<button type="button" class="secondary-button" data-campus-map-preset="${escapeHtml(preset)}">${preset}</button>`)
    .join('')

  const mapZoneMarkup = (campusModel.zones[state.viewMode] || campusModel.zones.campus)
    .map(
      (zone) => `
        <div class="campus-map-zone campus-zone-${zone.style}">
          <span class="campus-map-zone-label">${zone.label}</span>
          ${state.viewMode === 'campus' && Array.isArray(zone.buildings) && zone.buildings.length
            ? `<span class="campus-map-zone-buildings">${zone.buildings.join(' • ')}</span>`
            : ''}
        </div>
      `,
    )
    .join('')

  const markerMarkup = campusModel.people
    .filter((person) => {
      if (state.cohort === 'prospects') return person.status.includes('Offer')
      if (state.cohort === 'students') return !person.status.includes('Offer')
      if (state.cohort === 'international') return person.name === 'Shreya Chen' || person.name === 'Elena Gomez' || person.name === 'Mateo Silva' || person.name === 'Marcus Diaz'
      return true
    })
    .map(
      (person) => `
        <button type="button" class="campus-map-marker" style="left:${person.x}%; top:${person.y}%" data-campus-person="${escapeHtml(person.name)}">
          <span>${person.name}</span>
        </button>
      `,
    )
    .join('')

  const incidentMarkup = canViewIncidents
    ? filteredIncidents
      .map(
        (incident) => `
          <button type="button" class="campus-map-incident campus-map-incident-${incident.severity}" style="left:${incident.x}%; top:${incident.y}%" title="${escapeHtml(incident.title)}: ${escapeHtml(incident.location)}" data-campus-incident-id="${incident.id}">
            <span>${incident.type}</span>
          </button>
        `,
      )
      .join('')
    : ''

  const incidentDetailHtml = canViewIncidents && selectedIncident && incidentMeta
    ? `
      <div class="campus-incident-detail">
        <div class="campus-incident-header">
          <div>
            <p class="eyebrow">Security workflow</p>
            <h4>${selectedIncident.title}</h4>
          </div>
          <span class="campus-incident-severity campus-incident-severity-${selectedIncident.severity}">${selectedIncident.severity}</span>
        </div>
        <p>${selectedIncident.summary}</p>
        <div class="campus-incident-meta-grid">
          <div class="campus-incident-meta-item">
            <span>Jira issue</span>
            <strong>${incidentMeta.issueKey}</strong>
          </div>
          <div class="campus-incident-meta-item">
            <span>Status</span>
            <strong>${incidentMeta.status}</strong>
          </div>
          <div class="campus-incident-meta-item">
            <span>Assignee</span>
            <strong>${incidentMeta.assignee}</strong>
          </div>
          <div class="campus-incident-meta-item">
            <span>Dispatch</span>
            <strong>${incidentMeta.dispatchStatus}</strong>
          </div>
        </div>
        <div class="campus-incident-dispatch-list">
          <div class="campus-incident-dispatch-item">
            <strong>Sync</strong>
            <span>${incidentMeta.syncStatus} • ${incidentMeta.lastUpdated}</span>
          </div>
          <div class="campus-incident-dispatch-item">
            <strong>Owner</strong>
            <span>${incidentMeta.dispatchOwner} • ETA ${incidentMeta.dispatchEta}</span>
          </div>
          <div class="campus-incident-dispatch-item">
            <strong>Jira payload</strong>
            <span>${jiraSyncModel.response.mode === 'live' ? jiraSyncModel.response.endpoint : 'mock mode'} • ${jiraSyncModel.response.message}</span>
          </div>
          ${incidentMeta.linkedTickets.length ? `
            <div class="campus-incident-dispatch-item">
              <strong>Linked tickets</strong>
              <span>${incidentMeta.linkedTickets.join(' • ')}</span>
            </div>
          ` : ''}
        </div>
        <div class="campus-incident-actions-row">
          <button type="button" class="secondary-button" data-campus-jira-sync="${selectedIncident.id}">Sync to Jira</button>
          <button type="button" class="secondary-button" data-campus-jira-open="${selectedIncident.id}">Open issue</button>
        </div>
        <div class="campus-incident-action-list">
          ${selectedIncident.actions.map((action) => `
            <div class="campus-incident-action-item">
              <strong>${action.label}</strong>
              <span>${action.owner}</span>
              <em>${action.status}</em>
            </div>
          `).join('')}
        </div>
        <div class="campus-incident-timeline">
          ${selectedIncident.timeline.map((step) => `
            <div class="campus-incident-timeline-item">
              <span class="campus-incident-step-dot"></span>
              <div>
                <strong>${step.phase}</strong>
                <small>${step.time}</small>
              </div>
              <em>${step.status}</em>
            </div>
          `).join('')}
        </div>
      </div>
    `
    : ''

  const dispatchQueueHtml = dispatchQueue.length
    ? `
      <div class="campus-dispatch-board">
        <div class="campus-dispatch-header">
          <p class="eyebrow">Dispatch board</p>
          <h4>Jira-linked response queue</h4>
        </div>
        <div class="campus-dispatch-list">
          ${dispatchQueue.map((item) => `
            <button type="button" class="campus-dispatch-item ${item.isSelected ? 'selected' : ''}" data-campus-incident-id="${item.id}">
              <div>
                <strong>${item.title}</strong>
                <span>${item.issueKey} • ${item.status}</span>
              </div>
              <em>${item.owner} • ETA ${item.eta}</em>
              ${item.lastSyncedAt ? `<small>Last synced ${new Date(item.lastSyncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small>` : ''}
            </button>
          `).join('')}
        </div>
      </div>
    `
    : ''

  return `
    <section class="panel campus-map-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">LogMap starting point</p>
          <h3>Campus cohort map visualizer</h3>
        </div>
      </div>
      <div class="campus-visualizer-layout">
        <div class="campus-control-panel">
          <div class="campus-filter-group">
            <span class="filter-label">View</span>
            <div class="pill-row">${viewButtons}</div>
          </div>
          <div class="campus-filter-group">
            <span class="filter-label">Interaction</span>
            <div class="pill-row">${modeButtons}</div>
          </div>
          <label class="theme-switch">
            <span>School</span>
            <select data-campus-map-school>
              ${schoolOptions}
            </select>
          </label>
          <label class="theme-switch">
            <span>Cohort</span>
            <select data-campus-map-cohort>
              ${cohortOptions}
            </select>
          </label>
          ${canViewIncidents ? `
            <div class="campus-filter-group">
              <span class="filter-label">Incident severity</span>
              <div class="pill-row">
                ${['all', 'low', 'medium', 'high'].map((level) => `
                  <button type="button" class="secondary-button ${state.incidentSeverity === level ? 'selected' : ''}" data-campus-incident-filter="${level}">${level === 'all' ? 'All' : level}</button>
                `).join('')}
              </div>
            </div>
          ` : ''}
          <label class="workflow-prompt-label" for="campus-map-query">Ask a question</label>
          <textarea id="campus-map-query" data-campus-map-query rows="4">${escapeHtml(String(state.queryText || ''))}</textarea>
          <div class="workflow-template-row">${presetButtons}</div>
          <div class="campus-action-row">
            <button type="button" class="action-button" data-campus-map-run>Run query</button>
            <button type="button" class="secondary-button" data-campus-voice-button>Use voice</button>
          </div>
        </div>

        <div class="campus-map-stage">
          <div class="campus-map-viewport campus-view-${state.viewMode}">
            <div class="campus-map-surface">${mapZoneMarkup}</div>
            <div class="campus-map-markers">${incidentMarkup}${markerMarkup}</div>
          </div>
          <div class="campus-result-card">
            <h4>${answer.title}</h4>
            <p>${answer.summary}</p>
            <ul class="policy-list compact-policy-list">
              ${answer.details.map((detail) => `<li>${detail}</li>`).join('')}
            </ul>
            <div class="campus-result-list">
              ${answer.list.map((item) => `<div><strong>${item.label}</strong><span>${item.value}</span></div>`).join('')}
            </div>
            ${incidentDetailHtml}
            ${dispatchQueueHtml}
          </div>
        </div>
      </div>
    </section>
  `
}
