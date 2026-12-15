/**
 * The campus time zone is a college setting, not a guess. Setup records it (packages/setup-orchestrator, campus-time-zone
 * adapter) with where it came from, and the platform reads it from these two public environment keys (never secrets). With no
 * valid setting the schedule read says so, and a screen shows times as published without converting them. A test reads the
 * adapter's source and fails if its key names differ from these.
 */
export const CAMPUS_TIME_ZONE_ENV = Object.freeze({ zone: 'HIGHERED_CAMPUS_TIME_ZONE', source: 'HIGHERED_CAMPUS_TIME_ZONE_SOURCE' })

/** True for an IANA zone name the runtime knows (America/New_York), false for offsets, abbreviations and empty text. */
export const isTimeZoneName = (value) => {
  if (typeof value !== 'string' || !/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+$|^UTC$/.test(value)) return false
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }); return true } catch { return false }
}

/** { zone, source } from the environment, or null when no valid zone is recorded. The source is null when none is recorded. */
export const campusTimeZoneFromEnvironment = (env = process.env) => {
  const zone = String(env?.[CAMPUS_TIME_ZONE_ENV.zone] ?? '').trim()
  if (!isTimeZoneName(zone)) return null
  const source = String(env?.[CAMPUS_TIME_ZONE_ENV.source] ?? '').trim().slice(0, 200)
  return { zone, source: source || null }
}
