/**
 * Provider-neutral map-view contract inspired by LogMap's MapView lifecycle:
 * a stable viewport, independently visible layers, normalized feature data,
 * and pointer-safe rubber-band selection. Consumers can render with Mapbox,
 * SVG, a floor-plan, or a DOM surface without changing domain authorization.
 */
export const MAP_VIEW_VERSION = '2026-09-28.map-views.v1'

const clone = (value) => JSON.parse(JSON.stringify(value))
const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback
const text = (value = '') => String(value).trim()
const clamp = (value, min = 0, max = 100) => Math.max(min, Math.min(max, number(value)))

export const normalizeMapBounds = (bounds = {}) => ({
  minX: Math.min(clamp(bounds.minX), clamp(bounds.maxX)),
  minY: Math.min(clamp(bounds.minY), clamp(bounds.maxY)),
  maxX: Math.max(clamp(bounds.minX), clamp(bounds.maxX)),
  maxY: Math.max(clamp(bounds.minY), clamp(bounds.maxY)),
})

export const validateMapFeature = (feature = {}) => {
  const errors = []
  if (!text(feature.id)) errors.push('map feature id is required')
  if (!text(feature.layerId)) errors.push('map feature layerId is required')
  const bounds = feature.bounds
  if (!bounds || !['minX', 'minY', 'maxX', 'maxY'].every((key) => Number.isFinite(Number(bounds[key])))) errors.push(`${feature.id || 'map feature'} bounds are required`)
  return errors
}

export const createMapView = ({ id, title, viewport = { center: { x: 50, y: 50 }, zoom: 1 }, layers = [], features = [] } = {}) => {
  const errors = []
  if (!text(id)) errors.push('map view id is required')
  if (!text(title)) errors.push('map view title is required')
  const layerIds = new Set()
  for (const layer of layers || []) {
    if (!text(layer.id)) errors.push('map layer id is required')
    if (layerIds.has(layer.id)) errors.push(`duplicate map layer id: ${layer.id}`)
    layerIds.add(layer.id)
  }
  for (const feature of features || []) {
    errors.push(...validateMapFeature(feature))
    if (feature.layerId && !layerIds.has(feature.layerId)) errors.push(`${feature.id || 'map feature'} references an unknown layer`)
  }
  if (errors.length) return { mapView: null, errors: [...new Set(errors)] }
  return {
    mapView: {
      schemaVersion: MAP_VIEW_VERSION,
      id: text(id),
      title: text(title),
      viewport: { center: { x: clamp(viewport.center?.x, 0, 100), y: clamp(viewport.center?.y, 0, 100) }, zoom: Math.max(.1, number(viewport.zoom, 1)) },
      layers: clone(layers).map((layer) => ({ visible: true, ...layer })),
      features: clone(features).map((feature) => ({ ...feature, bounds: normalizeMapBounds(feature.bounds) })),
    },
    errors: [],
  }
}

export const setMapLayerVisibility = ({ mapView, layerId, visible } = {}) => {
  const layer = mapView?.layers?.find((item) => item.id === layerId)
  if (!layer) return { mapView: null, errors: ['map layer was not found'] }
  return { mapView: { ...clone(mapView), layers: mapView.layers.map((item) => item.id === layerId ? { ...item, visible: Boolean(visible) } : clone(item)) }, errors: [] }
}

export const mapFeatureCenter = (feature = {}) => {
  const bounds = normalizeMapBounds(feature.bounds)
  return { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 }
}

const intersects = (left, right) => left.minX <= right.maxX && left.maxX >= right.minX && left.minY <= right.maxY && left.maxY >= right.minY

/** Return visible features intersecting an area; callers enforce domain authorization first. */
export const queryMapFeaturesInArea = ({ mapView, bounds, layerIds = [] } = {}) => {
  if (!mapView?.features) return { features: [], errors: ['map view is required'] }
  const selectedBounds = normalizeMapBounds(bounds)
  const permittedLayers = new Set((layerIds || []).map(text).filter(Boolean))
  const visibleLayers = new Set((mapView.layers || []).filter((layer) => layer.visible !== false).map((layer) => layer.id))
  return {
    features: mapView.features.filter((feature) => visibleLayers.has(feature.layerId)
      && (!permittedLayers.size || permittedLayers.has(feature.layerId))
      && intersects(normalizeMapBounds(feature.bounds), selectedBounds)).map(clone),
    errors: [],
  }
}

export const beginMapAreaSelection = ({ x, y } = {}) => ({ start: { x: clamp(x), y: clamp(y) }, current: { x: clamp(x), y: clamp(y) } })
export const updateMapAreaSelection = ({ selection, x, y } = {}) => selection
  ? { ...clone(selection), current: { x: clamp(x), y: clamp(y) } }
  : null
export const completeMapAreaSelection = (selection) => selection
  ? normalizeMapBounds({ minX: selection.start.x, minY: selection.start.y, maxX: selection.current.x, maxY: selection.current.y })
  : null

export const mapViewService = {
  version: MAP_VIEW_VERSION,
  create: createMapView,
  setLayerVisibility: setMapLayerVisibility,
  queryArea: queryMapFeaturesInArea,
  beginAreaSelection: beginMapAreaSelection,
  updateAreaSelection: updateMapAreaSelection,
  completeAreaSelection: completeMapAreaSelection,
}
