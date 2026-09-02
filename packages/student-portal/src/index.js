import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export const studentPortalPackage = {
  name: '@highered/student-portal',
  scope: 'student',
  title: 'Student portal',
  summary: 'Composition layer for the student-facing HigherEd experience, composing the shared personalization defaults with each student domain module.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  // The portal is the student's front door at every stage, which is why it
  // composes the domain modules rather than owning any single stage itself.
  activeWhen: ['prospect', 'applicant', 'more_info_needed', 'admitted', 'waitlisted', 'enrolled', 'registered', 'active_student'],
  focusAreas: ['next_action_surfacing', 'widget_composition', 'personalization', 'ai_guidance'],
  policies: [
    'The portal composes domain modules and must not re-implement their decision logic.',
    'Only the next required action is surfaced when the student needs to act; everything else stays progressive.',
    'All colour comes from the @highered/shared-personalization token contract, never a literal.',
    'Any value from form input or stored state is escaped before it reaches markup.',
  ],
  composedModules: [
    '@highered/shared-personalization',
    '@highered/student-shell',
    '@highered/student-academics',
    '@highered/student-aid',
    '@highered/student-registration',
    '@highered/student-records',
    '@highered/student-support',
  ],
}

export const studentPortalDefaults = {
  branding: {
    scope: 'project',
    source: 'shared-personalization',
    allowReferenceSiteCapture: true,
    allowAutoBranding: true,
  },
  navigation: {
    homeRoute: '#student',
    modules: ['academics', 'registration', 'records', 'support'],
  },
}

export default studentPortalPackage
