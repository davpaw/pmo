/**
 * Housing is the source of published residence inventory and assignment
 * decisions. It deliberately does not bill, issue access credentials, or
 * expose other residents' protected information.
 */
export const HOUSING_APPLICATION_STATES = Object.freeze(['draft', 'preference_submitted', 'assignment_proposed', 'assigned', 'cancelled'])
export const BED_SPACE_AVAILABILITY = Object.freeze(['available', 'unavailable', 'offline'])
export const HOUSING_ELIGIBLE_STAGES = Object.freeze(['admitted', 'enrolled', 'registered', 'active_student'])
export const RESIDENCE_INVENTORY_STATES = Object.freeze(['draft', 'published', 'retired'])
export const HOUSING_ADMIN_ROLE = 'housing_admin'
export const FLOOR_RESIDENCY_MODES = Object.freeze(['coed', 'single_group', 'configured'])
export const BATHROOM_ACCESS_MODES = Object.freeze(['all_residents', 'limited_groups', 'private'])

const list = (value) => Array.isArray(value) ? value : []
const unique = (value) => [...new Set(list(value).map((item) => String(item || '').trim()).filter(Boolean))]
const normal = (value) => String(value || '').trim().toLowerCase().replace(/[\s-]+/g, '_')
const stableId = (prefix, values) => `${prefix}-${values.map((value) => String(value || '').trim()).join('-').replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase()}`
const clone = (value) => JSON.parse(JSON.stringify(value))

export const createResidenceInventory = ({ id, termId, campusId, halls = [], floors = [], bathrooms = [], rooms = [], bedSpaces = [], status = 'draft', updatedAt = new Date().toISOString() } = {}) => ({
  id: String(id || '').trim(), termId: String(termId || '').trim(), campusId: String(campusId || '').trim(), status: normal(status), updatedAt,
  halls: list(halls).map((hall) => ({
    id: String(hall.id || '').trim(), name: String(hall.name || '').trim(), campusId: String(hall.campusId || campusId || '').trim(), spatialMapSiteId: String(hall.spatialMapSiteId || '').trim() || null,
    amenities: unique(hall.amenities), walkMinutes: Number.isFinite(Number(hall.walkMinutes)) ? Number(hall.walkMinutes) : null,
    audience: { programIds: unique(hall.audience?.programIds), cohortIds: unique(hall.audience?.cohortIds), classLevels: unique(hall.audience?.classLevels), studentTypes: unique(hall.audience?.studentTypes).map(normal) },
  })),
  floors: list(floors).map((floor) => ({
    id: String(floor.id || '').trim(), hallId: String(floor.hallId || '').trim(), label: String(floor.label || '').trim(),
    residency: normalizeResidency(floor.residency || floor.residencyPolicy),
  })),
  bathrooms: list(bathrooms).map((bathroom) => ({
    id: String(bathroom.id || '').trim(), hallId: String(bathroom.hallId || '').trim(), floorId: String(bathroom.floorId || '').trim(), label: String(bathroom.label || '').trim(),
    access: normalizeBathroomAccess(bathroom.access || bathroom.accessPolicy),
  })),
  rooms: list(rooms).map((room) => ({
    id: String(room.id || '').trim(), hallId: String(room.hallId || '').trim(), label: String(room.label || '').trim(), occupancyType: normal(room.occupancyType || 'standard'), attributes: unique(room.attributes),
    spatial: { floorId: String(room.spatial?.floorId || '').trim(), zoneId: String(room.spatial?.zoneId || '').trim() },
    bathroomIds: unique(room.bathroomIds),
    metadata: clone(room.metadata || {}),
  })),
  bedSpaces: list(bedSpaces).map((space) => ({ id: String(space.id || '').trim(), roomId: String(space.roomId || '').trim(), availability: normal(space.availability || 'available'), ratePlanId: String(space.ratePlanId || '').trim() || null })),
})

