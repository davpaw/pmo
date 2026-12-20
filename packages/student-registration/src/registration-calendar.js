/**
 * Registration dates and schedule options, as the college records them (step 8.27.34).
 *
 * The platform holds no registration window dates and generates no schedule options of its own: it only serves what the
 * college recorded in one dated setting, REGISTRATION_CALENDAR_JSON, one window per term, which setup records (the setup
 * orchestrator's `registration-calendar` adapter; its env key must match REGISTRATION_CALENDAR_ENV, and a test reads it).
 * It is a public setting, not a credential. With no setting, or one that does not parse, nothing is served and the student's
 * screen says the college has not provided it; no date or option is ever made up.
 *
 *   { "terms": [ { "term": "F26", "timeZone": "America/New_York", "opens": "2026-11-02T08:00", "closes": "2026-12-18T17:00",
 *       "advising": "2026-10-20", "paymentDue": "2026-12-01",
 *       "options": [ { "id": "A", "name": "Mornings", "sections": ["F26-CS101-01"],
 *           "rules": [ { "id": "credits", "level": "must", "met": true, "label": "12 to 18 credits" } ] } ] } ] }
 *
 * A rule carries the college's own wording (label), shown as written. An option names published sections; its credits and meeting times come from those sections, never from the setting. An
 * option that names a section the college has not published is withheld, not shown part way.
 */
export const REGISTRATION_CALENDAR_ENV = 'REGISTRATION_CALENDAR_JSON'
export const RULE_LEVELS = Object.freeze(['must', 'nice', 'note'])

/** The four dates, in the order the setting names them: its key, the id the screen knows, and the kind of date. */
export const REGISTRATION_DATE_FIELDS = Object.freeze([
  { key: 'opens', id: 'registration-opens', kind: 'registration' },
  { key: 'closes', id: 'registration-closes', kind: 'registration' },
  { key: 'advising', id: 'advising-check-in', kind: 'appointment' },
  { key: 'paymentDue', id: 'payment-due', kind: 'deadline' },
])

const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/
const MAX_OPTIONS = 6
const MAX_SECTIONS = 12
const MAX_RULES = 12
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max

const validDate = (value) => {
  const match = DATE.exec(String(value ?? ''))
  if (!match) return null
  const [, year, month, day, hour, minute] = match
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  if (parsed.toISOString().slice(0, 10) !== `${year}-${month}-${day}`) return null
  if (hour !== undefined && (Number(hour) > 23 || Number(minute) > 59)) return null
  return { day: `${year}-${month}-${day}`, time: hour === undefined ? null : `${hour}:${minute}` }
}
const validZone = (zone) => { try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return typeof zone === 'string' } catch { return false } }

/**
 * A rule is the college's own statement: its level, the text it uses for it (held as written) and either whether the option meets it
 * (`met`) or, for a rule the generator checks per student (8.27.50), the fields that make it checkable: `kind` with `min` and `max`
 * (credits), `days` (days-off) or `time` (earliest-start, latest-end). Those fields are passed through exactly as recorded; whether
 * they are understood is the generator's call, which makes generation unavailable for a rule it cannot check, never a guess.
 */
const RULE_FIELDS = Object.freeze(['kind', 'min', 'max', 'days', 'time'])
const ruleFields = (rule) => {
  const out = {}
  if (typeof rule.kind === 'string' && rule.kind.length <= 32) out.kind = rule.kind
  for (const key of ['min', 'max']) if (typeof rule[key] === 'number' && Number.isFinite(rule[key])) out[key] = rule[key]
  if (Array.isArray(rule.days) && rule.days.length <= 7 && rule.days.every((day) => typeof day === 'string' && day.length <= 2)) out.days = [...rule.days]
  if (typeof rule.time === 'string' && rule.time.length <= 5) out.time = rule.time
  return out
}
const parseRule = (rule) => {
  if (!rule || typeof rule !== 'object' || !/^[a-z][a-z0-9-]{0,31}$/.test(rule.id ?? '') || !RULE_LEVELS.includes(rule.level) || !text(rule.label, 120)) return null
  const checkable = RULE_FIELDS.some((key) => rule[key] !== undefined)
  if (typeof rule.met !== 'boolean' && !(checkable && rule.met === undefined && typeof rule.kind === 'string')) return null
  return { id: rule.id, level: rule.level, ...(typeof rule.met === 'boolean' ? { met: rule.met } : {}), label: rule.label, ...ruleFields(rule) }
}

