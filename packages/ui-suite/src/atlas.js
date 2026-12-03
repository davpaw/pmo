import { definePart, html, raw } from '@highered/ui-kernel'
import atlasData from '../../../src/contracts/module-atlas.generated.json' with { type: 'json' }
import { ATLAS_CELL_STATES } from '../../../src/contracts/module-atlas.js'

/**
 * The Module atlas: every designed module for every role, on one host view (#/atlas). It belongs to no role and grants
 * nothing; it reads only the generated contract (src/contracts/module-atlas.generated.json, step 5.2.26).
 *
 * In demo and pilot builds it shows delivery status from the contract's plan snapshot. With a platform URL configured
 * (meta.mode === 'platform') it shows screens and access only, and the host offers it only to the audience below.
 */
export const ATLAS_VIEW_ID = 'atlas'
export const ATLAS_AUDIENCE = Object.freeze(['institution-admin'])
const LAYOUTS = Object.freeze([
  Object.freeze({ id: 'matrix', label: 'Matrix' }),
  Object.freeze({ id: 'roles', label: 'By role' }),
  Object.freeze({ id: 'modules', label: 'By module' }),
])
const PLATFORM_STATES = Object.freeze([
  Object.freeze({ id: 'screen', glyph: '●', label: 'Has a screen' }),
  Object.freeze({ id: 'access', glyph: '○', label: 'Access, no screen' }),
])

const roleById = Object.fromEntries(atlasData.roles.map((role) => [role.id, role]))
const moduleById = Object.fromEntries(atlasData.modules.map((module) => [module.id, module]))
const cellByKey = Object.fromEntries(atlasData.cells.map((cell) => [`${cell.module}|${cell.role}`, cell]))
const familyLabel = Object.fromEntries(atlasData.roleFamilies.map((family) => [family.id, family.label]))
const moduleFamilies = [...new Set(atlasData.modules.map((module) => module.family))]
const words = (id) => id.replace(/-/g, ' ').replace(/^./, (ch) => ch.toUpperCase())

/** Whether delivery status (plan steps, dates, demo routes, API progress) may be shown. */
export const showsDelivery = (meta) => meta?.mode !== 'platform'
const statesFor = (meta) => (showsDelivery(meta) ? ATLAS_CELL_STATES : PLATFORM_STATES)

/** A cell's state for this mode, or null when the cell is empty. */
export const cellState = (key, meta) => {
  const cell = cellByKey[key]
  if (!cell) return null
  if (showsDelivery(meta)) return atlasData.plan.states[key] || null
  if (cell.pilotPages.length) return 'screen'
  return cell.access || cell.designed ? 'access' : null
}

const stateInfo = (id, meta) => statesFor(meta).find((state) => state.id === id)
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
  if (state.atlas.needsWork && id === (showsDelivery(meta) ? 'live-api' : 'screen')) return null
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
    [String(atlasData.roles.length), `roles (${pilotRoles.length} in the pilot)`],
    ...states.map((state) => [String(counts[state.id]), state.label]),
  ]
  if (showsDelivery(meta)) {
    const onApi = pilotRoles.filter((role) => atlasData.plan.platformApi[role.id]?.status === 'complete').length
    const { complete = 0, ...rest } = atlasData.plan.stepCounts
    const total = complete + Object.values(rest).reduce((sum, count) => sum + count, 0)
    tiles.push([`${onApi}/${pilotRoles.length}`, 'pilot roles on the platform API'], [`${complete}/${total}`, 'plan steps complete'])
  }
  return html`<ul class="atlas-tiles" aria-label="Summary">${tiles.map(([value, label]) => html`<li class="atlas-tile"><strong>${value}</strong><span>${label}</span></li>`)}</ul>`
}

const controls = (state, meta) => html`<div class="atlas-controls">
  <div class="atlas-seg" role="group" aria-label="Layout">${LAYOUTS.map((layout) => html`<button type="button" class="btn ${state.atlas.layout === layout.id ? 'btn--primary' : ''}" data-action="atlas-layout" data-mode="${layout.id}" aria-pressed="${state.atlas.layout === layout.id ? 'true' : 'false'}">${layout.label}</button>`)}</div>
  <label class="atlas-search"><span>Filter</span><input id="atlas-query" type="search" data-change="atlas-query" value="${state.atlas.query}" placeholder="Module, role or family" autocomplete="off" /></label>
  <label class="atlas-check"><input id="atlas-needs-work" type="checkbox" data-change="atlas-needs-work" ${state.atlas.needsWork ? raw('checked') : ''} /> Only cells that still need work</label>
</div>
<ul class="atlas-legend" aria-label="Show states">${statesFor(meta).map((item) => html`<li><button type="button" class="atlas-chip atlas-chip--toggle" data-action="atlas-state" data-option="${item.id}" aria-pressed="${state.atlas.hidden.includes(item.id) ? 'false' : 'true'}">${glyph(item.id, meta)}${item.label}</button></li>`)}</ul>`

