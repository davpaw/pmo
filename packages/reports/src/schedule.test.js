import test from 'node:test'
import assert from 'node:assert/strict'
import { dueOccurrence, latestOccurrence, nextOccurrence } from './schedule.js'

const NY = 'America/New_York'
const HOUR = 3600000

/** Every occurrence between two instants, found the way a runner finds them. */
const occurrencesBetween = (schedule, from, to) => {
  const found = []
  for (let at = nextOccurrence(schedule, from); at && at.getTime() <= new Date(to).getTime(); at = nextOccurrence(schedule, at)) found.push(at.toISOString())
  return found
}

test('a daily 02:30 report on the day clocks go forward runs once, at the first real time after the gap', () => {
  const daily = { cadence: 'daily', at: '02:30', timezone: NY }
  const found = occurrencesBetween(daily, '2026-03-07T12:00:00.000Z', '2026-03-09T12:00:00.000Z')
  assert.deepEqual(found, ['2026-03-08T07:30:00.000Z', '2026-03-09T06:30:00.000Z'])
})

test('a daily 01:30 report on the day clocks go back runs once, at the first 01:30', () => {
  const daily = { cadence: 'daily', at: '01:30', timezone: NY }
  const found = occurrencesBetween(daily, '2026-10-31T12:00:00.000Z', '2026-11-02T12:00:00.000Z')
  assert.deepEqual(found, ['2026-11-01T05:30:00.000Z', '2026-11-02T06:30:00.000Z'])
})

test('an hourly schedule has 23 occurrences when clocks go forward and 25 when they go back', () => {
  const hourly = { cadence: 'hourly', at: '00:15', timezone: NY }
  const forward = occurrencesBetween(hourly, '2026-03-08T05:00:00.000Z', '2026-03-09T03:59:00.000Z')
  const back = occurrencesBetween(hourly, '2026-11-01T03:59:00.000Z', '2026-11-02T04:59:00.000Z')
  assert.equal(forward.length, 23)
  assert.equal(back.length, 25)
  assert.equal(new Set(forward).size, 23)
  assert.equal(new Set(back).size, 25)
  for (let index = 1; index < back.length; index += 1) assert.equal(Date.parse(back[index]) - Date.parse(back[index - 1]), HOUR)
})

test('an agent that ticks every few minutes across a change never runs one occurrence twice', () => {
  for (const [daily, start] of [
    [{ cadence: 'daily', at: '02:30', timezone: NY }, '2026-03-07T00:00:00.000Z'],
    [{ cadence: 'daily', at: '01:30', timezone: NY }, '2026-10-31T00:00:00.000Z'],
  ]) {
    let lastRanFor = null
    let runs = 0
    for (let at = Date.parse(start); at < Date.parse(start) + 3 * 24 * HOUR; at += 7 * 60000) {
      const due = dueOccurrence(daily, { lastRanFor, publishedAt: start, now: new Date(at).toISOString() })
      if (due) { runs += 1; lastRanFor = due.toISOString() }
    }
    assert.equal(runs, 3, JSON.stringify(daily))
  }
})

test('the latest occurrence before a spring-forward gap is the previous day', () => {
  const daily = { cadence: 'daily', at: '02:30', timezone: NY }
  assert.equal(latestOccurrence(daily, '2026-03-08T07:00:00.000Z').toISOString(), '2026-03-07T07:30:00.000Z')
})
