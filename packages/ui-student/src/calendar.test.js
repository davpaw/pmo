import { showCalendar } from './schedule-test-helpers.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { CALENDAR_MESSAGES } from './calendar-copy.js'
import { buildScheduleCalendar, foldLine, icsEscape, termBounds } from './calendar-ics.js'
import { downloadFile } from './calendar-download.js'
import { CAMPUS_TIME_ZONE, ENROLLED_CLASSES } from './data.js'
import { answerFor } from './logic.js'
import { SCHEDULE_MESSAGES } from './schedule-copy.js'
import { itemsOn } from './schedule-model.js'

// Step 8.27.36: Add to my calendar builds an iCalendar file in the browser from what the Schedule screen holds.
const host = (preferences = {}, now = '2026-12-10T15:00:00Z', route = 'schedule') => {
  const store = createHost({ modules: [studentModule], clock: () => new Date(now), preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', ...preferences } })
  store.navigate(route); if (route === 'schedule') showCalendar(store); return store
}
const unfold = (text) => text.replace(/\r\n[ ]/g, '')
const linesOf = (text) => unfold(text).split('\r\n').filter(Boolean)
const eventsIn = (text) => { const out = []; let cur = null; for (const line of linesOf(text)) { if (line === 'BEGIN:VEVENT') cur = []; else if (line === 'END:VEVENT') { out.push(cur); cur = null } else if (cur) cur.push(line) } return out }
const prop = (event, name) => event.find((line) => line.startsWith(name + ':') || line.startsWith(name + ';'))
const unescape = (value) => value.replace(/\\([\;,nN])/g, (_m, c) => (c === 'n' || c === 'N' ? '\n' : c))

// The file's own VTIMEZONE decides the offset, independently of Intl: the observance in force at a local wall time.
const zoneRules = (text) => {
  const lines = linesOf(text), rules = []
  for (let i = 0; i < lines.length; i++) if (/^BEGIN:(STANDARD|DAYLIGHT)$/.test(lines[i])) { const rule = {}; for (i++; !lines[i].startsWith('END:'); i++) { const [k, v] = lines[i].split(/:(.*)/s); rule[k] = v } rules.push(rule) }
  return rules
}
const toMinutes = (offset) => (offset[0] === '-' ? -1 : 1) * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(3, 5)))
const localMs = (stamp) => Date.UTC(+stamp.slice(0, 4), +stamp.slice(4, 6) - 1, +stamp.slice(6, 8), +stamp.slice(9, 11), +stamp.slice(11, 13), 0)
/** The UTC instant of a TZID wall-clock stamp, using only the offsets the file declares. */
const instantFromFile = (text, stamp) => {
  const local = localMs(stamp), rules = zoneRules(text).map((rule) => ({ ...rule, at: localMs(rule.DTSTART) })).sort((a, b) => a.at - b.at)
  const rule = [...rules].reverse().find((r) => r.at <= local) ?? rules[0]
  return local - toMinutes(rule.TZOFFSETTO) * 60000
}
const shownInstant = (day, time, zone) => { // an on-screen day and clock in a zone, as an instant (search, independent of the model)
  for (let guess = Date.parse(`${day}T${time}:00Z`) - 15 * 3600000; guess <= Date.parse(`${day}T${time}:00Z`) + 15 * 3600000; guess += 60000) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(guess)).map((part) => [part.type, part.value]))
    if (`${p.year}-${p.month}-${p.day}` === day && `${p.hour}:${p.minute}` === time) return guess
  }
  return null
}

test('both languages have the same calendar messages', () => {
  assert.deepEqual(Object.keys(CALENDAR_MESSAGES['es-US']).sort(), Object.keys(CALENDAR_MESSAGES['en-US']).sort())
  for (const language of Object.keys(CALENDAR_MESSAGES)) for (const value of Object.values(CALENDAR_MESSAGES[language])) assert.ok(value.trim())
})

test('text is escaped per RFC 5545 and long lines fold at 75 octets', () => {
  assert.equal(icsEscape('a,b;c\\d\ne\r\nf'), 'a\\,b\\;c\\\\d\\ne\\nf')
  assert.equal(icsEscape('x\u0000y\u0007z'), 'xyz')
  const long = `SUMMARY:${'Calculus, ñandú; é '.repeat(20)}😀${'ü'.repeat(60)}`
  const folded = foldLine(long)
  for (const line of folded.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, `a line is over 75 octets: ${line.length}`)
  assert.ok(folded.includes('\r\n '))
  assert.equal(unfold(folded), long, 'unfolding gives back the original, no character split')
  assert.equal(foldLine('SHORT:line'), 'SHORT:line')
})

