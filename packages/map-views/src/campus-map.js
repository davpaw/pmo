/**
 * Campus map data structure.
 *
 * A campus is a set of layers; every layer holds GeoJSON features in WGS84 longitude/latitude. Each layer names who may
 * see it (its audience) and where its data comes from (its source). A feature may narrow its layer's audience further,
 * for example a laboratory inside the rooms layer. The platform filters by role before anything leaves the server, and
 * `toCampusMapView` projects the permitted features into the provider-neutral map-view contract in map-views.js.
 *
 * Shapes:
 *   campus   { id, title, institution, simulated, notice, bounds: { west, south, east, north }, center: [lon, lat], layers }
 *   layer    { id, title, kind, geometry, audience, source: { kind, integration?, verified }, features }
 *   feature  { type: 'Feature', id, geometry: { type, coordinates }, properties: { name, ...,  audience? } }
 *
 * An audience is ['signed-in'] (anyone with a platform session) or a list of platform roles.
 */
import { createMapView } from './map-views.js'

export const CAMPUS_MAP_VERSION = '2026-12-02.campus-map.v1'

export const LAYER_KINDS = Object.freeze({
  buildings: { geometry: 'Polygon', title: 'Buildings' },
  rooms: { geometry: 'Point', title: 'Rooms' },
  parking: { geometry: 'Polygon', title: 'Parking' },
  'transit-stops': { geometry: 'Point', title: 'Transit stops' },
  'transit-routes': { geometry: 'LineString', title: 'Transit routes' },
  'accessible-entrances': { geometry: 'Point', title: 'Accessible entrances' },
  facilities: { geometry: 'Point', title: 'Facilities and utilities' },
})

export const SIGNED_IN = 'signed-in'
export const SOURCE_KINDS = Object.freeze(['simulated', 'integration'])

/**
 * Integrations that will replace simulated layers. Neither has been reached from this repository, so both say
 * `verified: false`; an adapter flips that only after it is tested against the live service.
 */
export const MAP_INTEGRATIONS = Object.freeze({
  busmap: Object.freeze({
    title: 'BusMap',
    provides: Object.freeze(['transit-stops', 'transit-routes']),
    stopFields: Object.freeze(['id', 'name', 'lon', 'lat', 'routes']),
    routeFields: Object.freeze(['id', 'name', 'operator', 'path']),
    verified: false,
    status: 'Not verified: no BusMap service has been reached from this repository; transit layers are simulated.',
  }),
  'spatial-map': Object.freeze({
    title: 'Spatial map',
    provides: Object.freeze(['buildings', 'rooms', 'parking', 'accessible-entrances', 'facilities']),
    buildingFields: Object.freeze(['id', 'name', 'code', 'footprint']),
    roomFields: Object.freeze(['id', 'buildingId', 'number', 'floor', 'use', 'location']),
    verified: false,
    status: 'Not verified: no spatial map service has been reached from this repository; building, room and parking layers are simulated.',
  }),
})

const ID = /^[a-z0-9][a-z0-9._-]{0,79}$/
const isText = (value, max = 200) => typeof value === 'string' && value.trim().length > 0 && value.length <= max
const isLonLat = (pair) => Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite) && Math.abs(pair[0]) <= 180 && Math.abs(pair[1]) <= 90
const clone = (value) => JSON.parse(JSON.stringify(value))

/** Every [lon, lat] position in a geometry. */
export const positionsOf = (geometry = {}) => {
  if (geometry.type === 'Point') return [geometry.coordinates]
  if (geometry.type === 'LineString') return geometry.coordinates ?? []
  if (geometry.type === 'Polygon') return (geometry.coordinates ?? []).flat()
  return []
}

const insideBounds = ([lon, lat], b) => lon >= b.west && lon <= b.east && lat >= b.south && lat <= b.north

const geometryProblems = (geometry, expected, where) => {
  if (!geometry || geometry.type !== expected) return [`${where}: geometry must be a ${expected}`]
  const positions = positionsOf(geometry)
  if (!positions.length || !positions.every(isLonLat)) return [`${where}: coordinates must be [longitude, latitude] pairs`]
  if (expected === 'LineString' && positions.length < 2) return [`${where}: a line needs at least two positions`]
  if (expected === 'Polygon') {
    const ring = geometry.coordinates[0]
    if (ring.length < 4 || ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) return [`${where}: a polygon ring must close and have at least four positions`]
  }
  return []
}

const audienceProblems = (audience, where) => (Array.isArray(audience) && audience.length && audience.every((entry) => isText(entry, 60))
  ? []
  : [`${where}: audience must list "${SIGNED_IN}" or platform roles`])

