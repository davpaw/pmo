import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { registrarSchedulerModule, schedulerModule, scheduleData } from './index.js'
import { SCHEDULER_MESSAGES } from './copy.js'
import { readSentence } from './scenario-model.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = (preferences) => createHost({ modules: [schedulerModule, registrarSchedulerModule], clock, preferences })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const main = (store) => page(store).slice(page(store).indexOf('<main'))

test('the Scenario messages have the same keys in English and Spanish, and every placeholder matches', () => {
  const en = SCHEDULER_MESSAGES['en-US'], es = SCHEDULER_MESSAGES['es-US']
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  const names = (text) => [...new Set([...text.matchAll(/\{(\w+)\s*[,}]/g)].filter((match) => !/(=\d+|zero|one|two|few|many|other)\s*$/.test(text.slice(0, match.index))).map((match) => match[1]))].sort()
  for (const key of Object.keys(en)) assert.deepEqual(names(es[key]), names(en[key]), key)
})

test('the screen shows the current schedule and the what-if side by side with the difference, and plain definitions', () => {
  const store = standalone()
  assert.equal(main(store).match(/<h1\b/g).length, 1)
  assert.match(main(store), /data-metric="unassigned"[\s\S]*data-diff><bdi>No change/)
  assert.match(main(store), /No assumption has changed, so the what-if equals the current schedule/)
  assert.match(main(store), /data-measure-defs[\s\S]*Unassigned section[\s\S]*A rule a schedule must never break[\s\S]*Seats short/)
  assert.equal(store.setWhatIf({ demandPct: 130, roomOutage: 'CL-100' }).ok, true)
  const out = main(store)
  assert.match(out, /Your what-if \(modeled\)/)
  assert.match(out, /data-metric="sections"[\s\S]*data-base>723[\s\S]*data-what>723/)
  assert.match(out, /data-metric="unassigned"[\s\S]*data-base>0 \(0%\)[\s\S]*data-what>14 \(1\.9%\)[\s\S]*data-diff><bdi>\+14 \(\+1\.9 points\)/)
  assert.match(out, /data-metric="seatsShort"[\s\S]*data-diff><bdi>\+\d+/)
  assert.match(out, /data-affected="unassigned"[\s\S]*its room is out of service[\s\S]*Showing 8 of 14 sections that lose their room/)
  assert.match(out, /data-affected="short"[\s\S]*seats? short/)
  assert.match(out, /data-fix="[^"]+">Move section [^<]+ to room [A-Z0-9-]+ in [^<]+, which has \d+ seats? and is free when it meets/)
  assert.doesNotMatch(out, /undefined|\[object Object\]|NaN/)
})

test('several rooms can be taken out of service together, and the result adds up', () => {
  const store = standalone(), service = scheduleData()
  assert.equal(store.setWhatIf({ demandPct: 100, roomOutages: ['CL-100', 'CL-107'] }).ok, true)
  const one = service.simulate({ term: '2026-fall', roomOutage: 'CL-100' }), two = service.simulate({ term: '2026-fall', roomOutage: 'CL-107' })
  const expected = one.unassigned + two.unassigned
  assert.match(main(store), new RegExp(`data-metric="unassigned"[\\s\\S]*data-what>${expected} \\(`))
  assert.match(main(store), /2 rooms out of service: CL-100 and CL-107/)
  assert.equal(store.setWhatIf({ demandPct: 100, roomOutages: ['CL-100', 'NOPE'] }).code, 'WHATIF_INVALID')
  assert.equal(store.setWhatIf({ demandPct: 100, roomOutage: 'CL-100' }).ok, true, 'one room by its old field still works')
  assert.deepEqual(store.getState().whatIf.roomOutages, ['CL-100'])
  // The scenario that is sent keeps every room.
  assert.equal(store.setWhatIf({ demandPct: 100, roomOutages: ['CL-100', 'CL-107'] }).ok, true)
  const sent = store.requestApproval()
  assert.equal(sent.ok, true)
  assert.deepEqual(store.getState().scenarios[0].roomOutages, ['CL-100', 'CL-107'])
  assert.equal(store.requestApproval().code, 'SCENARIO_REQUESTED')
  assert.match(store.getState().proposals.find((item) => item.id === sent.proposalId).plan[0], /rooms CL-100, CL-107 out of service/)
})

