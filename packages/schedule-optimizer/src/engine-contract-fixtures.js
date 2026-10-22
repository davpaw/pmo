/**
 * Planning inputs the engine contract runs every adapter against.
 *
 * `minAssigned` and `maxAssigned` are bounds that follow from the input alone (not from any engine's choices), so
 * a conforming engine can meet them.
 */

const slot = (id) => ({ id, campusId: 'main' })
const FORECAST_SOURCES = ['historical_enrollment', 'declared_interest', 'degree_progress_gaps', 'waitlist_history']

const engineering = {
  id: 'engineering-fall-2027', termId: '2027-fall', catalogReleaseId: 'pitt-undergraduate-2027',
  scope: { type: 'major', ids: ['engineering-bs'] },
  sourceSnapshot: { catalog: 'release:pitt-undergraduate-2027', rooms: 'facilities:2027-01-12', instructors: 'hr:2027-01-12' },
  hardLimits: { minimumMargin: -200 },
  offerings: [
    {
      id: 'ENGR-101', courseId: 'ENGR 101', courseCode: 'ENGR 101', title: 'Engineering Foundations', kind: 'major',
      minClassSize: 20, maxClassSize: 40, instructorIds: ['ada'], allowedRoomTypes: ['lecture'], allowedBuildingTypes: ['academic'],
      availableSlotIds: ['mon-0900', 'wed-0900'], cohortGroupIds: ['engineering-year-1'], requirementCoverage: ['engineering-core'],
      programIds: ['engineering-bs'], requirementPriority: 10, mustOffer: true, revenuePerSeat: 900, instructorCost: 4000, roomCost: 500,
    },
    {
      id: 'ENGR-101-LAB', courseId: 'ENGR 101L', courseCode: 'ENGR 101L', title: 'Engineering Foundations Lab', kind: 'lab',
      minClassSize: 12, maxClassSize: 24, instructorIds: ['bea'], allowedRoomTypes: ['lab'], allowedBuildingTypes: ['laboratory'],
      availableSlotIds: ['mon-1300'], cohortGroupIds: ['engineering-year-1-lab'], requirementCoverage: ['engineering-core'],
      programIds: ['engineering-bs'], requirementPriority: 9, mustOffer: true, revenuePerSeat: 900, instructorCost: 3000, roomCost: 1000,
    },
  ],
  slots: [slot('mon-0900'), slot('wed-0900'), slot('mon-1300')],
  rooms: [
    { id: 'hall-101', capacity: 40, roomType: 'lecture', buildingType: 'academic', campusId: 'main', availableSlotIds: ['mon-0900', 'wed-0900'] },
    { id: 'lab-201', capacity: 24, roomType: 'lab', buildingType: 'laboratory', campusId: 'main', availableSlotIds: ['mon-1300'] },
  ],
  instructors: [
    { id: 'ada', availableSlotIds: ['mon-0900', 'wed-0900'], maxSections: 1 },
    { id: 'bea', availableSlotIds: ['mon-1300'], maxSections: 1 },
  ],
  demandForecast: {
    model: { id: 'demand-forecast', version: '2.1.0' }, dataAsOf: '2027-01-10T00:00:00Z', featureSources: FORECAST_SOURCES,
    predictions: [
      { offeringId: 'ENGR-101', predictedDemand: 34, lowDemand: 27, highDemand: 42, confidence: 0.82 },
      { offeringId: 'ENGR-101-LAB', predictedDemand: 18, lowDemand: 14, highDemand: 24, confidence: 0.78 },
    ],
  },
}

const offering = (id, overrides = {}) => ({
  id, courseId: id, minClassSize: 10, maxClassSize: 30, expectedDemand: 20, instructorIds: [`prof-${id}`],
  allowedRoomTypes: ['lecture'], availableSlotIds: ['s1', 's2', 's3', 's4'], cohortGroupIds: [`cohort-${id}`],
  requirementPriority: 5, mustOffer: false, revenuePerSeat: 800, instructorCost: 2000, roomCost: 300, ...overrides,
})
const instructor = (id, overrides = {}) => ({ id, availableSlotIds: ['s1', 's2', 's3', 's4'], maxSections: 2, ...overrides })
const scope = { type: 'school', ids: ['arts'] }
const base = { termId: '2027-fall', catalogReleaseId: 'catalog-2027', scope, slots: ['s1', 's2', 's3', 's4'].map(slot) }

