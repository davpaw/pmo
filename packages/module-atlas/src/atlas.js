import { button, definePart, linkButton, html, raw } from '@highered/ui-kernel'
import atlasData from '../../../src/contracts/module-atlas.generated.json' with { type: 'json' }
import { COVERED_STATE_IDS, NO_SCREEN, PLATFORM_STATE_INFO, SCREEN_STATE_IDS, STATE_INFO, contractScreens, contractState, labelOf, screenLabelOf, screenState } from './state-labels.js'

/**
 * The Module atlas: every designed module for every role, on one host view (#/atlas). It belongs to no role and grants
 * nothing; it reads only the generated contract (src/contracts/module-atlas.generated.json, step 5.2.26).
 *
 * In demo builds it shows delivery status from the contract's plan snapshot. With a platform URL configured
 * (meta.mode === 'platform') it shows screens and access only, and the host offers it only to the audience below.
 */
export const ATLAS_VIEW_ID = 'atlas'
export const ATLAS_AUDIENCE = Object.freeze(['institution-admin'])
const LAYOUTS = Object.freeze([
  Object.freeze({ id: 'matrix', label: 'Matrix' }),
  Object.freeze({ id: 'roles', label: 'By role' }),
  Object.freeze({ id: 'modules', label: 'By module' }),
  Object.freeze({ id: 'screens', label: 'By screen' }),
  Object.freeze({ id: 'packages', label: 'Packages', delivery: true }),
])
const layoutsFor = (meta) => LAYOUTS.filter((layout) => !layout.delivery || showsDelivery(meta))
const roleById = Object.fromEntries(atlasData.roles.map((role) => [role.id, role]))
const moduleById = Object.fromEntries(atlasData.modules.map((module) => [module.id, module]))
const packageById = Object.fromEntries(atlasData.packages.map((pkg) => [pkg.id, pkg]))
const cellByKey = Object.fromEntries(atlasData.cells.map((cell) => [`${cell.module}|${cell.role}`, cell]))
const familyLabel = Object.fromEntries(atlasData.roleFamilies.map((family) => [family.id, family.label]))
const moduleFamilies = [...new Set(atlasData.modules.map((module) => module.family))]
const words = (id) => id.replace(/-/g, ' ').replace(/^./, (ch) => ch.toUpperCase())

/** Whether delivery status (plan steps, dates, demo routes, API progress) may be shown. */
export const showsDelivery = (meta) => meta?.mode !== 'platform'
const statesFor = (meta) => (showsDelivery(meta) ? STATE_INFO : PLATFORM_STATE_INFO)

/**
 * A cell's state for this mode, or null when the cell is empty. The state is the contract's (plan.states) in both modes;
 * with a platform URL the two no-screen states are shown as one, so no plan detail appears.
 */
export const cellState = (key, meta) => {
  const cell = cellByKey[key]
  if (!cell) return null
  const id = contractState(key)
  if (showsDelivery(meta) || SCREEN_STATE_IDS.includes(id) || COVERED_STATE_IDS.includes(id)) return id
  return cell.access || cell.designed ? NO_SCREEN.id : null
}

/** How a module stands across roles, in words: "Live on the platform API for 2 roles · Sample data for 1 role". */
export const moduleSummary = (moduleId, meta) => {
  const counts = new Map()
  for (const role of atlasData.roles) {
    const id = cellState(`${moduleId}|${role.id}`, meta)
    if (SCREEN_STATE_IDS.includes(id)) counts.set(id, (counts.get(id) || 0) + 1)
  }
  const parts = [...counts].map(([id, count]) => `${labelOf(id)} for ${count} ${count === 1 ? 'role' : 'roles'}`)
  return parts.length ? parts.join(' · ') : NO_SCREEN.label
}

const stateInfo = (id, meta) => statesFor(meta).find((state) => state.id === id)
/** A state as visible text next to a glyph, for any screen or module. */
const stateText = (id, meta) => html`<span class="atlas-state">${glyph(id, meta)} ${stateInfo(id, meta).label}</span>`
const glyph = (id, meta) => html`<span class="atlas-glyph atlas-glyph--${id}" aria-hidden="true">${stateInfo(id, meta).glyph}</span>`
const stateChip = (id, meta) => html`<span class="atlas-chip">${glyph(id, meta)}${stateInfo(id, meta).label}</span>`

