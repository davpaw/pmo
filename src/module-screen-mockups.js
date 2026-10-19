/** First-pass workspace studios generated from the GW-MCP work-unit registry. */
import { GW_MCP_DOMAIN_MODULES, GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'
import { DEMO_REVIEWER, decideDemoProposal, getDemoAuditSummary, getDemoProposal, listDemoProposals, prepareDemoProposal } from './demo-proposals.js'
import { bindModuleDesign, renderModuleDesign } from './module-design-panel.js'

const STORAGE_KEY = 'highered-workspace-studio-v2'
const SCREEN_IDS = ['ask', 'work', 'setup', 'record']
const SCREEN_META = {
  ask: { label: 'Ask AI', description: 'Start with a question in your own words.' },
  work: { label: 'Work', description: 'Choose a governed unit of work.' },
  setup: { label: 'Set up', description: 'AI-guided configuration and automation.' },
  record: { label: 'API & review', description: 'Inspect the protected handoff.' },
}
const text = (value) => String(value ?? '').trim()
const clone = (value) => JSON.parse(JSON.stringify(value))
const moduleById = new Map(GW_MCP_DOMAIN_MODULES.map((module) => [module.id, module]))

// This is intentionally derived rather than hand-authored: a registry module
// cannot be introduced without immediately receiving the same first UI.
export const WORKSPACE_UI_DEFINITIONS = Object.freeze(GW_MCP_DOMAIN_MODULES.map((module) => Object.freeze({
  moduleId: module.id, workspaceId: module.workspaceId, apiNamespace: module.apiNamespace,
  screens: Object.freeze(SCREEN_IDS.map((id) => Object.freeze({ id, ...SCREEN_META[id] }))),
  workUnitIds: Object.freeze(GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.moduleId === module.id).map((unit) => unit.id)),
})))
export const getWorkspaceUiDefinition = (moduleId = '') => WORKSPACE_UI_DEFINITIONS.find((definition) => definition.moduleId === text(moduleId)) || null
export const getWorkspaceWorkUnits = (moduleId = '') => GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.moduleId === text(moduleId))
export const getModuleScreenDefinitions = (item = {}) => getWorkspaceUiDefinition(item.id)?.screens || SCREEN_IDS.map((id) => ({ id, ...SCREEN_META[id] }))

const readState = () => {
  try { const parsed = JSON.parse(globalThis.sessionStorage?.getItem(STORAGE_KEY) || '{}'); return parsed && typeof parsed === 'object' ? parsed : {} } catch { return {} }
}
const writeState = (next) => { try { globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify(next)) } catch { /* Presentational state only. */ } }
const stateFor = (moduleId) => ({ screen: 'ask', question: '', selectedWorkUnitId: '', setup: { outcome: '', source: '', approver: '' }, ...(readState()[moduleId] || {}) })
const updateState = (moduleId, update) => writeState({ ...readState(), [moduleId]: { ...stateFor(moduleId), ...clone(update) } })
const effectLabel = (effect) => effect === 'read' ? 'Answer' : effect === 'propose' ? 'Prepare proposal' : 'Execute'
const exampleFor = (unit) => unit?.examples?.[0] || ''
const selectedUnitFor = (moduleId, state) => getWorkspaceWorkUnits(moduleId).find((unit) => unit.id === state.selectedWorkUnitId) || getWorkspaceWorkUnits(moduleId)[0] || null
const findBestWorkUnit = (question, units = []) => {
  const terms = [...new Set(text(question).toLowerCase().match(/[a-z0-9]{3,}/g) || [])].filter((term) => !['the', 'and', 'for', 'with', 'this', 'that', 'what', 'show', 'need'].includes(term))
  const ranked = units.map((unit) => ({ unit, score: terms.reduce((score, term) => score + ((`${unit.label} ${unit.examples.join(' ')}`).toLowerCase().includes(term) ? 1 : 0), 0) }))
  return ranked.sort((left, right) => right.score - left.score)[0]?.unit || units[0] || null
}

