export const sharedPersonalizationModule = {
  name: '@highered/shared-personalization',
  scope: 'shared',
  title: 'Shared personalization',
  summary: 'Shared design tokens, accessibility defaults, and personalization controls that all HigherEd domains inherit.',
  themeTokens: [
    'color.primary',
    'color.primaryStrong',
    'color.accent',
    'color.background',
    'color.surface',
    'color.text',
    'spacing.compact',
    'spacing.default',
    'spacing.relaxed',
    'typography.heading',
    'typography.body',
    'motion.fast',
    'motion.standard',
  ],
  accessibilityDefaults: {
    contrast: 'AA-or-better',
    density: 'comfortable',
    keyboardSupport: true,
    reduceMotion: true,
    screenReaderAware: true,
  },
  personalization: {
    allowReferenceSiteCapture: true,
    allowAutoBranding: true,
    allowThemeOverride: true,
    allowTypographyOverride: true,
    allowMottoOverride: true,
  },
  policies: [
    'Shared personalization should remain neutral enough for all institution domains while still allowing local brand overrides.',
    'Accessibility defaults must be consistent across student, staff, and institutional experiences.',
    'Brand and theme configuration should be project-level or module-level, not hardened into a single application shell.'
  ],
}

export default sharedPersonalizationModule