export const validateResidenceInventory = (inventory = {}) => {
  const errors = []
  if (!inventory.id) errors.push('inventory.id is required')
  if (!inventory.termId) errors.push('inventory.termId is required')
  if (!inventory.campusId) errors.push('inventory.campusId is required')
  if (!RESIDENCE_INVENTORY_STATES.includes(inventory.status)) errors.push('inventory.status is invalid')
  const hallIds = new Set()
  for (const hall of list(inventory.halls)) {
    if (!hall.id) errors.push('each hall needs id')
    if (!hall.name) errors.push(`hall ${hall.id || '(unknown)'} needs name`)
    if (hallIds.has(hall.id)) errors.push(`duplicate hall.id: ${hall.id}`)
    hallIds.add(hall.id)
  }
  const roomIds = new Set()
  const floorIds = new Set()
  for (const floor of list(inventory.floors)) {
    if (!floor.id) errors.push('each floor needs id')
    if (!hallIds.has(floor.hallId)) errors.push(`floor ${floor.id || '(unknown)'} references an unknown hall`)
    if (floorIds.has(floor.id)) errors.push(`duplicate floor.id: ${floor.id}`)
    if (!FLOOR_RESIDENCY_MODES.includes(floor.residency?.mode)) errors.push(`floor ${floor.id || '(unknown)'} has invalid residency mode`)
    if (floor.residency?.mode === 'single_group' && floor.residency.allowedResidentGroups.length !== 1) errors.push(`floor ${floor.id || '(unknown)'} single_group residency needs exactly one placement group`)
    floorIds.add(floor.id)
  }
  const bathroomIds = new Set()
  for (const bathroom of list(inventory.bathrooms)) {
    if (!bathroom.id) errors.push('each bathroom needs id')
    if (!hallIds.has(bathroom.hallId)) errors.push(`bathroom ${bathroom.id || '(unknown)'} references an unknown hall`)
    if (floorIds.size && !floorIds.has(bathroom.floorId)) errors.push(`bathroom ${bathroom.id || '(unknown)'} references an unknown floor`)
    if (!BATHROOM_ACCESS_MODES.includes(bathroom.access?.mode)) errors.push(`bathroom ${bathroom.id || '(unknown)'} has invalid access mode`)
    if (bathroom.access?.mode === 'limited_groups' && !bathroom.access.allowedResidentGroups.length) errors.push(`bathroom ${bathroom.id || '(unknown)'} limited_groups access needs a placement group`)
    if (bathroomIds.has(bathroom.id)) errors.push(`duplicate bathroom.id: ${bathroom.id}`)
    bathroomIds.add(bathroom.id)
  }
  for (const room of list(inventory.rooms)) {
    if (!room.id) errors.push('each room needs id')
    if (!hallIds.has(room.hallId)) errors.push(`room ${room.id || '(unknown)'} references an unknown hall`)
    if (roomIds.has(room.id)) errors.push(`duplicate room.id: ${room.id}`)
    if (floorIds.size && room.spatial?.floorId && !floorIds.has(room.spatial.floorId)) errors.push(`room ${room.id || '(unknown)'} references an unknown floor`)
    if (room.bathroomIds.some((bathroomId) => !bathroomIds.has(bathroomId))) errors.push(`room ${room.id || '(unknown)'} references an unknown bathroom`)
    roomIds.add(room.id)
  }
  const spaceIds = new Set()
  for (const space of list(inventory.bedSpaces)) {
    if (!space.id) errors.push('each bed space needs id')
    if (!roomIds.has(space.roomId)) errors.push(`bed space ${space.id || '(unknown)'} references an unknown room`)
    if (!BED_SPACE_AVAILABILITY.includes(space.availability)) errors.push(`bed space ${space.id || '(unknown)'} has invalid availability`)
    if (spaceIds.has(space.id)) errors.push(`duplicate bedSpace.id: ${space.id}`)
    spaceIds.add(space.id)
  }
  return errors
}