/** Two must-offer sections share one instructor who may teach one section. */
const sharedInstructor = {
  ...base, id: 'shared-instructor',
  offerings: [
    offering('A', { instructorIds: ['pat'], mustOffer: true, requirementPriority: 9 }),
    offering('B', { instructorIds: ['pat'], mustOffer: true, requirementPriority: 8 }),
  ],
  rooms: [{ id: 'r1', capacity: 30, roomType: 'lecture' }, { id: 'r2', capacity: 30, roomType: 'lecture' }],
  instructors: [instructor('pat', { maxSections: 1 })],
}

/** One cohort, one slot: only one of the two sections can run. */
const cohortClash = {
  ...base, id: 'cohort-clash', slots: [slot('s1')],
  offerings: [
    offering('C', { cohortGroupIds: ['year-1'], availableSlotIds: ['s1'], mustOffer: true, requirementPriority: 9 }),
    offering('D', { cohortGroupIds: ['year-1'], availableSlotIds: ['s1'], mustOffer: true, requirementPriority: 8 }),
  ],
  rooms: [{ id: 'r1', capacity: 30, roomType: 'lecture' }, { id: 'r2', capacity: 30, roomType: 'lecture' }],
  instructors: [instructor('prof-C', { availableSlotIds: ['s1'] }), instructor('prof-D', { availableSlotIds: ['s1'] })],
}

/** The only room is smaller than the minimum class size, so nothing can be placed. */
const roomTooSmall = {
  ...base, id: 'room-too-small',
  offerings: [offering('E', { minClassSize: 20, mustOffer: true }), offering('F', { minClassSize: 20 })],
  rooms: [{ id: 'tiny', capacity: 10, roomType: 'lecture' }],
  instructors: [instructor('prof-E'), instructor('prof-F')],
}

/** Eight independent offerings that all fit, plus two that cannot (no studio room; an instructor with no free slot). */
const mixedLoad = {
  ...base, id: 'mixed-load', hardLimits: { minimumMargin: -1000 },
  offerings: [
    ...['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8'].map((id, index) => offering(id, { requirementPriority: 10 - (index % 4), mustOffer: index < 4, expectedDemand: 12 + index * 2 })),
    offering('NO-ROOM', { allowedRoomTypes: ['studio'], mustOffer: true, requirementPriority: 9 }),
    offering('NO-TIME', { mustOffer: true, requirementPriority: 9 }),
  ],
  rooms: [
    { id: 'L1', capacity: 40, roomType: 'lecture' }, { id: 'L2', capacity: 30, roomType: 'lecture' },
    { id: 'L3', capacity: 24, roomType: 'lecture' }, { id: 'L4', capacity: 18, roomType: 'lecture' },
  ],
  instructors: [
    ...['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8'].map((id) => instructor(`prof-${id}`)),
    instructor('prof-NO-ROOM'),
    instructor('prof-NO-TIME', { availableSlotIds: [] }),
  ],
}

export const CONTRACT_FIXTURES = Object.freeze([
  { id: 'engineering-base', title: 'two must-offer sections that both fit', input: engineering, minAssigned: 2, maxAssigned: 2 },
  { id: 'shared-instructor', title: 'one instructor, one section allowed', input: sharedInstructor, minAssigned: 1, maxAssigned: 1 },
  { id: 'cohort-clash', title: 'one cohort, one slot', input: cohortClash, minAssigned: 1, maxAssigned: 1 },
  { id: 'room-too-small', title: 'no room can hold the minimum class', input: roomTooSmall, minAssigned: 0, maxAssigned: 0 },
  { id: 'mixed-load', title: 'eight feasible offerings and two that cannot be placed', input: mixedLoad, minAssigned: 8, maxAssigned: 8 },
])
