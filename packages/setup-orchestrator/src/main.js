import { atlasAccessSetupAdapter } from './atlas-setup.js'
import {accessPolicySetupAdapter} from './access-policy-adapter.js'
import { institutionSetupAdapter } from './institution-adapter.js'
import { workflowSetupAdapter } from './workflow-adapter.js'
import { retentionSetupAdapter, RETENTION_SETUP_GUIDE } from './retention-adapter.js'
import { policyCatalogSetupAdapter } from './policy-catalog-adapter.js'
import { pmoUpstreamSetupAdapter, PMO_UPSTREAM_ROTATION } from './pmo-upstream-adapter.js'
import { solverSetupAdapter, SOLVER_ROTATION } from './solver-adapter.js'
import { campusConnectionsSetupAdapter } from './campus-connections-adapter.js'
import { lmsGradesSetupAdapter } from './lms-grades-adapter.js'
import { OUTBOX_ROTATION, outboxSetupAdapter } from './outbox-adapter.js'
import { NOTIFY_ROTATION, notificationsSetupAdapter } from './notifications-adapter.js'
import { remindersSetupAdapter } from './reminders-adapter.js'
import { signOutSetupAdapter } from './signout-adapter.js'
import { campusTimeZoneSetupAdapter } from './campus-time-zone-adapter.js'
import { registrationCalendarSetupAdapter } from './registration-calendar-adapter.js'
import { requestTypesSetupAdapter } from './request-types-adapter.js'
import '@highered/shared-personalization/tokens.css'
import { promptFormHtml } from './prompt-form.js'
import './style.css'
import { escapeHtml, html, raw, toHtml } from '@highered/shared-ui'
import { catalogSetupAdapter, getNextSetupPrompt } from './catalog-adapter.js'
import { schedulerSetupAdapter } from './scheduler-adapter.js'
import { feedbackSetupAdapter } from './feedback-adapter.js'
import { edfiSetupAdapter, EDFI_ROTATION } from './edfi-adapter.js'
import { pmoAgentSetupAdapter } from './pmo-agent-adapter.js'
import { signInSetupAdapter } from './sign-in-adapter.js'
import { passkeySetupAdapter } from './passkey-adapter.js'
import { ltiSetupAdapter } from './lti-adapter.js'
import { stepUpSetupAdapter } from './step-up-adapter.js'
import { aiRouterSetupAdapter } from './ai-router-adapter.js'
import { modelAgreementsSetupAdapter } from './model-agreements-adapter.js'
import { queryRetrievalSetupAdapter } from './query-retrieval-adapter.js'
import { databaseSetupAdapter } from './database-adapter.js'
import { certificateSetupAdapter } from './certificate-adapter.js'
import { reportsSetupAdapter } from './reports-adapter.js'
import { auditKeySetupAdapter } from './audit-adapter.js'
import { recordEncryptionSetupAdapter } from './record-encryption-adapter.js'
import { columnProtectionSetupAdapter } from './column-protection-adapter.js'
import { auditCheckpointSetupAdapter } from './audit-checkpoint-adapter.js'
import { resolveInstitutionPolicyData } from '../../../src/contracts/front-door-policies.js'
import { policyDataSetupAdapter } from './policy-data-adapter.js'
import { createBrowserInstallationRegistry } from './installation-registry.js'
import { readPlanInputs, renderPlanView } from './plan-view.js'
import { createImportScreen } from './import-screen.js'
import {
  activateSetupRun,
  answerSetupPrompt,
  assessSetupReadiness,
  beginDetection,
  createBrowserSetupRunStore,
  createSetupRun,
  installSetupModules,
  setModuleConfiguration,
  selectSetupModule,
} from './setup-run.js'

const app = document.querySelector('#app')
const store = createBrowserSetupRunStore()
const installationRegistry = createBrowserInstallationRegistry()
let run = store.loadAll()[0] || beginDetection(createSetupRun({ selectedModules: ['institution', 'catalog'] }), {
  detections: { catalogSourceAvailable: false, schedulerAvailable: false },
})
let notice = ''

const persist = () => store.save(run)
const readinessLabel = () => run.state.replaceAll('_', ' ')

let planInputs = {}