/** Problems with a campus; an empty list means it can be served. */
export const validateCampusMap = (campus = {}) => {
  const problems = []
  if (!ID.test(campus.id ?? '')) problems.push('campus id must be a short lower-case id')
  if (!isText(campus.title)) problems.push('campus title is required')
  if (typeof campus.simulated !== 'boolean') problems.push('campus must say whether it is simulated')
  if (campus.simulated && !isText(campus.notice, 400)) problems.push('a simulated campus needs a notice saying so')
  const b = campus.bounds ?? {}
  if (![b.west, b.south, b.east, b.north].every(Number.isFinite) || b.west >= b.east || b.south >= b.north) problems.push('campus bounds need west < east and south < north')
  if (!isLonLat(campus.center) || (problems.length === 0 && !insideBounds(campus.center, b))) problems.push('campus center must be a [longitude, latitude] inside the bounds')
  if (!Array.isArray(campus.layers) || !campus.layers.length) return [...problems, 'campus needs at least one layer']

  const layerIds = new Set()
  const featureIds = new Set()
  const buildings = new Set(campus.layers.filter((l) => l.kind === 'buildings').flatMap((l) => (l.features ?? []).map((f) => f.id)))
  for (const layer of campus.layers) {
    const where = `layer ${layer.id ?? '(no id)'}`
    if (!ID.test(layer.id ?? '')) problems.push(`${where}: id must be a short lower-case id`)
    if (layerIds.has(layer.id)) problems.push(`${where}: duplicate layer id`)
    layerIds.add(layer.id)
    const kind = LAYER_KINDS[layer.kind]
    if (!kind) { problems.push(`${where}: unknown kind "${layer.kind}"`); continue }
    if (layer.geometry !== kind.geometry) problems.push(`${where}: a ${layer.kind} layer holds ${kind.geometry} features`)
    problems.push(...audienceProblems(layer.audience, where))
    if (!SOURCE_KINDS.includes(layer.source?.kind)) problems.push(`${where}: source kind must be simulated or integration`)
    if (layer.source?.kind === 'integration' && !MAP_INTEGRATIONS[layer.source.integration]) problems.push(`${where}: unknown integration "${layer.source.integration}"`)
    if (typeof layer.source?.verified !== 'boolean') problems.push(`${where}: source must say whether it is verified`)
    if (layer.source?.kind === 'simulated' && layer.source.verified) problems.push(`${where}: simulated data cannot be verified`)
    if (!Array.isArray(layer.features)) { problems.push(`${where}: features must be a list`); continue }
    for (const feature of layer.features) {
      const at = `${where} feature ${feature?.id ?? '(no id)'}`
      if (feature?.type !== 'Feature') problems.push(`${at}: must be a GeoJSON Feature`)
      if (!ID.test(feature?.id ?? '')) problems.push(`${at}: id must be a short lower-case id`)
      if (featureIds.has(feature?.id)) problems.push(`${at}: duplicate feature id`)
      featureIds.add(feature?.id)
      if (!isText(feature?.properties?.name)) problems.push(`${at}: name is required`)
      const geometryIssues = geometryProblems(feature?.geometry, kind.geometry, at)
      problems.push(...geometryIssues)
      if (!geometryIssues.length && Number.isFinite(b.west) && !positionsOf(feature.geometry).every((p) => insideBounds(p, b))) problems.push(`${at}: lies outside the campus bounds`)
      if (feature?.properties?.audience !== undefined) problems.push(...audienceProblems(feature.properties.audience, at))
      if (layer.kind === 'rooms' && !buildings.has(feature?.properties?.buildingId)) problems.push(`${at}: buildingId must name a building on this campus`)
    }
  }
  return problems
}

/** Whether roles meet an audience. */
export const audienceAllows = (audience, roles = []) => Array.isArray(audience) && (audience.includes(SIGNED_IN) || roles.some((role) => audience.includes(role)))

/** The layers roles may see, without features, and how many were withheld. */
export const layersForRoles = (campus, roles = []) => {
  const visible = campus.layers.filter((layer) => audienceAllows(layer.audience, roles))
  return {
    layers: visible.map(({ features, ...layer }) => ({ ...clone(layer), featureCount: features.filter((f) => audienceAllows(f.properties.audience ?? layer.audience, roles)).length })),
    withheldLayers: campus.layers.length - visible.length,
  }
}

/** A layer as a GeoJSON FeatureCollection for roles, or null when the layer is unknown or not theirs. */
export const layerForRoles = (campus, layerId, roles = []) => {
  const layer = campus.layers.find((item) => item.id === layerId)
  if (!layer || !audienceAllows(layer.audience, roles)) return null
  const features = layer.features.filter((f) => audienceAllows(f.properties.audience ?? layer.audience, roles))
  return {
    type: 'FeatureCollection',
    layer: { id: layer.id, title: layer.title, kind: layer.kind, geometry: layer.geometry, source: clone(layer.source) },
    features: clone(features).map((f) => { delete f.properties.audience; return f }),
    withheldFeatures: layer.features.length - features.length,
  }
}

