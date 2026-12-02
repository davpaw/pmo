/**
 * Campus maps on the platform (step 5.3.5).
 *
 * A campus map source answers `list()` and `get(id)` with campuses in the map-views campus structure. Today the only
 * source is simulated (Pitt's Oakland campus); a BusMap or spatial map adapter replaces it behind the same interface
 * once it is verified against the live service. The routes filter every layer and feature by the caller's roles before
 * anything is returned, and a search near a point needs the caller's own location consent.
 */
import { MAP_INTEGRATIONS, SIMULATED_CAMPUSES, featuresNear, layerForRoles, layersForRoles, validateCampusMap } from '@highered/map-views'

export const LOCATION_CONSENT = 'location:precise'
export const MAX_RADIUS_METERS = 2000
const DEFAULT_RADIUS_METERS = 300

/** The simulated source. Every campus is validated when the source is built; an invalid campus stops startup. */
export const createSimulatedCampusMapSource = ({ campuses = SIMULATED_CAMPUSES } = {}) => {
  const byId = new Map()
  for (const campus of campuses) {
    const problems = validateCampusMap(campus)
    if (problems.length) throw new TypeError(`Campus ${campus?.id ?? '(no id)'} is invalid: ${problems.slice(0, 3).join('; ')}`)
    byId.set(campus.id, campus)
  }
  return {
    kind: 'simulated',
    async list() { return [...byId.values()] },
    async get(id) { return byId.get(id) ?? null },
  }
}

const summary = (campus) => ({ id: campus.id, title: campus.title, institution: campus.institution, simulated: campus.simulated, notice: campus.notice ?? null, bounds: campus.bounds, center: campus.center })

export const integrationStatus = () => Object.entries(MAP_INTEGRATIONS).map(([id, spec]) => ({ id, title: spec.title, provides: [...spec.provides], verified: spec.verified, status: spec.status }))

/**
 * Reads `near=lat,lon` and `radius` (metres). Returns { point: [lon, lat], radius } or a problem; null when no
 * search was asked for.
 */
export const parseNear = (query = {}) => {
  if (query.near === undefined || query.near === null || query.near === '') return null
  const match = /^\s*(-?\d{1,2}(?:\.\d{1,7})?)\s*,\s*(-?\d{1,3}(?:\.\d{1,7})?)\s*$/.exec(String(query.near))
  if (!match) return { problem: 'NEAR_INVALID' }
  const lat = Number(match[1])
  const lon = Number(match[2])
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return { problem: 'NEAR_INVALID' }
  const radius = query.radius === undefined ? DEFAULT_RADIUS_METERS : Number(query.radius)
  if (!Number.isInteger(radius) || radius < 1 || radius > MAX_RADIUS_METERS) return { problem: 'RADIUS_INVALID' }
  return { point: [lon, lat], radius }
}

/** What the campus routes answer. Each method returns { status, body, audit? }; the API adds the actor and writes the audit. */
export const createCampusMapService = ({ source = createSimulatedCampusMapSource() } = {}) => ({
  sourceKind: source.kind,

  async campuses() {
    return { status: 200, body: { campuses: (await source.list()).map(summary), integrations: integrationStatus() } }
  },

  async campus(id, roles) {
    const campus = await source.get(id)
    if (!campus) return { status: 404, code: 'CAMPUS_NOT_FOUND' }
    const { layers, withheldLayers } = layersForRoles(campus, roles)
    return { status: 200, body: { campus: summary(campus), layers, withheldLayers, integrations: integrationStatus() } }
  },

  async layer(id, layerId, roles, near, held) {
    const campus = await source.get(id)
    if (!campus) return { status: 404, code: 'CAMPUS_NOT_FOUND' }
    const collection = layerForRoles(campus, layerId, roles)
    // An unknown layer and one the caller may not see answer alike, so the response does not reveal restricted layers.
    if (!collection) return { status: 404, code: 'LAYER_NOT_FOUND', audit: { refused: 'layer_not_available' } }
    if (near?.problem) return { status: 400, code: near.problem, audit: { refused: near.problem } }
    if (near && !held.includes(LOCATION_CONSENT)) return { status: 403, code: 'CONSENT_REQUIRED', audit: { refused: 'consent_required' } }
    const features = near ? featuresNear(collection, near.point, near.radius) : collection.features
    return {
      status: 200,
      body: { ...collection, features, simulated: campus.simulated, notice: campus.notice ?? null, ...(near ? { near: { radius: near.radius } } : {}) },
      audit: { featureCount: features.length, withheldFeatures: collection.withheldFeatures, near: Boolean(near), ...(near ? { radius: near.radius } : {}) },
    }
  },
})