const matches = (query, ...texts) => texts.some((text) => String(text || '').toLowerCase().includes(query))

/** The modules and roles left after the text filter: a term that names modules keeps those rows, one that names roles keeps those columns. */
export const filterAtlas = (query) => {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return { modules: atlasData.modules, roles: atlasData.roles }
  const modules = atlasData.modules.filter((module) => matches(q, module.label, module.id, module.family))
  const roles = atlasData.roles.filter((role) => matches(q, role.label, role.id, familyLabel[role.family], role.person))
  return { modules: modules.length ? modules : atlasData.modules, roles: roles.length ? roles : atlasData.roles, empty: !modules.length && !roles.length }
}

const visibleState = (state, key, meta) => {
  const id = cellState(key, meta)
  if (!id || state.atlas.hidden.includes(id)) return null
  if (state.atlas.needsWork && id === 'live-api') return null
  return id
}

const cellButton = (module, role, id, meta) => html`<button type="button" class="atlas-cell" data-action="open-drawer" data-topic="atlas-cell" data-ref="${module.id}|${role.id}"
  aria-label="${module.label} for ${role.label}: ${stateInfo(id, meta).label}">${glyph(id, meta)}</button>`

const summaryTiles = (meta) => {
  const states = statesFor(meta)
  const counts = Object.fromEntries(states.map((state) => [state.id, 0]))
  for (const cell of atlasData.cells) { const id = cellState(`${cell.module}|${cell.role}`, meta); if (id) counts[id] += 1 }
  const pilotRoles = atlasData.roles.filter((role) => role.inPilot)
  const tiles = [
    [String(atlasData.modules.length), 'modules'],
    [String(atlasData.roles.length), `roles (${pilotRoles.length} in the suite)`],
    ...states.map((state) => [String(counts[state.id]), state.label]),
  ]
  if (showsDelivery(meta)) {
    const onApi = pilotRoles.filter((role) => atlasData.plan.platformApi[role.id]?.status === 'complete').length
    const { complete = 0, ...rest } = atlasData.plan.stepCounts
    const total = complete + Object.values(rest).reduce((sum, count) => sum + count, 0)
    tiles.push([`${onApi}/${pilotRoles.length}`, 'suite roles on the platform API'], [`${complete}/${total}`, 'plan steps complete'])
  }
  return html`<ul class="atlas-tiles" aria-label="Summary">${tiles.map(([value, label]) => html`<li class="atlas-tile"><strong>${value}</strong><span>${label}</span></li>`)}</ul>`
}

const controls = (state, meta) => html`<div class="atlas-controls">
  <div class="atlas-seg" role="group" aria-label="Layout">${layoutsFor(meta).map((layout) => button({ label: layout.label, kind: state.atlas.layout === layout.id ? 'primary' : 'secondary', data: { action: 'atlas-layout', mode: layout.id }, attributes: { 'aria-pressed': state.atlas.layout === layout.id ? 'true' : 'false' } }))}</div>
  <label class="atlas-search"><span>Filter</span><input id="atlas-query" type="search" data-change="atlas-query" value="${state.atlas.query}" placeholder="Module, role or family" autocomplete="off" /></label>
  <label class="atlas-check"><input id="atlas-needs-work" type="checkbox" data-change="atlas-needs-work" ${state.atlas.needsWork ? raw('checked') : ''} /> Only cells that still need work</label>
</div>
<ul class="atlas-legend" aria-label="Show states">${statesFor(meta).map((item) => html`<li><button type="button" class="atlas-chip atlas-chip--toggle" data-action="atlas-state" data-option="${item.id}" aria-pressed="${state.atlas.hidden.includes(item.id) ? 'false' : 'true'}">${glyph(item.id, meta)}${item.label}</button></li>`)}</ul>`

const apiMarker = (role) => {
  const api = atlasData.plan.platformApi[role.id]
  const status = api ? api.status : 'none'
  const text = api ? `Platform API step ${api.step}: ${api.status}` : 'No suite role yet'
  return html`<span class="atlas-api atlas-api--${status === 'complete' ? 'complete' : status === 'none' ? 'none' : 'open'}" title="${text}"><span class="sr-only">${text}</span></span>`
}

