export const OFFER_COMPOSITION_VERSION = 1

export const OFFER_STATUSES = Object.freeze(['admitted-full-time', 'admitted-part-time', 'waitlist', 'deferred', 'continuing-education'])

const text = (value, fallback = '') => typeof value === 'string' && value.trim() ? value.trim() : fallback

const source = (sourceId, revision, type, value) => Object.freeze({ sourceId, revision, type, value })

export const validateOfferComposition = (offer) => {
  const errors = []
  if (!offer || typeof offer !== 'object') return ['Offer is required.']
  if (!text(offer.applicationId)) errors.push('Applicant/application id is required.')
  if (!text(offer.recipientName)) errors.push('Recipient name is required.')
  if (!text(offer.school)) errors.push('Admitted school is required.')
  if (!text(offer.program)) errors.push('Admitted program is required.')
  if (!OFFER_STATUSES.includes(offer.status)) errors.push('Offer status is not supported.')
  if (!text(offer.term)) errors.push('Academic term is required.')
  if (!text(offer.deadline) || !Number.isFinite(Date.parse(offer.deadline))) errors.push('Offer response deadline is required.')
  if (!Object.hasOwn(offer, 'depositCents') || !Number.isSafeInteger(offer.depositCents) || offer.depositCents < 0) errors.push('Deposit amount is required in cents.')
  if (offer.approved !== true) errors.push('Composed offer publication requires approval.')
  if (!Array.isArray(offer.sources) || offer.sources.some((item) => !text(item?.sourceId) || !text(item?.revision) || !text(item?.type))) errors.push('Every composed source needs a source id, revision and type.')
  return errors
}

export const composeAdmissionsOffer = ({
  applicationId,
  recipientName,
  school,
  program,
  status,
  term,
  attendance = 'full-time',
  deadline,
  depositCents,
  chancellorText,
  deanText,
  officeText,
  logo,
  nextSteps = {},
  revision = '1',
  approved = false,
} = {}) => {
  const normalizedStatus = text(status)
  const normalizedAttendance = attendance === 'part-time' ? 'part-time' : attendance
  const statusKey = normalizedStatus === 'waitlist' || normalizedStatus === 'waitlisted' ? 'waitlist'
    : normalizedStatus === 'deferred' ? 'deferred'
      : normalizedStatus === 'continuing-education' ? 'continuing-education'
        : normalizedStatus === 'admitted' || normalizedStatus === 'accepted' ? (normalizedAttendance === 'part-time' ? 'admitted-part-time' : 'admitted-full-time')
          : normalizedStatus

  const nextStepIds = Object.freeze([
    ['deposit', 'Deposit'],
    ['housing', 'Dorm selection'],
    ['meal-plan', 'Meal plan'],
    ['parking', 'Parking'],
    ['student-id', 'Student ID'],
    ['registration', 'Registration'],
    ['aid', 'Financial aid'],
  ].filter(([id]) => nextSteps[id] !== false && nextSteps[id] !== null).map(([id, label]) => Object.freeze({ id, label, applicable: Boolean(nextSteps[id]?.applicable ?? nextSteps[id]), ...(nextSteps[id]?.dueAt ? { dueAt: nextSteps[id].dueAt } : {}) })))

  const offer = {
    version: OFFER_COMPOSITION_VERSION,
    applicationId: text(applicationId),
    recipientName: text(recipientName),
    school: text(school),
    program: text(program),
    term: text(term),
    attendance: normalizedAttendance,
    status: statusKey,
    deadline: text(deadline),
    depositCents: Number.isSafeInteger(depositCents) ? depositCents : -1,
    approved,
    content: Object.freeze({
      logo: source('office.logo', revision, 'image', text(logo)),
      congratulations: source('admissions.boilerplate', revision, 'text', text(officeText, 'Congratulations on your admission.')),
      leadership: source('leadership.message', revision, 'text', text(chancellorText || deanText, '')),
    }),
    nextSteps,
    nextStepIds,
    sources: Object.freeze([
      source('admissions.applicant', revision, 'record', text(applicationId)),
      source('admissions.school', revision, 'record', text(school)),
      source('admissions.program', revision, 'record', text(program)),
      source('admissions.status', revision, 'record', statusKey),
      source('admissions.term', revision, 'record', text(term)),
      source('enrollment.offer', revision, 'record', text(deadline)),
      source('enrollment.deposit', revision, 'amount', Number.isSafeInteger(depositCents) ? depositCents : -1),
    ]),
  }
  return Object.freeze({ offer, errors: Object.freeze(validateOfferComposition(offer)) })
}

export const offerNextStepsForStatus = (status) => {
  if (status === 'waitlist' || status === 'deferred') return Object.freeze([])
  if (status === 'continuing-education') return Object.freeze(['registration', 'parking', 'student-id', 'aid'])
  return Object.freeze(['deposit', 'housing', 'meal-plan', 'parking', 'student-id', 'registration', 'aid'])
}