const stageFor = (student = {}) => normal(student.lifecycleStage || student.status?.lifecycleStage || student.status || '')
const studentCampus = (student = {}) => String(student.campusId || student.academicProfile?.campusId || '').trim()
const profile = (student = {}) => student.housingProfile || {}
const residencePlacementGroup = (student = {}) => normal(student.housingProfile?.residencyGroup || student.residencyGroup || '')

function normalizeResidency(value = {}) {
  const raw = typeof value === 'string' ? { mode: value } : value
  const mode = normal(raw.mode || 'coed')
  return { mode: FLOOR_RESIDENCY_MODES.includes(mode) ? mode : mode, allowedResidentGroups: unique(raw.allowedResidentGroups).map(normal) }
}

function normalizeBathroomAccess(value = {}) {
  const raw = typeof value === 'string' ? { mode: value } : value
  const mode = normal(raw.mode || 'all_residents')
  return { mode: BATHROOM_ACCESS_MODES.includes(mode) ? mode : mode, allowedResidentGroups: unique(raw.allowedResidentGroups).map(normal) }
}

/** Explain whether a student can consider a published hall without revealing resident data. */
export const evaluateHousingEligibility = ({ hall = {}, floor = null, student = {} } = {}) => {
  const reasons = []
  const stage = stageFor(student)
  const campusId = studentCampus(student)
  const audience = hall.audience || {}
  const studentPrograms = unique([student.programId, student.academicProfile?.programId, student.academicProfile?.program])
  const studentCohorts = unique([...(list(student.cohortIds)), ...(list(student.academicProfile?.cohortIds))])
  const classLevel = String(student.classLevel || student.academicProfile?.classLevel || '').trim()
  const studentType = normal(student.studentType || student.status?.studentType)

  if (!HOUSING_ELIGIBLE_STAGES.includes(stage)) reasons.push('student has not reached a housing-eligible lifecycle stage')
  if (campusId && hall.campusId && campusId !== hall.campusId) reasons.push('hall is on a different campus')
  if (list(audience.programIds).length && !list(audience.programIds).some((id) => studentPrograms.includes(id))) reasons.push('program is not eligible for this hall')
  if (list(audience.cohortIds).length && !list(audience.cohortIds).some((id) => studentCohorts.includes(id))) reasons.push('cohort is not eligible for this hall')
  if (list(audience.classLevels).length && !list(audience.classLevels).includes(classLevel)) reasons.push('class level is not eligible for this hall')
  if (list(audience.studentTypes).length && !list(audience.studentTypes).map(normal).includes(studentType)) reasons.push('student type is not eligible for this hall')
  const residency = floor?.residency
  if (residency?.allowedResidentGroups?.length) {
    const group = residencePlacementGroup(student)
    if (!group) reasons.push('residence placement group is needed for this floor')
    else if (!residency.allowedResidentGroups.includes(group)) reasons.push('residence placement group is not eligible for this floor')
  }
  return { eligible: reasons.length === 0, reasons }
}