const parseOption = (option) => {
  if (!option || typeof option !== 'object' || !/^[A-Za-z0-9][A-Za-z0-9-]{0,15}$/.test(option.id ?? '') || !text(option.name, 80)) return null
  if (!Array.isArray(option.sections) || !option.sections.length || option.sections.length > MAX_SECTIONS || option.sections.some((id) => !text(id, 80))) return null
  const rules = Array.isArray(option.rules) ? option.rules.map(parseRule) : []
  if (rules.length > MAX_RULES || rules.some((rule) => !rule)) return null
  return { id: option.id, name: option.name, sections: [...new Set(option.sections)], rules }
}

/** The setting as text to windows, or the reasons it is not usable. Nothing is repaired or guessed. */
export const parseRegistrationCalendar = (source) => {
  if (source === undefined || source === null || String(source).trim() === '') return { ok: false, windows: [], errors: ['not_set'] }
  let data
  try { data = JSON.parse(String(source)) } catch { return { ok: false, windows: [], errors: ['not_json'] } }
  if (!data || typeof data !== 'object' || !Array.isArray(data.terms) || !data.terms.length) return { ok: false, windows: [], errors: ['no_terms'] }
  const errors = [], windows = [], seen = new Set()
  data.terms.forEach((entry, index) => {
    const at = `terms[${index}]`
    if (!entry || typeof entry !== 'object' || !text(entry.term, 32)) return errors.push(`${at}.term`)
    if (seen.has(entry.term)) return errors.push(`${at}.term_duplicate`)
    seen.add(entry.term)
    if (!validZone(entry.timeZone)) return errors.push(`${at}.timeZone`)
    const dates = []
    for (const field of REGISTRATION_DATE_FIELDS) {
      if (entry[field.key] === undefined) continue
      const parsed = validDate(entry[field.key])
      if (!parsed) return errors.push(`${at}.${field.key}`)
      dates.push({ id: field.id, kind: field.kind, ...parsed })
    }
    if (!dates.length) return errors.push(`${at}.dates`)
    const options = entry.options === undefined ? [] : Array.isArray(entry.options) ? entry.options.map(parseOption) : [null]
    if (options.length > MAX_OPTIONS || options.some((option) => !option) || new Set(options.map((option) => option?.id)).size !== options.length) return errors.push(`${at}.options`)
    windows.push({ term: entry.term, timeZone: entry.timeZone, dates, options })
  })
  return errors.length ? { ok: false, windows: [], errors } : { ok: true, windows, errors: [] }
}

const dayIn = (zone, now) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
const sortKey = (date) => `${date.day}T${date.time ?? '00:00'}`

/**
 * The window to serve: the earliest term whose last date has not passed in the college's time zone, else the latest term.
 * `sectionOf(id)` gives a published section as a student sees it (days, start, end) or null; `creditsOf(courseId)` gives its credits or null.
 */
export const registrationFor = (windows, { now = new Date(), sectionOf = () => null, creditsOf = () => null } = {}) => {
  if (!windows?.length) return null
  const last = (item) => item.dates.map(sortKey).sort().at(-1).slice(0, 10)
  const ordered = [...windows].sort((a, b) => last(a).localeCompare(last(b)))
  const window = ordered.find((item) => last(item) >= dayIn(item.timeZone, now)) ?? ordered.at(-1)
  const options = [], withheld = []
  for (const option of window.options) {
    const sections = option.sections.map((id) => sectionOf(id))
    if (sections.some((section) => !section)) { withheld.push(option.id); continue }
    const credits = sections.map((section) => creditsOf(section.courseId))
    options.push({
      id: option.id, name: option.name,
      credits: credits.every((value) => Number.isFinite(value)) ? credits.reduce((total, value) => total + value, 0) : null,
      courses: sections.map((section) => ({ sectionId: section.id, courseId: section.courseId, number: section.number, days: section.days, start: section.start, end: section.end, modality: section.modality })),
      // Only the college's own statements are shown with the option; a rule it states for checking per student has no `met` to show.
      rules: option.rules.filter((rule) => typeof rule.met === 'boolean').map(({ id, level, met, label }) => ({ id, level, met, label })),
    })
  }
  return { term: window.term, timeZone: window.timeZone, today: dayIn(window.timeZone, now), dates: [...window.dates].sort((a, b) => sortKey(a).localeCompare(sortKey(b))), options, withheldOptions: withheld }
}
