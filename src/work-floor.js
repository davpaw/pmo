/**
 * The Work Floor page (#floor): pick a badge, walk to a workspace, run any registered unit of work as a staged
 * Ask, Route, Policy, Approve, Execute, Audit run. Reads answer from fixtures; changes go through the real demo proposal
 * service (policy, approval, stub execution, hash-chained audit). Fixture data only. Words come from FLOOR_TEXT.
 */
import { html, raw, toHtml, askBox } from '@highered/shared-ui'
import { getAgentForModule } from './contracts/agent.js'
import { decideDemoProposal, getDemoAuditSummary, prepareDemoProposal } from './demo-proposals.js'
import {
  DEFAULT_ROLE, FLOOR_TEXT as T, STAGE_IDS, coverage, districts, fillText, matchUnit, roleFamilies, roles, stagesFor, unitsForRole, unitsInDistrict,
} from './work-floor-model.js'
import { answerFor } from './work-floor-answers.js'
import { renderAnswerView } from './work-floor-answers-view.js'
import { answerWhere } from './work-floor-campus.js'
import { SKELETONS, SKELETON_TEXT, canRunSkeletonStep, renderSkeleton, renderSkeletonCard, skeletonsFor, stepAnswer, stepAsk } from './work-floor-skeletons.js'
import { renderPersonCard } from './work-floor-people.js'

/** Session storage shares the workspace studios' registered key (demo-state/storage-registry.js); the floor keeps to its own entry. */
const STORAGE_KEY = 'highered-workspace-studio-v2'
const ENTRY = 'work-floor'
const store = () => { try { return globalThis.sessionStorage || null } catch { return null } }
const readAll = () => { try { const parsed = JSON.parse(store()?.getItem(STORAGE_KEY) || '{}'); return parsed && typeof parsed === 'object' ? parsed : {} } catch { return {} } }
const read = () => readAll()[ENTRY] || {}
const write = (value) => { try { store()?.setItem(STORAGE_KEY, JSON.stringify({ ...readAll(), [ENTRY]: value })) } catch { /* review aid only */ } }

const ALL_UNITS = () => districts().flatMap((district) => [...district.units])

/** The page's state. Runs and notes persist for the session; the open run and the filters do not need to. */
export const floorState = {
  roleId: DEFAULT_ROLE, families: null, person: null, districtId: null, showAll: false, openUnitId: null, openSkeletonId: null, runStep: null, where: null, peek: {}, message: '',
  runs: {}, notes: {}, ...read(),
}
/** A role id saved by an older version of the page (a demo persona) is not an Atlas role: start from the default instead. */
if (!roles().some((role) => role.id === floorState.roleId)) floorState.roleId = DEFAULT_ROLE
const persist = () => write({ roleId: floorState.roleId, districtId: floorState.districtId, showAll: floorState.showAll, runs: floorState.runs, notes: floorState.notes })

const reduceMotion = () => { try { return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) } catch { return false } }
const pause = (ms) => (reduceMotion() || ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms)))
let stageDelay = 380
export const setStageDelay = (ms) => { stageDelay = ms }

let refresh = () => {}

const unitById = (id) => ALL_UNITS().find((unit) => unit.id === id)
const activeRole = () => roles().find((role) => role.id === floorState.roleId) || roles().find((role) => role.id === DEFAULT_ROLE) || roles()[0]
const openFamilies = () => new Set(floorState.families || [activeRole().family])
const visibleDistricts = () => {
  const mine = new Set(activeRole().districtIds)
  return districts().filter((district) => floorState.showAll || mine.has(district.id))
}
const currentDistrict = () => {
  const list = visibleDistricts()
  return list.find((district) => district.id === floorState.districtId) || list[0] || null
}

/** A card draws its run only when no skeleton is open, so anything that runs a card or moves to another place closes the skeleton first. */
export const leaveSkeleton = () => { floorState.openSkeletonId = null; floorState.runStep = null }

const setRun = (unitId, patch) => { floorState.runs = { ...floorState.runs, [unitId]: { ...floorState.runs[unitId], ...patch } }; persist(); refresh() }