/** Return a compact, explainable set of room choices. Availability remains a point-in-time view, not a reservation. */
export const buildHousingOptions = ({ inventory, student = {}, preferences = {}, limit = 3 } = {}) => {
  const errors = validateResidenceInventory(inventory)
  if (errors.length) return { options: [], errors, question: null }
  if (inventory.status !== 'published') return { options: [], errors: ['only published residence inventory can guide housing selection'], question: null }
  const preferredHallIds = unique(preferences.hallIds)
  const desiredAmenities = unique(preferences.amenities).map(normal)
  const maximumWalkMinutes = Number.isFinite(Number(preferences.maximumWalkMinutes)) ? Number(preferences.maximumWalkMinutes) : null
  const halls = new Map(inventory.halls.map((hall) => [hall.id, hall]))
  const floors = new Map(list(inventory.floors).map((floor) => [floor.id, floor]))
  const bathrooms = new Map(list(inventory.bathrooms).map((bathroom) => [bathroom.id, bathroom]))
  const rooms = new Map(inventory.rooms.map((room) => [room.id, room]))
  const grouped = new Map()
  for (const space of inventory.bedSpaces.filter((item) => item.availability === 'available')) {
    const room = rooms.get(space.roomId)
    const hall = room && halls.get(room.hallId)
    const floor = room && floors.get(room.spatial?.floorId)
    if (!room || !hall) continue
    const eligibility = evaluateHousingEligibility({ hall, floor, student })
    if (!eligibility.eligible) continue
    const entry = grouped.get(room.id) || { hall, floor, room, bedSpaceIds: [], ratePlanIds: [] }
    entry.bedSpaceIds.push(space.id)
    if (space.ratePlanId) entry.ratePlanIds.push(space.ratePlanId)
    grouped.set(room.id, entry)
  }
  const options = [...grouped.values()].map(({ hall, floor, room, bedSpaceIds, ratePlanIds }) => {
    const factors = []
    let score = 0
    const rank = preferredHallIds.indexOf(hall.id)
    if (rank >= 0) { score += 100 - rank; factors.push(`ranked preference ${rank + 1}`) }
    const amenityMatches = desiredAmenities.filter((amenity) => hall.amenities.map(normal).includes(amenity))
    if (amenityMatches.length) { score += amenityMatches.length * 10; factors.push(`matches ${amenityMatches.join(', ')}`) }
    if (maximumWalkMinutes !== null && hall.walkMinutes !== null && hall.walkMinutes <= maximumWalkMinutes) { score += 5; factors.push(`within ${maximumWalkMinutes}-minute walk preference`) }
    const roomBedSpaces = inventory.bedSpaces.filter(space => space.roomId === room.id)
    const roomBathrooms = room.bathroomIds.map(id => bathrooms.get(id)).filter(Boolean)
    return {
      id: room.id, hallId: hall.id, hallName: hall.name, floorId: room.spatial?.floorId || null, floorLabel: floor?.label || room.spatial?.floorId || null,
      floorResidency: floor?.residency || null, roomLabel: room.label, occupancyType: room.occupancyType, attributes: room.attributes,
      bedCapacity: roomBedSpaces.length, availableBedCount: bedSpaceIds.length, bedSpaceIds, ratePlanIds: unique(ratePlanIds),
      bathroomAccess: roomBathrooms.map(bathroom => ({ id: bathroom.id, label: bathroom.label || bathroom.id, access: bathroom.access })), score, factors,
    }
  }).sort((left, right) => right.score - left.score || left.hallName.localeCompare(right.hallName) || left.roomLabel.localeCompare(right.roomLabel)).slice(0, Math.max(1, Number(limit) || 3))
  const housingProfile = profile(student)
  const question = options.length ? null : housingProfile.accessibilityNeeds?.length
    ? 'A housing specialist will review your accommodation request before choices are shown.'
    : 'Which campus and residence preferences should guide your housing options?'
  return { options, errors: [], question }
}

/** Capture the resident's ranked choices; it neither reserves a room nor opens a billing item. */
export const submitHousingPreferences = ({ inventory, student = {}, termId, hallIds = [], amenities = [], maximumWalkMinutes, submittedAt = new Date().toISOString() } = {}) => {
  const errors = validateResidenceInventory(inventory)
  if (inventory?.status !== 'published') errors.push('only published residence inventory can accept housing preferences')
  if (!student.id) errors.push('student.id is required')
  if (!termId) errors.push('termId is required')
  if (termId && inventory?.termId && termId !== inventory.termId) errors.push('preferences must use the inventory term')
  const validHallIds = new Set(list(inventory?.halls).map((hall) => hall.id))
  const ranks = unique(hallIds)
  if (!ranks.length) errors.push('at least one hall preference is required')
  if (ranks.some((id) => !validHallIds.has(id))) errors.push('preferences contain an unknown hall')
  if (errors.length) return { preference: null, errors }
  return {
    preference: {
      id: stableId('housing-preference', [student.id, termId]), studentId: student.id, termId, hallIds: ranks,
      amenities: unique(amenities), maximumWalkMinutes: Number.isFinite(Number(maximumWalkMinutes)) ? Number(maximumWalkMinutes) : null,
      state: 'preference_submitted', submittedAt,
      handoff: { owner: '@highered/dorms', action: 'housing_assignment_review', requiredChecks: ['current bed availability', 'housing eligibility', 'accommodation review where applicable'] },
    }, errors: [],
  }
}

