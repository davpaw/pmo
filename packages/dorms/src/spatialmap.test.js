import test from 'node:test'
import assert from 'node:assert/strict'
import { createResidenceInventory } from './housing.js'
import { applyDormSpatialMapHandoff, applyDormSpatialMapMetadata, buildDormSpatialMapSite, createDormSpatialMapHandoff } from './spatialmap.js'

const inventory = (status = 'draft') => createResidenceInventory({
  id: 'oakland-fall', termId: 'fall-2026', campusId: 'oakland', status,
  halls: [{ id: 'north', name: 'North Hall' }],
  rooms: [{ id: 'north-101', hallId: 'north', label: '101', attributes: ['study lounge'], spatial: { floorId: 'floor-1', zoneId: 'zone-101' } }],
  bedSpaces: [{ id: 'north-101-a', roomId: 'north-101' }],
})
const floors = () => [{ id: 'floor-1', label: 'First floor', planImage: 'data:image/png;base64,plan', zones: [{ id: 'zone-101', guid: 'zone-101', label: '101', polygon: [[0, 0], [1, 0], [1, 1]] }], spatialRevision: { buildingId: 'north', floorId: 'floor-1', revision: 1, state: 'published', publishedAt: '2026-09-14T12:00:00Z' } }]

test('Dorms emits a multi-story SpatialMap plan without resident or assignment data', () => {
  const result = buildDormSpatialMapSite({ inventory: inventory('published'), buildingName: 'North Hall', floors: floors() })
  assert.equal(result.errors.length, 0)
  const room = result.site.metadata.floors[0].inventory.rooms[0]
  assert.equal(result.site.contextTypeId, 'multi-story')
  assert.equal(room.id, 'north-101')
  assert.equal(room.guid, 'zone-101')
  assert.equal(room.metadata.amenities, 'study lounge')
  assert.equal('bedSpaceIds' in room, false)
  assert.equal('studentId' in room, false)
})

test('SpatialMap metadata returns only allowable fields to a draft Dorms inventory', () => {
  const mapped = buildDormSpatialMapSite({ inventory: inventory(), floors: floors() }).site
  mapped.metadata.floors[0].inventory.rooms[0].metadata = { maintenanceStatus: 'needs_review', selectionVisible: false, studentId: 'must-not-return' }
  const result = applyDormSpatialMapMetadata({ inventory: inventory(), site: mapped, actor: 'housing_admin', at: '2026-09-14T12:00:00Z' })
  assert.deepEqual(result.changes, [{ roomId: 'north-101', fields: ['maintenanceStatus', 'selectionVisible'] }])
  assert.equal(result.inventory.rooms[0].metadata.maintenanceStatus, 'needs_review')
  assert.equal(result.inventory.rooms[0].metadata.selectionVisible, false)
  assert.equal(result.inventory.rooms[0].metadata.studentId, undefined)
})

test('published inventory cannot be changed through SpatialMap metadata', () => {
  const site = buildDormSpatialMapSite({ inventory: inventory('published'), floors: floors() }).site
  assert.match(applyDormSpatialMapMetadata({ inventory: inventory('published'), site }).errors.join(' '), /draft/)
})

test('a versioned handoff returns only to its matching draft inventory and term', () => {
  const exported = createDormSpatialMapHandoff({ inventory: inventory(), floors: floors(), exportedAt: '2026-09-14T12:00:00Z' })
  assert.equal(exported.errors.length, 0)
  exported.handoff.site.metadata.floors[0].inventory.rooms[0].metadata.maintenanceStatus = 'needs_review'
  const applied = applyDormSpatialMapHandoff({ inventory: inventory(), handoff: exported.handoff })
  assert.equal(applied.inventory.rooms[0].metadata.maintenanceStatus, 'needs_review')
  const wrongTerm = inventory()
  wrongTerm.termId = 'spring-2027'
  assert.match(applyDormSpatialMapHandoff({ inventory: wrongTerm, handoff: exported.handoff }).errors.join(' '), /match/)
})

test('a hall can bind to an existing SpatialMap building site and exports the shared schema', () => {
  const source = inventory()
  source.halls[0].spatialMapSiteId = 'north-hall-spatial-site'
  const result = buildDormSpatialMapSite({ inventory: source, hallId: 'north', floors: floors() })
  assert.equal(result.site.id, 'north-hall-spatial-site')
  assert.deepEqual(result.site.metadata.spatialSchema, {
    id: 'highered.dorms.building', version: '2026-09-14.highered-dorms-building.v2', buildingId: 'north', campusId: 'oakland', termId: 'fall-2026',
    approvedSpatialRevisions: { 'floor-1': { buildingId: 'north', floorId: 'floor-1', revision: 1, state: 'published', publishedAt: '2026-09-14T12:00:00Z' } },
  })
  assert.match(buildDormSpatialMapSite({ inventory: source, hallId: 'north', spatialMapSiteId: 'another-site', floors: floors() }).errors.join(' '), /does not match/)
})

test('Dorms rejects draft, mismatched-building, and stale spatial revisions', () => {
  const draftFloors = floors()
  draftFloors[0].spatialRevision.state = 'review'
  assert.match(buildDormSpatialMapSite({ inventory: inventory(), floors: draftFloors }).errors.join(' '), /published spatial revision/)
  const mismatched = floors()
  mismatched[0].spatialRevision.buildingId = 'other-hall'
  assert.match(buildDormSpatialMapSite({ inventory: inventory(), hallId: 'north', floors: mismatched }).errors.join(' '), /does not match hall/)
  const exported = createDormSpatialMapHandoff({ inventory: inventory(), floors: floors() }).handoff
  exported.site.metadata.spatialSchema.approvedSpatialRevisions['floor-1'].revision = 2
  assert.match(applyDormSpatialMapHandoff({ inventory: inventory(), handoff: exported }).errors.join(' '), /stale/)
})
