/**
 * Registration dates and schedule options (step 8.27.34): where the college's registration window dates come from, and how
 * that source is changed (G-031). The platform serves a student the dates (opens, closes, advising, payment due) and the
 * schedule options the college recorded in one dated setting, one window per term; it makes up neither. The setting is public
 * configuration, not a credential, so there is no secret to reference or rotate. Setup records the registrar's confirmation
 * that the setting is the college's. The key name must match the platform's registration-calendar.js (a student-registration
 * test reads this file and fails if they differ).
 */
export const REGISTRATION_CALENDAR_ENV = Object.freeze({ calendar: 'REGISTRATION_CALENDAR_JSON' })
export const REGISTRATION_CALENDAR_PROMPTS = Object.freeze({ owner: 'registration_calendar_owner', confirmed: 'registration_calendar_confirmed' })
export const REGISTRATION_CALENDAR_SHAPE = '{"terms":[{"term":"F26","timeZone":"America/New_York","opens":"2026-11-02T08:00","closes":"2026-12-18T17:00","advising":"2026-10-20","paymentDue":"2026-12-01","options":[{"id":"A","name":"Option name","sections":["F26-CS101-01"],"rules":[{"id":"credits","level":"must","met":true,"label":"12 to 18 credits"},{"id":"load","level":"must","kind":"credits","min":12,"max":18,"label":"12 to 18 credits"},{"id":"no-friday","level":"nice","kind":"days-off","days":["F"],"label":"No Friday classes"}]}]}]}'
/** The rule kinds the platform checks for each student when it generates options (8.27.50); every number, day and time is the college's. */
export const REGISTRATION_CALENDAR_RULE_KINDS = Object.freeze({
  credits: '"kind":"credits" with "min" and/or "max": the term\'s credits, classes already registered plus the option',
  'days-off': '"kind":"days-off" with "days" (M, Tu, W, Th, F, Sa, Su): no class on those days',
  'earliest-start': '"kind":"earliest-start" with "time" ("09:00"): no class starts before it',
  'latest-end': '"kind":"latest-end" with "time" ("17:00"): no class ends after it',
})
export const REGISTRATION_CALENDAR_CHANGE = 'To change the dates or the options: the registrar edits the setting (one window per term; dates as YYYY-MM-DD or YYYY-MM-DDTHH:MM in the term\'s time zone; options name published sections, whose credits and meeting times come from the published section data), a platform operator puts the new text in REGISTRATION_CALENDAR_JSON in .env.local, restarts the platform, and the registrar confirms in a test student account that the Registration screen shows the new dates. A setting that does not parse is ignored as a whole and students see that the college has not provided dates, so check it after every change. To have the platform generate each student\'s options, record rules with a "kind" as well as a label: credits (with min and/or max), days-off (with days), earliest-start or latest-end (with time). A "must" credits rule with a maximum is required; the platform invents no limit, so with no rules, no credit maximum, a rule it cannot check or a blocking hold the student sees that generation is unavailable and why, and the options the college recorded are unchanged. It holds no secret, so nothing is rotated.'
const OWNERS = ['registrar', 'academic-affairs']

export const registrationCalendarSetupAdapter = {
  id: 'registration-calendar', title: 'Registration dates and schedule options',
  /** Reports whether the setting is present, by name only; its text is not read into the run. */
  detect({ env = {} } = {}) {
    return { detections: { registrationCalendarPresent: Boolean(String(env[REGISTRATION_CALENDAR_ENV.calendar] ?? '').trim()) }, suggestions: [] }
  },
  getPrompts(run) {
    const a = run.answers || {}
    return [
      ...(a[REGISTRATION_CALENDAR_PROMPTS.owner] ? [] : [{ id: REGISTRATION_CALENDAR_PROMPTS.owner, label: 'Which office supplies and changes the registration window dates and schedule options?', kind: 'choice', required: true, options: [{ value: 'registrar', label: 'The registrar' }, { value: 'academic-affairs', label: 'Academic affairs' }] }]),
      ...(a[REGISTRATION_CALENDAR_PROMPTS.confirmed] === 'confirmed' ? [] : [{ id: REGISTRATION_CALENDAR_PROMPTS.confirmed, label: 'Has that office confirmed the dates and options recorded in REGISTRATION_CALENDAR_JSON are the college\'s, and that a test student sees them on the Registration screen?', kind: 'choice', required: true, options: [{ value: 'confirmed', label: 'Confirmed by the owning office' }] }]),
    ]
  },
  buildConfig(run) {
    const a = run.answers || {}
    return { owner: a[REGISTRATION_CALENDAR_PROMPTS.owner] || '', confirmed: a[REGISTRATION_CALENDAR_PROMPTS.confirmed] === 'confirmed' }
  },
  validate(run) {
    const c = run.moduleConfig?.['registration-calendar'] || this.buildConfig(run)
    return [...(OWNERS.includes(c.owner) ? [] : ['Name the office that supplies the registration dates and options.']), ...(c.confirmed === true ? [] : ['The owning office must confirm the dates and options before setup counts them as configured.'])]
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const c = run.moduleConfig?.['registration-calendar'] || this.buildConfig(run)
    return { resources: { connectionState: 'configured_not_activated', source: 'setting', owner: c.owner, publicSettings: {}, envKeys: [REGISTRATION_CALENDAR_ENV.calendar], shape: REGISTRATION_CALENDAR_SHAPE, credentialReferences: {}, instructions: REGISTRATION_CALENDAR_CHANGE } }
  },
}
