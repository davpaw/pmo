import { groupedClaims, repositoryFresh } from './repository-state.js'
import { prResolved, prStatus, prStateFresh } from './pull-requests.js'
/**
 * PMO views. Pure: each takes the loaded context and returns an html`` result.
 * Every value from a data file is interpolated through the auto-escaping
 * template, never concatenated.
 */

import { factsForStep, snapshotState } from './snapshot.js'
import { moduleGaps } from './module-gaps.js'
import { betaReadiness } from './beta.js'
import { html } from '@highered/shared-ui'
import { buildBrief, renderBriefMarkdown } from './briefing.js'
import { branchNameFor, decisionScore, nextSteps, rankOpenSteps, readiness, rollup, stepsForModule, transitiveDependents } from './plan.js'
import { isOpen } from './schema.js'
import { releaseFacts } from './release-view.js'
import { editorView } from './plan-editor.js'

const STATUS_LABEL = { complete: 'Complete', in_progress: 'In progress', incomplete: 'Incomplete', roadmap: 'Roadmap' }
const STATUS_TONE = { complete: 'ok', in_progress: 'info', incomplete: 'warn', roadmap: 'neutral' }
const RISK_TONE = { low: 'ok', medium: 'warn', high: 'danger' }

export const NAV = [
  ['overview', 'Overview'],
  ['modules', 'Modules'],
  ['architecture', 'Logical architecture'],
  ['entities', 'Entities'],
  ['capabilities', 'Capabilities'],
  ['roadmap', 'Roadmap'],
  ['edit', 'Edit plan'],
  ['beta', 'Beta readiness'],
  ['decisions', 'Decisions'],
  ['guardrails', 'Guardrails'],
  ['git', 'Git and rules'],
]

const PHASE_OPTIONS = [['all', 'All scopes'], ['beta', 'Beta'], ['post-beta', 'Post-beta'], ['unclassified', 'Unclassified']]
const chip = (tone, text) => html`<span class="chip chip-${tone}">${text}</span>`
const statusChip = (status) => chip(STATUS_TONE[status] ?? 'neutral', STATUS_LABEL[status] ?? status)
const riskChip = (risk) => (risk ? chip(RISK_TONE[risk.level] ?? 'neutral', risk.level) : '')
const stepLink = (id, title) => html`<a href="#/steps/${id}">${id}${title ? html` ${title}` : ''}</a>`
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

/**
 * The address of the module launcher, only when this page is itself open on this machine. A PMO served from anywhere
 * else (a deployed copy) gets no link and no port: the launcher is for localhost only and is never deployed.
 */
export const launcherLink = ({ hostname, project } = {}) => {
  const port = project?.ports?.['module-launcher']
  if (!LOOPBACK_HOSTS.has(String(hostname ?? '').toLowerCase()) || !Number.isInteger(port)) return null
  return { href: `http://localhost:${port}/`, port }
}

const moduleLink = (id) => html`<a href="#/modules/${id}">${id}</a>`
const moduleLinks = (ids) => (ids.length ? ids.map((id, i) => html`${i > 0 ? ', ' : ''}${moduleLink(id)}`) : html`<span class="muted">none</span>`)

const progress = (counts) => {
  const pct = (n) => (counts.total ? (n / counts.total) * 100 : 0)
  return html`<div class="progress" role="img" aria-label="${counts.complete} of ${counts.total} steps complete">
    <span class="progress-bar progress-complete" style="width:${pct(counts.complete)}%"></span>
    <span class="progress-bar progress-active" style="width:${pct(counts.in_progress + counts.incomplete)}%"></span>
    <span class="progress-bar progress-roadmap" style="width:${pct(counts.roadmap)}%"></span>
  </div>`
}

const countLine = (c) => html`${c.complete} complete, ${c.in_progress + c.incomplete} to finish, ${c.roadmap} roadmap`
const lastMergedPullRequest = (state) => {
  const rows = (state?.pullRequests || []).filter((pr) => pr.state === 'MERGED' && pr.mergeVerified && !pr.discoveryError)
  rows.sort((a, b) => b.number - a.number)
  return rows[0] || null
}

const section = (title, body, extra = '') => html`<section class="panel"><h2>${title}</h2>${extra}${body}</section>`
const table = (head, rows, empty = 'Nothing to show.') =>
  rows.length
    ? html`<div class="table-wrap"><table><thead><tr>${head.map((h) => html`<th scope="col">${h}</th>`)}</tr></thead><tbody>${rows}</tbody></table></div>`
    : html`<p class="muted">${empty}</p>`

const includesText = (text, query) => !query || String(text).toLowerCase().includes(query.toLowerCase())

const select = (name, value, options, label) => html`<label class="field"><span>${label}</span>
  <select data-filter="${name}">${options.map(([v, l]) => html`<option value="${v}" ${v === value ? 'selected' : ''}>${l}</option>`)}</select></label>`
const search = (name, value, label) => html`<label class="field"><span>${label}</span>
  <input type="search" data-filter="${name}" value="${value}" placeholder="Filter" /></label>`

