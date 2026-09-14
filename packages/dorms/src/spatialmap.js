/**
 * Adapter for the SpatialMap multi-story plan contract.
 *
 * SpatialMap owns drawing ingestion, geometry manipulation, and its UI.
 * Dorms owns the identifiers, availability, eligibility, and assignment
 * state. This adapter joins them without copying resident or assignment data
 * into a spatial-plan payload.
 */
import { validateResidenceInventory } from './housing.js'

const clone = (value) => JSON.parse(JSON.stringify(value))
const list = (value) => Array.isArray(value) ? value : []
const unique = (values) => [...new Set(list(values).map((value) => String(value || '').trim()).filter(Boolean))]
const metadataText = (value) => String(value ?? '').trim()

export const DORM_SPATIAL_ROOM_TYPE = 'residence_room'
export const DORM_SPATIALMAP_HANDOFF_VERSION = '2026-09-14.dorm-spatialmap-handoff.v1'
export const DORM_SPATIALMAP_BUILDING_SCHEMA = Object.freeze({
  id: 'highered.dorms.building',
  version: '2026-09-14.highered-dorms-building.v1',
  contextTypeId: 'multi-story',
  buildingFields: ['buildingId', 'campusId', 'termId'],
  roomLinkFields: ['hallId', 'roomId', 'floorId', 'zoneId'],
  editableRoomMetadata: ['roomType', 'amenities', 'accessibilityFeatures', 'moveInReadiness', 'maintenanceStatus', 'selectionVisible'],
})
export const DORM_SPATIAL_METADATA_SCHEMA = Object.freeze([
  { key: 'roomType', label: 'Room type', type: 'enum', defaultValue: 'standard', options: ['standard', 'suite', 'apartment', 'accessible', 'common_space'] },
  { key: 'amenities', label: 'Amenities', type: 'text', defaultValue: '' },
  { key: 'accessibilityFeatures', label: 'Accessibility features', type: 'text', defaultValue: '' },
  { key: 'moveInReadiness', label: 'Move-in readiness', type: 'status', defaultValue: 'unknown' },
  { key: 'maintenanceStatus', label: 'Maintenance status', type: 'status', defaultValue: 'normal' },
  { key: 'selectionVisible', label: 'Visible for selection', type: 'boolean', defaultValue: true },
])

const allowedMetadataKeys = new Set(DORM_SPATIAL_METADATA_SCHEMA.map((field) => field.key))
const defaultMetadata = () => Object.fromEntries(DORM_SPATIAL_METADATA_SCHEMA.map((field) => [field.key, field.defaultValue]))
const zoneFor = (floor, zoneId) => list(floor?.zones).find((zone) => zone.guid === zoneId || zone.id === zoneId)

/**
 * Build the object shape that SpatialMap's MapView/PlanView consume.
 * `floors` are SpatialMap plan records; rooms link to their editable zones by
 * `room.spatial.floorId` and `room.spatial.zoneId`.
 */
export const buildDormSpatialMapSite = ({ inventory, buildingName = '', floors = [], hallId = '', spatialMapSiteId = '' } = {}) => {
  const errors = validateResidenceInventory(inventory)
  if (errors.length) return { site: null, errors }
  const hall = hallId ? inventory.halls.find((item) => item.id === hallId) : null
  if (hallId && !hall) return { site: null, errors: [`hall ${hallId} was not found in inventory`] }
  if (hall?.spatialMapSiteId && spatialMapSiteId && hall.spatialMapSiteId !== spatialMapSiteId) {
    return { site: null, errors: ['hall spatialMapSiteId does not match the requested SpatialMap site'] }
  }
  const targetSiteId = spatialMapSiteId || hall?.spatialMapSiteId || `dorms-${inventory.id}-${inventory.termId}`
  const inventoryRooms = hall ? inventory.rooms.filter((room) => room.hallId === hall.id) : inventory.rooms
  const floorById = new Map(list(floors).map((floor) => [floor.id, floor]))
  const mappingErrors = []
  const spatialFloors = list(floors).map((floor) => {
    const floorRooms = inventoryRooms.flatMap((room) => {
      if (room.spatial?.floorId !== floor.id) return []
      const zone = zoneFor(floor, room.spatial.zoneId)
      if (!zone) {
        mappingErrors.push(`room ${room.id} references an unknown zone on floor ${floor.id}`)
        return []
      }
      const metadata = {
        ...defaultMetadata(),
        roomType: room.metadata?.roomType || room.occupancyType || 'standard',
        amenities: room.metadata?.amenities || room.attributes.join(', '),
        accessibilityFeatures: room.metadata?.accessibilityFeatures || '',
        moveInReadiness: room.metadata?.moveInReadiness || 'unknown',
        maintenanceStatus: room.metadata?.maintenanceStatus || 'normal',
        selectionVisible: room.metadata?.selectionVisible ?? true,
      }
      return [{
        id: room.id, guid: zone.guid || zone.id, kind: 'room', roomType: DORM_SPATIAL_ROOM_TYPE, label: room.label || zone.label || room.id,
        boundary: zone.polygon || [], metadataSchema: clone(DORM_SPATIAL_METADATA_SCHEMA), metadata,
      }]
    })
    return {
      id: floor.id, label: floor.label || floor.id, planImage: floor.planImage || null, zones: clone(floor.zones || []),
      wallSegments: clone(floor.wallSegments || []), rooms: clone(floor.rooms || []), stairwells: clone(floor.stairwells || []),
      utilities: clone(floor.utilities || []), dimensions: clone(floor.dimensions || []), pageWidth: floor.pageWidth || null, pageHeight: floor.pageHeight || null,
      inventory: { rooms: floorRooms, objects: [] },
    }
  })
  for (const room of inventoryRooms) {
    if (!room.spatial?.floorId || !room.spatial?.zoneId) mappingErrors.push(`room ${room.id} needs a floorId and zoneId spatial link`)
    else if (!floorById.has(room.spatial.floorId)) mappingErrors.push(`room ${room.id} references an unknown floor ${room.spatial.floorId}`)
  }
  return {
    site: {
      id: targetSiteId,
      contextTypeId: 'multi-story',
      metadata: {
        buildingName: buildingName || hall?.name || inventory.id,
        spatialSchema: { id: DORM_SPATIALMAP_BUILDING_SCHEMA.id, version: DORM_SPATIALMAP_BUILDING_SCHEMA.version, buildingId: hall?.id || null, campusId: inventory.campusId, termId: inventory.termId },
        floors: spatialFloors,
      },
      integration: { provider: 'SpatialMap', mode: 'plan', inventoryId: inventory.id, termId: inventory.termId, hallId: hall?.id || null, spatialMapSiteId: targetSiteId },
    },
    errors: mappingErrors,
  }
}