const renderLastProposal = (state, escapeHtml) => {
  const proposal = state.lastProposalId ? getDemoProposal(state.lastProposalId) : null
  return proposal ? `<p class="workspace-studio-last-proposal">Proposal prepared: <strong>${escapeHtml(proposal.status.replace(/_/g, ' '))}</strong>. Open API &amp; review to decide it.</p>` : ''
}

const renderAsk = ({ item, state, units, escapeHtml }) => {
  const selected = selectedUnitFor(item.id, state)
  const question = state.question || exampleFor(selected)
  return `
    <div class="workspace-studio-command"><div><p class="eyebrow">AI-first, policy-scoped</p><h4>What do you need to accomplish?</h4><p>Ask naturally. The studio identifies a registered unit of work and prepares an answer or proposal. It never silently commits a record.</p></div><span>${units.length} registered work units</span></div>
    <form class="workspace-studio-ask" data-workspace-ask="${escapeHtml(item.id)}"><label for="workspace-question-${escapeHtml(item.id)}">Question or request</label><div><input id="workspace-question-${escapeHtml(item.id)}" name="question" value="${escapeHtml(question)}" maxlength="500" /><button type="submit" class="primary-button">Prepare next step</button></div></form>
    <section class="workspace-studio-response" aria-live="polite"><p class="eyebrow">Proposed routing</p><h4>${escapeHtml(selected?.label || 'No registered unit')}</h4><p>${selected?.effect === 'read' ? 'AI will retrieve a cited, permission-scoped answer.' : 'AI will prepare a reversible proposal with needed facts and an approval point.'}</p><dl><div><dt>Service</dt><dd><code>${escapeHtml(selected?.api?.path || 'Not registered')}</code></dd></div><div><dt>Mode</dt><dd>${escapeHtml(effectLabel(selected?.effect))}</dd></div><div><dt>Human boundary</dt><dd>${selected?.effect === 'read' ? 'Authorization before retrieval' : 'Review before execution'}</dd></div></dl>${renderLastProposal(state, escapeHtml)}</section>`
}

const renderWork = ({ item, state, units, escapeHtml }) => `
  <div class="workspace-studio-work-head"><div><strong>${units.length} units of work</strong><span>Each action has a user-language example and a module-owned API boundary.</span></div><button type="button" class="secondary-button" data-workspace-example="${escapeHtml(item.id)}">Use an example</button></div>
  <div class="workspace-studio-work-list">${units.map((unit) => `<article class="workspace-studio-work ${unit.id === state.selectedWorkUnitId ? 'is-selected' : ''}"><div><span class="workspace-studio-effect effect-${escapeHtml(unit.effect)}">${escapeHtml(effectLabel(unit.effect))}</span><h4>${escapeHtml(unit.label)}</h4><p>${escapeHtml(exampleFor(unit))}</p><code>${escapeHtml(unit.api.path)}</code></div><button type="button" class="secondary-button" data-workspace-unit="${escapeHtml(unit.id)}" data-workspace-module="${escapeHtml(item.id)}">Use this</button></article>`).join('')}</div>`

const renderSetup = ({ item, state, units, escapeHtml }) => {
  const setup = state.setup || {}
  const proposalCount = units.filter((unit) => unit.effect !== 'read').length
  return `
    <div class="workspace-studio-command"><div><p class="eyebrow">Admin and configuration</p><h4>Describe the outcome; AI prepares the configuration workflow.</h4><p>Setup asks only for decisions the system cannot safely infer. It drafts mappings, controls, and acceptance checks for administrator review.</p></div><span>${proposalCount} automated workflows</span></div>
    <form class="workspace-studio-setup" data-workspace-setup="${escapeHtml(item.id)}"><label>What outcome should this workspace achieve?<input name="outcome" value="${escapeHtml(setup.outcome)}" placeholder="e.g., reduce unassigned requests" /></label><label>What system or source is authoritative?<input name="source" value="${escapeHtml(setup.source)}" placeholder="e.g., housing inventory service" /></label><label>Who reviews a proposed action?<input name="approver" value="${escapeHtml(setup.approver)}" placeholder="e.g., operations manager" /></label><button type="submit" class="primary-button">Generate setup checklist</button></form>
    <ol class="workspace-studio-checklist"><li><strong>Discover</strong><span>${setup.outcome ? `Outcome captured: ${escapeHtml(setup.outcome)}` : 'AI asks for the desired operational outcome.'}</span></li><li><strong>Map</strong><span>${setup.source ? `Source named: ${escapeHtml(setup.source)}` : 'AI proposes source-to-work-unit mappings and validates required fields.'}</span></li><li><strong>Govern</strong><span>${setup.approver ? `Review owner: ${escapeHtml(setup.approver)}` : 'AI proposes roles, approval boundaries, and exception routes.'}</span></li><li><strong>Validate</strong><span>Run sample questions and action proposals before enabling execution.</span></li></ol>`
}