const EARTH_RADIUS_M = 6_371_000
const radians = (degrees) => (degrees * Math.PI) / 180

/** Great-circle distance in metres between two [lon, lat] positions. */
export const distanceMeters = ([lon1, lat1], [lon2, lat2]) => {
  const dLat = radians(lat2 - lat1)
  const dLon = radians(lon2 - lon1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a))
}

/** A representative position: the point itself, or the mean of a line's or polygon's positions. */
export const featureAnchor = (feature) => {
  const positions = feature.geometry.type === 'Polygon' ? feature.geometry.coordinates[0].slice(0, -1) : positionsOf(feature.geometry)
  return [positions.reduce((sum, p) => sum + p[0], 0) / positions.length, positions.reduce((sum, p) => sum + p[1], 0) / positions.length]
}

/** Features of a FeatureCollection within radius metres of a [lon, lat], nearest first, each with its distance. */
export const featuresNear = (collection, point, radiusMeters) => collection.features
  .map((feature) => ({ ...feature, properties: { ...feature.properties, distanceMeters: Math.round(distanceMeters(point, featureAnchor(feature))) } }))
  .filter((feature) => feature.properties.distanceMeters <= radiusMeters)
  .sort((a, b) => a.properties.distanceMeters - b.properties.distanceMeters)

/** Projects a [lon, lat] onto the 0-100 plane of the map-view contract (y grows southward, like a screen). */
export const projectToView = ([lon, lat], bounds) => ({
  x: ((lon - bounds.west) / (bounds.east - bounds.west)) * 100,
  y: ((bounds.north - lat) / (bounds.north - bounds.south)) * 100,
})

const plain = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * The building a name or code points at, from the buildings layer the roles may see, or null (8.27.55). A schedule's room names
 * carry the building ("Posvar Hall 1500", "WWPH 1500"), so a query matches when it is the building's name or code, or starts with
 * either, or contains the name. A query that names no building on this campus returns null; the screen then shows the map and a note.
 * It reads only what the roles may see, so it cannot reveal a building the viewer's roles cannot.
 */
export const findBuilding = (campus, query, roles = []) => {
  const wanted = plain(query)
  if (!wanted) return null
  const layer = layersForRoles(campus, roles).layers.find((item) => item.kind === 'buildings')
  if (!layer) return null
  const features = layerForRoles(campus, layer.id, roles).features
  const scored = features.map((feature) => {
    const name = plain(feature.properties.name), code = plain(feature.properties.code)
    const short = name.replace(/^wesley w /, '').replace(/^william /, '')
    const score = wanted === name || wanted === code ? 3 : (wanted.startsWith(`${name} `) || wanted.startsWith(`${short} `) || wanted === short || wanted.startsWith(`${code} `)) ? 2 : ((wanted.includes(short) && short.length >= 5) || (wanted.length >= 5 && (name.startsWith(wanted) || short.startsWith(wanted)))) ? 1 : 0
    return { feature, score }
  }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score)
  if (!scored.length || (scored[1] && scored[1].score === scored[0].score && scored[1].feature.id !== scored[0].feature.id)) return null
  const { feature } = scored[0]
  return { id: feature.id, name: feature.properties.name, code: feature.properties.code ?? '' }
}

/** The layers and features roles may see, as a provider-neutral map view (see createMapView). */
export const toCampusMapView = (campus, roles = []) => {
  const { layers } = layersForRoles(campus, roles)
  const features = layers.flatMap((layer) => layerForRoles(campus, layer.id, roles).features.map((feature) => {
    const points = positionsOf(feature.geometry).map((p) => projectToView(p, campus.bounds))
    const xs = points.map((p) => p.x)
    const ys = points.map((p) => p.y)
    return { id: feature.id, layerId: layer.id, label: feature.properties.name, bounds: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) } }
  }))
  const center = projectToView(campus.center, campus.bounds)
  return createMapView({ id: campus.id, title: campus.title, viewport: { center, zoom: 1 }, layers: layers.map(({ id, title, kind }) => ({ id, title, kind })), features })
}

/** Checks one record from a BusMap feed against the stop or route fields the contract names. */
export const validateBusMapRecord = (record = {}, kind = 'stop') => {
  if (kind === 'stop') return ID.test(record.id ?? '') && isText(record.name) && isLonLat([record.lon, record.lat]) && Array.isArray(record.routes)
  if (kind === 'route') return ID.test(record.id ?? '') && isText(record.name) && isText(record.operator) && Array.isArray(record.path) && record.path.length >= 2 && record.path.every(isLonLat)
  return false
}