/** Run one unit: the stages light up in order. A change then waits for the person to approve or decline. */
export const runUnit = async (unitId, utterance = '', { answer: stepResult = null, shown = '' } = {}) => {
  const unit = unitById(unitId)
  if (!unit) return null
  const ask = utterance || unit.examples[0] || unit.label
  floorState.openUnitId = unitId
  setRun(unitId, { phase: 'running', stage: 0, utterance: shown || ask, proposalId: null, decision: null, answer: null, audit: null, outcome: null })
  const agent = getAgentForModule(unit.moduleId)
  for (const stage of [1, 2]) { await pause(stageDelay); setRun(unitId, { stage }) }
  if (unit.effect === 'read') {
    setRun(unitId, { phase: 'done', stage: 2, answer: stepResult || answerFor(unit, ask), outcome: 'answered', agent: agent?.label || '' })
    return floorState.runs[unitId]
  }
  const proposal = prepareDemoProposal({ workUnitId: unit.id, question: ask })
  if (!proposal) { setRun(unitId, { phase: 'stopped', stage: 2, outcome: 'no-proposal' }); return floorState.runs[unitId] }
  const outcome = proposal.decision?.outcome || ''
  const denied = outcome === 'deny'
  setRun(unitId, { phase: denied ? 'stopped' : 'waiting', stage: denied ? 2 : 3, proposalId: proposal.id, outcome, explanation: proposal.explanation || [], agent: agent?.label || '' })
  return floorState.runs[unitId]
}

/** The person decides. Approving executes against the stub executor and seals the audit entry. */
export const decideUnit = async (unitId, action, reason = '') => {
  const run = floorState.runs[unitId]
  if (!run?.proposalId || run.phase !== 'waiting') return null
  const rationale = reason || T.reasonDefault
  if (action === 'decline') {
    const result = await decideDemoProposal({ id: run.proposalId, action: 'reject', rationale })
    setRun(unitId, { phase: 'declined', stage: 3, decided: result.ok ? 'declined' : result.message, audit: getDemoAuditSummary(run.proposalId) })
    return floorState.runs[unitId]
  }
  const approved = await decideDemoProposal({ id: run.proposalId, action: 'approve', rationale })
  if (!approved.ok) { setRun(unitId, { phase: 'stopped', decided: approved.message }); return floorState.runs[unitId] }
  setRun(unitId, { stage: 4, phase: 'running' }); await pause(stageDelay)
  const executed = await decideDemoProposal({ id: run.proposalId, action: 'execute', rationale })
  if (!executed.ok) { setRun(unitId, { phase: 'stopped', decided: executed.message }); return floorState.runs[unitId] }
  await pause(stageDelay)
  setRun(unitId, { phase: 'done', stage: 5, decided: 'approved', audit: getDemoAuditSummary(run.proposalId) })
  return floorState.runs[unitId]
}

const effectLabel = (unit) => (unit.effect === 'read' ? T.read : T.propose)
const percent = (share) => Math.round(share * 100)
const ring = (share) => raw(`style="--share:${percent(share)}"`)

const renderBadge = (role) => {
  const cov = coverage(unitsForRole(role.id), floorState.runs)
  return html`<li><button type="button" class="floor-badge${role.noRules ? ' is-empty' : ''}" data-floor-action="role" data-role="${role.id}" aria-pressed="${role.id === floorState.roleId ? 'true' : 'false'}">
    <span class="floor-ring" ${ring(cov.share)} aria-hidden="true"></span>
    <span class="floor-badge-label">${role.label}</span>
    <span class="floor-badge-meta">${role.noRules ? T.noRulesBadge : fillText(T.scoreRun, { run: cov.ran, total: cov.total })}</span>
    ${role.person ? html`<span class="floor-badge-example">${fillText(T.exampleName, { name: role.person })}</span>` : ''}</button></li>`
}

