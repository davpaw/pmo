/**
 * Published continuing-education offerings.
 *
 * A catalog course is reusable curriculum; an offering is its dated,
 * purchasable instance. The model keeps fluid schedules explicit rather than
 * pretending an arranged course has no time conflict.
 */

export const LEARNING_OFFERING_STATES = Object.freeze(['draft', 'published', 'cancelled', 'completed', 'archived'])
export const LEARNING_OFFERING_SCHEDULE_TYPES = Object.freeze(['recurring', 'single_meeting', 'date_range', 'multiple_day_intensive', 'all_day', 'arranged', 'self_paced'])
export const LEARNING_OFFERING_DELIVERY_MODES = Object.freeze(['in_person', 'online', 'hybrid', 'offsite'])

const clone = (value) => JSON.parse(JSON.stringify(value))
const text = (value) => String(value ?? '').trim()
const integer = (value) => Number.isInteger(value) ? value : Number.isInteger(Number(value)) ? Number(value) : null
const validInstant = (value) => Boolean(text(value)) && !Number.isNaN(new Date(value).valueOf())
const compareInstant = (left, right) => new Date(left).valueOf() - new Date(right).valueOf()
const unique = (values = []) => [...new Set((Array.isArray(values) ? values : []).map(text).filter(Boolean))]

const validateBreak = (breakPeriod = {}, occurrence = {}, path = 'break') => {
  const errors = []
  if (!validInstant(breakPeriod.startAt) || !validInstant(breakPeriod.endAt)) errors.push(`${path} requires ISO startAt and endAt`)
  else if (compareInstant(breakPeriod.startAt, breakPeriod.endAt) >= 0) errors.push(`${path}.endAt must be after startAt`)
  else if (compareInstant(breakPeriod.startAt, occurrence.startAt) < 0 || compareInstant(breakPeriod.endAt, occurrence.endAt) > 0) errors.push(`${path} must fall inside its occurrence`)
  return errors
}

export const validateLearningOffering = (offering = {}) => {
  const errors = []
  if (!text(offering.id)) errors.push('offering.id is required')
  if (!text(offering.courseId)) errors.push('offering.courseId is required')
  if (!text(offering.title)) errors.push('offering.title is required')
  if (!LEARNING_OFFERING_STATES.includes(offering.status || 'draft')) errors.push('offering.status is invalid')
  if (!LEARNING_OFFERING_SCHEDULE_TYPES.includes(offering.scheduleType)) errors.push('offering.scheduleType is invalid')
  if (!LEARNING_OFFERING_DELIVERY_MODES.includes(offering.deliveryMode)) errors.push('offering.deliveryMode is invalid')
  if (!text(offering.timeZone)) errors.push('offering.timeZone is required')
  if (!/^[A-Z]{3}$/.test(text(offering.price?.currency))) errors.push('offering.price.currency must be an ISO currency')
  if (integer(offering.price?.amountMinor) === null || integer(offering.price?.amountMinor) < 0) errors.push('offering.price.amountMinor must be a non-negative integer')
  if (!Array.isArray(offering.fees)) errors.push('offering.fees must be an array')
  for (const fee of offering.fees || []) {
    if (!text(fee.id) || !text(fee.label)) errors.push('each fee requires id and label')
    if (integer(fee.amountMinor) === null || integer(fee.amountMinor) < 0) errors.push(`${fee.id || 'fee'}.amountMinor must be a non-negative integer`)
  }
  if (!Number.isInteger(integer(offering.inventory?.capacity)) || integer(offering.inventory?.capacity) < 0) errors.push('offering.inventory.capacity must be a non-negative integer')
  if (!Number.isInteger(integer(offering.inventory?.confirmedEnrollments)) || integer(offering.inventory?.confirmedEnrollments) < 0) errors.push('offering.inventory.confirmedEnrollments must be a non-negative integer')
  if (!Number.isInteger(integer(offering.inventory?.activeHolds)) || integer(offering.inventory?.activeHolds) < 0) errors.push('offering.inventory.activeHolds must be a non-negative integer')
  if (integer(offering.inventory?.confirmedEnrollments) + integer(offering.inventory?.activeHolds) > integer(offering.inventory?.capacity)) errors.push('offering inventory exceeds capacity')
  if (['arranged', 'self_paced'].includes(offering.scheduleType)) {
    if (!text(offering.scheduleDisclosure)) errors.push('arranged and self_paced offerings require scheduleDisclosure')
  } else if (!Array.isArray(offering.occurrences) || !offering.occurrences.length) {
    errors.push('dated offerings require at least one occurrence')
  }
  for (const [index, occurrence] of (offering.occurrences || []).entries()) {
    const path = `occurrences[${index}]`
    if (!text(occurrence.id)) errors.push(`${path}.id is required`)
    if (!validInstant(occurrence.startAt) || !validInstant(occurrence.endAt)) errors.push(`${path} requires ISO startAt and endAt`)
    else if (compareInstant(occurrence.startAt, occurrence.endAt) >= 0) errors.push(`${path}.endAt must be after startAt`)
    errors.push(...(occurrence.breaks || []).flatMap((breakPeriod, breakIndex) => validateBreak(breakPeriod, occurrence, `${path}.breaks[${breakIndex}]`)))
  }
  return unique(errors)
}

