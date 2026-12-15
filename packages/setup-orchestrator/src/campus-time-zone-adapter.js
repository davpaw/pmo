/**
 * The campus time zone (step 8.27.35). Every class time and final exam the college publishes is a wall-clock time at the campus,
 * so a wrong zone shifts them all for students who are away from it. Setup records the zone, who confirmed it and where it
 * came from; the platform reads the two public keys below into the registration schedule read, and the student's Schedule
 * screen converts with it. Nothing here is a credential, so there is nothing to rotate. These names must match
 * packages/student-registration/src/campus-time-zone.js (a test there reads this file and fails if they differ).
 */
export const CAMPUS_TIME_ZONE_ENV = Object.freeze({ zone: 'HIGHERED_CAMPUS_TIME_ZONE', source: 'HIGHERED_CAMPUS_TIME_ZONE_SOURCE' })
export const CAMPUS_TIME_ZONE_PROMPTS = Object.freeze({ zone: 'campus_time_zone', source: 'campus_time_zone_source', confirmed: 'campus_time_zone_confirmed' })
export const CAMPUS_TIME_ZONE_GUIDE = 'Enter the IANA name of the zone the college publishes its class and exam times in, for example America/Chicago (not an abbreviation such as CST and not a UTC offset: the name carries daylight saving rules). Say where it came from, for example the registrar\'s published academic calendar, and have the registrar confirm it. Set HIGHERED_CAMPUS_TIME_ZONE and HIGHERED_CAMPUS_TIME_ZONE_SOURCE in the platform server\'s environment (.env.local) and restart it. To change it, rerun this setup with the new zone and source, update the same two keys and restart; the next schedule read uses it. These are public settings, not credentials: no rotation applies. Until a valid zone is set, the Schedule screen shows times as the college published them, says the zone is not recorded and converts nothing.'

const zoneOk = (value) => {
  if (typeof value !== 'string' || !/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+$|^UTC$/.test(value)) return false
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }); return true } catch { return false }
}
const sourceOk = (value) => typeof value === 'string' && value.trim().length >= 3 && value.trim().length <= 200 && !/[\r\n]/.test(value)

export const campusTimeZoneSetupAdapter = {
  id: 'campus-time-zone', title: 'Campus time zone',
  detect({ env = {} } = {}) {
    return { detections: { campusTimeZonePresent: zoneOk(String(env[CAMPUS_TIME_ZONE_ENV.zone] ?? '').trim()), campusTimeZoneSourcePresent: Boolean(env[CAMPUS_TIME_ZONE_ENV.source]) }, suggestions: [] }
  },
  getPrompts(run) {
    const a = run.answers || {}
    return [
      ...(!a[CAMPUS_TIME_ZONE_PROMPTS.zone] ? [{ id: CAMPUS_TIME_ZONE_PROMPTS.zone, label: 'What is the IANA time zone name of the campus? (for example America/Chicago)', kind: 'text', required: true, placeholder: 'America/Chicago' }] : []),
      ...(!a[CAMPUS_TIME_ZONE_PROMPTS.source] ? [{ id: CAMPUS_TIME_ZONE_PROMPTS.source, label: 'Where does that zone come from, and who confirmed it? (shown to students beside their schedule)', kind: 'text', required: true, placeholder: 'Registrar, published academic calendar' }] : []),
      ...(!a[CAMPUS_TIME_ZONE_PROMPTS.confirmed] ? [{ id: CAMPUS_TIME_ZONE_PROMPTS.confirmed, label: 'Has the registrar confirmed that class and exam times are published in this zone?', kind: 'choice', required: true, options: [{ value: 'confirmed', label: 'The registrar confirmed this zone' }] }] : []),
    ]
  },
  buildConfig(run) {
    const a = run.answers || {}
    return { zone: String(a[CAMPUS_TIME_ZONE_PROMPTS.zone] ?? '').trim(), source: String(a[CAMPUS_TIME_ZONE_PROMPTS.source] ?? '').trim(), confirmed: a[CAMPUS_TIME_ZONE_PROMPTS.confirmed] === 'confirmed' }
  },
  validate(run) {
    const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
    return [
      ...(zoneOk(config.zone) ? [] : ['Campus time zone: a valid IANA zone name such as America/Chicago is required (not an abbreviation or an offset).']),
      ...(sourceOk(config.source) ? [] : ['Campus time zone: say where the zone comes from (3 to 200 characters, one line).']),
      ...(config.confirmed ? [] : ['Campus time zone: the registrar must confirm the zone before it is recorded.']),
    ]
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
    return { resources: {
      connectionState: 'configured_not_activated',
      publicSettings: { [CAMPUS_TIME_ZONE_ENV.zone]: config.zone, [CAMPUS_TIME_ZONE_ENV.source]: config.source },
      envKeys: Object.values(CAMPUS_TIME_ZONE_ENV), credentialReferences: {},
      instructions: CAMPUS_TIME_ZONE_GUIDE,
      changeGuide: 'Rerun this setup with the new zone and source, update the two keys in the platform server environment and restart it.',
    } }
  },
}