const renderBadges = () => {
  const open = openFamilies(), role = activeRole()
  return html`<section class="floor-badges" aria-labelledby="floor-badges-title"><h2 id="floor-badges-title" class="floor-h">${T.badges}</h2>
    ${roleFamilies().map((family) => html`<div class="floor-family">
      <h3 class="floor-family-title"><button type="button" class="floor-family-toggle" data-floor-action="family" data-family="${family.id}" aria-expanded="${open.has(family.id) ? 'true' : 'false'}" aria-controls="family-${family.id}">
        <span class="floor-family-name">${family.label}</span><span class="floor-badge-meta">${fillText(T.familyCount, { n: family.roles.length })}</span></button></h3>
      <ul class="floor-badge-row" id="family-${family.id}" role="group" aria-label="${family.label}" ${open.has(family.id) ? '' : 'hidden'}>${family.roles.map(renderBadge)}</ul></div>`)}
    ${role.serviceGrants.length ? html`<p>${T.serviceGrants} · ${role.serviceGrants.map(grant => grant.label).join(', ')}</p>` : ''}
    ${role.noRules ? html`<p class="notice floor-norules" role="status"><strong>${fillText(T.noRulesTitle, { role: role.label })}</strong> ${T.noRulesBody}</p>` : ''}</section>`
}

const renderDistricts = () => {
  const current = currentDistrict()
  return html`<section class="floor-districts" aria-labelledby="floor-districts-title">
    <div class="floor-row"><h2 id="floor-districts-title" class="floor-h">${T.districts}</h2>
      <button type="button" class="secondary-button" data-floor-action="toggle-all">${floorState.showAll ? T.showMine : T.showAll}</button>
      <button type="button" class="secondary-button floor-surprise" data-floor-action="surprise">✦ ${T.surprise}</button></div>
    <ul class="floor-tiles">${visibleDistricts().map((district) => {
      const cov = coverage(unitsInDistrict(district, floorState.roleId), floorState.runs)
      return html`<li><button type="button" class="floor-tile" data-floor-action="district" data-district="${district.id}" aria-pressed="${district.id === current?.id ? 'true' : 'false'}">
        <span class="floor-tile-section">${district.section}</span>
        <strong>${district.label}</strong>
        <span class="floor-tile-meta">${district.reads} ${T.read.toLowerCase()} · ${district.changes} ${T.propose.split(' ·')[0].toLowerCase()}</span>
        <span class="floor-tile-bar" ${ring(cov.share)} aria-hidden="true"><span></span></span>
        ${skeletonsFor(district.id).length ? html`<span class="floor-tile-proposed">${fillText(SKELETON_TEXT.proposedCount, { n: skeletonsFor(district.id).length })}</span>` : ''}
        <span class="floor-tile-api">${district.api.served ? `${district.api.served} ${T.apiServed}` : district.api.planned ? `${district.api.planned} ${T.apiPlanned}` : `${district.api.mounted} ${T.apiMounted}`}</span>
      </button></li>`
    })}</ul></section>`
}

const renderUnit = (unit) => {
  const run = floorState.runs[unit.id]
  const open = floorState.openUnitId === unit.id && !floorState.openSkeletonId
  return html`<li class="floor-unit floor-unit--${unit.effect === 'read' ? 'read' : 'change'}${run?.phase === 'done' ? ' is-done' : ''}">
    <div class="floor-unit-top"><span class="floor-effect">${effectLabel(unit)}</span>${run?.phase === 'done' || run?.phase === 'declined' ? html`<span class="floor-stamp">${T.sealed}</span>` : ''}</div>
    <h4>${unit.label}</h4>
    <p class="floor-examples-label">${T.exampleAsks}</p>
    <ul class="floor-examples">${unit.examples.map((example) => html`<li><button type="button" class="floor-chip" data-floor-action="run" data-unit="${unit.id}" data-ask="${example}">${example}</button></li>`)}</ul>
    <div class="floor-unit-actions"><button type="button" class="secondary-button" data-floor-action="run" data-unit="${unit.id}">${run ? T.runAgain : T.run}</button></div>
    ${open ? renderRun(unit, run) : ''}
    <details class="floor-note"><summary>${T.noteLabel}${floorState.notes[unit.id] ? ' •' : ''}</summary>
      <label class="sr-only" for="note-${unit.id}">${T.noteLabel}</label>
      <textarea id="note-${unit.id}" data-floor-note="${unit.id}" rows="2" placeholder="${T.notePlaceholder}">${floorState.notes[unit.id] || ''}</textarea>
      <button type="button" class="secondary-button" data-floor-action="save-note" data-unit="${unit.id}">${T.noteSave}</button></details>
  </li>`
}