test('the file is a valid calendar with classes, appointments and dated events, each with zone, location and title', () => {
  const { content, filename, count } = buildScheduleCalendar(host().getState())
  assert.match(filename, /^schedule-fall-2026\.ics$/)
  assert.ok(content.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n') && content.endsWith('END:VCALENDAR\r\n'))
  assert.ok(!/[^\r]\n/.test(content), 'every line ends CRLF')
  for (const line of content.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75)
  const events = eventsIn(content)
  assert.equal(events.length, count)
  assert.equal(events.filter((event) => prop(event, 'RRULE')).length, ENROLLED_CLASSES.length)
  for (const event of events) { assert.ok(prop(event, 'UID') && prop(event, 'DTSTAMP') && prop(event, 'SUMMARY') && prop(event, 'DTSTART')) }
  const timed = events.filter((event) => prop(event, 'DTSTART').startsWith(`DTSTART;TZID=${CAMPUS_TIME_ZONE}:`))
  assert.equal(timed.length, ENROLLED_CLASSES.length + 1, 'every timed event names the campus zone')
  for (const event of timed) assert.ok(prop(event, 'DTEND').startsWith(`DTEND;TZID=${CAMPUS_TIME_ZONE}:`))
  const bio = events.find((event) => prop(event, 'SUMMARY').includes('BIO 210'))
  assert.match(prop(bio, 'SUMMARY'), /^SUMMARY:BIO 210 · Cell Biology$/); assert.match(prop(bio, 'LOCATION'), /Hale 114/)
  assert.match(prop(bio, 'RRULE'), /^RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20270101T045900Z$/)
  const advising = events.find((event) => prop(event, 'UID').startsWith('UID:advising-check-in'))
  assert.match(prop(advising, 'DTSTART'), /:20261210T130000$/); assert.match(prop(advising, 'LOCATION'), /Virtual/)
  const closes = events.find((event) => prop(event, 'UID').startsWith('UID:registration-closes'))
  assert.match(prop(closes, 'DTSTART'), /^DTSTART;VALUE=DATE:20261222$/)
  assert.match(content, /BEGIN:VTIMEZONE\r\nTZID:America\/New_York\r\n/)
  assert.deepEqual(termBounds('2027-03-01'), { season: 'spring', year: '2027', start: '2027-01-01', end: '2027-05-31' })
})

test('the file is in the student language and records are escaped', () => {
  const { content } = buildScheduleCalendar(host({ language: 'es-US', locale: 'es-US' }).getState())
  assert.match(unfold(content), /X-WR-CALNAME:Mi horario de clases/); assert.match(unfold(content), /SUMMARY:Cita de asesoría/)
  const state = host().getState()
  state.proposals = [{ id: 'p1', status: 'pending', subjectIsYou: true, due: '2d', requestedAt: '2026-12-09T12:00:00Z', title: 'Drop, add; swap\\ now\nline' }]
  assert.match(unfold(buildScheduleCalendar(state).content), /SUMMARY:Decision due: Drop\\, add\\; swap\\\\ now\\nline/)
})

for (const [label, now, zone, days] of [
  ['winter, Tokyo', '2026-12-10T15:00:00Z', 'Asia/Tokyo', ['2026-12-07', '2026-12-10', '2026-12-11']],
  ['spring across the daylight saving change, Tokyo', '2027-03-10T15:00:00Z', 'Asia/Tokyo', ['2027-03-08', '2027-03-12', '2027-03-15', '2027-03-18']],
  ['spring across the change, Los Angeles', '2027-03-10T15:00:00Z', 'America/Los_Angeles', ['2027-03-12', '2027-03-15', '2027-03-16']],
  ['summer, Kolkata', '2027-06-10T15:00:00Z', 'Asia/Kolkata', ['2027-06-14', '2027-07-01']],
  ['fall after the change back, Sydney', '2026-11-12T15:00:00Z', 'Australia/Sydney', ['2026-11-02', '2026-11-09', '2026-11-10']],
]) {
  test(`times in the file equal the times on screen for a student in another zone (${label})`, () => {
    const store = host({ timeZone: zone }, now), state = store.getState()
    const { content } = buildScheduleCalendar(state)
    const events = eventsIn(content)
    let checked = 0
    for (const klass of ENROLLED_CLASSES) {
      const event = events.find((item) => prop(item, 'UID').startsWith(`UID:${klass.id}-`)), startStamp = prop(event, 'DTSTART').split(':')[1]
      const wall = `${startStamp.slice(9, 11)}:${startStamp.slice(11, 13)}`
      assert.equal(wall, klass.start, 'the file keeps the campus wall clock')
      for (const campusDay of days) {
        const weekday = ['Su', 'M', 'Tu', 'W', 'Th', 'F', 'Sa'][new Date(`${campusDay}T00:00:00Z`).getUTCDay()]
        if (!klass.days.includes(weekday)) continue
        // The file repeats the campus wall time on this campus day; its instant, from the file's own zone rules, must be an item on screen.
        const fileInstant = instantFromFile(content, `${campusDay.replaceAll('-', '')}T${klass.start.replace(':', '')}00`)
        const onScreen = [-1, 0, 1, 2].map((n) => new Date(Date.parse(`${campusDay}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)).flatMap((d) => itemsOn(state, d)).find((item) => item.id === klass.id && shownInstant(item.day, item.start, zone) === fileInstant)
        assert.ok(onScreen, `${klass.id} ${campusDay}: the file's instant is not shown on screen in ${zone}`)
        checked++
      }
    }
    assert.ok(checked >= 4)
    // Dated timed events: the screen's time in the student's zone is the instant the file states.
    const advising = events.find((item) => prop(item, 'UID').startsWith('UID:advising-check-in')), stamp = prop(advising, 'DTSTART').split(':')[1]
    const instant = instantFromFile(content, stamp)
    const onScreen = [...Array(5).keys()].map((n) => new Date(instant + (n - 2) * 86400000).toISOString().slice(0, 10)).flatMap((d) => itemsOn(state, d)).find((item) => item.id === 'advising-check-in')
    assert.ok(onScreen && shownInstant(onScreen.day, onScreen.start, zone) === instant, 'the advising time matches the screen')
  })
}

test('the VTIMEZONE carries the daylight saving changes of the year', () => {
  const rules = zoneRules(buildScheduleCalendar(host({}, '2027-03-10T15:00:00Z').getState()).content)
  const daylight = rules.find((rule) => rule.TZOFFSETTO === '-0400' && rule.TZOFFSETFROM === '-0500')
  assert.equal(daylight.DTSTART, '20270314T020000'); assert.equal(daylight.TZNAME, 'EDT')
  const fall = zoneRules(buildScheduleCalendar(host({}, '2026-12-10T15:00:00Z').getState()).content).find((rule) => rule.TZOFFSETTO === '-0500' && rule.TZOFFSETFROM === '-0400')
  assert.equal(fall.DTSTART, '20261101T020000')
})

test('the button is on Schedule, building the file makes no request and the confirmation is in the student language', async () => {
  const requests = [], realFetch = globalThis.fetch
  globalThis.fetch = (...args) => { requests.push(args); return Promise.reject(Error('no requests')) }
  try {
    const store = host(), html = renderAppHtml(store.getState(), store.meta)
    assert.match(html, /data-action="schedule-calendar"[^>]*>Add to my calendar</)
    assert.match(html, /data-calendar-status[^>]*role|role="status"[^>]*data-calendar-status/)
    let handed
    const result = store.addScheduleToCalendar((file) => { handed = file; return { ok: true } })
    assert.equal(result.ok, true); assert.equal(handed.filename, 'schedule-fall-2026.ics'); assert.ok(handed.content.includes('BEGIN:VCALENDAR'))
    assert.match(renderAppHtml(store.getState(), store.meta), new RegExp(`Your calendar file schedule-fall-2026\\.ics is ready: ${handed.count} items`))
    store.setPreferences({ language: 'es-US', locale: 'es-US' })
    assert.match(renderAppHtml(store.getState(), store.meta), /Su archivo de calendario schedule-fall-2026\.ics está listo: \d+ elementos/)
    assert.equal(store.addScheduleToCalendar(() => ({ ok: false, code: 'DOWNLOAD_FAILED' })).ok, false)
    assert.match(renderAppHtml(store.getState(), store.meta), /No se pudo crear el archivo/)
    assert.equal(requests.length, 0, 'no request was made')
  } finally { globalThis.fetch = realFetch }
})

test('the download uses a Blob and an object URL that is revoked after use, and adds nothing to the page', () => {
  const log = []
  const link = { remove: () => log.push('remove'), click: () => log.push('click') }
  const doc = { createElement: (tag) => { log.push(`create:${tag}`); return link }, body: { append: (node) => log.push(node === link ? 'append' : 'odd') } }
  class FakeBlob { constructor(parts, options) { this.parts = parts; this.options = options } }
  const URLApi = { createObjectURL: (blob) => { log.push(`url:${blob.options.type}:${blob.parts[0]}`); return 'blob:x' }, revokeObjectURL: (url) => log.push(`revoke:${url}`) }
  let revoke
  const result = downloadFile({ content: 'DATA', filename: 'a.ics' }, { document: doc, URL: URLApi, Blob: FakeBlob, later: (run) => { revoke = run } })
  assert.equal(result.ok, true); assert.equal(link.download, 'a.ics'); assert.equal(link.href, 'blob:x')
  assert.deepEqual(log, ['url:text/calendar;charset=utf-8:DATA', 'create:a', 'append', 'click', 'remove'])
  revoke(); assert.equal(log.at(-1), 'revoke:blob:x')
  assert.deepEqual(downloadFile({ content: 'x', filename: 'a.ics' }, { document: null, URL: {}, Blob: FakeBlob }), { ok: false, code: 'NO_BROWSER' })
  const failing = []
  assert.equal(downloadFile({ content: 'x', filename: 'a.ics' }, { document: { createElement: () => { throw Error('x') }, body: {} }, URL: { createObjectURL: () => 'blob:y', revokeObjectURL: (u) => failing.push(u) }, Blob: FakeBlob, later: (run) => run() }).ok, false)
  assert.deepEqual(failing, ['blob:y'], 'revoked even when the click fails')
})

test('the assistant offers the same action in an answer about the schedule', () => {
  const store = host({}, '2026-12-10T15:00:00Z', 'home')
  store.ask('What is my schedule today?')
  const html = renderAppHtml(store.getState(), store.meta)
  assert.match(html, /data-action="schedule-calendar"/)
  const other = host({}, '2026-12-10T15:00:00Z', 'home'); other.ask('What do I owe?')
  assert.doesNotMatch(renderAppHtml(other.getState(), other.meta), /data-action="schedule-calendar"/)
})

test('the schedule questions are understood in Spanish, with or without accents and inverted punctuation, and answer as in English', () => {
  const ask = (question, language) => { const store = host({}, '2026-12-10T15:00:00Z', 'home'); store.setPreferences({ language, locale: language }); store.ask(question); return store.getState().answer }
  const english = ask('What is my schedule today?', 'en-US')
  for (const question of ['¿Cuál es mi horario hoy?', 'cual es mi horario hoy', '¿Qué clases tengo hoy?', 'Agregar a mi calendario']) {
    const answer = ask(question, 'es-US')
    assert.equal(answer.title, 'Su horario de hoy', question)
    assert.equal(answer.calendar, true, question)
    assert.equal(answer.lines.length, english.lines.length, question)
  }
  assert.equal(ask('¿Cuál es mi horario de esta semana?', 'es-US').title, 'Su horario de esta semana')
  assert.equal(ask('Add to my calendar', 'en-US').calendar, true)
  assert.equal(ask('¿Cuánto debo?', 'es-US').calendar, undefined)
})

test('the general answer, when guidance is off, is in the student language with the same keys in both languages', () => {
  const state = (language) => ({ preferences: { language, locale: language, timeZone: 'America/New_York' }, consent: {}, proposals: [] })
  const generic = (language) => answerFor({ get: () => state(language), nowIso: () => '2026-12-10T15:00:00Z' }, 'next', 'hola').answer
  assert.equal(generic('es-US').title, 'Un punto de partida general')
  assert.equal(generic('en-US').title, 'A general starting point')
  assert.equal(generic('es-US').lines.length, 3)
})

test('the schedule messages have the same keys in English and Spanish', () => {
  assert.deepEqual(Object.keys(SCHEDULE_MESSAGES['es-US']).sort(), Object.keys(SCHEDULE_MESSAGES['en-US']).sort())
})
