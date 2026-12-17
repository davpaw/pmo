import { createHash } from 'node:crypto'
import { mapCatalogSourceRow, stageCanonicalCatalogImport } from '../canonical-import.js'

export const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const unique = (items) => [...new Set(items)]
const dayCodes = { U: 0, M: 1, T: 2, W: 3, R: 4, F: 5, S: 6 }
const parseDate = (value) => {
  const match = String(value).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (!match) return null
  const [, m, d, y] = match.map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null
}
const parseClock = (value) => {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 12 || Number(match[2]) > 59) return null
  return `${String(Number(match[1]) % 12 + (/PM/i.test(match[3]) ? 12 : 0)).padStart(2, '0')}:${match[2]}`
}

/** Resolve local wall time, rejecting DST gaps and overlaps rather than guessing. */
export const zonedInstant = (date, clock, timeZone) => {
  const wall = new Date(`${date}T${clock}:00Z`).valueOf()
  if (!Number.isFinite(wall)) return null
  const format = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  // Sample offsets surrounding this local date; an overlap produces two matches.
  const offsets = unique([-36, 0, 36].map((hours) => {
    const instant = wall + hours * 3600000
    const parts = Object.fromEntries(format.formatToParts(instant).map((part) => [part.type, part.value]))
    return Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`) - instant
  }))
  const matches = offsets.map((offset) => new Date(wall - offset)).filter((instant) => format.format(instant).replace(' ', 'T') === `${date}T${clock}`)
  return matches.length === 1 ? matches[0].toISOString() : null
}

export const mapSectionSchedule = (section, timeZone) => {
  const raw = `${section.dates.join(' ')} ${section.days.join(' ')} ${section.times.join(' ')}`
  if (/self[ -]paced/i.test(raw)) return { scheduleType: 'self_paced', scheduleDisclosure: raw, occurrences: [], errors: [] }
  if (/arranged|to be (?:determined|announced)|\bTBA\b/i.test(raw)) return { scheduleType: 'arranged', scheduleDisclosure: raw, occurrences: [], errors: [] }
  const occurrences = []
  const errors = []
  for (let i = 0; i < section.dates.length; i++) {
    const range = section.dates[i].split(/\s+[-–]\s+/).map(parseDate)
    const days = section.days[i] ?? (section.days.length === 1 ? section.days[0] : '')
    const time = section.times[i] ?? (section.times.length === 1 ? section.times[0] : '')
    const clocks = time.split(/\s+[-–]\s+/).map(parseClock)
    if (!range[0] || range.some((date) => !date) || range.length > 2 || !clocks[0] || !clocks[1] || clocks.length !== 2 || !/^[UMTWRFS ,]+$/.test(days)) { errors.push('Unrecognized date, day or time; review raw schedule'); continue }
    const start = Date.parse(`${range[0]}T00:00:00Z`)
    const end = Date.parse(`${range.at(-1)}T00:00:00Z`)
    if (end < start || end - start > 370 * 86400000) { errors.push('Invalid or excessive date range'); continue }
    const before = occurrences.length
    for (let instant = start; instant <= end; instant += 86400000) {
      const date = new Date(instant)
      if (!days.replace(/[ ,]/g, '').split('').some((day) => dayCodes[day] === date.getUTCDay())) continue
      const day = date.toISOString().slice(0, 10)
      const startAt = zonedInstant(day, clocks[0], timeZone)
      const endAt = zonedInstant(day, clocks[1], timeZone)
      if (!startAt || !endAt || startAt >= endAt) errors.push('Ambiguous, nonexistent or reversed meeting time')
      else occurrences.push({ id: `meeting-${day}-${clocks[0]}`, startAt, endAt, breaks: [] })
    }
    if (occurrences.length === before) errors.push('Schedule has no matching meeting date')
  }
  if (!section.dates.length || section.days.length > section.dates.length || section.times.length > section.dates.length) errors.push('Missing or mismatched schedule lines')
  const deduplicated = [...new Map(occurrences.map((occurrence) => [occurrence.id, occurrence])).values()]
  return { scheduleType: deduplicated.length === 1 ? 'single_meeting' : 'recurring', scheduleDisclosure: raw, occurrences: deduplicated, errors: unique(errors) }
}

export const parseMoney = (value) => {
  const match = String(value ?? '').trim().match(/^\$?\s*(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{2}))?$/)
  const amount = match ? Number(match[1].replaceAll(',', '')) * 100 + Number(match[2] || 0) : null
  return Number.isSafeInteger(amount) ? amount : null
}

export const mapCcacDetail = (detail, { profile, evidence, categories }) => {
  const registrationCodes = unique(detail.sections.map((section) => section.sectionCode.match(/^([A-Z]+)-(\d+)-.+$/)?.slice(1).join(' ') || '').filter(Boolean))
  const findings = []
  const courseCode = registrationCodes.length === 1 ? registrationCodes[0] : ''
  if (!courseCode) findings.push({ type: 'course_code_review', sourceUrl: detail.sourceUrl, reason: 'No unique registration curriculum code', candidates: registrationCodes })
  // Canonical releases scope course identities by release and use courseCode as id.
  const courseId = courseCode || `${profile.id}:${sha256(detail.sourceUrl).slice(0, 20)}`
  const provenance = { ...evidence, categories, creditBasis: profile.creditsAssumption || null, creditKind: profile.creditsAssumption ? 'derived_profile_assumption' : 'not_disclosed', contactHours: null, ceus: null }
  const course = { sourceRecordId: detail.sourceUrl, courseCode, courseTitle: detail.title, subject: courseCode.split(' ')[0], description: detail.description, credits: profile.creditsAssumption?.value ?? null, tags: categories, acquisition: provenance }
  const offerings = detail.sections.map((section) => {
    const schedule = mapSectionSchedule(section, profile.timeZone)
    const amountMinor = parseMoney(section.priceText)
    const reviewReasons = [...schedule.errors, 'Inventory not disclosed; not purchasable', 'Fee inclusion requires review']
    if (amountMinor === null) reviewReasons.push('Price missing or unrecognized')
    if (!courseCode) reviewReasons.push('Course code requires review')
    const id = `${profile.id}:offering:${sha256(JSON.stringify([section.sectionCode, section.dates, section.days, section.times, section.location, section.sourceSectionId])).slice(0, 24)}`
    return { id, courseId, courseCode, title: detail.title, sourceSectionId: section.sourceSectionId, sectionCode: section.sectionCode, status: 'draft_mapping_review', academicPeriod: unique(section.dates.flatMap((value) => value.match(/\b20\d{2}\b/g) || [])).join('/'), timeZone: profile.timeZone, deliveryMode: /hybrid/i.test(`${section.location} ${detail.title}`) ? 'hybrid' : /zoom|online|virtual/i.test(section.location) ? 'online' : section.location ? 'in_person' : null, location: section.location || null, ...schedule, price: { currency: profile.currency, amountMinor }, fees: null, inventory: { capacity: null, confirmedEnrollments: null, activeHolds: null }, source: { ...provenance, rawSchedule: { dates: section.dates, days: section.days, times: section.times }, scheduleBasis: 'expanded_source_weekly_pattern_subject_to_exceptions_review', priceText: section.priceText }, reviewReasons: unique(reviewReasons), purchasable: false }
  })
  return { course, courseId, offerings, findings }
}

/** Parse a strict RFC4180-style table, preserving quoted newlines and escaped quotes. */
export const parseDelimited = (input, delimiter = ',') => {
  const rows = []; let row = []; let field = ''; let quoted = false; let closed = false
  const text = String(input).replace(/^\uFEFF/, '')
  for (let i = 0; i <= text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === undefined) throw new Error('Unclosed quoted field')
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (char === '"') { quoted = false; closed = true }
      else field += char
    } else if (char === '"' && !field && !closed) quoted = true
    else if (char === delimiter || char === '\n' || char === '\r' || char === undefined) {
      row.push(field); field = ''; closed = false
      if (char !== delimiter) { if (row.some((value) => value !== '')) rows.push(row); row = []; if (char === '\r' && text[i + 1] === '\n') i++ }
    } else { if (closed || char === '"') throw new Error('Malformed quoted field'); field += char }
  }
  const header = rows.shift() || []
  if (!header.length || new Set(header).size !== header.length || header.some((name) => !name.trim())) throw new Error('Missing or duplicate source headers')
  return rows.map((values, index) => {
    if (values.length !== header.length) throw new Error(`Row ${index + 2}: column count mismatch`)
    return Object.fromEntries(header.map((name, position) => [name, values[position]]))
  })
}

export const stageExtractedRows = (rows, profile, stagedAt) => stageCanonicalCatalogImport({ source: { id: profile.id, name: profile.name, format: profile.format, version: profile.parserVersion, reference: profile.entryUrl || profile.source || '', generatedAt: stagedAt }, rows, stagedAt })

/** Explicit download fields may supply section facts without treating each section as a course. */
export const mapDownloadOfferings = (rows, profile) => rows.flatMap((row) => {
  const course = mapCatalogSourceRow(row, { source: { id: profile.id, name: profile.name, format: profile.format } })
  const sections = Array.isArray(row.offerings) ? row.offerings : Array.isArray(row.sections) ? row.sections : row.sectionCode || row.section_code ? [row] : []
  return sections.map((section) => {
    const sectionCode = String(section.sectionCode || section.section_code || section.code || section.id || '').trim()
    const strings = (value) => Array.isArray(value) ? value.map(String) : value ? String(value).split(/\r?\n/) : []
    const rawSchedule = { dates: strings(section.dates || section.dateRange || section.startDate), days: strings(section.days), times: strings(section.times) }
    let schedule = mapSectionSchedule(rawSchedule, profile.timeZone)
    if (['arranged', 'self_paced'].includes(section.scheduleType) && section.scheduleDisclosure) schedule = { scheduleType: section.scheduleType, scheduleDisclosure: String(section.scheduleDisclosure), occurrences: [], errors: [] }
    if (Array.isArray(section.occurrences) && section.occurrences.length) {
      const occurrences = section.occurrences.map((item, index) => ({ id: item.id || `meeting-${index + 1}`, startAt: item.startAt, endAt: item.endAt, breaks: item.breaks || [] }))
      const valid = (value) => typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value))
      const errors = occurrences.some((item) => !valid(item.startAt) || !valid(item.endAt) || Date.parse(item.endAt) <= Date.parse(item.startAt)) ? ['Invalid absolute meeting instants'] : []
      schedule = { scheduleType: occurrences.length === 1 ? 'single_meeting' : 'recurring', scheduleDisclosure: section.scheduleDisclosure || 'Source supplied absolute meeting instants', occurrences, errors }
    }
    const optionalInteger = (value) => (typeof value === 'number' || typeof value === 'string' && /^\d+$/.test(value)) && Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : null
    const inventory = { capacity: optionalInteger(section.inventory?.capacity ?? section.capacity), confirmedEnrollments: optionalInteger(section.inventory?.confirmedEnrollments ?? section.confirmedEnrollments), activeHolds: optionalInteger(section.inventory?.activeHolds ?? section.activeHolds) }
    const price = { currency: section.price?.currency || profile.currency, amountMinor: optionalInteger(section.price?.amountMinor ?? section.amountMinor) ?? parseMoney(typeof section.price === 'object' ? null : section.price) }
    const reviewReasons = [...course.errors, ...schedule.errors]
    if (!sectionCode) reviewReasons.push('Section code missing')
    if (Object.values(inventory).some((value) => value === null)) reviewReasons.push('Inventory incomplete; not purchasable')
    else if (inventory.confirmedEnrollments + inventory.activeHolds > inventory.capacity) reviewReasons.push('Inventory exceeds capacity')
    if (price.amountMinor === null) reviewReasons.push('Price missing or unrecognized')
    if (!Array.isArray(section.fees)) reviewReasons.push('Fee inclusion requires review')
    return { id: `${profile.id}:offering:${sha256(JSON.stringify([course.courseCode, sectionCode, rawSchedule, section.occurrences || null, section.termCode || section.term_code, section.sourceSectionId || null])).slice(0, 24)}`, courseId: course.courseCode, courseCode: course.courseCode, title: course.courseTitle, sectionCode, status: 'draft_mapping_review', academicPeriod: section.termCode || section.term_code || null, timeZone: profile.timeZone, deliveryMode: section.deliveryMode || section.delivery_mode || null, location: section.location || null, ...schedule, price, inventory, fees: Array.isArray(section.fees) ? section.fees : null, source: { ...row.acquisition, rawSchedule, categories: row.tags || [] }, reviewReasons: unique(reviewReasons), purchasable: false }
  })
})