const stageState = (unit, run, id, index) => {
  if (!stagesFor(unit).find((stage) => stage.id === id).needed) return 'skipped'
  if (!run || index > run.stage) return 'idle'
  if (index < run.stage) return 'done'
  if (run.phase === 'waiting') return 'waiting'
  if (run.phase === 'stopped' || run.phase === 'declined') return 'stopped'
  return 'done'
}

const renderRun = (unit, run) => {
  if (!run) return ''
  const stateWord = { done: T.stageDone, skipped: T.stageSkipped, waiting: T.stageWaiting, stopped: T.stageStopped, idle: '' }
  return html`<section class="floor-run" aria-live="polite" aria-labelledby="run-${unit.id}">
    <h5 id="run-${unit.id}" tabindex="-1">${fillText(T.runTitle, { label: unit.label })}</h5>
    <p class="floor-asked">“${run.utterance}”</p>
    <ol class="floor-pipe">${STAGE_IDS.map((id, index) => {
      const state = stageState(unit, run, id, index)
      return html`<li class="floor-stage is-${state}"><span class="floor-node" aria-hidden="true">${index + 1}</span><span class="floor-stage-name">${T.stage[id]}</span><span class="floor-stage-state">${stateWord[state]}</span></li>`
    })}</ol>
    <p>${fillText(T.routedTo, { agent: getAgentForModule(unit.moduleId)?.label || '', workspace: unit.moduleId })}. ${unit.effect === 'read' ? T.autonomy.read : T.autonomy.propose}</p>
    ${run.phase === 'done' && unit.effect === 'read' ? renderAnswerView(run.answer, floorState.roleId) : ''}
    ${run.explanation?.length ? html`<ul class="floor-why">${run.explanation.map((line) => html`<li>${line}</li>`)}</ul>` : ''}
    ${run.phase === 'stopped' && run.outcome === 'deny' ? html`<p class="notice">${T.policyDenied}</p>` : ''}
    ${run.phase === 'waiting' ? html`<div class="floor-decide"><p>${run.outcome === 'require_approval' ? T.policyNeedsApproval : T.policyAllowed}</p>
      <label for="reason-${unit.id}">${T.reasonLabel}</label><input id="reason-${unit.id}" data-floor-reason="${unit.id}" value="${T.reasonDefault}">
      <div class="floor-unit-actions"><button type="button" class="secondary-button floor-approve" data-floor-action="approve" data-unit="${unit.id}">${T.approve}</button>
      <button type="button" class="secondary-button" data-floor-action="decline" data-unit="${unit.id}">${T.decline}</button></div></div>` : ''}
    ${run.phase === 'declined' ? html`<p class="notice">${T.declined}</p>` : ''}
    ${run.phase === 'done' && unit.effect !== 'read' ? html`<p>${T.executeStub}</p>` : ''}
    ${run.audit ? html`<p class="floor-audit"><span class="floor-stamp">${T.sealed}</span> ${fillText(T.chain, { entries: run.audit.chainLength, state: run.audit.chainValid ? T.chainOk : T.chainBad })}</p>` : ''}
    <button type="button" class="secondary-button" data-floor-action="close">${T.closeRun}</button>
  </section>`
}

const renderRunFor = (unitId, index) => {
  const unit = unitById(unitId)
  const run = floorState.runs[unitId]
  return unit && run && floorState.openUnitId === unitId && floorState.runStep === `${floorState.openSkeletonId}:${index}` ? renderRun(unit, run) : ''
}

