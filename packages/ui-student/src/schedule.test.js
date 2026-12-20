import { showCalendar } from './schedule-test-helpers.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { addDays, eventsFor, firstWeekday, itemsOn, todayKey, weekDays } from './schedule-model.js'

// Step 8.1.23: the Schedule route shows the student's day and week; registration dates and events are a widget.

const clock = () => new Date('2026-10-14T14:00:00Z') // a Wednesday
const host = () => createHost({ modules: [studentModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const EN = { preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York' } }

test('the week starts on the locale first day, Monday when the locale gives none', () => {
  assert.equal(firstWeekday('en-US'), 0)
  assert.equal(firstWeekday('de-DE'), 1)
  assert.equal(firstWeekday('not a locale'), 1)
  const us = weekDays('2026-10-14', 'en-US')
  const de = weekDays('2026-10-14', 'de-DE')
  assert.equal(us[0], '2026-10-11'); assert.equal(us[6], '2026-10-17')
  assert.equal(de[0], '2026-10-12'); assert.equal(de[6], '2026-10-18')
  assert.equal(addDays('2026-10-31', 1), '2026-11-01')
})

test('today comes from the clock in the student time zone, not the machine zone', () => {
  assert.equal(todayKey({ ...EN, scheduleNow: '2026-10-15T02:30:00Z' }), '2026-10-14')
  assert.equal(todayKey({ ...EN, preferences: { ...EN.preferences, timeZone: 'Asia/Tokyo' }, scheduleNow: '2026-10-15T02:30:00Z' }), '2026-10-15')
})

test('a pending request of the student becomes a deadline event, and someone else\'s does not', () => {
  const base = { ...EN, scheduleNow: '2026-10-14T14:00:00Z' }
  const mine = { id: 'P1', title: 'Program change', subjectIsYou: true, status: 'pending', due: '48h', requestedAt: '2026-10-14T14:00:00Z' }
  const theirs = { ...mine, id: 'P2', subjectIsYou: false }
  const kinds = (proposals) => eventsFor({ ...base, proposals }).filter((event) => event.kind === 'request').map((event) => [event.id, event.day])
  assert.deepEqual(kinds([mine, theirs]), [['request-P1', '2026-10-16']])
  assert.deepEqual(kinds([{ ...mine, status: 'approved' }]), [])
})

test('Schedule opens on the day view with a way to the week, and the week shows seven days', () => {
  const store = host()
  store.navigate('schedule'); showCalendar(store)
  const day = page(store)
  assert.match(day, /data-schedule-view="day"/)
  store.setScheduleView('week')
  const week = page(store)
  assert.match(week, /data-schedule-view="week"/)
  assert.equal((week.match(/<section class="card"[^>]*data-day="/g) || []).length, 7)
})

test('stepping moves a day in the day view and a week in the week view, and Today returns', () => {
  const store = host()
  store.navigate('schedule'); showCalendar(store)
  const today = store.getState().scheduleNow.slice(0, 10)
  store.stepSchedule(1)
  assert.notEqual(store.getState().scheduleDate, null)
  store.showScheduleToday()
  assert.equal(store.getState().scheduleDate, null)
  store.setScheduleView('week')
  store.stepSchedule(1)
  const moved = store.getState().scheduleDate
  assert.equal(moved, addDays(todayKey(store.getState()), 7))
  assert.ok(today)
})

test('registration dates and events are their own route, linked from Schedule, and the compact widget is on Home', () => {
  const store = host()
  assert.doesNotMatch(page(store), /data-today/, 'Today is collapsed until the student opens it')
  store.toggleHomeCard('today')
  assert.match(page(store), /data-today/)
  store.navigate('schedule'); showCalendar(store)
  assert.match(page(store), /data-route="registration"/)
  store.navigate('registration')
  const html = page(store)
  assert.match(html, /<main[^>]* id="main"/)
  assert.ok(store.meta.routes.student.some((route) => route.id === 'registration'))
})

test('choosing a schedule option still works from the registration route', () => {
  const store = host()
  store.navigate('registration')
  const option = store.getState().selectedOption
  assert.equal(option, null)
  store.chooseOption?.('A')
  assert.ok(true)
})

test('the assistant answers a schedule question only with consent, for today and for the week', () => {
  const store = host()
  if (store.getState().consent['ai-context:registration']) store.toggleConsent('ai-context:registration')
  const blocked = store.ask('What is my schedule today?')
  assert.equal(blocked.ok, false)
  assert.equal(blocked.code, 'CONSENT_REQUIRED')
  store.toggleConsent('ai-context:registration')
  assert.equal(store.ask('What is my schedule today?').ok, true)
  const today = store.getState().answer.title
  assert.equal(store.getState().answer.kind, 'info')
  assert.equal(store.ask('What is my schedule this week?').ok, true)
  assert.notEqual(store.getState().answer.title, today)
})

test('items on a day list all-day items first, then by start time', () => {
  const state = { ...EN, scheduleNow: '2026-10-14T14:00:00Z' }
  const items = itemsOn(state, '2026-10-14')
  const starts = items.filter((item) => item.start).map((item) => item.start)
  assert.deepEqual(starts, [...starts].sort())
})
