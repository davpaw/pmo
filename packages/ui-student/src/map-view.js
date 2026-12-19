import { button, html } from '@highered/shared-ui'
import { PITT_OAKLAND, findBuilding, toCampusMapView } from '@highered/map-views'
import { acceptanceView } from './acceptance-copy.js'

/**
 * The Campus map screen (8.27.55): the campus drawn with map-views, one building highlighted when a link or a click names it,
 * and the same buildings as a list beside the map, which is the way for keyboard and screen-reader use and carries the highlighted
 * place as text. A name the map does not know shows the whole campus and a plain note, never an error. The map reads only what
 * the student's role may see. The choice is the host's view state connected, or the module's state in the demonstration.
 */
const ROLES = ['student']
const ID = (building) => building.id

export const mapTargetOf = (state) => String((state.remote ? state.viewState?.mapBuilding : state.mapBuilding) ?? '').slice(0, 120)

export const mapModel = (state) => {
  const target = mapTargetOf(state)
  const { mapView } = toCampusMapView(PITT_OAKLAND, ROLES)
  const buildings = (mapView?.features ?? []).filter((feature) => feature.layerId === 'buildings')
  const found = target ? findBuilding(PITT_OAKLAND, target, ROLES) : null
  return { target, buildings, found, unknown: Boolean(target) && !found }
}

const rect = (feature, on) => {
  const { minX, minY, maxX, maxY } = feature.bounds
  return html`<rect class="map__b${on ? ' map__b--on' : ''}" style="${on ? 'fill:var(--accent);stroke:var(--accent);stroke-width:0.6' : 'fill:var(--surface-1);stroke:var(--text-muted);stroke-width:0.25'}" x="${minX}" y="${minY}" width="${Math.max(maxX - minX, 1.4)}" height="${Math.max(maxY - minY, 1.4)}" rx="0.6"><title>${feature.label}</title></rect>`
}

export const renderMap = (state) => {
  const m = (id, values) => acceptanceView(state, id, values)
  const { buildings, found, unknown, target } = mapModel(state)
  const hit = found && buildings.find((feature) => ID(feature) === found.id)
  const count = String(buildings.length)
  const label = hit ? m('map.altOn', { count, name: found.name }) : m('map.alt', { count })
  return html`<div class="stack" data-campus-map data-map-state="${hit ? 'building' : unknown ? 'unknown' : 'all'}">
    <section class="card stack" aria-labelledby="map-title">
      <h1 id="map-title">${m('map.title')}</h1>
      ${hit ? html`<p role="status" data-map-highlighted><strong>${m('map.highlighted', { name: found.name })}</strong></p>` : ''}
      ${unknown ? html`<p role="status" data-map-note><span class="ds-pill ds-pill--info">${m('map.notFound', { query: target })}</span></p>` : ''}
      <div class="map" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr));gap:var(--space-4)">
        <svg class="map__svg" style="inline-size:100%;block-size:auto;background:var(--surface-2);border:var(--border-width) solid var(--border-strong);border-radius:var(--radius-md)" viewBox="0 0 100 100" role="img" aria-label="${label}">${buildings.map((feature) => rect(feature, hit && ID(feature) === found.id))}
          ${hit ? html`<text class="map__label" style="font-size:2.6px;font-weight:700;fill:var(--text);paint-order:stroke;stroke:var(--surface-2);stroke-width:0.8px" x="${(hit.bounds.minX + hit.bounds.maxX) / 2}" y="${Math.max(hit.bounds.minY - 1.2, 3)}" text-anchor="middle">${found.name}</text>` : ''}</svg>
        <section aria-labelledby="map-list-title" class="stack">
          <h2 id="map-list-title">${m('map.list')}</h2>
          <p class="muted">${m('map.listHint')}</p>
          <ul class="plain map__list" data-map-list>${buildings.map((feature) => html`<li>${button({ label: feature.label, kind: hit && ID(feature) === found.id ? 'primary' : 'secondary', data: { action: 'map-focus', building: feature.label }, attributes: { 'aria-pressed': String(Boolean(hit && ID(feature) === found.id)) } })}</li>`)}</ul>
          ${target ? button({ label: m('map.clear'), kind: 'quiet', data: { action: 'map-focus', building: '' } }) : ''}
        </section>
      </div>
      <p class="muted">${m('map.simulated')}</p>
      <div class="row">${button({ label: m('map.back'), data: { action: 'navigate', route: 'schedule' } })}</div>
    </section>
  </div>`
}

export const mapBindings = {
  click: {
    'map-focus': (store, el) => {
      const building = String(el.dataset.building ?? '').slice(0, 120)
      const state = store.getState()
      return state.remote ? store.setViewState({ mapBuilding: building }) : store.setMapBuilding(building)
    },
    // A schedule meeting's location: pick that building, then open the map on it.
    'schedule-map': (store, el) => {
      const building = String(el.dataset.building ?? '').slice(0, 120)
      const state = store.getState()
      if (state.remote) store.setViewState({ mapBuilding: building }); else store.setMapBuilding(building)
      return store.navigate('map')
    },
  },
}