const renderProposed = (districtId) => {
  const list = skeletonsFor(districtId)
  if (!list.length) return ''
  const open = list.find((skeleton) => skeleton.id === floorState.openSkeletonId)
  const peek = Object.fromEntries(Object.entries(floorState.peek).filter(([key]) => open && key.startsWith(`${open.id}:`)).map(([key, value]) => [Number(key.split(':')[1]), value]))
  return html`<section class="floor-proposed" aria-labelledby="floor-proposed-title"><h3 id="floor-proposed-title" class="floor-h">${SKELETON_TEXT.sectionTitle}</h3>
    <p class="muted">${SKELETON_TEXT.sectionIntro}</p>
    <ul class="floor-unit-list">${list.map((skeleton) => renderSkeletonCard(skeleton, skeleton.id === floorState.openSkeletonId))}</ul>
    ${open ? renderSkeleton(open, { renderRunFor, stepOpen: peek, roleId: floorState.roleId }) : ''}</section>`
}

const renderWhere = () => floorState.where ? html`<section class="floor-where" aria-labelledby="floor-where-title" aria-live="polite">
  <h2 id="floor-where-title" class="floor-h">${T.whereTitle}</h2><p class="floor-asked">“${floorState.where.utterance}”</p>
  ${renderAnswerView(floorState.where.answer, floorState.roleId)}<p class="muted">${T.whereProposed}</p>
  <button type="button" class="secondary-button" data-floor-action="where-close">${T.whereClose}</button></section>` : ''

const renderPerson = () => floorState.person ? renderPersonCard(floorState.person, floorState.roleId) : ''

const renderNotes = () => {
  const entries = Object.entries(floorState.notes).filter(([, note]) => note)
  return html`<section class="floor-notes" aria-labelledby="floor-notes-title"><h2 id="floor-notes-title" class="floor-h">${T.notesTitle}</h2>
    ${entries.length ? html`<ul>${entries.map(([id, note]) => html`<li><strong>${unitById(id)?.label || id}</strong>: ${note}</li>`)}</ul>
      <button type="button" class="secondary-button" data-floor-action="copy-notes">${T.notesCopy}</button>` : html`<p class="muted">${T.notesEmpty}</p>`}
    <p role="status">${floorState.message}</p></section>`
}

export const renderFloorHtml = () => {
  const district = currentDistrict()
  const sealed = Object.values(floorState.runs).filter((run) => run?.audit).length
  const all = coverage(ALL_UNITS(), floorState.runs)
  return toHtml(html`<div class="floor" data-floor>
    <header class="floor-hero"><p class="floor-eyebrow">${T.eyebrow}</p><h1>${T.title}</h1><p>${T.intro}</p>
      ${askBox({ id: 'floor-ask', label: T.askLabel, placeholder: T.askPlaceholder, submitLabel: T.askSubmit, formKind: 'floor-ask' })}
      <p class="floor-hint">${T.whereHint}</p>
      <p class="floor-score">${fillText(T.scoreRun, { run: all.ran, total: all.total })} · ${fillText(T.scoreSealed, { n: sealed })}</p></header>
    ${renderWhere()}
    ${renderPerson()}
    ${renderBadges()}
    ${renderDistricts()}
    ${district ? html`<section class="floor-units" aria-labelledby="floor-units-title"><h2 id="floor-units-title" class="floor-h">${district.label} · ${T.units}</h2>
      <p class="muted">${district.agent} · ${district.section}</p>
      ${renderProposed(district.id)}
      <ul class="floor-unit-list">${unitsInDistrict(district, floorState.roleId).map(renderUnit)}</ul></section>` : ''}
    ${renderNotes()}
  </div>`)
}

