import { renderCatalogMarketplace } from './catalog-marketplace.js'
import { getQueryCatalogRuntimeConfig } from './services/query-catalog-service.js'
import {
  academicsWorkspaceModel,
  aiInteractionModel,
  courseCatalogModel,
  friendCourseSharingModel,
  pointOfViewCatalog,
  advisingModel,
} from './portal-data.js'
import { buildPeerCourseOverlayModel, renderPeerScheduleCalendar, renderPeerScheduleVenn } from './student-portal-model.js'
import {
  getCatalogWorkbenchState,
  getCatalogQueryState,
  buildCatalogRagAnswer,
  buildCatalogSchedulePlanner,
} from './catalog-workbench-state.js'
import {
  renderObjectBadges,
  renderClassTypeCards,
  renderPointOfViewCards,
  renderMetricCards,
  renderPillRow,
  renderSchedulePreferenceEditor,
  renderScheduleBEditEditor,
  renderFriendCourseAssistant,
} from './render-helpers.js'
import { escapeHtml, renderListItems } from './recruiting-editors.js'
import {
  getActiveRolesLabel,
  renderSummaryList,
  renderWorkspaceSection,
  renderRulesEngineSection,
  renderModuleProjectSection,
} from './student-domain.js'

export const renderAcademicsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const progressHtml = renderMetricCards(academicsWorkspaceModel.progressSummary, 'academics-summary-card', 'academics-summary-label')
  const decisionHtml = renderListItems(academicsWorkspaceModel.decisionQuestions)
  const advisingQueueHtml = renderListItems(academicsWorkspaceModel.advisingQueues)
  const planningSignalHtml = renderPillRow(academicsWorkspaceModel.planningSignals)
  const advisingWorkflowSummaryHtml = renderMetricCards(academicsWorkspaceModel.advisingWorkflowSummary, 'academics-summary-card', 'academics-summary-label')
  const completionModelHtml = academicsWorkspaceModel.completionModels
    .map(
      (model) => `
        <article class="catalog-card">
          <h4>${model.label}</h4>
          <p>${model.description}</p>
        </article>
      `,
    )
    .join('')
  const learnerProgressViewHtml = renderListItems(academicsWorkspaceModel.learnerProgressViews)
  const planningPolicyHtml = renderListItems(academicsWorkspaceModel.planningPolicies)
  const educatorToolHtml = renderListItems(academicsWorkspaceModel.educatorTools)
  const catalogSignalHtml = renderListItems(academicsWorkspaceModel.catalogSignals)
  const peerQuestionHtml = renderListItems(friendCourseSharingModel.studentQuestions)
  const peerTrustHtml = renderListItems(friendCourseSharingModel.trustModel)
  const friendAiHtml = renderFriendCourseAssistant(user)
  const peerOverlayModel = buildPeerCourseOverlayModel()
  const peerCalendarOverlayHtml = renderPeerScheduleCalendar(peerOverlayModel)
  const peerVennOverlayHtml = renderPeerScheduleVenn(peerOverlayModel)
  const peerShareCardsHtml = friendCourseSharingModel.friendGroups
    .map(
      (group) => `
        <article class="catalog-card peer-course-card">
          <div class="object-card-top">
            <h4>${group.name}</h4>
            <span>${group.status}</span>
          </div>
          <div class="friend-overlap-row">
            ${group.overlap.map((course) => `<span class="payment-pill">${course}</span>`).join('')}
          </div>
          <div class="friend-member-list">
            ${group.members
              .map(
                (member) => `
                  <div class="friend-member-row">
                    <div>
                      <strong>${member.name}</strong>
                      <small>${member.program}</small>
                    </div>
                    <div class="friend-member-meta">
                      <span>${member.consent}</span>
                      ${member.overlap ? '<em>Same course overlap</em>' : '<em>No overlap</em>'}
                    </div>
                  </div>
                `,
              )
              .join('')}
          </div>
          <div class="course-catalog-actions">
            <button type="button" class="secondary-button selected" data-friend-share-action="request" data-friend-share-target="${group.id}" data-friend-share-name="${group.name}">Request access</button>
            <button type="button" class="secondary-button" data-friend-share-action="share" data-friend-share-target="${group.id}" data-friend-share-name="${group.name}">Share my classes</button>
          </div>
        </article>
      `,
    )
    .join('')
  const catalogFacetHtml = renderPillRow(courseCatalogModel.searchFacets)
  const catalogAttributeHtml = renderPillRow(courseCatalogModel.sectionAttributes)
  const versioningHtml = renderListItems(courseCatalogModel.versioningPrinciples)
  const rulesEngineHtml = renderListItems(courseCatalogModel.rulesEngineChecks)
  const scheduleViewHtml = renderListItems(courseCatalogModel.scheduleViews)
  const classTypeHtml = renderClassTypeCards()
  const aiChannels = renderPillRow(aiInteractionModel.channels)
  const advisingModes = renderPillRow(advisingModel.modes)
  const advisingChannels = renderPillRow(advisingModel.channels)
  const advisingWorkflowSignalHtml = renderPillRow(academicsWorkspaceModel.advisingWorkflowSignals)
  const advisingAuthoringPromptHtml = renderListItems(academicsWorkspaceModel.advisingAuthoringPrompts)
  const advisingAiInferenceHtml = renderListItems(academicsWorkspaceModel.advisingAiInferences)
  const advisingBranchHtml = renderListItems(academicsWorkspaceModel.advisingBranches)
  const advisingSessionArtifactHtml = renderListItems(academicsWorkspaceModel.advisingSessionArtifacts)
  const advisingFollowupTimerHtml = renderListItems(academicsWorkspaceModel.advisingFollowupTimers)
  const advisingWorkflowStepHtml = academicsWorkspaceModel.advisingFlowSteps
    .map(
      (step) => `
        <article class="catalog-card">
          <h4>${step.label}</h4>
          <p><strong>${step.type}</strong></p>
          <p>${step.note}</p>
        </article>
      `,
    )
    .join('')
  const advisingWorkflowScenarioHtml = academicsWorkspaceModel.advisingWorkflowScenarios
    .map(
      (scenario) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${scenario.label}</h4>
            <span>${scenario.status}</span>
          </div>
          <p>${escapeHtml(scenario.note)}</p>
        </article>
      `,
    )
    .join('')
  const advisingExecutionHistoryHtml = academicsWorkspaceModel.advisingExecutionHistory
    .map(
      (entry) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${entry.step}</h4>
            <span>${entry.status}</span>
          </div>
          <p><strong>${entry.trigger}</strong></p>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('')
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student',
  })
  const catalogWorkbenchState = getCatalogWorkbenchState(user.id, user)
  const catalogWorkbenchAnswer = buildCatalogRagAnswer(user, catalogWorkbenchState)
  const catalogQueryConfig = getQueryCatalogRuntimeConfig()
  const catalogQueryState = getCatalogQueryState(user.id)
  const liveCatalogResults = catalogQueryState.status === 'success' ? catalogQueryState.results : []
  const hasLiveCatalogResponse = catalogQueryState.status === 'success'
  const catalogEvidenceStatus = catalogQueryState.status === 'loading'
    ? 'Query is retrieving authorized catalog evidence…'
    : catalogQueryState.status === 'error'
      ? catalogQueryState.error
      : hasLiveCatalogResponse
        ? `Query returned ${liveCatalogResults.length} cited passage${liveCatalogResults.length === 1 ? '' : 's'} from ${catalogQueryState.documents} catalog document${catalogQueryState.documents === 1 ? '' : 's'}.`
        : catalogQueryConfig.configured
          ? 'Ready to retrieve cited catalog evidence through the platform.'
          : 'Demo evidence is shown until catalog retrieval is connected through the platform.'
  const catalogAnswerView = hasLiveCatalogResponse ? {
    answer: `Query found ${liveCatalogResults.length} catalog source${liveCatalogResults.length === 1 ? '' : 's'} for “${catalogQueryState.query}”.`,
    recommendation: 'Review the cited source passages below. Catalog discovery does not confirm a section, seat, registration eligibility, or a final degree-audit result.',
    matchedCourses: [],
    ruleMatches: liveCatalogResults.flatMap((result) => result.matchedTokens || []).slice(0, 4),
  } : catalogWorkbenchAnswer
  const catalogSchedulePlanner = buildCatalogSchedulePlanner(user)
  const catalogRoleOptionsHtml = Object.entries(pointOfViewCatalog)
    .map(
      ([roleKey, roleProfile]) => `
        <option value="${roleKey}" ${catalogWorkbenchState.roleKey === roleKey ? 'selected' : ''}>${roleProfile.label}</option>
      `,
    )
    .join('')
  const catalogPromptButtonsHtml = catalogWorkbenchAnswer.suggestedPrompts
    .map(
      (prompt) => `
        <button type="button" class="secondary-button" data-catalog-rag-prompt="${escapeHtml(prompt)}">${prompt}</button>
      `,
    )
    .join('')
  const catalogRagCitationCardsHtml = (hasLiveCatalogResponse ? liveCatalogResults.map((result) => ({
    title: result.docTitle || result.docId || 'Catalog source',
    kind: result.reference || result.sourceLabel || 'Source passage',
    summary: String(result.text || 'No preview returned.').slice(0, 700),
    citation: `${result.docId || 'catalog'} · v${result.version || 'current'}`,
    detail: result.matchedTokens?.length ? `Matched: ${result.matchedTokens.join(', ')}` : 'Retrieved by Query catalog search.',
  })) : catalogWorkbenchAnswer.topDocs)
    .map(
      (doc) => `
        <article class="catalog-card catalog-rag-citation-card">
          <div class="object-card-top">
            <h4>${escapeHtml(doc.title)}</h4>
            <span>${escapeHtml(doc.kind)}</span>
          </div>
          <p>${escapeHtml(doc.summary)}</p>
          <p><strong>Citation</strong> ${escapeHtml(doc.citation)}</p>
          <p>${escapeHtml(doc.detail)}</p>
        </article>
      `,
    )
    .join('') || '<p>No catalog passages matched this question. Try a course code, subject, or topic.</p>'
  const catalogScheduleAttemptsHtml = catalogSchedulePlanner.scheduleOptions
    .map(
      (schedule) => `
        <article class="catalog-card schedule-attempt-card">
          <div class="object-card-top">
            <h4>${schedule.label}</h4>
            <span>${schedule.status}</span>
          </div>
          <p><strong>${schedule.fit}</strong> · ${schedule.risk}</p>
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
  const catalogCourses = courseCatalogModel.getCatalogCoursesForUser(user)
  const catalogMarketplaceHtml = renderCatalogMarketplace({
    user,
    courses: courseCatalogModel.catalogCourses,
    state: catalogWorkbenchState,
    escapeHtml,
  })
  const periodPills = renderPillRow(courseCatalogModel.academicPeriods.map((period) => period.label))
  const catalogVersionHtml = courseCatalogModel.catalogVersions
    .map(
      (version) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${version.label}</h4>
            <span>${version.id}</span>
          </div>
          <p>${version.summary}</p>
          <small>${new Date(version.timestamp).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })} · ${version.updatedBy}</small>
        </article>
      `,
    )
    .join('')
  const catalogCardsHtml = catalogCourses
    .map(
      (course) => `
        <article class="catalog-card course-catalog-card">
          <div class="object-card-top">
            <h4>${course.code}</h4>
            <span>${course.status}</span>
          </div>
          <h5>${course.title}</h5>
          <div class="course-catalog-meta">
            <span>${course.subject}</span>
            <span>${course.credits} credits</span>
            <span>${course.format}</span>
          </div>
          <p>${course.notes}</p>
          <div class="course-catalog-detail-grid">
            <div><strong>Instructor</strong><span>${course.instructor}</span></div>
            <div><strong>Schedule</strong><span>${course.schedule}</span></div>
            <div><strong>Seats</strong><span>${course.seats} open</span></div>
            <div><strong>Version</strong><span>${course.version}</span></div>
          </div>
          <div class="course-catalog-tags">
            ${course.tags.map((tag) => `<span>${tag}</span>`).join('')}
          </div>
          <div class="course-catalog-actions">
            <button type="button" class="secondary-button selected">Add</button>
            <button type="button" class="secondary-button">Replace</button>
            <button type="button" class="secondary-button">Different time</button>
          </div>
        </article>
      `,
    )
    .join('')
  const coverageCardsHtml = courseCatalogModel.coverageViews
    .map(
      (view) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${view.subject}</h4>
            <span>${view.coverage}</span>
          </div>
          <p><strong>${view.enrollment}</strong> section usage</p>
          <p>${view.note}</p>
        </article>
      `,
    )
    .join('')

  return `
    <section class="domain-hero module-hero academics-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="academics-summary-grid">
      ${progressHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel academics-panel-block">
        <h3>Student decision support</h3>
        <ul class="policy-list compact-policy-list">${decisionHtml}</ul>
      </div>
      <div class="panel academics-panel-block">
        <h3>Planning signals</h3>
        ${planningSignalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'academics-workspace-panel',
      eyebrow: 'Completion design',
      title: 'Configurable planning and progress models',
      contentHtml: `
        <div class="catalog-grid compact-catalog-grid">
          ${completionModelHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel academics-panel-block">
            <h3>Progress behavior</h3>
            <ul class="policy-list compact-policy-list">${learnerProgressViewHtml}</ul>
          </div>
          <div class="panel academics-panel-block">
            <h3>Planning rules</h3>
            <ul class="policy-list compact-policy-list">${planningPolicyHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'academics-workspace-panel',
      blockClass: 'academics-panel-block',
      moduleKey: 'academics',
      title: 'Reusable progress-resolution engine',
      context: 'Resolve student progress using the same ordered-rule approach, but aim it at requirement satisfaction, eligibility, and intervention triggers instead of pricing.',
    })}

    ${catalogMarketplaceHtml}

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Peer course visibility</p>
          <h3>Students ask: “Which classes are my friends taking?”</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Student use cases</h3>
          <ul class="policy-list compact-policy-list">${peerQuestionHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>Permission model</h3>
          <ul class="policy-list compact-policy-list">${peerTrustHtml}</ul>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${peerShareCardsHtml}
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Calendar overlay map</h3>
          <p>Weekly schedule overlays show where your classes and confirmed friend schedules align.</p>
          ${peerCalendarOverlayHtml}
        </div>
        <div class="panel academics-panel-block">
          <h3>Venn overlap map</h3>
          <p>Set overlap makes it easy to see which course combinations are shared before registration.</p>
          ${peerVennOverlayHtml}
        </div>
      </div>
      <div class="panel academics-panel-block peer-assistant-panel">
        <h3>AI answer in conversation</h3>
        ${friendAiHtml}
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Course catalog</p>
          <h3>Versioned, time-aware course options for the right student</h3>
        </div>
      </div>
      <div class="course-catalog-toolbar">
        <div class="course-catalog-search">
          <label>Search catalog</label>
          <input type="text" value="${user.academicProfile?.program || 'Nursing'} focus" aria-label="Search catalog" />
        </div>
        <div class="course-catalog-filters">
          ${periodPills}
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Eligible student list</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${catalogCardsHtml}
          </div>
        </div>
        <div class="panel academics-panel-block">
          <h3>Catalog versioning</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${catalogVersionHtml}
          </div>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Coverage &amp; capacity</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${coverageCardsHtml}
          </div>
        </div>
        <div class="panel academics-panel-block">
          <h3>Student task patterns</h3>
          <ul class="policy-list compact-policy-list">
            <li>Replace a class at the same time or with a different instructor.</li>
            <li>Drop/add only if the replacement keeps the major sequence valid.</li>
            <li>Use a suggested list instead of exposing the entire catalog.</li>
            <li>Expose whole-catalog views only to deans, provosts, and schedulers.</li>
          </ul>
        </div>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Catalog RAG assistant</p>
          <h3>Ask the catalog in a role and keep the answer grounded</h3>
        </div>
      </div>
      <div class="course-catalog-toolbar ai-catalog-toolbar">
        <div class="course-catalog-search">
          <label>Role lens</label>
          <select data-catalog-rag-role>
            ${catalogRoleOptionsHtml}
          </select>
        </div>
        <div class="course-catalog-search catalog-rag-query-shell">
          <label>Ask the catalog</label>
          <textarea data-catalog-rag-query rows="4" aria-label="Ask the catalog">${escapeHtml(catalogWorkbenchState.queryText)}</textarea>
        </div>
      </div>
      <div class="catalog-rag-prompt-row">
        ${catalogPromptButtonsHtml}
        <button type="button" class="primary-button" data-submit-catalog-query ${catalogQueryState.status === 'loading' ? 'disabled' : ''}>${catalogQueryState.status === 'loading' ? 'Searching Query…' : 'Search Query catalog'}</button>
        <button type="button" class="secondary-button" data-reset-catalog-rag="${user.id}">Reset query</button>
      </div>
      <p class="catalog-query-service-status ${catalogQueryState.status === 'error' ? 'is-error' : ''}" role="status">${escapeHtml(catalogEvidenceStatus)}</p>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>${hasLiveCatalogResponse ? 'Query evidence' : 'Catalog guidance'}</h3>
          <p>${escapeHtml(catalogAnswerView.answer)}</p>
          <p>${escapeHtml(catalogAnswerView.recommendation)}</p>
          <div class="catalog-rag-meta">
            ${renderPillRow([
              catalogWorkbenchAnswer.roleProfile.label,
              hasLiveCatalogResponse ? 'Query REST retrieval' : catalogWorkbenchAnswer.roleProfile.audience,
              `${catalogAnswerView.matchedCourses.length} course match${catalogAnswerView.matchedCourses.length === 1 ? '' : 'es'}`,
              `${catalogAnswerView.ruleMatches.length} ${hasLiveCatalogResponse ? 'terms matched' : 'rules cited'}`,
            ])}
          </div>
          <ul class="policy-list compact-policy-list">${renderListItems(catalogAnswerView.ruleMatches)}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>${hasLiveCatalogResponse ? 'Query citations' : 'Demo citations'}</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${catalogRagCitationCardsHtml}
          </div>
        </div>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Schedule planner</p>
          <h3>Generate three attempts against the registration rules</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Schedule parameters</h3>
          <p>Use the current student schedule preferences as hard constraints, then let the rules engine rank the three attempts.</p>
          ${renderSchedulePreferenceEditor(user)}
        </div>
        <div class="panel academics-panel-block">
          <h3>Draft Schedule B edits</h3>
          <p>Adjust the fallback schedule and re-check how the selection shifts.</p>
          ${renderScheduleBEditEditor(user)}
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Registration rules in force</h3>
          <ul class="policy-list compact-policy-list">${renderListItems(catalogSchedulePlanner.registrationRules)}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>Planner summary</h3>
          <p>${catalogSchedulePlanner.summary}</p>
          ${catalogSchedulePlanner.scheduleDecision ? `<ul class="policy-list compact-policy-list">${renderListItems(catalogSchedulePlanner.scheduleDecision.explanation)}</ul>` : ''}
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${catalogScheduleAttemptsHtml}
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Catalog architecture</p>
          <h3>Searchable, expandable, and version-safe course supply</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Search and section facets</h3>
          ${catalogFacetHtml}
          ${catalogAttributeHtml}
        </div>
        <div class="panel academics-panel-block">
          <h3>Versioning principles</h3>
          <ul class="policy-list compact-policy-list">${versioningHtml}</ul>
        </div>
      </div>
      <div class="panel academics-panel-block">
        <h3>Catalog behavior signals</h3>
        <ul class="policy-list compact-policy-list">${catalogSignalHtml}</ul>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Advising model</p>
          <h3>Advisor-led and self-service planning</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Advising channels</h3>
          <p>${item.advisingContext.emphasis}</p>
          ${advisingModes}
          ${advisingChannels}
        </div>
        <div class="panel academics-panel-block">
          <h3>Advising queue</h3>
          <ul class="policy-list compact-policy-list">${advisingQueueHtml}</ul>
        </div>
      </div>
      <section class="academics-summary-grid">
        ${advisingWorkflowSummaryHtml}
      </section>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Advising workflow signals</h3>
          ${advisingWorkflowSignalHtml}
        </div>
        <div class="panel academics-panel-block">
          <h3>Author in plain English</h3>
          <ul class="policy-list compact-policy-list">${advisingAuthoringPromptHtml}</ul>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>What AI should infer</h3>
          <ul class="policy-list compact-policy-list">${advisingAiInferenceHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>Branch logic</h3>
          <ul class="policy-list compact-policy-list">${advisingBranchHtml}</ul>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${advisingWorkflowStepHtml}
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Session artifacts</h3>
          <ul class="policy-list compact-policy-list">${advisingSessionArtifactHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>Follow-up timing</h3>
          <ul class="policy-list compact-policy-list">${advisingFollowupTimerHtml}</ul>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Execution history preview</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${advisingExecutionHistoryHtml}
          </div>
        </div>
        <div class="panel academics-panel-block">
          <h3>Common workflow outcomes</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${advisingWorkflowScenarioHtml}
          </div>
        </div>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Instructional supply</p>
          <h3>Dynamic schedules, rooms, and section fit</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <p>${item.schedulingContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${scheduleViewHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>Rules engine before seat assignment</h3>
          <ul class="policy-list compact-policy-list">${rulesEngineHtml}</ul>
        </div>
      </div>
      <div class="panel academics-panel-block">
        <h3>Supported class structures</h3>
        <div class="schedule-grid compact-schedule-grid">
          ${classTypeHtml}
        </div>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Educator support</p>
          <h3>Teaching and student communication tools</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Faculty assistance</h3>
          <p>${item.educatorContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${educatorToolHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>AI and self-service</h3>
          ${aiChannels}
          <ul class="policy-list compact-policy-list">${aiInteractionModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')}</ul>
        </div>
      </div>
    </section>

    ${renderModuleProjectSection({
      sectionClass: 'academics-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power the catalog, advising, and classroom experience',
    })}

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Points of view</p>
          <h3>Planning and advising questions</h3>
        </div>
      </div>
      <div class="pov-grid compact-pov-grid">
        ${renderPointOfViewCards(item.pointOfViews)}
      </div>
    </section>
  `
}