// ---------------------------------------------------------------- overview
const overview = (ctx) => {
  const { index, catalog } = ctx
  const roll = rollup(index)
  const o = roll.overall
  const latestMerge = lastMergedPullRequest(index.pullRequests)
  const next = nextSteps(index, 5)
  const blockingQuestions = [...index.steps.values()].filter(({ step }) => isOpen(step) && (step.questions ?? []).some((q) => q.blocking))
  const agentsMissing = catalog.agents.filter((a) => !a.defined)
  return html`
    ${awaitingMergeQueue(ctx)}
    <div class="grid cards">
      <article class="card"><h3>Steps complete</h3><p class="big">${o.complete}<span class="muted"> / ${o.total}</span></p>${progress(o)}<p class="muted">${countLine(o)}</p></article>
      <article class="card"><h3>Remaining effort</h3><p class="big">${o.remainingPoints}<span class="muted"> pts</span></p><p class="muted">XS=1, S=2, M=3, L=5, XL=8 across open steps.</p></article>
      <article class="card"><h3>Modules</h3><p class="big">${catalog.counts.modules}</p><p class="muted">${Object.entries(catalog.counts.byKind).map(([k, n]) => `${n} ${k}`).join(', ')}</p></article>
      <article class="card"><h3>Capabilities</h3><p class="big">${catalog.counts.capabilities}</p><p class="muted">${catalog.counts.read} read, ${catalog.counts.propose} propose. Agents defined: ${catalog.counts.agentsDefined} of ${catalog.counts.agents}.</p></article>
      <article class="card"><h3>Last merge</h3>${latestMerge
        ? html`<p class="big">#${latestMerge.number}</p><p><a href="${latestMerge.url}" target="_blank" rel="noreferrer">${latestMerge.title || `PR #${latestMerge.number}`}</a></p><p class="muted">${prStatus(latestMerge, index.pullRequests, index.prNow)}${index.pullRequests?.checkedAt ? ` · checked ${index.pullRequests.checkedAt}` : ''}</p>`
        : html`<p class="big">Unknown</p><p class="muted">No verified merged pull request is available in current PR tracking.</p>`}</article>
    </div>
    ${section('By workstream', html`<div class="ws-list">${roll.workstreams.map((ws) => html`
      <div class="ws-row"><div><strong>${ws.id}. ${ws.title}</strong><div class="muted">${countLine(ws.counts)}</div></div>${progress(ws.counts)}</div>
      <ul class="epic-list">${ws.epics.map((e) => html`<li><span class="epic-id">${e.id}</span> ${e.title}<span class="muted"> - ${countLine(e.counts)}</span></li>`)}</ul>`)}</div>`)}
    ${section('Do next (plan prerequisites satisfied; verify machine preflight)', table(['Step', 'Status', 'Effort', 'Risk', 'Value', 'Score'], next.map((r) => html`<tr>
      <td>${stepLink(r.id, r.title)}</td><td>${statusChip(r.status)}</td><td>${r.effort?.size}</td><td>${riskChip(r.risk)}</td><td>${r.value?.score}/5</td><td>${r.score}</td></tr>`)),
      html`<p class="muted">Score = value x 10 / effort points, discounted by risk. See Decisions for the full ranked list including blocked work.</p>`)}
    ${section('Needs a human decision', blockingQuestions.length
      ? html`<ul>${blockingQuestions.map(({ id, step }) => html`<li>${stepLink(id, step.title)}: ${step.questions.filter((q) => q.blocking).map((q) => q.ask).join(' / ')}</li>`)}</ul>`
      : html`<p class="muted">No open step has a blocking question.</p>`)}
    ${section('Known gaps', html`<ul>
      <li>Registry agents without a definition: ${agentsMissing.length ? agentsMissing.map((a) => a.id).join(', ') : 'none'}.</li>
      <li>Work units whose registry status is still "planned": ${catalog.capabilities.filter((c) => c.registryStatus === 'planned').length} of ${catalog.capabilities.length}.</li>
      <li>Modules at scaffold maturity: ${catalog.modules.filter((m) => m.maturity === 'scaffold').map((m) => m.id).join(', ') || 'none'}.</li></ul>`)}`
}

// ----------------------------------------------------------------- modules
const modulesView = (ctx, ui) => {
  const { catalog, index } = ctx
  const kinds = ['all', ...new Set(catalog.modules.map((m) => m.kind))]
  const f = ui.modules
  const rows = catalog.modules
    .filter((m) => (f.phase === 'all' || m.phase === f.phase) && (f.kind === 'all' || m.kind === f.kind) && (includesText(`${m.id} ${m.title} ${m.summary}`, f.q)))
    .map((m) => {
      const steps = stepsForModule(index, m.id)
      const open = steps.filter(({ step }) => isOpen(step)).length
      return html`<tr>
        <td>${moduleLink(m.id)} ${chip('neutral', m.phase ?? 'unclassified')}<div class="muted">${m.title}</div></td><td>${m.kind}</td><td>${m.version ?? ''}</td><td>${m.maturity ? chip('neutral', m.maturity) : ''}</td>
        <td>${m.pilot ? html`<a href="#/modules/${m.pilot.package}">${m.pilot.package}</a>` : m.pilotFor?.length ? html`pilot for ${moduleLinks(m.pilotFor)}` : html`<span class="muted">-</span>`}</td>
        <td>${steps.length - open} done, ${open} open</td></tr>`
    })
  const launcher = launcherLink({ hostname: ctx.hostname, project: ctx.project })
  return html`${launcher ? html`<p class="note">Start, stop and open modules from the <a href="${launcher.href}" target="_blank" rel="noopener noreferrer">module launcher</a> (localhost only; run <code>npm --workspace @highered/module-launcher run start</code> first and open the address it prints).</p>` : ''}
    <div class="filters">${search('modules.q', f.q, 'Search modules')}${select('modules.kind', f.kind, kinds.map((k) => [k, k]), 'Kind')}${select('modules.phase', f.phase, PHASE_OPTIONS, 'Beta scope')}</div>
    ${table(['Module', 'Kind', 'Version', 'Maturity', 'Pilot', 'Plan steps'], rows, 'No module matches.')}`
}

const moduleDetail = (ctx, id) => {
  const { catalog, index, live } = ctx
  const m = catalog.modules.find((x) => x.id === id)
  if (!m) return html`<p>Unknown module "${id}". <a href="#/modules">Back to modules</a></p>`
  const caps = catalog.capabilities.filter((c) => c.module === id)
  const steps = stepsForModule(index, id)
  const git = live?.modules?.[id]
  return html`
    <p><a href="#/modules">All modules</a></p>
    <div class="panel">
      <h2>${m.title} <span class="muted">${m.name}</span></h2>
      <p>${m.summary}</p>
      <dl class="facts">
        <dt>Kind</dt><dd>${m.kind}${m.scope ? ` (${m.scope})` : ''}</dd>
        <dt>Version</dt><dd>${m.version ?? 'n/a'}</dd>
        ${releaseFacts(html, git?.release, ctx.project)}
        <dt>Maturity</dt><dd>${m.maturity ?? 'n/a'}</dd>
        <dt>Path</dt><dd><code>${m.path}</code> ${m.hasTests ? chip('ok', 'has tests') : chip('warn', 'no tests')}</dd>
        <dt>Run</dt><dd>${m.dev ? html`<code>${m.dev.command}</code> on port ${m.dev.port ?? 'unknown'}${m.dev.previewPort ? `, preview ${m.dev.previewPort}` : ''}` : html`<span class="muted">library, no dev server</span>`}</dd>
        <dt>Pilot</dt><dd>${m.pilot ? html`<a href="#/modules/${m.pilot.package}">${m.pilot.package}</a> v${m.pilot.version ?? '?'}${m.pilot.dev ? html`: <code>${m.pilot.dev.command}</code> port ${m.pilot.dev.port ?? 'unknown'}` : ''}` : m.pilotFor?.length ? html`pilot version of ${moduleLinks(m.pilotFor)}` : html`<span class="muted">no pilot version</span>`}</dd>
        <dt>Depends on</dt><dd>${moduleLinks(m.dependsOn ?? [])}</dd>
        <dt>Used by</dt><dd>${moduleLinks(m.dependents ?? [])}</dd>
        ${git?.last ? html`<dt>Last commit</dt><dd><code>${git.last.hash}</code> ${git.last.date} ${git.last.subject} <span class="muted">(${git.commits} commits touching the package)</span></dd>` : ''}
      </dl>
      ${m.design ? html`<h3>Design</h3><p><strong>${m.design.headline}</strong></p><p class="muted">Family ${m.design.family}, depth ${m.design.depth}, wave ${m.design.wave}${m.design.agent ? `, agent ${m.design.agent.id} (${m.design.agent.runtime})` : ''}.</p>
        ${m.design.gaps?.length ? html`<h4>Recorded gaps</h4><ul>${m.design.gaps.map((g) => html`<li>${g}</li>`)}</ul>` : ''}` : ''}
      ${m.policies?.length ? html`<h3>Rules this module follows</h3><ul>${m.policies.map((p) => html`<li>${p}</li>`)}</ul>` : ''}
    </div>
    ${section(`Plan steps (${steps.length})`, table(['Step', 'Status', 'Effort', 'Value'], steps.map(({ id: sid, step }) => html`<tr>
      <td>${stepLink(sid, step.title)}</td><td>${statusChip(step.status)}</td><td>${step.effort?.size ?? ''}</td><td>${step.value ? `${step.value.score}/5` : ''}</td></tr>`), 'No step touches this module.'))}
    ${section(`Capabilities (${caps.length})`, table(['Work unit', 'Effect', 'Registry', 'Route', 'Agent'], caps.map((c) => html`<tr>
      <td>${c.label}<div class="muted"><code>${c.id}</code></div></td><td>${c.effect}</td><td>${c.registryStatus}</td><td><code>${c.method} ${c.path}</code></td><td>${c.agent}${c.agentDefined ? '' : html` ${chip('warn', 'undefined')}`}</td></tr>`), 'This module owns no work units.'))}`
}

// ------------------------------------------------------------ capabilities
const capabilitiesView = (ctx, ui) => {
  const { catalog } = ctx
  const f = ui.capabilities
  const owners = ['all', ...new Set(catalog.capabilities.map((c) => c.module))].sort()
  const refs = ctx.live?.referencedBy ?? {}
  const rows = catalog.capabilities
    .filter((c) => (f.phase === 'all' || c.phase === f.phase) && (f.module === 'all' || c.module === f.module) && (f.effect === 'all' || c.effect === f.effect) && includesText(`${c.id} ${c.label}`, f.q))
    .map((c) => html`<tr><td>${c.label}<div class="muted"><code>${c.id}</code></div></td><td>${moduleLink(c.module)} ${chip('neutral', c.phase ?? 'unclassified')}</td><td>${c.effect}</td>
      <td><code>${c.method} ${c.path}</code></td><td>${c.agent}${c.agentDefined ? '' : html` ${chip('warn', 'undefined')}`}</td>
      <td>${refs[c.id] ? moduleLinks(refs[c.id]) : html`<span class="muted">-</span>`}</td></tr>`)
  return html`<p class="muted">Delivered capabilities are the 126 GW MCP work units the platform server mounts. "Referenced by" lists other packages whose source mentions the unit (heuristic, from the generated live data).</p>
    <div class="filters">${search('capabilities.q', f.q, 'Search')}${select('capabilities.module', f.module, owners.map((o) => [o, o]), 'Module')}${select('capabilities.phase', f.phase, PHASE_OPTIONS, 'Beta scope')}${select('capabilities.effect', f.effect, [['all', 'all'], ['read', 'read'], ['propose', 'propose']], 'Effect')}</div>
    <p>${rows.length} of ${catalog.capabilities.length} work units</p>
    ${table(['Work unit', 'Module', 'Effect', 'Route', 'Agent', 'Referenced by'], rows, 'No work unit matches.')}`
}

// ----------------------------------------------------------------- roadmap
const roadmapView = (ctx, ui) => {
  const { plan } = ctx
  const f = ui.roadmap
  const statusOptions = [['all', 'all'], ['complete', STATUS_LABEL.complete], ['in_progress', STATUS_LABEL.in_progress]]
  const workstreamOptions = [['all', 'all'], ...plan.workstreams.map((ws) => [ws.id, `${ws.id}. ${ws.title}`])]
  const modules = [...new Set(plan.workstreams
    .flatMap((ws) => ws.epics)
    .flatMap((epic) => epic.steps)
    .flatMap((step) => step.modules || []))].sort()
  const moduleOptions = [['all', 'all modules'], ...modules.map((id) => [id, id])]
  const visibleWorkstreams = plan.workstreams.filter((ws) => f.workstream === 'all' || ws.id === f.workstream)
  return html`<div class="filters">${select('roadmap.status', f.status, statusOptions, 'Status')}${select('roadmap.workstream', f.workstream, workstreamOptions, 'Workstream')}${select('roadmap.module', f.module, moduleOptions, 'Module')}</div>
    ${modules.length ? html`<p class="muted roadmap-jump">Jump to module: ${modules.map((id, i) => html`${i > 0 ? ', ' : ''}<a href="#/modules/${id}">${id}</a>`)}</p>` : ''}
    ${visibleWorkstreams.map((ws) => html`<section class="panel"><h2>${ws.id}. ${ws.title}</h2><p class="muted">${ws.summary}</p>
      ${ws.epics.map((epic) => {
        const steps = epic.steps.filter((s) => (f.status === 'all' || s.status === f.status) && (f.module === 'all' || (s.modules || []).includes(f.module)))
        if (!steps.length) return ''
        return html`<h3>${epic.id} ${epic.title}</h3><p class="muted">${epic.summary}</p>
          <ul class="steps">${steps.map((s) => html`<li class="step-row"><span>${statusChip(s.status)}</span><span>${stepLink(s.id, s.title)}
            ${isOpen(s) ? html`<span class="muted"> ${s.effort?.size} effort, ${s.risk?.level} risk, value ${s.value?.score}/5${s.kind && s.kind !== 'build' ? `, ${s.kind}` : ''}</span>` : ''}</span></li>`)}</ul>`
      })}</section>`)}`
}

// Readiness is a plan/evidence index, not a production go/no-go decision.
const betaView = ({ index }) => {
  const report = betaReadiness(index)
  return html`<p>${report.complete} beta steps marked complete; ${report.open} open. ${report.covered} of ${report.total} exit criteria have complete plan coverage.</p>
    <p class="muted">Criterion text comes from epic 7.1; associated epics and steps are mapped in packages/pmo/data/beta.json. Completion and evidence paths are author claims. Review the evidence and run step 7.7.3 before a design-partner go/no-go. Post-beta scope follows the beta release.</p>
    ${report.criteria.map((criterion) => section(`${criterion.id}: ${criterion.title}`, html`<p>${criterion.complete.length} complete, ${criterion.open.length} open. ${criterion.covered ? 'Plan coverage complete; evidence review required.' : 'Plan coverage incomplete.'}</p>
      ${criterion.missing.length ? html`<p role="alert">Missing plan references: ${criterion.missing.join(', ')}</p>` : ''}
      ${table(['Step', 'Plan status', 'Evidence'], criterion.rows.map(({ step }) => html`<tr><td>${stepLink(step.id, step.title)}</td><td>${statusChip(step.status)}</td><td>${(step.evidence ?? []).length ? (step.evidence ?? []).map((path) => html`<div><code>${path}</code></div>`) : 'No evidence recorded'}</td></tr>`))}`))}`
}

const prType = (pr) => pr.kind === 'delivery' ? 'Implementation delivery' : pr.kind === 'plan' ? 'Plan decision' : 'Other pull request'
const prCard = (ctx, pr) => html`<article><h4><a href="${pr.url}" target="_blank" rel="noreferrer">#${pr.number}: ${pr.title}</a></h4>
  <p>${prStatus(pr, ctx.index.pullRequests, ctx.index.prNow)} · ${prType(pr)} ${pr.stepId ? html`for ${stepLink(pr.stepId)}` : ''}</p>
  ${pr.blocks.map((block) => html`<p>${stepLink(block.id, block.title)}: ${block.reason}${block.proposed ? ' (proposed only; not approved scope)' : ''}${block.followUps.length ? `; follows ${block.followUps.join(', ')}` : ''}</p>`)}