const importScreen = createImportScreen({
  app,
  nav: html`<nav class="setup-nav"><a href="#">Catalog setup</a> · <a href="#plan">New customer plan</a></nav>`,
})

const renderPlan = () => {
  app.innerHTML = toHtml(html`<nav class="setup-nav"><a href="#">Catalog setup</a> · <a href="#import">Load data</a></nav>${renderPlanView(planInputs)}`)
  document.querySelector('[data-action="plan-inputs"]')?.addEventListener('submit', (event) => {
    event.preventDefault()
    planInputs = readPlanInputs(event.currentTarget)
    renderPlan()
  })
}

const render = () => {
  if (location.hash === '#plan') return renderPlan()
  if (location.hash === '#import') return importScreen.render()
  const adapters = [institutionSetupAdapter, atlasAccessSetupAdapter, workflowSetupAdapter, accessPolicySetupAdapter, policyCatalogSetupAdapter, retentionSetupAdapter, pmoUpstreamSetupAdapter, solverSetupAdapter, catalogSetupAdapter, schedulerSetupAdapter, feedbackSetupAdapter, pmoAgentSetupAdapter, signInSetupAdapter, passkeySetupAdapter, ltiSetupAdapter, stepUpSetupAdapter, aiRouterSetupAdapter, modelAgreementsSetupAdapter, queryRetrievalSetupAdapter, databaseSetupAdapter, certificateSetupAdapter, reportsSetupAdapter, auditKeySetupAdapter, recordEncryptionSetupAdapter, columnProtectionSetupAdapter, auditCheckpointSetupAdapter, policyDataSetupAdapter, edfiSetupAdapter, outboxSetupAdapter, notificationsSetupAdapter, remindersSetupAdapter, lmsGradesSetupAdapter, campusTimeZoneSetupAdapter, signOutSetupAdapter, registrationCalendarSetupAdapter, requestTypesSetupAdapter]
  const prompt = getNextSetupPrompt(run, adapters)
  const catalogReadiness = run.moduleReadiness.catalog
  const selectedModuleLabels = run.selectedModules.map((moduleId) => adapters.find((adapter) => adapter.id === moduleId)?.title || moduleId).join(' + ')
  app.innerHTML = toHtml(html`
    <nav class="setup-nav"><a href="#plan">New customer plan</a> · <a href="#import">Load data</a></nav>
    <section class="setup-shell">
      <header>
        <p class="eyebrow">Institution setup</p>
        <h1>Set up what matters first</h1>
        <button type="button" data-action="campus-connections">Connect campus feeds and delivery</button>
        <button type="button" data-action="outbox-setup">Connect the approved action outbox</button>
        <button type="button" data-action="notifications-setup">Connect approval notifications</button>
        <p class="muted">Your progress is saved automatically. Configure the selected modules one decision at a time.</p>
        <button type="button" data-action="institution-setup">Record institution identity</button>
      </header>

      <button type="button" data-action="workflow-setup">Configure workflow governance</button>
      <button type="button" data-action="edfi-setup">Configure Ed-Fi SIS connection</button>
      <button type="button" data-action="solver-setup">Configure optional schedule solver</button>
      <button type="button" data-action="retention-setup">Configure records retention</button>
      <button type="button" data-action="pmo-upstream-setup">Configure PMO source contribution</button>
      <button type="button" data-action="policy-setup">Configure institution policy rules</button>
      <button type="button" data-action="atlas-access-setup">Configure Atlas administrator access</button>
      <button type="button" data-action="access-policy-setup">Configure institution access policy</button>
      <button type="button" data-action="policy-catalog-setup">Configure policy inventory and coverage stewardship</button>
      <div class="status-row"><span>${selectedModuleLabels}</span><strong>${readinessLabel()}</strong></div>
      ${notice ? html`<p class="notice" role="status">${notice}</p>` : ''}

      ${prompt ? html`
        ${raw(promptFormHtml(prompt, escapeHtml))}
      ` : html`
        <section class="decision-card">
          <h2>Catalog configuration is complete</h2>
          ${catalogReadiness?.findings?.length ? html`<ul>${catalogReadiness.findings.map((finding) => html`<li>${finding}</li>`)}</ul>` : html`<p class="muted">Review readiness before activation. This does not publish a catalog or contact students.</p>`}
          <div class="actions">
            <button type="button" data-action="validate">Check readiness</button>
            ${run.state === 'ready_to_install' ? html`<button type="button" data-action="install">Install selected modules</button>` : ''}
            ${run.state === 'ready_to_activate' ? html`<button type="button" data-action="activate">Activate Catalog</button>` : ''}
          </div>
        </section>
      `}
    </section>
  `)
  bindEvents(prompt, adapters)
}