const renderProposal = (proposal, escapeHtml) => {
  const audit = getDemoAuditSummary(proposal.id)
  const open = ['awaiting_approval', 'approved'].includes(proposal.status)
  const actions = open ? `<form class="workspace-studio-review" data-proposal-form="${escapeHtml(proposal.id)}"><label>Rationale<input name="rationale" maxlength="300" placeholder="Why are you deciding this?" required /></label><div>${proposal.status === 'awaiting_approval' ? '<button type="submit" name="action" value="approve" class="primary-button">Approve</button>' : '<button type="submit" name="action" value="execute" class="primary-button">Execute (demo)</button>'}<button type="submit" name="action" value="reject" class="secondary-button">Reject</button></div></form>` : ''
  return `<article class="workspace-studio-proposal status-${escapeHtml(proposal.status)}"><div><span class="workspace-studio-effect">${escapeHtml(proposal.status.replace(/_/g, ' '))}</span><h4>${escapeHtml(proposal.label)}</h4><p>${escapeHtml(proposal.rationale)}</p><ul>${proposal.explanation.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul><small>Audit: ${audit.entries} entries for this proposal; chain of ${audit.chainLength} ${audit.chainValid ? 'verified' : 'BROKEN'}.</small></div>${actions}</article>`
}

const renderReview = ({ item, state, escapeHtml }) => {
  const proposals = listDemoProposals(item.id)
  return `<section class="workspace-studio-reviews"><p class="eyebrow">Review before execution</p><h4>Proposals awaiting a person</h4>${state.reviewError ? `<p role="alert">${escapeHtml(state.reviewError)}</p>` : ''}<p>Reviewing as ${escapeHtml(DEMO_REVIEWER.id)}. Approval needs a rationale; execution re-checks policy and runs a stub, so no real record changes.</p>${proposals.length ? proposals.map((proposal) => renderProposal(proposal, escapeHtml)).join('') : '<p>No proposals yet. Ask for something that changes a record and the studio will prepare one here.</p>'}</section>`
}

const renderRecord = ({ item, state, escapeHtml }) => {
  const selected = selectedUnitFor(item.id, state)
  const module = moduleById.get(item.id)
  return `
    <div class="workspace-studio-record-head"><div><p class="eyebrow">Reviewable handoff</p><h4>${escapeHtml(selected?.label || item.label)}</h4><p>No live action is implied by this prototype.</p></div><span class="workspace-studio-effect effect-${escapeHtml(selected?.effect || 'read')}">${escapeHtml(effectLabel(selected?.effect))}</span></div>
    <dl class="workspace-studio-properties"><div><dt>Workspace</dt><dd>${escapeHtml(module?.workspaceId || item.id)}</dd></div><div><dt>Module</dt><dd>${escapeHtml(module?.id || item.id)}</dd></div><div><dt>Registered API</dt><dd><code>${escapeHtml(selected?.api?.path || '')}</code></dd></div><div><dt>Proposal API</dt><dd><code>${escapeHtml(selected?.api?.proposalPath || 'Read-only')}</code></dd></div><div><dt>Execution</dt><dd>${selected?.effect === 'read' ? 'Not applicable' : 'Requires service validation, authorization, audit trace, and human approval where policy requires it.'}</dd></div><div><dt>Registry status</dt><dd>${escapeHtml(selected?.api?.status || 'planned')}</dd></div></dl>${renderReview({ item, state, escapeHtml })}`
}

