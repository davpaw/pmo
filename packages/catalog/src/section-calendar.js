/** Role-scoped calendar and campus-map projections for scheduled sections. */
import { createMapView, queryMapFeaturesInArea } from '@highered/map-views'

export const SECTION_OCCURRENCE_DELIVERY_MODES = Object.freeze(['in_person', 'online', 'hybrid', 'offsite'])

const text = (value) => String(value ?? '').trim()
const validInstant = (value) => Boolean(text(value)) && !Number.isNaN(new Date(value).valueOf())
const sameDay = (value, day) => String(value).slice(0, 10) === String(day).slice(0, 10)
const hasRole = (viewer = {}, accepted = []) => (viewer.roles || []).some((role) => accepted.includes(role))

const createOccurrenceMapView = (occurrences = []) => createMapView({
  id: 'section-occurrence-map', title: 'Section occurrences', layers: [{ id: 'sections', visible: true }],
  features: occurrences.filter((occurrence) => occurrence.location?.spatialBounds).map((occurrence) => ({ id: occurrence.id, layerId: 'sections', bounds: occurrence.location.spatialBounds })),
})

/** A dated section occurrence is the common calendar and spatial-map unit. */
export const validateSectionOccurrence = (occurrence = {}) => {
  const errors = []
  if (!text(occurrence.id)) errors.push('id is required')
  if (!text(occurrence.sectionId)) errors.push('sectionId is required')
  if (!text(occurrence.title)) errors.push('title is required')
  if (!validInstant(occurrence.startAt) || !validInstant(occurrence.endAt)) errors.push('startAt and endAt must be ISO instants')
  else if (new Date(occurrence.endAt) <= new Date(occurrence.startAt)) errors.push('endAt must be after startAt')
  if (!text(occurrence.timeZone)) errors.push('timeZone is required')
  if (!SECTION_OCCURRENCE_DELIVERY_MODES.includes(occurrence.deliveryMode)) errors.push('deliveryMode is invalid')
  if (['in_person', 'hybrid', 'offsite'].includes(occurrence.deliveryMode)) {
    if (!text(occurrence.location?.campusId) || !text(occurrence.location?.buildingId) || !text(occurrence.location?.roomId)) {
      errors.push('onsite occurrences require campusId, buildingId, and roomId')
    }
  }
  return errors
}

const eventShape = (occurrence) => ({
  occurrenceId: occurrence.id, sectionId: occurrence.sectionId, title: occurrence.title,
  startAt: occurrence.startAt, endAt: occurrence.endAt, timeZone: occurrence.timeZone, deliveryMode: occurrence.deliveryMode,
  location: occurrence.location ? { campusId: occurrence.location.campusId, buildingId: occurrence.location.buildingId, roomId: occurrence.location.roomId, floorId: occurrence.location.floorId || null, zoneId: occurrence.location.zoneId || null } : null,
})

/** Build a day calendar for the current viewer without exposing another student's schedule or roster. */
export const buildSectionCalendar = ({ viewer = {}, day, occurrences = [], enrollments = [], teachingAssignments = [] } = {}) => {
  if (!text(viewer.id)) return { events: [], inProgress: [], errors: ['viewer.id is required'] }
  if (!text(day)) return { events: [], inProgress: [], errors: ['day is required'] }
  const candidate = occurrences.filter((occurrence) => !validateSectionOccurrence(occurrence).length && sameDay(occurrence.startAt, day))
  const visibleSectionIds = hasRole(viewer, ['dean', 'associate_dean', 'registrar', 'scheduling_admin', 'administrator'])
    ? null
    : hasRole(viewer, ['teacher', 'educator'])
      ? new Set(teachingAssignments.filter((assignment) => assignment.teacherId === viewer.id && assignment.state === 'assigned').map((assignment) => assignment.sectionId))
      : new Set(enrollments.filter((enrollment) => enrollment.studentId === viewer.id && ['enrolled', 'registered'].includes(enrollment.status)).map((enrollment) => enrollment.sectionId))
  const events = candidate.filter((occurrence) => visibleSectionIds === null || visibleSectionIds.has(occurrence.sectionId)).map(eventShape)
  const now = new Date()
  return { events, inProgress: events.filter((event) => new Date(event.startAt) <= now && new Date(event.endAt) >= now), errors: [] }
}

/** Safety/security-only area query; returns operational aggregate, never student identity or rosters. */
export const querySectionOccurrencesInArea = ({ viewer = {}, day, bounds, occurrences = [] } = {}) => {
  if (!hasRole(viewer, ['safety', 'security', 'administrator', 'scheduling_admin'])) return { classes: [], errors: ['safety, security, or administrator authorization is required'] }
  if (!text(day)) return { classes: [], errors: ['day is required'] }
  if (![bounds?.minX, bounds?.minY, bounds?.maxX, bounds?.maxY].every(Number.isFinite)) return { classes: [], errors: ['map bounds are required'] }
  const candidates = occurrences.filter((occurrence) => !validateSectionOccurrence(occurrence).length && sameDay(occurrence.startAt, day))
  const map = createOccurrenceMapView(candidates)
  if (map.errors.length) return { classes: [], errors: map.errors }
  const matchedIds = new Set(queryMapFeaturesInArea({ mapView: map.mapView, bounds, layerIds: ['sections'] }).features.map((feature) => feature.id))
  const classes = candidates.filter((occurrence) => matchedIds.has(occurrence.id))
    .map((occurrence) => ({
      ...eventShape(occurrence), capacity: Number(occurrence.capacity || 0), enrolledCount: Number(occurrence.enrolledCount || 0),
      excludedFields: ['student_roster', 'student_contact_details', 'student_schedule'],
    }))
  return { classes, errors: [] }
}