const bindEvents = (prompt, adapters) => {
  document.querySelector('[data-action="institution-setup"]')?.addEventListener('click', () => {
    run = selectSetupModule(run, { moduleId: institutionSetupAdapter.id }).run
    persist(); render()
  })
  document.querySelector('[data-action="workflow-setup"]')?.addEventListener('click', () => {
    const result = selectSetupModule(run, { moduleId: workflowSetupAdapter.id })
    if (result.run) run = result.run
    persist(); render()
  })
  document.querySelector('[data-action="atlas-access-setup"]')?.addEventListener('click', () => { const result = selectSetupModule(run, { moduleId: atlasAccessSetupAdapter.id }); if (!result.run) { notice = result.errors.join(' · '); render(); return }; run = result.run; notice = 'Record only the credential vault reference and verify authority, role and revocation before activation.'; persist(); render() })
  document.querySelector('[data-action="access-policy-setup"]')?.addEventListener('click', () => {const result=selectSetupModule(run,{moduleId:accessPolicySetupAdapter.id});if(!result.run){notice=result.errors.join(' · ');render();return}run=result.run;notice='Setup records a proposal only. Independent authenticated review and administrator publication are required.';persist();render()})
  document.querySelector('[data-action="policy-catalog-setup"]')?.addEventListener('click', () => {
    const result = selectSetupModule(run, { moduleId: policyCatalogSetupAdapter.id })
    if (!result.run) { notice = result.errors.join(' · '); render(); return }
    run = result.run
    notice = 'Approve organizational mappings and coverage requirements through the authenticated policy catalog configuration API after recording stewardship.'
    persist()
    render()
  })
  document.querySelector('[data-action="edfi-setup"]')?.addEventListener('click', () => {
    const result = selectSetupModule(run, { moduleId: edfiSetupAdapter.id })
    if (!result.run) { notice = result.errors.join(' · '); render(); return }
    run = result.run
    notice = 'Use a server vault resolver with checkEdFiConnection to verify read access before activation. ' + EDFI_ROTATION
    persist()
    render()
  })
  document.querySelector('[data-action="solver-setup"]')?.addEventListener('click', () => {
    const result = selectSetupModule(run, { moduleId: solverSetupAdapter.id })
    if (!result.run) { notice = result.errors.join(' · '); render(); return }
    run = result.run
    notice = 'Solver tokens are resolved only on the server. Check GET /health with checkSolverConnection before activation. ' + SOLVER_ROTATION
    persist()
    render()
  })
  document.querySelector('[data-action="retention-setup"]')?.addEventListener('click', () => {
    const result = selectSetupModule(run, { moduleId: retentionSetupAdapter.id })
    if (!result.run) { notice = result.errors.join(' · '); render(); return }
    run = result.run
    notice = RETENTION_SETUP_GUIDE
    persist()
    render()
  })
  document.querySelector('[data-action="pmo-upstream-setup"]')?.addEventListener('click', () => {
    const result = selectSetupModule(run, { moduleId: pmoUpstreamSetupAdapter.id })
    if (!result.run) { notice = result.errors.join(' · '); render(); return }
    run = result.run
    notice = PMO_UPSTREAM_ROTATION
    persist()
    render()
  })
  document.querySelector('[data-action="notifications-setup"]')?.addEventListener('click', () => {
    const result = selectSetupModule(run, { moduleId: notificationsSetupAdapter.id })
    if (!result.run) { notice = result.errors.join(' · '); render(); return }
    run = result.run
    notice = NOTIFY_ROTATION
    persist(); render()
  })
  document.querySelector('[data-action="outbox-setup"]')?.addEventListener('click', () => {
    const result = selectSetupModule(run, { moduleId: outboxSetupAdapter.id })
    if (!result.run) { notice = result.errors.join(' · '); render(); return }
    run = result.run
    notice = OUTBOX_ROTATION
    persist(); render()
  })
  document.querySelector('[data-action="campus-connections"]')?.addEventListener('click', () => {
    const result = selectSetupModule(run, { moduleId: campusConnectionsSetupAdapter.id })
    if (!result.run) { notice = result.errors.join(' · '); render(); return }
    run = result.run
    persist(); render()
  })
  document.querySelector('[data-action="policy-setup"]')?.addEventListener('click', () => {
    const result = selectSetupModule(run, { moduleId: policyDataSetupAdapter.id })
    if (!result.run) { notice = result.errors.join(' · '); render(); return }
    run = result.run
    persist()
    render()
  })
  document.querySelector('[data-action="answer-prompt"]')?.addEventListener('submit', (event) => {
    event.preventDefault()
    const answer = new FormData(event.currentTarget).get('answer')
    if (prompt.id === 'institution_policy_json') {
      try { resolveInstitutionPolicyData(JSON.parse(answer)) }
      catch (error) { notice = error.message; render(); return }
    }
    const result = answerSetupPrompt(run, { promptId: prompt.id, value: answer })
    if (!result.run) {
      notice = result.errors.join(' · ')
      render()
      return
    }
    run = result.run
    if (prompt.id === 'scheduler_handoff' && answer === 'connect') {
      run = selectSetupModule(run, { moduleId: 'scheduler' }).run
    }
    if (!getNextSetupPrompt(run, adapters)) {
      const config = catalogSetupAdapter.buildConfig(run)
      run = setModuleConfiguration(run, { moduleId: 'catalog', config }).run
      if (run.selectedModules.includes('scheduler')) {
        const schedulerConfig = schedulerSetupAdapter.buildConfig(run)
        run = setModuleConfiguration(run, { moduleId: 'scheduler', config: schedulerConfig }).run
      }
      for (const adapter of [institutionSetupAdapter, workflowSetupAdapter, accessPolicySetupAdapter, policyCatalogSetupAdapter, retentionSetupAdapter, pmoUpstreamSetupAdapter, solverSetupAdapter, feedbackSetupAdapter, pmoAgentSetupAdapter, signInSetupAdapter, passkeySetupAdapter, ltiSetupAdapter, stepUpSetupAdapter, aiRouterSetupAdapter, modelAgreementsSetupAdapter, queryRetrievalSetupAdapter, databaseSetupAdapter, certificateSetupAdapter, reportsSetupAdapter, auditKeySetupAdapter, recordEncryptionSetupAdapter, columnProtectionSetupAdapter, auditCheckpointSetupAdapter, policyDataSetupAdapter, edfiSetupAdapter, outboxSetupAdapter, notificationsSetupAdapter, remindersSetupAdapter, campusTimeZoneSetupAdapter, signOutSetupAdapter, registrationCalendarSetupAdapter, requestTypesSetupAdapter]) {
        if (run.selectedModules.includes(adapter.id)) {
          try { run = setModuleConfiguration(run, { moduleId: adapter.id, config: adapter.buildConfig(run) }).run }
          catch (error) { notice = error.message; persist(); render(); return }
        }
      }
    }
    persist()
    notice = 'Saved. You can continue later.'
    render()
  })
  document.querySelector('[data-action="validate"]')?.addEventListener('click', () => {
    const result = assessSetupReadiness(run, { adapters })
    run = result.run
    persist()
    notice = result.errors.length ? result.errors.join(' · ') : 'Catalog is ready for activation.'
    render()
  })
  document.querySelector('[data-action="activate"]')?.addEventListener('click', () => {
    const result = activateSetupRun(run)
    if (result.run) run = result.run
    persist()
    const registryResult = result.run ? installationRegistry.recordActivation(run) : { errors: [] }
    notice = result.errors.length || registryResult.errors.length
      ? [...result.errors, ...registryResult.errors].join(' · ')
      : 'Catalog is active. You can now continue into catalog authoring.'
    render()
  })
  document.querySelector('[data-action="install"]')?.addEventListener('click', () => {
    const result = installSetupModules(run, { adapters })
    if (result.run) run = result.run
    persist()
    notice = result.errors.length ? result.errors.join(' · ') : 'Selected modules are installed. Review and activate when ready.'
    render()
  })
}

window.addEventListener('hashchange', render)
persist()
render()