/**
 * Accept only staff-reviewed, non-student room metadata from SpatialMap.
 * Geometry, room identity, availability, and all resident/assignment data
 * are intentionally ignored. Published inventory stays immutable.
 */
export const applyDormSpatialMapMetadata = ({ inventory, site, actor = 'housing_admin', at = new Date().toISOString() } = {}) => {
  const errors = validateResidenceInventory(inventory)
  if (errors.length) return { inventory: null, changes: [], errors }
  if (inventory.status !== 'draft') return { inventory: null, changes: [], errors: ['only draft residence inventory may accept SpatialMap metadata'] }
  const incomingRooms = new Map(list(site?.metadata?.floors).flatMap((floor) => list(floor.inventory?.rooms).map((room) => [`${floor.id}:${room.id}`, { floor, room }])))
  const next = clone(inventory)
  const changes = []
  next.rooms = next.rooms.map((room) => {
    const entry = incomingRooms.get(`${room.spatial?.floorId}:${room.id}`)
    if (!entry || entry.room.guid !== room.spatial?.zoneId && entry.room.id !== room.spatial?.zoneId) return room
    const metadata = Object.fromEntries(Object.entries(entry.room.metadata || {})
      .filter(([key]) => allowedMetadataKeys.has(key))
      .map(([key, value]) => [key, key === 'selectionVisible' ? Boolean(value) : metadataText(value)]))
    if (!Object.keys(metadata).length) return room
    changes.push({ roomId: room.id, fields: Object.keys(metadata) })
    return { ...room, metadata: { ...(room.metadata || {}), ...metadata } }
  })
  next.updatedAt = at
  next.spatialAudit = [...list(next.spatialAudit), { type: 'spatial_metadata_applied', actor, at, roomIds: changes.map((change) => change.roomId) }]
  return { inventory: next, changes, errors: [] }
}

/** Export a portable, versioned site artifact for the SpatialMap editor. */
export const createDormSpatialMapHandoff = ({ inventory, buildingName = '', floors = [], hallId = '', spatialMapSiteId = '', exportedBy = 'housing_admin', exportedAt = new Date().toISOString() } = {}) => {
  const result = buildDormSpatialMapSite({ inventory, buildingName, floors, hallId, spatialMapSiteId })
  if (!result.site || result.errors.length) return { handoff: null, errors: result.errors }
  return {
    handoff: {
      schemaVersion: DORM_SPATIALMAP_HANDOFF_VERSION,
      exportedAt, exportedBy,
      source: { inventoryId: inventory.id, termId: inventory.termId, campusId: inventory.campusId, inventoryUpdatedAt: inventory.updatedAt, hallId: hallId || result.site.integration.hallId, spatialMapSiteId: result.site.id, spatialSchema: { id: DORM_SPATIALMAP_BUILDING_SCHEMA.id, version: DORM_SPATIALMAP_BUILDING_SCHEMA.version } },
      site: result.site,
    },
    errors: [],
  }
}

/** Verify a returned SpatialMap artifact before importing its safe metadata. */
export const recoverDormSpatialMapHandoff = (handoff = {}) => {
  if (handoff.schemaVersion !== DORM_SPATIALMAP_HANDOFF_VERSION) return { handoff: null, errors: ['unsupported Dorms SpatialMap handoff version'] }
  if (!handoff.source?.inventoryId || !handoff.source?.termId) return { handoff: null, errors: ['handoff source inventory and term are required'] }
  if (handoff.site?.contextTypeId !== 'multi-story' || !Array.isArray(handoff.site?.metadata?.floors)) return { handoff: null, errors: ['handoff does not contain a multi-story SpatialMap site'] }
  return { handoff: clone(handoff), errors: [] }
}

/** Import a reviewed SpatialMap handoff only when it matches the exact Dorms inventory and term. */
export const applyDormSpatialMapHandoff = ({ inventory, handoff, actor = 'housing_admin', at = new Date().toISOString() } = {}) => {
  const recovered = recoverDormSpatialMapHandoff(handoff)
  if (recovered.errors.length) return { inventory: null, changes: [], errors: recovered.errors }
  if (recovered.handoff.source.inventoryId !== inventory?.id || recovered.handoff.source.termId !== inventory?.termId) {
    return { inventory: null, changes: [], errors: ['handoff does not match this residence inventory and term'] }
  }
  return applyDormSpatialMapMetadata({ inventory, site: recovered.handoff.site, actor, at })
}
