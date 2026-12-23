import { defineModule, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { lifecyclePart } from '@highered/ui-lifecycle'
import { renderAidQueue } from './views.js'
import { renderAidAppeals } from './appeals-view.js'
import { aidApi, aidResources } from './api.js'
import { appealsPart } from './appeals-actions.js'
import { aidQueuePart } from './aid-queue-part.js'

export const AID_ROUTE = Object.freeze({ id: 'aid', label: routeLabel('aid.route.aid', { 'en-US': 'Aid packages', 'es-US': 'Paquetes de ayuda' }), icon: '$' })
export const AID_APPEALS_ROUTE = Object.freeze({ id: 'aid-appeals', label: routeLabel('aid.route.aid-appeals', { 'en-US': 'Appeals', 'es-US': 'Apelaciones' }), icon: '!' })

/**
 * Financial aid module: package, release or hold aid for admitted applicants.
 * It only sees applicants who have been admitted.
 */
export const aidModule = defineModule({
  headerLayout: 'rail',
  id: 'aid',
  platform: {
    roles: ['financial_aid_reviewer', 'aid-director'],
    routes: { aid: [aidResources.inbox], 'aid-appeals': [aidResources.inbox, aidResources.proposals] },
    domain: aidApi,
  },
  requires: [lifecyclePart, aidQueuePart],
  role: roleOf('aid', 'aid'),
  routes: [AID_ROUTE, AID_APPEALS_ROUTE],
  views: { aid: renderAidQueue, 'aid-appeals': renderAidAppeals },
  grants: ['application.open', 'aid.release'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Which aid packages are waiting?”',
    hint: 'For example: which aid packages are waiting.',
    intents: [{ id: 'aid', match: /aid|package|award|loan|grant|scholarship|queue/, route: 'aid' }, { id: 'aid-appeals', match: /appeal|circumstance|reconsider/, route: 'aid-appeals' }],
  }),
  state: appealsPart.state,
  actions: appealsPart.actions,
  bindings: {
    submit: {
      'aid-release': (store, form, event) => store.releaseAid(form.dataset.id, event.submitter?.value, form.elements.note.value),
      'aid-appeal': (store, form, event) => store.decideAppeal(form.dataset.id, event.submitter?.value, form.elements.note.value),
    },
    click: { 'open-appeal-evidence': (store, el) => store.openAppealEvidence(el.dataset.id, el.dataset.evidence) },
  },
  tour: [
    'Open an admitted applicant. The package is built from the cost of attendance and what is awarded.',
    'Release the package or hold it with a note. The applicant is told in their account.',
  ],
})