test('the room picker is searchable by code and building, shows building and capacity, and keeps ticked rooms', () => {
  const store = standalone()
  assert.match(main(store), /data-room="CL-100"[\s\S]*Cathedral of Learning · 20 seats/)
  assert.equal(store.setRoomSearch({ search: 'benedum', rooms: ['CL-100'] }).ok, true)
  const out = main(store)
  assert.match(out, /data-room="BENEDUM-100"/)
  assert.match(out, /data-room="CL-100"[^>]*>\s*<input[^>]*checked/, 'a ticked room stays on the list while another search is shown')
  assert.doesNotMatch(out, /data-room="CL-107"/)
  assert.match(out, /1 room is ticked\. Showing 14 of 14 rooms\./)
  store.setRoomSearch({ search: 'zzzz', rooms: [] })
  assert.match(main(store), /No room matches that search/)
})

test('a sentence fills a draft only; Update is what applies it', () => {
  const store = standalone()
  assert.equal(store.draftFromSentence('What if the Benedum building loses two rooms and demand is 5% higher?').ok, true)
  assert.deepEqual(store.getState().whatIf, { demandPct: 100, roomOutage: '', roomOutages: [] }, 'the draft changes no assumption')
  assert.equal(store.getState().scenarios.length, 0)
  assert.match(main(store), /Draft from your sentence: 105% of expected demand, 2 rooms out of service: BENEDUM-100 and BENEDUM-107/)
  assert.match(main(store), /id="what-demand"[^>]*value="105"/)
  assert.match(main(store), /data-draft-pending/)
  assert.match(main(store), /data-room="BENEDUM-100"[^>]*>\s*<input[^>]*checked/)
  assert.equal(store.setWhatIf({ demandPct: 105, roomOutages: store.getState().draft.rooms }).ok, true)
  assert.equal(store.getState().draft, null)
  assert.deepEqual(store.getState().whatIf.roomOutages, ['BENEDUM-100', 'BENEDUM-107'])
  store.draftFromSentence('hello there')
  assert.match(main(store), /did not name a demand change or any rooms/)
  store.draftFromSentence('demand is 900% higher')
  assert.match(main(store), /outside 50 to 200 percent/)
  const rooms = scheduleData().rooms()
  assert.deepEqual(readSentence('¿Qué pasa si el edificio Benedum pierde dos aulas y la demanda es 10% menor?', rooms).demandPct, 90)
  assert.deepEqual(readSentence('CL-100 and CL-107 are out, demand 120%', rooms).rooms, ['CL-100', 'CL-107'])
})

test('Send to the registrar needs the scheduler to confirm, and only then goes', () => {
  const store = standalone()
  store.setWhatIf({ demandPct: 100, roomOutage: 'CL-100' })
  assert.match(main(store), /Ready to send/)
  assert.match(main(store), /data-action="request-approval"/)
  store.meta.bindings.click['request-approval'](store)
  assert.equal(store.getState().scenarios.length, 0, 'pressing Send only opens the confirmation')
  assert.match(main(store), /data-send-confirm[\s\S]*Send this scenario to the registrar\?[\s\S]*1\.9% of sections without a room against a limit of 2%/)
  store.meta.bindings.click['cancel-send'](store)
  assert.equal(store.getState().scenarios.length, 0)
  store.meta.bindings.click['request-approval'](store)
  assert.equal(store.meta.bindings.click['confirm-send'](store).ok, true)
  assert.equal(store.getState().scenarios.length, 1)
  assert.match(main(store), /data-mine[\s\S]*Waiting for the registrar/)
  assert.equal(store.setRole('registrar').ok, true)
  assert.equal(store.askToSend().code, 'POLICY_DENIED')
})

test('the Scenario screen reads in Spanish with locale formatting and no English labels left', () => {
  const store = standalone({ language: 'es-US', locale: 'es-US' })
  store.setWhatIf({ demandPct: 130, roomOutages: ['CL-100', 'CL-107'] })
  const out = main(store)
  assert.match(out, /<h1 id="scenario-h">Escenario<\/h1>/)
  assert.match(out, /Horario actual[\s\S]*Su escenario hipotético \(modelado\)/)
  assert.match(out, /aulas fuera de servicio: CL-100 y CL-107/)
  assert.doesNotMatch(out, /Assumptions|Update<|Current schedule|Hard violations/)
})

test('the Scenario screen uses tokens and escaped records only', () => {
  const source = ['scenario-view.js', 'scenario-copy.js', 'scenario-model.js'].map((file) => readFileSync(new URL(file, import.meta.url), 'utf8')).join('\n')
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b/, 'no hex colours')
  assert.doesNotMatch(source, /innerHTML/)
})