export const renderModuleScreenMockups = ({ item, user, escapeHtml }) => {
  if (!getWorkspaceUiDefinition(item.id)) return ''
  const state = stateFor(item.id)
  const units = getWorkspaceWorkUnits(item.id)
  const args = { item, user, state, units, escapeHtml }
  const body = state.screen === 'work' ? renderWork(args) : state.screen === 'setup' ? renderSetup(args) : state.screen === 'record' ? renderRecord(args) : renderAsk(args)
  return `${renderModuleDesign({ item, escapeHtml })}<section class="panel module-screen-mockups workspace-studio" data-module-mockup="${escapeHtml(item.id)}"><div class="section-heading"><div><p class="eyebrow">GW-MCP workspace studio</p><h3>${escapeHtml(item.label)} · first UI</h3><p>Generated from ${units.length} registered units of work. Questions, controls, and API routing stay on the same governed contract.</p></div></div><div class="module-mockup-tabs" role="tablist" aria-label="${escapeHtml(item.label)} workspace studio">${getModuleScreenDefinitions(item).map((screen) => `<button type="button" role="tab" data-module-mockup-screen="${screen.id}" aria-selected="${screen.id === state.screen ? 'true' : 'false'}" class="${screen.id === state.screen ? 'is-active' : ''}"><strong>${escapeHtml(screen.label)}</strong><small>${escapeHtml(screen.description)}</small></button>`).join('')}</div><div class="module-mockup-window" role="tabpanel">${body}</div></section>`
}

export const bindModuleScreenMockups = (renderApp) => {
  bindModuleDesign()
  document.querySelectorAll('[data-module-mockup]').forEach((studio) => {
    const moduleId = studio.dataset.moduleMockup
    studio.querySelectorAll('[data-module-mockup-screen]').forEach((button) => button.addEventListener('click', () => { updateState(moduleId, { screen: button.dataset.moduleMockupScreen }); renderApp() }))
    studio.querySelector('[data-workspace-ask]')?.addEventListener('submit', (event) => { event.preventDefault(); const question = text(new FormData(event.currentTarget).get('question')); const unit = findBestWorkUnit(question, getWorkspaceWorkUnits(moduleId)); const proposal = prepareDemoProposal({ workUnitId: unit?.id, question }); updateState(moduleId, { screen: 'ask', question, selectedWorkUnitId: unit?.id || '', lastProposalId: proposal?.id || '' }); renderApp() })
    studio.querySelectorAll('[data-workspace-unit]').forEach((button) => button.addEventListener('click', () => { const unit = GW_MCP_WORK_UNIT_REGISTRY.find((candidate) => candidate.id === button.dataset.workspaceUnit); updateState(moduleId, { screen: 'ask', question: exampleFor(unit), selectedWorkUnitId: unit?.id || '' }); renderApp() }))
    studio.querySelector('[data-workspace-example]')?.addEventListener('click', () => { const unit = selectedUnitFor(moduleId, stateFor(moduleId)); updateState(moduleId, { screen: 'ask', question: exampleFor(unit), selectedWorkUnitId: unit?.id || '' }); renderApp() })
    studio.querySelector('[data-workspace-setup]')?.addEventListener('submit', (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); updateState(moduleId, { screen: 'setup', setup: { outcome: text(form.get('outcome')), source: text(form.get('source')), approver: text(form.get('approver')) } }); renderApp() })
    studio.querySelectorAll('[data-proposal-form]').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault()
      const outcome = await decideDemoProposal({ id: form.dataset.proposalForm, action: event.submitter?.value, rationale: text(new FormData(form).get('rationale')) })
      updateState(moduleId, { screen: 'record', reviewError: outcome.ok ? '' : outcome.message })
      renderApp()
    }))
  })
}