const matrix = (state, meta) => {
  const { modules, roles } = filterAtlas(state.atlas.query)
  const families = atlasData.roleFamilies.map((family) => ({ ...family, roles: roles.filter((role) => role.family === family.id) })).filter((family) => family.roles.length)
  const firstOfFamily = new Set(families.map((family) => family.roles[0].id))
  const delivery = showsDelivery(meta)
  return html`<div class="atlas-scroll" tabindex="0" role="region" aria-label="Module by role matrix">
  <table class="atlas-matrix">
    <caption class="sr-only">Modules in rows, roles in columns. Each cell opens its details.</caption>
    <thead>
      <tr class="atlas-fam"><td class="atlas-corner"></td>${families.map((family) => html`<th scope="colgroup" colspan="${family.roles.length}" class="atlas-fs">${family.label}</th>`)}</tr>
      <tr class="atlas-roles"><td class="atlas-corner"><span class="sr-only">Module</span></td>${roles.map((role) => html`<th scope="col" class="${firstOfFamily.has(role.id) ? 'atlas-fs' : ''} ${role.inPilot ? '' : 'atlas-np'}"><span class="atlas-vert">${role.label}</span>${delivery ? apiMarker(role) : ''}</th>`)}</tr>
    </thead>
    <tbody>${moduleFamilies.map((familyId) => {
      const rows = modules.filter((module) => module.family === familyId)
      if (!rows.length) return ''
      return html`<tr class="atlas-group"><th scope="rowgroup" colspan="${roles.length + 1}">${words(familyId)}</th></tr>
      ${rows.map((module) => {
        const steps = atlasData.plan.modules[module.id] || []
        const done = steps.filter((step) => step.status === 'complete').length
        return html`<tr><th scope="row" class="atlas-rowhead"><button type="button" class="atlas-link" data-action="open-drawer" data-topic="atlas-module" data-ref="${module.id}">${module.label}</button>
          <small class="atlas-modstate">${moduleSummary(module.id, meta)}</small>
          <small>${delivery ? `${done} done · ${steps.length - done} open · ` : ''}${module.pilotPackage || 'no package'}${module.pilotPackage && !module.pilotPackageInSuite ? ' (not in suite)' : ''}</small></th>
          ${roles.map((role) => {
            const id = visibleState(state, `${module.id}|${role.id}`, meta)
            return html`<td class="${firstOfFamily.has(role.id) ? 'atlas-fs' : ''}">${id ? cellButton(module, role, id, meta) : ''}</td>`
          })}</tr>`
      })}`
    })}</tbody>
  </table>
</div>`
}

const byRole = (state, meta) => {
  const { roles } = filterAtlas(state.atlas.query)
  return html`<div class="atlas-cards">${roles.map((role) => {
    const items = atlasData.modules.map((module) => [module, visibleState(state, `${module.id}|${role.id}`, meta)]).filter(([, id]) => id)
    const api = atlasData.plan.platformApi[role.id]
    return html`<section class="card atlas-card" aria-labelledby="atlas-role-${role.id}"><h2 id="atlas-role-${role.id}">${role.label}</h2>
      <p class="muted">${familyLabel[role.family]}${role.person ? ` · ${role.person}` : ''} · ${role.pilotPackage || 'not in the suite'}${showsDelivery(meta) && api ? ` · platform API ${api.step} ${api.status}` : ''}</p>
      ${role.serviceGrants?.length ? html`<p>Demo service grants · ${role.serviceGrants.map(grant => grant.label).join(', ')}</p>` : ''}
      ${items.length ? html`<ul class="atlas-list">${items.map(([module, id]) => html`<li>${glyph(id, meta)}<button type="button" class="atlas-link" data-action="open-drawer" data-topic="atlas-cell" data-ref="${module.id}|${role.id}">${module.label}</button> <span class="atlas-state-text">${stateInfo(id, meta).label}</span></li>`)}</ul>` : html`<p class="muted">No modules in the current filter.</p>`}
    </section>`
  })}</div>`
}