/** Wire the page. Re-renders only the floor, so the rest of the demo keeps its scroll and focus. */
export const bindWorkFloor = (root = document) => {
  const host = root.querySelector('[data-floor]')
  if (!host) return
  refresh = () => { const next = document.createElement('div'); next.innerHTML = toHtml(raw(renderFloorHtml())); host.replaceWith(next.firstElementChild); bindWorkFloor(root) }
  const closePerson = () => { const id = floorState.person; floorState.person = null; refresh(); root.querySelector(`[data-floor-action="person"][data-person="${id}"]`)?.focus() }
  host.addEventListener('keydown', (event) => { if (event.key === 'Escape' && floorState.person) { event.preventDefault(); closePerson() } })
  const focusRun = () => root.querySelector('.floor-run h5')?.focus()
  host.addEventListener('click', async (event) => {
    const el = event.target.closest('[data-floor-action]')
    if (!el) return
    const { floorAction: action, unit, role, district, ask } = { ...el.dataset }
    if (action === 'family') { const open = openFamilies(); open.has(el.dataset.family) ? open.delete(el.dataset.family) : open.add(el.dataset.family); floorState.families = [...open]; refresh() }
    else if (action === 'role') { leaveSkeleton(); floorState.roleId = role; if (floorState.families) floorState.families = [...new Set([...floorState.families, roles().find((item) => item.id === role)?.family])]; floorState.districtId = null; floorState.openUnitId = null; persist(); refresh() }
    else if (action === 'district') { leaveSkeleton(); floorState.districtId = district; floorState.openUnitId = null; persist(); refresh() }
    else if (action === 'toggle-all') { floorState.showAll = !floorState.showAll; persist(); refresh() }
    else if (action === 'close') { floorState.openUnitId = null; refresh() }
    else if (action === 'where-close') { floorState.where = null; refresh() }
    else if (action === 'skeleton-open') { floorState.openSkeletonId = el.dataset.skeleton; floorState.openUnitId = null; refresh(); root.querySelector('.floor-skeleton h3')?.focus() }
    else if (action === 'skeleton-close') { floorState.openSkeletonId = null; floorState.openUnitId = null; refresh() }
    else if (action === 'skeleton-peek') { const key = `${el.dataset.skeleton}:${el.dataset.step}`; floorState.peek = { ...floorState.peek, [key]: !floorState.peek[key] }; refresh() }
    else if (action === 'skeleton-step') {
      const step = SKELETONS.find((item) => item.id === el.dataset.skeleton)?.workflow[Number(el.dataset.step)]
      if (!canRunSkeletonStep(step, floorState.roleId) || step.unitId !== unit) return
      floorState.runStep = `${el.dataset.skeleton}:${el.dataset.step}`
      const isRead = unitById(unit)?.effect === 'read'
      await runUnit(unit, ask || '', step && isRead ? { answer: stepAnswer(step), shown: stepAsk(step) } : { shown: step ? stepAsk(step) : '' })
    }
    else if (action === 'person') { event.preventDefault(); floorState.person = el.dataset.person; refresh(); root.querySelector('.floor-about h2')?.focus() }
    else if (action === 'person-close') { closePerson() }
    else if (action === 'run') { leaveSkeleton(); const pending = runUnit(unit, ask || ''); focusRun(); await pending }
    else if (action === 'approve' || action === 'decline') { await decideUnit(unit, action, root.querySelector(`[data-floor-reason="${unit}"]`)?.value || '') }
    else if (action === 'save-note') { floorState.notes = { ...floorState.notes, [unit]: root.querySelector(`[data-floor-note="${unit}"]`)?.value.trim() || '' }; persist(); refresh() }
    else if (action === 'copy-notes') {
      const lines = Object.entries(floorState.notes).filter(([, note]) => note).map(([id, note]) => `- ${unitById(id)?.label || id}: ${note}`).join('\n')
      try { await navigator.clipboard.writeText(lines); floorState.message = T.notesCopied } catch { floorState.message = lines }
      refresh()
    } else if (action === 'surprise') {
      const pool = unitsForRole(floorState.roleId)
      const pick = pool[Math.floor(Math.random() * pool.length)]
      if (pick) { leaveSkeleton(); floorState.districtId = pick.moduleId; floorState.showAll = floorState.showAll; await runUnit(pick.id) }
    }
  })
  host.addEventListener('submit', (event) => {
    const form = event.target.closest('form[data-form="floor-ask"]')
    if (!form) return
    event.preventDefault()
    const text = form.elements.utterance.value
    const where = answerWhere(text)
    if (where) { floorState.where = { utterance: text, answer: where }; floorState.message = ''; refresh(); root.querySelector('.floor-where')?.scrollIntoView?.({ block: 'nearest' }); return }
    const unit = matchUnit(text, unitsForRole(floorState.roleId))
    if (!unit) { floorState.message = T.askMiss; refresh(); return }
    floorState.message = ''; floorState.districtId = unit.moduleId; leaveSkeleton()
    runUnit(unit.id, text)
  })
}
