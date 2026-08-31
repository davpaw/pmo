export const studentPortalPackage = {
  name: '@highered/student-portal',
  scope: 'student',
  title: 'Student portal',
  description: 'Composition layer for the student-facing HigherEd experience.',
  entryPoints: [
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