const byModule = (state, meta) => {
  const { modules } = filterAtlas(state.atlas.query)
  return html`<div class="atlas-cards">${modules.map((module) => {
    const items = atlasData.roles.map((role) => [role, visibleState(state, `${module.id}|${role.id}`, meta)]).filter(([, id]) => id)
    return html`<section class="card atlas-card" aria-labelledby="atlas-module-${module.id}"><h2 id="atlas-module-${module.id}"><button type="button" class="atlas-link" data-action="open-drawer" data-topic="atlas-module" data-ref="${module.id}">${module.label}</button></h2>
      <p class="muted">${words(module.family)} · ${module.depth} · ${module.pilotPackage || 'no package'}</p>
      <p class="atlas-modstate">${moduleSummary(module.id, meta)}</p>
      ${items.length ? html`<ul class="atlas-list">${items.map(([role, id]) => html`<li>${glyph(id, meta)}<button type="button" class="atlas-link" data-action="open-drawer" data-topic="atlas-cell" data-ref="${module.id}|${role.id}">${role.label}</button> <span class="atlas-state-text">${stateInfo(id, meta).label}</span></li>`)}</ul>` : html`<p class="muted">No roles in the current filter.</p>`}
    </section>`
  })}</div>`
}

/** Every suite screen by role, each with its state from the contract. */
const byScreen = (state, meta) => {
  const q = String(state.atlas.query || '').trim().toLowerCase()
  const screens = contractScreens()
  const roles = atlasData.roles.filter((role) => screens.some((screen) => screen.role === role.id)
    && (!q || matches(q, role.label, role.id, familyLabel[role.family], ...screens.filter((screen) => screen.role === role.id).map((screen) => screen.label))))
  const hidden = state.atlas.hidden
  return html`<div class="atlas-cards">${roles.map((role) => {
    const items = screens.filter((screen) => screen.role === role.id && screen.state && !hidden.includes(screen.state) && !(state.atlas.needsWork && screen.state === 'live-api'))
    return html`<section class="card atlas-card" aria-labelledby="atlas-screens-${role.id}"><h2 id="atlas-screens-${role.id}">${role.label}</h2>
      ${items.length ? html`<ul class="atlas-list">${items.map((screen) => html`<li>${glyph(screen.state, meta)}<a href="${screenHref(screen.href, meta)}">${screen.label}</a> <span class="atlas-state-text">${stateInfo(screen.state, meta).label}</span></li>`)}</ul>` : html`<p class="muted">No screens in the current filter.</p>`}
    </section>`
  })}</div>`
}

/** The host view: summary, controls and the chosen layout. */
export const atlasView = (state, meta) => {
  const delivery = showsDelivery(meta)
  const { empty } = filterAtlas(state.atlas.query)
  const snapshot = atlasData.plan.committedAt ? atlasData.plan.committedAt.slice(0, 10) : 'an uncommitted plan'
  return html`<section class="atlas" aria-labelledby="atlas-title">
  <p class="eyebrow">All roles</p>
  <h1 id="atlas-title">Module atlas</h1>
  <p class="muted">Every module and every role on one screen${delivery ? `: what each role can do today, where it runs, and which roadmap step closes each open cell. Delivery status is from the plan as of ${snapshot}.` : ': which roles have a screen for each module, and which hold access without one.'}</p>
  <p class="notice" role="note">${delivery ? 'Each state says how the screen is classified on the platform. This build runs on sample data whatever the label says.' : 'Each state says how the screen is classified: live on the platform API, sample data or demo only.'}</p>
  ${summaryTiles(meta)}
  ${controls(state, meta)}
  ${empty ? html`<p class="notice" role="status">Nothing matches “${state.atlas.query}”. Showing everything.</p>` : ''}
  ${state.atlas.layout === 'roles' ? byRole(state, meta) : state.atlas.layout === 'modules' ? byModule(state, meta) : state.atlas.layout === 'screens' ? byScreen(state, meta) : state.atlas.layout === 'packages' && showsDelivery(meta) ? byPackage(state) : matrix(state, meta)}
</section>`
}

const stepList = (steps) => (steps.length
  ? html`<ul class="atlas-steps">${steps.map((step) => html`<li><strong>${step.id}</strong> ${step.title} <span class="atlas-step atlas-step--${step.status === 'complete' ? 'complete' : 'open'}">${step.status}${step.completedAt ? ` ${step.completedAt.slice(0, 10)}` : ''}</span></li>`)}</ul>`
  : html`<p class="muted">None.</p>`)

