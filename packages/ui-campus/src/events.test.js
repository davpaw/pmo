import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { eventsModeratorModule, studentAffairsModule } from './index.js'
import { EVENT_MESSAGES } from './events-copy.js'
import { eventRows, answerEventQuestion } from './events-part.js'

// Step 8.14.21: the events behind each count, marks in text, a question answered from the same data, a confirmed request, Spanish.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences, role = 'events-moderator') => { const store = createHost({ modules: [eventsModeratorModule, studentAffairsModule], clock, preferences }); store.setRole(role); store.navigate('events'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('each count opens the events behind it, from the service fields only', () => {
  const store = open()
  assert.match(page(store), /Open: 8/)
  assert.match(page(store), /Choose Open, Full or Draft above/)
  for (const [group, count] of [['open', 8], ['full', 4], ['draft', 2]]) {
    assert.equal(store.showEventGroup(group).ok, true)
    const out = page(store)
    assert.equal((out.match(/data-event="EV-/g) ?? []).length, count, group)
    assert.match(out, /RSVPs: \d+ · Capacity: \d+/)
  }
  assert.match(page(store), /no place, waitlist or last-changed date/)
  assert.equal(store.showEventGroup('closed').code, 'UNKNOWN_GROUP')
  assert.equal(eventRows().find((row) => row.id === 'EV-005').registered, 25)
})

test('full events and stale drafts are marked with words', () => {
  const store = open()
  store.showEventGroup('full')
  assert.match(page(store), /Full: no places left/)
  store.showEventGroup('full'); store.showEventGroup('draft')
  const out = page(store)
  assert.match(out, /Stale draft: still not open and starts in \d+ days?/)
})

test('a question is answered from the same data and a change is only proposed until confirmed', () => {
  const store = open()
  const ledger = store.getState().ledger.length
  assert.equal(answerEventQuestion('what is going on').kind, 'unknown')
  store.askAboutEvents('Which events are full this week?')
  assert.match(page(store), /event is full this week|events are full this week/)
  store.askAboutEvents('Which drafts have not changed in two weeks?')
  const out = page(store)
  assert.match(out, /no last-changed date/)
  assert.match(out, /Propose opening/)
  const draft = eventRows().find((row) => row.stale)
  assert.equal(store.proposeEventChange(draft.id, 'open').ok, true)
  assert.match(page(store), /Nothing has changed until you confirm/)
  assert.equal(store.getState().ledger.length, ledger)
  assert.equal(store.confirmEventChange(true).ok, true)
  assert.equal(store.getState().ledger.length, ledger + 1)
  assert.match(page(store), /Request recorded: open the draft/)
  assert.equal(eventRows().find((row) => row.id === draft.id).status, 'draft')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  assert.equal(store.proposeEventChange('EV-001', 'open').code, 'CHANGE_NOT_APPLICABLE')
  assert.equal(store.proposeEventChange('EV-003', 'capacity').ok, true)
  assert.equal(store.confirmEventChange(false).cancelled, true)
  assert.equal(store.getState().evProposal, null)
})

test('other roles cannot use the screen actions', () => {
  const store = open({}, 'student-affairs')
  assert.equal(store.showEventGroup('open').code, 'POLICY_DENIED')
  assert.equal(store.askAboutEvents('full').code, 'POLICY_DENIED')
  assert.equal(store.proposeEventChange('EV-005', 'open').code, 'POLICY_DENIED')
})

test('the screen reads in Spanish with every message present', () => {
  const store = open({ language: 'es-US', locale: 'es-US' })
  store.showEventGroup('draft'); store.askAboutEvents('stale')
  const out = page(store)
  assert.match(out, /Eventos del campus/)
  assert.match(out, /Borradores: 2/)
  assert.match(out, /Borrador atrasado/)
  assert.doesNotMatch(out, /mark\.|filter\.|answer\.|propose\./)
  assert.deepEqual(Object.keys(EVENT_MESSAGES['es-US']).sort(), Object.keys(EVENT_MESSAGES['en-US']).sort())
})
