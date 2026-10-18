import { defineModule, roleOf, routeAssistant } from '@highered/pilot-kernel'
import { lifecyclePart } from '@highered/pilot-lifecycle'
import { renderAidQueue } from './views.js'

export const AID_ROUTE = Object.freeze({ id: 'aid', label: 'Aid packages', icon: '$' })

/**
 * Financial aid module: package, release or hold aid for admitted applicants.
 * It only sees applicants who have been admitted.
 */
export const aidModule = defineModule({
  id: 'aid',
  requires: [lifecyclePart],
  role: roleOf('aid', 'aid'),
  routes: [AID_ROUTE],
  views: { aid: renderAidQueue },
  grants: ['application.open', 'aid.release'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Which aid packages are waiting?”',
    hint: 'For example: which aid packages are waiting.',
    intents: [{ id: 'aid', match: /aid|package|award|loan|grant|scholarship|queue/, route: 'aid' }],
  }),
  bindings: {
    submit: { 'aid-release': (store, form, event) => store.releaseAid(form.dataset.id, event.submitter?.value, form.elements.note.value) },
  },
  tour: [
    'Open an admitted applicant. The package is built from the cost of attendance and what is awarded.',
    'Release the package or hold it with a note. The applicant is told in their account.',
  ],
})
