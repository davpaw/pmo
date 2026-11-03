/** Location and approval responsibility only; setup never approves a schedule or starts disposal. */
export const RETENTION_SCHEDULE_ENV = 'PLATFORM_RETENTION_SCHEDULE_FILE'
export const RETENTION_SETUP_GUIDE =
  'The registrar or institutional records officer reviews every stored class against the applicable institutional/state schedule and signs a versioned schedule. Proposed defaults are not approved. Start from packages/platform-server/test-data/retention-schedule.proposed.json, store the approved file outside the repository with access restricted to the platform operator, and set PLATFORM_RETENTION_SCHEDULE_FILE. Changing periods or self-service deletion needs a new revision and registrar approval; existing disposal-list approvals then become stale. Verify GET /v1/platform/retention reports approved. An administrator prepares a disposal list; a different registrar reviews its digest before it can run. Legal holds always suspend disposal. No credential is required; no key rotation applies.'
const validPath = (value) =>
  typeof value === 'string' &&
  value.length < 500 &&
  /^(?:\/|\.\.?\/)[^\0\r\n]*\.json$/.test(value) &&
  !value.includes('://')
export const retentionSetupAdapter = {
  id: 'retention',
  title: 'Records retention and reviewed disposal',
  detect({ env = {} } = {}) {
    return {
      detections: { retentionScheduleLocationPresent: Boolean(env[RETENTION_SCHEDULE_ENV]) },
      suggestions: [],
    }
  },
  getPrompts(run) {
    const a = run.answers || {}
    return [
      ...(a.retention_schedule_file
        ? []
        : [
            {
              id: 'retention_schedule_file',
              label: 'Where will the registrar-approved retention schedule JSON be stored?',
              kind: 'text',
              required: true,
              placeholder: '/etc/highered/retention-schedule.json',
            },
          ]),
      ...(a.retention_approval_authority
        ? []
        : [
            {
              id: 'retention_approval_authority',
              label: 'Who approves the schedule and every change?',
              kind: 'choice',
              required: true,
              options: [{ value: 'registrar', label: 'Registrar / institutional records officer' }],
            },
          ]),
    ]
  },
  buildConfig(run) {
    return {
      scheduleFile: run.answers?.retention_schedule_file || '',
      approvalAuthority: run.answers?.retention_approval_authority || '',
    }
  },
  validate(run) {
    const c = run.moduleConfig?.retention || this.buildConfig(run)
    return [
      ...(!validPath(c.scheduleFile)
        ? [
            'Schedule location must be an absolute or explicitly relative JSON file path, without credentials.',
          ]
        : []),
      ...(c.approvalAuthority !== 'registrar'
        ? ['The registrar / institutional records officer must approve the schedule and changes.']
        : []),
    ]
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const c = run.moduleConfig?.retention || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_verified',
        envLocations: { [RETENTION_SCHEDULE_ENV]: c.scheduleFile },
        approvalAuthority: c.approvalAuthority,
        instructions: RETENTION_SETUP_GUIDE,
        credentialReferences: {},
      },
    }
  },
}