export const createLearningOffering = ({
  id, courseId, title, catalogReleaseId, scheduleType, deliveryMode = 'in_person', timeZone,
  scheduleDisclosure = '', occurrences = [], price = {}, fees = [], inventory = {}, audience = {}, status = 'draft',
} = {}) => ({
  id: text(id), courseId: text(courseId), title: text(title), catalogReleaseId: text(catalogReleaseId),
  scheduleType: text(scheduleType), deliveryMode: text(deliveryMode), timeZone: text(timeZone), scheduleDisclosure: text(scheduleDisclosure),
  occurrences: clone(occurrences), price: { currency: text(price.currency || 'USD'), amountMinor: integer(price.amountMinor) ?? 0 },
  fees: clone(fees).map((fee) => ({ id: text(fee.id), label: text(fee.label), amountMinor: integer(fee.amountMinor) ?? 0, mandatory: fee.mandatory !== false })),
  inventory: { capacity: integer(inventory.capacity) ?? 0, confirmedEnrollments: integer(inventory.confirmedEnrollments) ?? 0, activeHolds: integer(inventory.activeHolds) ?? 0, waitlistEnabled: inventory.waitlistEnabled === true },
  audience: { learnerTypes: unique(audience.learnerTypes), programIds: unique(audience.programIds), tags: unique(audience.tags) },
  status: text(status || 'draft'),
})

export const getOfferingSeatAvailability = (offering = {}) => {
  const inventory = offering.inventory || {}
  const capacity = integer(inventory.capacity) ?? 0
  const confirmed = integer(inventory.confirmedEnrollments) ?? 0
  const holds = integer(inventory.activeHolds) ?? 0
  return { capacity, confirmedEnrollments: confirmed, activeHolds: holds, seatsAvailable: Math.max(0, capacity - confirmed - holds), waitlistEnabled: inventory.waitlistEnabled === true }
}

/** Quote is a snapshot for Registration; Finance remains owner of payment and billing. */
export const quoteLearningOffering = (offering = {}, { selectedOptionalFeeIds = [] } = {}) => {
  const errors = validateLearningOffering(offering)
  if (errors.length) return { quote: null, errors }
  const selected = new Set(selectedOptionalFeeIds)
  const lineItems = [
    { id: `${offering.id}:base`, label: offering.title, category: 'class_price', amountMinor: offering.price.amountMinor },
    ...(offering.fees || []).filter((fee) => fee.mandatory || selected.has(fee.id)).map((fee) => ({ ...fee, category: 'fee' })),
  ]
  return { quote: { offeringId: offering.id, currency: offering.price.currency, lineItems, totalMinor: lineItems.reduce((total, item) => total + item.amountMinor, 0) }, errors: [] }
}

/** Returns known time commitments; arranged/self-paced instances intentionally report an unresolved commitment. */
export const getOfferingTimeCommitments = (offering = {}) => ['arranged', 'self_paced'].includes(offering.scheduleType)
  ? { commitments: [], unresolved: [{ offeringId: offering.id, disclosure: offering.scheduleDisclosure }], errors: [] }
  : { commitments: clone(offering.occurrences || []), unresolved: [], errors: validateLearningOffering(offering) }