const apiMarker = (role) => {
  const api = atlasData.plan.platformApi[role.id]
  const status = api ? api.status : 'none'
  const text = api ? `Platform API step ${api.step}: ${api.status}` : 'No pilot role yet'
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
          <small>${delivery ? `${done} done · ${steps.length - done} open · ` : ''}${module.pilotPackage || 'no pilot package'}${module.pilotPackage && !module.pilotPackageInSuite ? ' (not in suite)' : ''}</small></th>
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
      <p class="muted">${familyLabel[role.family]}${role.person ? ` · ${role.person}` : ''} · ${role.pilotPackage || 'not in the pilot'}${showsDelivery(meta) && api ? ` · platform API ${api.step} ${api.status}` : ''}</p>
      ${items.length ? html`<ul class="atlas-list">${items.map(([module, id]) => html`<li>${glyph(id, meta)}<button type="button" class="atlas-link" data-action="open-drawer" data-topic="atlas-cell" data-ref="${module.id}|${role.id}">${module.label}<span class="sr-only">: ${stateInfo(id, meta).label}</span></button></li>`)}</ul>` : html`<p class="muted">No modules in the current filter.</p>`}
    </section>`
  })}</div>`
}

const byModule = (state, meta) => {
  const { modules } = filterAtlas(state.atlas.query)
  return html`<div class="atlas-cards">${modules.map((module) => {
    const items = atlasData.roles.map((role) => [role, visibleState(state, `${module.id}|${role.id}`, meta)]).filter(([, id]) => id)
    return html`<section class="card atlas-card" aria-labelledby="atlas-module-${module.id}"><h2 id="atlas-module-${module.id}"><button type="button" class="atlas-link" data-action="open-drawer" data-topic="atlas-module" data-ref="${module.id}">${module.label}</button></h2>
      <p class="muted">${words(module.family)} · ${module.depth} · ${module.pilotPackage || 'no pilot package'}</p>
      ${items.length ? html`<ul class="atlas-list">${items.map(([role, id]) => html`<li>${glyph(id, meta)}<button type="button" class="atlas-link" data-action="open-drawer" data-topic="atlas-cell" data-ref="${module.id}|${role.id}">${role.label}<span class="sr-only">: ${stateInfo(id, meta).label}</span></button></li>`)}</ul>` : html`<p class="muted">No roles in the current filter.</p>`}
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
  ${summaryTiles(meta)}
  ${controls(state, meta)}
  ${empty ? html`<p class="notice" role="status">Nothing matches “${state.atlas.query}”. Showing everything.</p>` : ''}
  ${state.atlas.layout === 'roles' ? byRole(state, meta) : state.atlas.layout === 'modules' ? byModule(state, meta) : matrix(state, meta)}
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
      <h3>Pilot screens</h3>
      ${cell.pilotPages.length ? html`<ul>${cell.pilotPages.map((page) => html`<li><a href="${page.href}">${page.label}</a> <code>${page.href}</code></li>`)}</ul>` : html`<p class="muted">None.</p>`}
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
    body: html`<p>${words(module.family)} · ${module.depth} · pilot package ${module.pilotPackage || 'none'}${module.pilotPackage && !module.pilotPackageInSuite ? ' (not composed in the suite)' : ''}</p>
      <h3>Design personas</h3><p>${module.designPersona.primary}${module.designPersona.also.length ? `; also ${module.designPersona.also.join(', ')}` : ''}</p>
      <h3>Roles</h3><ul class="atlas-list">${roles.map(([role, id]) => html`<li>${glyph(id, meta)}<button type="button" class="atlas-link" data-action="open-drawer" data-topic="atlas-cell" data-ref="${module.id}|${role.id}">${role.label}<span class="sr-only">: ${stateInfo(id, meta).label}</span></button></li>`)}</ul>
      ${showsDelivery(meta) ? html`<h3>Steps</h3>${stepList(atlasData.plan.modules[module.id] || [])}` : ''}`,
  }
}

/** The atlas's own state and controls. It reads and sets only `atlas`. */
export const atlasPart = definePart({
  id: 'module-atlas',
  state: () => ({ atlas: { layout: 'matrix', query: '', hidden: [], needsWork: false } }),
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
    }
  },
  drawers: { 'atlas-cell': cellDrawer, 'atlas-module': moduleDrawer },
  bindings: {
    click: {
      'atlas-layout': (store, el) => store.setAtlasLayout(el.dataset.mode),
      'atlas-state': (store, el) => store.toggleAtlasState(el.dataset.option),
    },
    change: {
      'atlas-query': (store, el) => store.setAtlasQuery(el.value),
      'atlas-needs-work': (store, el) => store.setAtlasNeedsWork(el.checked),
    },
  },
})

/** The host view the suite registers. */
export const atlasHostView = Object.freeze({
  id: ATLAS_VIEW_ID,
  label: 'All roles · Module atlas',
  audience: ATLAS_AUDIENCE,
  part: atlasPart,
  view: atlasView,
})
