import { resolveAdmissionsCriteria } from '../../../src/contracts/front-door-policies.js'
import { definePart } from '@highered/pilot-kernel'
import { createLifecycleActions } from './actions.js'
import { DEFAULT_PREFS, SEATS, seedApplications } from './lifecycle.js'

export * from './lifecycle.js'
export * from './ui.js'

export const LIFECYCLE_ERRORS = Object.freeze({
  NO_SEATS: { title: 'No seats left', message: 'Every seat for this program and term is already offered.', action: 'Waitlist the applicant, or wait for an offer to be declined.' },
  NOT_ENROLLED: { title: 'Not ready to register', message: 'Registration opens after the matriculation checklist is complete.', action: 'Finish each item on the checklist.' },
  HOLD_BLOCKS_REGISTRATION: { title: 'A hold blocks registration', message: 'An open hold must be cleared by its owner before you can register.', action: 'Open the hold to see who clears it.' },
})

/**
 * Lifecycle domain: application, review, offer, aid, notices, enrollment and
 * registration, with the seats and holds that gate them. The applicant,
 * admissions, aid and registrar modules each use a slice of it, and ask the
 * kernel who they are through grants:
 *   applicant.self       act on your own application
 *   application.open     open an application in a queue
 *   admissions.review    record an admission decision
 *   aid.release          release or hold an aid package
 *   enrollment.clear-hold clear a registration hold
 */
export const createLifecyclePart = ({ admissionsCriteria } = {}) => {
  const criteria = resolveAdmissionsCriteria(admissionsCriteria)
  return definePart({
    id: 'lifecycle',
    errors: LIFECYCLE_ERRORS,
    state: (ctx) => ({
      admissionsCriteria: criteria,
      applications: seedApplications(ctx.clock),
      notices: [],
      noticePrefs: { ...DEFAULT_PREFS },
      seatsLeft: SEATS,
      selectedApplicationId: null,
    }),
    onRoleChange: () => ({ selectedApplicationId: null }),
    actions: (ctx) => createLifecycleActions(ctx),
    bindings: { click: { 'select-application': (store, el) => store.selectApplication(el.dataset.id) } },
  })
}

export const lifecyclePart = createLifecyclePart()

export { lifecycleResources, LIFECYCLE_API_ACTIONS, LIFECYCLE_API_UNAVAILABLE, createLifecycleApi } from './api.js'