/** The cell panel. Exported for tests; the kernel calls it through the drawer topic. */
export const cellDrawer = (state, drawer, meta) => {
  const [moduleId, roleId] = String(drawer.ref || '').split('|')
  const module = moduleById[moduleId]
  const role = roleById[roleId]
  const cell = cellByKey[`${moduleId}|${roleId}`]
  if (!module || !role || !cell) return { title: 'Not in the atlas', body: html`<p>This module and role have no cell.</p>` }
  const id = cellState(`${moduleId}|${roleId}`, meta)
  const delivery = showsDelivery(meta)
  const steps = atlasData.plan.modules[moduleId] || []
  const open = steps.filter((step) => step.status !== 'complete')
  const api = atlasData.plan.platformApi[roleId]
  return {
    title: `${module.label} · ${role.label}`,
    body: html`${id ? html`<p>${stateChip(id, meta)}</p>` : ''}
      <h3>Screens</h3>
      ${cell.pilotPages.length ? html`<ul>${cell.pilotPages.map((page) => html`<li><a href="${screenHref(page.href, meta)}">${screenLabelOf(page.label)}</a> <code>${page.href}</code> ${stateText(screenState(page.href), meta)}</li>`)}</ul>` : html`<p class="muted">None.</p>`}
      ${delivery && api ? html`<p>Data source: step ${api.step}, <span class="atlas-step atlas-step--${api.status === 'complete' ? 'complete' : 'open'}">${api.status}</span>${api.status === 'complete' ? ' (platform API)' : ' (fixtures until it completes)'}.</p>` : ''}
      ${delivery ? html`<h3>Demo routes</h3>${cell.demoRoutes.length ? html`<ul>${cell.demoRoutes.map((route) => html`<li>${route.persona}: <code>${route.href}</code></li>`)}</ul>` : html`<p class="muted">None.</p>`}` : ''}
      <h3>Platform access</h3>
      <p>${cell.access ? html`<code>highered:workspace:${moduleId}:${cell.access}</code> through ${role.platformRoles.join(', ')}` : 'No workspace scope for this role.'}</p>
      <h3>Design intent</h3>
      <p>${cell.designed ? `${cell.designed === 'primary' ? 'Primary' : 'Secondary'} persona in the ${module.label} design.` : 'Not named in the module design.'}</p>
      ${delivery ? html`<h3>Open steps on this module (${open.length})</h3>${stepList(open)}
        <details><summary>Completed steps (${steps.length - open.length})</summary>${stepList(steps.filter((step) => step.status === 'complete'))}</details>` : ''}`,
  }
}

/** The module panel. */
export const moduleDrawer = (state, drawer, meta) => {
  const module = moduleById[drawer.ref]
  if (!module) return { title: 'Not in the atlas', body: html`<p>This module is not in the atlas.</p>` }
  const roles = atlasData.roles.map((role) => [role, cellState(`${module.id}|${role.id}`, meta)]).filter(([, id]) => id)
  return {
    title: module.label,
    body: html`<p>${words(module.family)} · ${module.depth} · package ${module.pilotPackage || 'none'}${module.pilotPackage && !module.pilotPackageInSuite ? ' (not composed in the suite)' : ''}</p>
      <p class="atlas-modstate">${moduleSummary(module.id, meta)}</p>
      <h3>Design personas</h3><p>${module.designPersona.primary}${module.designPersona.also.length ? `; also ${module.designPersona.also.join(', ')}` : ''}</p>
      <h3>Roles</h3><ul class="atlas-list">${roles.map(([role, id]) => html`<li>${glyph(id, meta)}<button type="button" class="atlas-link" data-action="open-drawer" data-topic="atlas-cell" data-ref="${module.id}|${role.id}">${role.label}</button> <span class="atlas-state-text">${stateInfo(id, meta).label}</span></li>`)}</ul>
      ${showsDelivery(meta) ? html`<h3>Packages</h3>${packageLinks(module.packages)}<h3>Steps</h3>${stepList(atlasData.plan.modules[module.id] || [])}` : ''}`,
  }
}

// ---- Packages and planning UI work (step 8.1.2) -------------------------------------------------------------------