/** Create a reviewable assignment proposal from a current inventory view. An inventory owner must still confirm the assignment. */
export const proposeHousingAssignment = ({ inventory, student = {}, preference, bedSpaceId, proposedBy, proposedAt = new Date().toISOString(), existingAssignments = [] } = {}) => {
  const errors = validateResidenceInventory(inventory)
  if (inventory?.status !== 'published') errors.push('only published residence inventory can support assignment proposals')
  const space = list(inventory?.bedSpaces).find((item) => item.id === bedSpaceId)
  const room = list(inventory?.rooms).find((item) => item.id === space?.roomId)
  const hall = list(inventory?.halls).find((item) => item.id === room?.hallId)
  const floor = list(inventory?.floors).find((item) => item.id === room?.spatial?.floorId)
  if (!preference || preference.state !== 'preference_submitted') errors.push('a submitted housing preference is required')
  if (preference && preference.studentId !== student.id) errors.push('preference does not belong to student')
  if (preference && preference.termId !== inventory?.termId) errors.push('preference must match the inventory term')
  if (!space) errors.push('bed space was not found')
  if (space && space.availability !== 'available') errors.push('bed space is not currently available')
  const eligibility = hall ? evaluateHousingEligibility({ hall, floor, student }) : { eligible: false, reasons: ['hall was not found'] }
  if (!eligibility.eligible) errors.push(...eligibility.reasons)
  if (list(existingAssignments).some((assignment) => assignment.studentId === student.id && assignment.termId === inventory?.termId && assignment.state !== 'cancelled')) errors.push('student already has an active housing assignment for this term')
  if (errors.length) return { assignment: null, errors }
  return {
    assignment: {
      id: stableId('housing-assignment', [student.id, inventory.termId, bedSpaceId]), studentId: student.id, termId: inventory.termId,
      hallId: hall.id, roomId: room.id, bedSpaceId, state: 'assignment_proposed', proposedBy: proposedBy || null, proposedAt,
      preferenceSnapshot: clone(preference),
      handoff: { owner: 'housing_inventory_owner', action: 'confirm_inventory_assignment', requiredChecks: ['recheck bed availability', 'record assignment', 'separately notify access and finance services if institution policy requires'] },
    }, errors: [],
  }
}

/** Minimal AI-first UI contract: ask only for the missing information before showing choices. */
export const buildHousingSelectionView = ({ inventory, student = {}, preferences = {} } = {}) => {
  if (!studentCampus(student)) return { title: 'Housing', options: [], question: 'Which campus are you planning to live on?', nextAction: 'collect_campus' }
  const restrictedFloors = list(inventory?.floors).filter(floor => floor.residency?.allowedResidentGroups?.length)
  if (restrictedFloors.length && !residencePlacementGroup(student)) return { title: 'Housing', options: [], question: 'Which residence placement group should guide your housing options?', nextAction: 'collect_residence_placement_group' }
  const result = buildHousingOptions({ inventory, student, preferences })
  return { title: 'Housing', options: result.options, question: result.question, nextAction: result.options.length ? 'rank_options' : 'collect_housing_preferences', errors: result.errors }
}