</article>`

const awaitingMergeQueue = (ctx) => {
  const state = ctx.index.pullRequests
  const fresh = prStateFresh(state, ctx.index.prNow)
  const records = (state?.pullRequests || []).filter((pr) => pr.state === 'OPEN' || (pr.state === 'MERGED' && !pr.mergeVerified)).sort((a, b) => b.number - a.number)
  return html`<section class="panel" aria-label="Awaiting review / merge"><h2>Awaiting review / merge ${chip(fresh ? 'info' : 'warn', fresh ? records.length : `${records.length} last known`)}</h2>
    <p>${fresh ? `Checked ${state.checkedAt}.` : state ? `PR tracking is stale or unavailable. Last checked ${state.checkedAt}; refresh to verify the queue.` : 'PR tracking has not been synced. Refresh to load PRs awaiting review or merge.'} ${ctx.prMessage || ''}</p>
    <button type="button" data-pr-refresh>Refresh PR tracking</button>
    ${records.map((pr) => prCard(ctx, pr))}
    ${!records.length ? html`<p class="muted">${fresh ? 'No PRs are awaiting review or merge.' : 'Waiting PRs are unknown until tracking is refreshed.'}</p>` : ''}
  </section>`
}

const prTracking = (ctx, stepId = null) => {
  const state = ctx.index.pullRequests
  const records = (state?.pullRequests || []).filter((pr) => stepId ? pr.stepId === stepId || pr.blocks.some((b) => b.id === stepId) : pr.kind === 'plan' && pr.state !== 'OPEN' && pr.state !== 'MERGED' && !prResolved(pr, state, ctx.index.prNow))
  if (!stepId && !records.length) return ''
  return html`<section class="panel"><h3>${stepId ? 'Pull request delivery and prerequisites' : 'Unresolved closed PR decisions'}</h3>
    <p>${state ? `Checked ${state.checkedAt}.` : 'PR tracking has not been synced.'} ${ctx.prMessage || ''}</p>
    <button type="button" data-pr-refresh>Refresh PR tracking</button>
    ${records.map((pr) => prCard(ctx, pr))}
    ${!records.length ? html`<p class="muted">${state?.ok ? 'No matching PR delivery or prerequisites.' : 'Required PRs remain unresolved until sync can verify them.'}</p>` : ''}
  </section>`
}

// --------------------------------------------------------------- decisions
// ---------------------------------------------------------------- decisions
/** Open steps whose blocking questions must be answered before work can start, with why and the default. */
export const answersNeeded = (index) => [...index.steps.values()]
  .filter(({ step }) => isOpen(step))
  .map(({ id, step }) => ({ id, title: step.title, questions: (step.questions ?? []).filter((q) => q.blocking) }))
  .filter((entry) => entry.questions.length)

const answersNeededSection = (index) => {
  const waiting = answersNeeded(index)
  return section('Answers needed', waiting.length
    ? html`<ul class="answers-needed">${waiting.map(({ id, title, questions }) => html`<li>${stepLink(id, title)}<ul>${questions.map((q) => html`<li><strong>${q.ask}</strong>
      ${q.why ? html`<div class="muted">Why it matters: ${q.why}</div>` : ''}
      <div class="muted">Default: ${q.default ? q.default : 'none, an answer is required'}</div></li>`)}</ul></li>`)}</ul>`
    : html`<p class="muted">No open step is waiting on an answer.</p>`)
}

const decisionsView = (ctx, ui) => {
  const { index, plan } = ctx
  const f = ui.decisions
  const rows = rankOpenSteps(index, {
    includeBlocked: f.blocked === 'show',
    phase: f.phase === 'all' ? undefined : f.phase,
    status: f.status === 'all' ? undefined : [f.status],
    workstream: f.workstream === 'all' ? undefined : f.workstream,
  })
  return html`${answersNeededSection(index)}${awaitingMergeQueue(ctx)}${prTracking(ctx)}<p class="muted">Open steps ranked by beta scope first, then decision score: value x 10 / effort points, discounted by risk (low x1, medium x0.8, high x0.6). Ties break on how much work the step unblocks.</p>
    <div class="filters">
      ${select('decisions.status', f.status, [['all', 'all open'], ['incomplete', 'incomplete'], ['roadmap', 'roadmap'], ['in_progress', 'in progress']], 'Status')}
      ${select('decisions.workstream', f.workstream, [['all', 'all'], ...plan.workstreams.map((w) => [w.id, `${w.id}. ${w.title}`])], 'Workstream')}
      ${select('decisions.phase', f.phase, PHASE_OPTIONS, 'Beta scope')}${select('decisions.blocked', f.blocked, [['hide', 'prerequisites satisfied only'], ['show', 'include blocked']], 'Blocked work')}
    </div>
    ${table(['Step', 'Status', 'Effort', 'Risk', 'Value', 'Score', 'Unblocks', 'Waiting on'], rows.map((r) => html`<tr>
      <td>${stepLink(r.id, r.title)} ${chip('neutral', r.phase)}<div class="muted">${r.modules.join(', ')}</div></td><td>${statusChip(r.status)}</td><td>${r.effort?.size}</td>
      <td>${riskChip(r.risk)}</td><td>${r.value?.score}/5</td><td><strong>${r.score}</strong></td><td>${r.unblocks}</td>
      <td>${r.blockedBy.length ? r.blockedBy.map((b, i) => html`${i > 0 ? ', ' : ''}${b.url ? html`<a href="${b.url}">${b.id}: ${b.status}</a>` : html`<span>${b.id}: ${b.status}</span>`}`) : html`<span class="muted">prerequisites satisfied; preflight unknown</span>`}</td></tr>`), 'No open step matches.')}`
}

// -------------------------------------------------------------- step detail
const stepDetail = (ctx, id) => {
  const { index, catalog, project, guardrails } = ctx
  const entry = index.steps.get(id)
  if (!entry && index.pullRequests?.pullRequests.some((pr) => pr.blocks.some((b) => b.id === id && b.proposed))) return html`<h2>Proposed step ${id}</h2><p>This step is pending plan review and merge. It is not approved scope and cannot start.</p>${prTracking(ctx, id)}`
  if (!entry) return html`<p>Unknown step "${id}". <a href="#/roadmap">Back to the roadmap</a></p>`
  const { step } = entry
  const open = isOpen(step)
  const ready = readiness(index, id)
  const unblocks = transitiveDependents(index, id)
  const brief = open ? buildBrief({ index, id, catalog, project, guardrails, facts: factsForStep(ctx, id), moduleGaps: moduleGaps(catalog) }) : null
  const markdown = brief ? renderBriefMarkdown(brief) : ''
  return html`
    ${prTracking(ctx, id)}
    <p><a href="#/roadmap">Roadmap</a> / ${entry.workstream.id}. ${entry.workstream.title} / ${entry.epic.id} ${entry.epic.title}</p>
    <div class="panel">
      <h2>${id} ${step.title} ${statusChip(step.status)}</h2>
      <p>${step.summary}</p>
      <dl class="facts">
        <dt>Kind</dt><dd>${step.kind ?? 'build'}</dd>
        <dt>Modules</dt><dd>${moduleLinks(step.modules ?? [])}</dd>
        ${open ? html`
          <dt>Effort</dt><dd>${step.effort.size}${step.effort.notes ? html` <span class="muted">${step.effort.notes}</span>` : ''}</dd>
          <dt>Risk</dt><dd>${riskChip(step.risk)} ${step.risk.notes}</dd>
          <dt>Value</dt><dd>${step.value.score}/5 ${step.value.why}</dd>
          <dt>Decision score</dt><dd>${decisionScore(step)}</dd>` : html`
          <dt>Completed</dt><dd>${step.completedAt ?? 'before the plan recorded dates'}</dd>
          <dt>Evidence</dt><dd><ul class="plain">${(step.evidence ?? []).map((e) => html`<li><code>${e}</code></li>`)}</ul></dd>`}
        <dt>Delivery</dt><dd>${ctx.live?.mergedSteps?.includes(id) ? `complete on ${ctx.live.canonicalBase}; remote refs may be stale` : step.status === 'complete' ? 'author marked complete; merge status unknown or awaiting review' : 'planned or in progress'}</dd>
        <dt>Depends on</dt><dd>${(step.dependsOn ?? []).length ? step.dependsOn.map((d, i) => html`${i > 0 ? ', ' : ''}<a href="#/steps/${d}">${d}</a> (${STATUS_LABEL[index.steps.get(d)?.step.status] ?? 'unknown'})`) : html`<span class="muted">none</span>`}</dd>
        <dt>Unblocks</dt><dd>${unblocks.length ? unblocks.map((d, i) => html`${i > 0 ? ', ' : ''}<a href="#/steps/${d}">${d}</a>`) : html`<span class="muted">nothing</span>`}</dd>
        ${open ? html`<dt>Plan prerequisites</dt><dd>${ready.ready ? chip('neutral', 'satisfied') : chip('danger', 'blocked')} ${ready.blockers.map((b) => `${b.id} (${b.status})`).join(', ')}</dd>` : ''}
        ${open ? html`<dt>Machine preflight</dt><dd>${brief.canStart.state === 'unknown' ? chip('warn', 'unknown') : brief.canStart.state === 'blocked' ? chip('danger', 'blocked') : chip('info', brief.canStart.state)} ${brief.canStart.reasons.join('; ')}. Re-run start before changing branches.</dd>` : ''}
        ${step.externalDeps?.length ? html`<dt>External</dt><dd>${step.externalDeps.join(', ')}</dd>` : ''}
        ${step.notes ? html`<dt>Notes</dt><dd>${step.notes}</dd>` : ''}
      </dl>
      ${step.acceptance?.length ? html`<h3>Acceptance and evidence</h3><p class="muted">Evidence paths are recorded by the author; each criterion still needs review.</p>${table(['Criterion', 'Review status', 'Recorded evidence'], step.acceptance.map((a) => html`<tr><td>${a}</td><td>${step.status === 'complete' ? 'author marked complete; review required' : 'open'}</td><td>${(step.evidence ?? []).join(', ') || 'none'}</td></tr>`))}` : ''}
      ${step.questions?.length ? html`<h3>Questions before starting</h3><ul>${step.questions.map((q) => html`<li>${q.blocking ? chip('danger', 'blocking') : chip('neutral', 'default')} ${q.ask}
        <div class="muted">${q.why}${q.default ? ` Default: ${q.default}` : ''}</div></li>`)}</ul>` : ''}
    </div>
    ${open && brief?.ok ? html`<section class="panel"><h2>Agent brief</h2>
      <p>Tell an agent: <code>implement step ${id}</code>. It runs <code>npm run pmo -- brief ${id}</code>, which adds live git and environment checks to the text below.</p>
      <p>Branch: <code>${branchNameFor(id, step)}</code></p>
      <button type="button" class="button" data-copy="brief-text">Copy brief</button> <span class="muted" data-copy-status role="status"></span>
      <pre id="brief-text" class="brief">${markdown}</pre></section>` : ''}`
}

// -------------------------------------------------------------- guardrails
const guardrailsView = (ctx, ui) => {
  const { guardrails } = ctx
  const f = ui.guardrails
  const rules = guardrails.rules ?? guardrails
  const sourceOf = (r) => String(r.source ?? '')
  const docOf = (r) => sourceOf(r).split(';')[0].split(' §')[0].trim()
  const sources = ['all', ...new Set(rules.map(docOf).filter(Boolean))]
  const filtered = rules.filter((r) => (f.source === 'all' || docOf(r) === f.source) && includesText(`${r.id} ${r.title} ${r.rule}`, f.q))
  return html`<p class="muted">Rules distilled from docs/ and the repo memory. Enforcement says how a rule is checked: a test, a validator, a pre-commit or CI check, or review only.</p>
    <div class="filters">${search('guardrails.q', f.q, 'Search rules')}${select('guardrails.source', f.source, sources.map((s) => [s, s]), 'Source')}</div>
    ${table(['Rule', 'Severity', 'Applies to', 'Enforcement'], filtered.map((r) => html`<tr>
      <td><strong>${r.id}</strong> ${r.title}<div>${r.rule}</div><div class="muted">${sourceOf(r)}</div></td>
      <td>${chip(r.severity === 'must' ? 'danger' : 'warn', r.severity)}</td><td>${(r.appliesTo ?? []).join(', ')}</td>
      <td>${r.enforcement?.kind}${r.enforcement?.ref ? html`<div class="muted"><code>${r.enforcement.ref}</code></div>` : ''}</td></tr>`), 'No rule matches.')}`
}

// --------------------------------------------------------------------- git
const gitView = (ctx) => {
  const { project, live } = ctx
  const repository = ctx.repositoryState || live
  const claims = groupedClaims(repository, ctx.index)
  const fresh = repositoryFresh(repository, ctx.repositoryOnline, ctx.index.prNow)
  const checked = Number.isFinite(Date.parse(repository?.generatedAt)) ? new Date(repository.generatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Unknown'
  const claimTable = (rows, empty) => table(['Step', 'Approved status', 'Branch'], rows.map(row => html`<tr><td>${stepLink(row.id, row.title)}</td><td>${statusChip(row.status)}</td><td><ul class="claim-branches">${row.branches.map(name => html`<li><code>${name}</code></li>`)}</ul></td></tr>`), empty)
  return html`
    ${section('Branching', html`<ul>${project.branching.rules.map((r) => html`<li>${r}</li>`)}</ul>
      <dl class="facts"><dt>Main</dt><dd><code>${project.mainBranch}</code> on <code>${project.remote}</code> (${project.repository})</dd>
      <dt>Step branch</dt><dd><code>${project.branching.step}</code></dd><dt>Plan branch</dt><dd><code>${project.branching.plan}</code></dd><dt>Release branch</dt><dd><code>${project.branching.release}</code></dd></dl>`)}
    ${section('Commits', html`<p>Subject must start with the step id: <code>${project.commit.example}</code>. Plan branches use <code>plan: ...</code>, release branches <code>release: ...</code>.</p>`)}
    ${section('Isolation', html`<p>A step branch may change only the files owned by the modules the step lists, plus the plan file for its own step. Frozen paths:</p>
      <ul>${project.frozenPaths.map((p) => html`<li><code>${p.glob}</code> - ${p.reason}</li>`)}</ul>
      <p class="muted">Shared contracts under <code>${project.contractPaths.join(', ')}</code> change only when the step names them in its scope.</p>`)}
    ${section('Enforcement', html`<ul><li>Local: <code>npm run pmo -- hooks install</code> sets up pre-commit and commit-msg hooks.</li>
      <li>CI: the pmo-guard workflow re-runs the same checks on every pull request. Hooks can be bypassed; CI is the check of record.</li>
      <li>GitHub branch protection for main is a repository setting (plan step 6.1.5).</li></ul>`)}
    ${section('Delivery review', html`<p>${snapshotState(live, ctx.plan, Date.now(), ctx.catalog).detail}</p><p>Local branch: ${live?.branch ?? 'unknown'}. Main reference: ${live?.canonicalBase ?? 'unknown'} (${live?.remoteRefresh ?? 'not refreshed'}).</p><p>Current branch PR: ${live?.pullRequest ? `#${live.pullRequest.number}, ${live.pullRequest.state}, base ${live.pullRequest.baseRefName}, merge state ${live.pullRequest.mergeStateStatus}` : 'unknown or none; GitHub access may be unavailable'}.</p><p>Plan editing remains read-only until step 6.1.7. Jira completion automation is tracked by 6.2.8.</p>${live?.intake ? html`<p>Jira inbox synced ${live.intake.syncedAt}; approval is cached and must be rechecked on handoff.</p>${table(['Issue', 'Cached status', 'Handoff'], live.intake.items.map((item) => html`<tr><td>${item.key}</td><td>${item.status}</td><td>${item.stage}</td></tr>`))}` : html`<p>Jira inbox unavailable; run pmo changes sync.</p>`}`)}
    ${section('Repository state', html`
      <p>The working-tree status below belongs to the local checkout serving this PMO. The approved plan and pull request delivery are tracked separately.</p>
      <p>${chip(fresh ? 'ok' : 'warn', fresh ? 'Checked locally' : 'Snapshot — freshness unverified')} ${ctx.repositoryMessage || ''}</p>
      <button type="button" data-repository-refresh>Refresh repository state</button>
      ${repository ? html`<dl class="facts repository-facts"><dt>Last checked</dt><dd><time datetime="${repository.generatedAt}" title="${repository.generatedAt}">${checked}</time>${fresh ? '' : html` <span class="muted">(saved snapshot; current state unverified)</span>`}</dd>
        <dt>Server checkout</dt><dd><code>${repository.branch}</code></dd>
        <dt>Checkout commit</dt><dd><code>${repository.head}</code></dd>
        <dt>Working tree</dt><dd>${repository.clean ? chip('ok', 'Clean') : chip('warn', 'Uncommitted local changes')}</dd>
        <dt>Locally cached main</dt><dd><code>${repository.mainRef || `${project.remote}/${project.mainBranch}`}</code>${repository.mainHead ? html` at <code>${repository.mainHead.slice(0, 12)}</code>` : ' — unavailable'}</dd>
        <dt>Checkout commits</dt><dd>${repository.totalCommits}</dd></dl>
        <h3>Claimed steps (${claims.active.length})</h3>
        ${claimTable(claims.active, 'No active claims in this snapshot.')}
        ${!fresh ? html`<p class="muted">Refresh locally to verify current claims.</p>` : ''}
        <details><summary>Inactive step branches (${claims.inactive.length} ${claims.inactive.length === 1 ? 'step' : 'steps'})</summary>${claimTable(claims.inactive, 'No inactive step branches in this snapshot.')}</details>
        ${claims.unknown.length ? html`<details><summary>Activity unknown (${claims.unknown.length} ${claims.unknown.length === 1 ? 'step' : 'steps'})</summary><p>These entries lack verified activity metadata; refresh locally to classify them.</p>${claimTable(claims.unknown, '')}</details>` : ''}`
      : html`<p class="muted">No repository snapshot is available. Run the local PMO to enable refresh, or generate a saved snapshot with <code>npm run pmo -- build --git</code>.</p>`}`)}`

}

export const DEFAULT_UI = () => ({
  modules: { q: '', kind: 'all', phase: 'all' },
  capabilities: { q: '', module: 'all', effect: 'all', phase: 'all' },
  roadmap: { status: 'all', workstream: 'all', module: 'all' },
  decisions: { status: 'all', workstream: 'all', blocked: 'hide', phase: 'all' },
  guardrails: { q: '', source: 'all' },
})

/** @param {{ name: string, arg?: string }} route */
export const renderRoute = (route, ctx, ui) => {
  switch (route.name) {
    case 'edit': return editorView()
    case 'invalid': return html`<p role="alert">This link has invalid URL encoding. <a href="#/overview">Return to the overview</a>.</p>`
    case 'architecture': return html`<div id="architecture-view" aria-label="Logical architecture"><h2>Logical architecture</h2><p>Loading the application diagram. Modules and dependencies appear first; select additional layers for services, persistence, integrations and security.</p></div>`
    case 'entities': return html`<div id="entities-view" aria-label="Entity metadata browser"><h2>Entities</h2><p>Loading public entity and field metadata, explicit relationships and pinned source provenance. Schema owners, stewards, consumers and workspaces are separate source roles. No records or production schema verification; no model configuration is needed.</p></div>`
    case 'modules': return route.arg ? moduleDetail(ctx, route.arg) : modulesView(ctx, ui)
    case 'capabilities': return capabilitiesView(ctx, ui)
    case 'roadmap': return roadmapView(ctx, ui)
    case 'beta': return betaView(ctx)
    case 'decisions': return decisionsView(ctx, ui)
    case 'steps': return stepDetail(ctx, route.arg)
    case 'guardrails': return guardrailsView(ctx, ui)
    case 'git': return gitView(ctx)
    default: return overview(ctx)
  }
}

export const parseRoute = (hash) => {
  const [name = 'overview', arg] = String(hash).replace(/^#\/?/, '').split('/')
  try { return { name: name || 'overview', arg: arg ? decodeURIComponent(arg) : undefined } }
  catch { return { name: 'invalid' } }
}

export const pageTitle = (route) => (NAV.find(([key]) => key === route.name)?.[1] ?? (route.name === 'steps' ? `Step ${route.arg}` : 'Overview'))