const PACKAGE_KIND_ORDER = ['ui-suite', 'ui-kernel', 'ui-prototype', 'ui-role', 'ui-domain', 'app', 'shared', 'platform', 'tooling', 'domain']
export const UI_STEP_TYPES = Object.freeze([
  Object.freeze({ id: 'ui-development', label: 'UI development' }),
  Object.freeze({ id: 'ui-modification', label: 'UI modification' }),
])
export const UI_STEP_SIZES = Object.freeze(['XS', 'S', 'M', 'L'])
const PLAN_LIMITS = Object.freeze({ title: 160, summary: 2000, acceptance: 2000 })
const emptyDraft = (pkg) => ({ pkg, type: 'ui-modification', title: '', summary: '', size: 'S', acceptance: '' })

const packageSteps = (pkgId) => atlasData.plan.packages[pkgId] || []
const planButton = (pkg) => html`${button({ label: html`Plan UI work<span class="sr-only"> for ${pkg.id}</span>`, data: { action: 'open-drawer', topic: 'atlas-package', ref: pkg.id } })}`
const packageLinks = (ids) => (ids.length
  ? html`<ul class="atlas-list">${ids.map((id) => packageById[id]).filter(Boolean).map((pkg) => html`<li><span>${pkg.id}</span> ${planButton(pkg)}</li>`)}</ul>`
  : html`<p class="muted">No package serves this module yet.</p>`)

/** The packages left after the text filter, grouped by kind. */
export const packageGroups = (query) => {
  const q = String(query || '').trim().toLowerCase()
  const items = q ? atlasData.packages.filter((pkg) => matches(q, pkg.id, pkg.title, pkg.kind, pkg.uiEpic.id, ...pkg.modules)) : atlasData.packages
  const kinds = [...new Set(items.map((pkg) => pkg.kind))].sort((a, b) => (PACKAGE_KIND_ORDER.indexOf(a) + 1 || 99) - (PACKAGE_KIND_ORDER.indexOf(b) + 1 || 99) || (a < b ? -1 : 1))
  return kinds.map((kind) => ({ kind, packages: items.filter((pkg) => pkg.kind === kind) }))
}

const byPackage = (state) => {
  const groups = packageGroups(state.atlas.query)
  if (!groups.length) return html`<p class="notice" role="status">No package matches “${state.atlas.query}”.</p>`
  return html`${groups.map((group) => html`<section class="atlas-pkg-group" aria-labelledby="atlas-kind-${group.kind}">
    <h2 id="atlas-kind-${group.kind}">${words(group.kind)} <small class="muted">(${group.packages.length})</small></h2>
    <div class="atlas-cards">${group.packages.map((pkg) => {
      const steps = packageSteps(pkg.id)
      const done = steps.filter((step) => step.status === 'complete').length
      return html`<section class="card atlas-card" aria-labelledby="atlas-pkg-${pkg.id}"><h3 id="atlas-pkg-${pkg.id}">${pkg.id}</h3>
        <p class="muted">${pkg.title}</p>
        <p>Epic ${pkg.uiEpic.id} · ${done} done · ${steps.length - done} open · ${pkg.rendersUi ? 'renders UI' : 'no screens of its own'}</p>
        ${pkg.modules.length ? html`<p class="muted">Serves ${pkg.modules.map((id) => moduleById[id]?.label || id).join(', ')}</p>` : ''}
        <p>${planButton(pkg)}</p>
      </section>`
    })}</div>
  </section>`)}`
}

/** Splits the acceptance box into lines, dropping blanks. */
export const acceptanceLines = (text) => String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)

/**
 * The roadmap step a draft describes, in the shape pmo plan add accepts. Risk and value take reviewable defaults; the
 * plan PR is where they are refined. Returns null when the draft is not complete.
 */
export const draftStep = (draft) => {
  const pkg = packageById[draft?.pkg]
  const acceptance = acceptanceLines(draft?.acceptance)
  const title = String(draft?.title || '').trim()
  const summary = String(draft?.summary || '').trim()
  if (!pkg || !title || !summary || !acceptance.length) return null
  const type = UI_STEP_TYPES.find((item) => item.id === draft.type) || UI_STEP_TYPES[1]
  return {
    title,
    summary,
    kind: 'build',
    modules: [pkg.id],
    dependsOn: [],
    effort: { size: UI_STEP_SIZES.includes(draft.size) ? draft.size : 'S' },
    risk: { level: 'low', notes: `${type.label} within ${pkg.id}; refine in the plan PR if it touches shared code.` },
    value: { score: 3, why: `Planned from the Module atlas for ${pkg.id}.` },
    tags: ['ui', type.id],
    onboarding: 'none',
    acceptance,
  }
}

/** Quotes a value for a POSIX shell: single quotes, with each embedded single quote closed, escaped and reopened. */
export const shellQuote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`

/** The command that adds the step on a plan branch. */
export const planCommand = (epicId, step) => `npm run pmo -- plan add --epic ${epicId} --json ${shellQuote(JSON.stringify(step))}`

const draftFor = (state, pkgId) => (state.atlas.draft?.pkg === pkgId ? state.atlas.draft : emptyDraft(pkgId))
const fieldId = (name) => `atlas-plan-${name}`

/** The Plan UI work panel for one package. Demo mode only. */
export const packageDrawer = (state, drawer, meta) => {
  const pkg = packageById[drawer.ref]
  if (!pkg) return { title: 'Not in the atlas', body: html`<p>This package is not in the atlas.</p>` }
  if (!showsDelivery(meta)) return { title: pkg.id, body: html`<p>Planning UI work is available in demo mode only.</p>` }
  const draft = draftFor(state, pkg.id)
  const step = draftStep(draft)
  const command = step ? planCommand(pkg.uiEpic.id, step) : ''
  const fileHref = step ? `data:application/json;charset=utf-8,${encodeURIComponent(`${JSON.stringify(step, null, 2)}\n`)}` : ''
  const field = (name) => html`data-change="atlas-plan-field" data-ref="${pkg.id}" data-field="${name}"`
  return {
    title: `Plan UI work · ${pkg.id}`,
    body: html`<p>Epic <strong>${pkg.uiEpic.id}</strong> ${pkg.uiEpic.title}</p>
      <h3>Steps in this epic</h3>${stepList(packageSteps(pkg.id))}
      <h3>New step</h3>
      <div class="atlas-plan" role="group" aria-label="New step">
        <fieldset><legend>Type</legend>${UI_STEP_TYPES.map((type) => html`<label class="atlas-check"><input type="radio" name="atlas-plan-type" id="${fieldId(`type-${type.id}`)}" value="${type.id}" ${field('type')} ${draft.type === type.id ? raw('checked') : ''} /> ${type.label}</label>`)}</fieldset>
        <label for="${fieldId('title')}">Title</label>
        <input id="${fieldId('title')}" type="text" maxlength="${PLAN_LIMITS.title}" value="${draft.title}" ${field('title')} autocomplete="off" />
        <label for="${fieldId('summary')}">Summary</label>
        <textarea id="${fieldId('summary')}" rows="3" maxlength="${PLAN_LIMITS.summary}" ${field('summary')}>${draft.summary}</textarea>
        <label for="${fieldId('size')}">Size</label>
        <select id="${fieldId('size')}" ${field('size')}>${UI_STEP_SIZES.map((size) => html`<option value="${size}" ${draft.size === size ? raw('selected') : ''}>${size}</option>`)}</select>
        <label for="${fieldId('acceptance')}">Acceptance, one per line</label>
        <textarea id="${fieldId('acceptance')}" rows="3" maxlength="${PLAN_LIMITS.acceptance}" ${field('acceptance')}>${draft.acceptance}</textarea>
      </div>
      <h3>Command</h3>
      ${step ? html`<p class="muted">Run it on a plan/&lt;slug&gt; branch; the plan PR is reviewed like any plan change. The browser never changes the plan.</p>
        <pre class="atlas-command"><code id="atlas-plan-command">${command}</code></pre>
        <p class="row">${button({ label: 'Copy command', kind: 'primary', data: { action: 'atlas-plan-copy', ref: pkg.id } })}
        ${linkButton({ label: 'Download .json', href: fileHref, download: `${pkg.uiEpic.id}-${pkg.id}-ui-step.json` })}</p>
        ${state.atlas.copied === pkg.id ? html`<p role="status">Copied.</p>` : ''}`
        : html`<p class="muted" role="status">Fill in the title, the summary and at least one acceptance line to generate the command.</p>`}`,
  }
}

/** The atlas's own state and controls. It reads and sets only `atlas`. */
export const atlasPart = definePart({
  id: 'module-atlas',
  state: () => ({ atlas: { layout: 'matrix', query: '', hidden: [], needsWork: false, draft: null, copied: null } }),
  actions: (ctx) => {
    const update = (patch) => { ctx.set({ atlas: { ...ctx.get().atlas, ...patch } }); return { ok: true } }
    return {
      setAtlasLayout: (layout) => (LAYOUTS.some((item) => item.id === layout) ? update({ layout }) : { ok: false, code: 'UNKNOWN_LAYOUT' }),
      setAtlasQuery: (query) => update({ query: String(query ?? '').slice(0, 80) }),
      toggleAtlasState: (id) => {
        const hidden = ctx.get().atlas.hidden
        return update({ hidden: hidden.includes(id) ? hidden.filter((item) => item !== id) : [...hidden, id] })
      },
      setAtlasNeedsWork: (on) => update({ needsWork: Boolean(on) }),
      setAtlasPlanField: (pkgId, name, value) => {
        if (!packageById[pkgId]) return { ok: false, code: 'UNKNOWN_PACKAGE' }
        const text = String(value ?? '')
        const draft = draftFor(ctx.get(), pkgId)
        if (name === 'type') return UI_STEP_TYPES.some((item) => item.id === text) ? update({ draft: { ...draft, type: text }, copied: null }) : { ok: false, code: 'UNKNOWN_TYPE' }
        if (name === 'size') return UI_STEP_SIZES.includes(text) ? update({ draft: { ...draft, size: text }, copied: null }) : { ok: false, code: 'UNKNOWN_SIZE' }
        if (!PLAN_LIMITS[name]) return { ok: false, code: 'UNKNOWN_FIELD' }
        return update({ draft: { ...draft, [name]: text.slice(0, PLAN_LIMITS[name]) }, copied: null })
      },
      markAtlasPlanCopied: (pkgId) => update({ copied: packageById[pkgId] ? pkgId : null }),
    }
  },
  drawers: { 'atlas-cell': cellDrawer, 'atlas-module': moduleDrawer, 'atlas-package': packageDrawer },
  bindings: {
    click: {
      'atlas-layout': (store, el) => store.setAtlasLayout(el.dataset.mode),
      'atlas-state': (store, el) => store.toggleAtlasState(el.dataset.option),
      'atlas-plan-copy': (store, el) => {
        const pkg = packageById[el.dataset.ref]
        const step = pkg && draftStep(draftFor(store.getState(), pkg.id))
        if (!step) return
        const done = () => store.markAtlasPlanCopied(pkg.id)
        globalThis.navigator?.clipboard?.writeText(planCommand(pkg.uiEpic.id, step)).then(done, () => {})
      },
    },
    change: {
      'atlas-query': (store, el) => store.setAtlasQuery(el.value),
      'atlas-needs-work': (store, el) => store.setAtlasNeedsWork(el.checked),
      'atlas-plan-field': (store, el) => store.setAtlasPlanField(el.dataset.ref, el.dataset.field, el.value),
    },
  },
})

/** The host view the suite registers. */
export const atlasHostView = Object.freeze({
  id: ATLAS_VIEW_ID,
  label: 'All roles · Module atlas',
  audience: ATLAS_AUDIENCE,
  keyChallenge: true,
  part: atlasPart,
  view: atlasView,
})

/** Rebase suite screen links only in the independent application. */
const screenHref = (href, meta) => meta?.atlasSuiteUrl ? new URL(href, meta.atlasSuiteUrl).href : href

export const createAtlasHostView = ({ suiteUrl } = {}) => {
  const url = new URL(suiteUrl)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Atlas suite URL must be an HTTP(S) location without credentials')
  const context = meta => ({ ...meta, atlasSuiteUrl: url.href })
  return Object.freeze({
    ...atlasHostView,
    view: (state, meta) => atlasView(state, context(meta)),
    part: {
      ...atlasPart,
      drawers: Object.fromEntries(Object.entries(atlasPart.drawers).map(([topic, draw]) => [topic, (state, drawer, meta) => draw(state, drawer, context(meta))])),
    },
  })
}
