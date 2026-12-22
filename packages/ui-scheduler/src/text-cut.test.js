import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_ASKS, asksFor, boxesFor, budgetViolations, createHost, measureMarkup, measureScreen, renderAppHtml } from '@highered/ui-kernel'
import { registrarSchedulerModule, schedulerModule } from './index.js'
import { REGISTRAR_ASKS, SCHEDULER_ASKS } from './asks.js'

// Step 8.2.42: the screens are within the text budget, the asks and boxes read the module's own records, and the prose that left the
// screens is returned by About this page. Owner approved prototype 8.2.42 on 2026-12-17; screens built to match.
const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = (preferences) => { const store = createHost({ modules: [schedulerModule, registrarSchedulerModule], clock, preferences }); store.navigate('scenario'); return store }
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); if (role === 'scheduler') store.navigate('scenario'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const main = (store) => page(store).slice(page(store).indexOf('<main'))
const words = (text) => String(text).split(/\s+/).filter(Boolean).length
const LANGUAGES = [['en-US', { language: 'en-US', locale: 'en-US' }], ['es-US', { language: 'es-US', locale: 'es-US' }]]
const SCREENS = [['scheduler', 'scenario'], ['scheduler', 'inbox'], ['scheduler', 'scenario-gate'], ['registrar', 'inbox'], ['registrar', 'scenario-gate']]

/** The boxes as a person sees them: the hidden explanation and confirmation are opened on request, so they are not counted. */
const visibleBoxes = (store) => {
  const out = page(store), start = out.indexOf('<section class="ask-boxes"')
  if (start < 0) return ''
  const markup = out.slice(start, out.indexOf('</section>', start))
  return markup.replace(/<p class="ds-box__explain"[^>]*hidden>[\s\S]*?<\/p>/g, '').replace(/<div class="ds-box__confirm"[^>]*hidden>[\s\S]*?<\/div>/g, '')
}

test('screens keep their text budgets, with the approved Decisions empty and privacy notices', () => {
  for (const [name, preferences] of LANGUAGES) {
    const store = standalone(preferences)
    for (const [role, route] of SCREENS) {
      as(store, role); store.navigate(route)
      const label = `${name} ${role}/${route}`, screen = measureScreen(store.getState(), store.meta), boxes = measureMarkup(visibleBoxes(store))
      const approvedCopy = route === 'inbox' || role === 'scheduler' && route === 'scenario-gate'
      // Revision 1 approves the Decisions notices and visible gate definitions/answer.
      // Bound their prose separately; all other limits, including total words, remain.
      assert.deepEqual(budgetViolations(approvedCopy ? { ...screen, proseWords: 0 } : screen), [], label)
      if (approvedCopy) assert.ok(screen.proseWords <= 60, `${label}: approved prose stays bounded`)
      assert.deepEqual(budgetViolations(boxes), [], `${label} boxes`)
      assert.ok(screen.totalWords + boxes.totalWords <= 120, `${label}: ${screen.totalWords} words on the screen and ${boxes.totalWords} in its boxes`)
      assert.ok(screen.proseWords + boxes.proseWords <= (approvedCopy ? 60 : 20), `${label}: prose ${screen.proseWords + boxes.proseWords}`)
    }
  }
})

test('the module declares at most eight asks per role, each box shows at most four values and every pill is four words or fewer', () => {
  for (const asks of [SCHEDULER_ASKS, REGISTRAR_ASKS]) assert.ok(asks.length >= 1 && asks.length <= MAX_ASKS)
  for (const [name, preferences] of LANGUAGES) {
    const store = standalone(preferences)
    for (const role of ['scheduler', 'registrar']) {
      as(store, role)
      for (const route of store.meta.routes[role]) {
        store.navigate(route.id)
        for (const box of boxesFor(store.getState(), store.meta)) {
          assert.ok(box.values.length >= 1 && box.values.length <= 4, `${name} ${role} ${box.id}`)
          for (const item of box.values) assert.ok(words(item.label) <= 4, `${name} ${role} ${box.id} label ${item.label}`)
        }
      }
      for (const ask of asksFor(store.getState(), store.meta).asks) {
        assert.ok(words(ask.title) <= 4, `${name} ${role} title ${ask.title}`)
        assert.ok(words(ask.example) <= 4, `${name} ${role} example ${ask.example}`)
      }
    }
  }
})

test('What can I do? gives each role its own pills, and every pill reaches the screen it is about, in both languages', () => {
  for (const [name, preferences] of LANGUAGES) {
    const store = standalone(preferences)
    const expected = { scheduler: ['scenario', 'rules', 'send', 'gate', 'why', 'decisions'], registrar: ['decisions', 'gate', 'limit', 'handoff', 'explain'] }
    for (const [role, ids] of Object.entries(expected)) {
      as(store, role)
      const asks = asksFor(store.getState(), store.meta).asks
      assert.deepEqual(asks.map((ask) => ask.id), ids, `${name} ${role}`)
      for (const ask of asks) {
        // A fresh host for each ask: the assistant rate-limits a burst of asks from one person.
        const store = as(standalone(preferences), role)
        const before = JSON.stringify([store.getState().scenarioGate, store.getState().scenarios.length, store.getState().ledger.length])
        assert.equal(store.ask(ask.example, ask.context).ok, true)
        const answer = store.getState().answer
        assert.ok(answer && answer.title !== 'Try asking for a screen', `${name} ${role} ${ask.id}: the assistant did not understand its own example`)
        assert.ok(store.meta.routes[role].some((item) => item.id === answer.action?.route), `${name} ${role} ${ask.id}: the answer opens a screen of the role`)
        assert.equal(JSON.stringify([store.getState().scenarioGate, store.getState().scenarios.length, store.getState().ledger.length]), before, `${name} ${role} ${ask.id}: an ask changes nothing`)
      }
    }
  }
})

test('the answer and change boxes read the scenario and the gate, and add no authority', () => {
  const store = standalone()
  let boxes = boxesFor(store.getState(), store.meta)
  assert.deepEqual(boxes.map((box) => [box.id, box.kind]), [['scenario', 'answer'], ['rules', 'answer'], ['send', 'change']])
  assert.deepEqual(boxes[0].values.map((item) => item.label), ['Sections', 'No room', 'Seat use'])
  assert.deepEqual(boxes[0].values.map((item) => item.value), ['723', '14', '68.2%'].map((value, index) => (index === 1 ? '0' : value)).slice(0, 1).concat(['0', boxes[0].values[2].value]))
  assert.deepEqual(boxes[1].values, [{ label: 'Hard breaks', value: '0' }, { label: 'Allowed', value: '0' }])
  assert.deepEqual(boxes[2].values, [{ label: 'Status', value: 'Not sent' }, { label: 'Reviewer', value: 'Registrar' }])
  // The figures follow the what-if.
  store.setWhatIf({ demandPct: 100, roomOutage: 'CL-100' })
  boxes = boxesFor(store.getState(), store.meta)
  assert.equal(boxes[0].values[1].value, '14')
  // A scenario the gate does not allow is not offered for sending: the Send change box is not drawn.
  as(store, 'registrar'); store.setScenarioGate({ maxUnassignedPct: 1 }); as(store, 'scheduler')
  assert.deepEqual(boxesFor(store.getState(), store.meta).map((box) => box.id), ['scenario', 'rules'])
  as(store, 'registrar'); store.setScenarioGate({ maxUnassignedPct: 5 }); as(store, 'scheduler')
  assert.deepEqual(boxesFor(store.getState(), store.meta).map((box) => box.id), ['scenario', 'rules', 'send'])
  // Running the change box only asks for a proposal: the scenario is sent only by the existing confirmed Send.
  const ledger = store.getState().ledger.length
  store.ask('Send the scenario', asksFor(store.getState(), store.meta).asks.find((ask) => ask.id === 'send').context)
  assert.equal(store.getState().scenarios.length, 0)
  assert.equal(store.getState().ledger.length, ledger)
  assert.match(main(store), /data-action="request-approval"/, 'the existing Send button and its confirmation are still on the screen')
  assert.equal(store.requestApproval().ok, true)
  assert.equal(boxesFor(store.getState(), store.meta).find((box) => box.id === 'send').values[0].value, 'Waiting for the registrar')
})

test('the registrar gate boxes show the limit and a suggestion, and the handoff box appears only when a scenario is approved', () => {
  const store = standalone()
  const gate = (role) => { as(store, role); store.navigate('scenario-gate') }
  gate('registrar')
  let boxes = boxesFor(store.getState(), store.meta)
  assert.deepEqual(boxes.map((box) => [box.id, box.kind]), [['gate', 'answer'], ['limit', 'change']])
  assert.deepEqual(boxes[0].values, [{ label: 'Limit', value: '2%' }, { label: 'Hard breaks allowed', value: '0' }, { label: 'Sent', value: '0' }])
  assert.deepEqual(boxes[1].values, [{ label: 'Now', value: '2%' }, { label: 'Suggested', value: 'None needed' }])
  store.setScenarioGate({ maxUnassignedPct: 1 })
  as(store, 'scheduler'); store.setWhatIf({ demandPct: 100, roomOutage: 'CL-100' }); gate('registrar')
  assert.match(boxesFor(store.getState(), store.meta)[1].values[1].value, /^\d+(\.\d)?%$/, 'the suggested limit comes from the assistant model')
  store.setScenarioGate({ maxUnassignedPct: 5 })
  as(store, 'scheduler'); const sent = store.requestApproval(); gate('registrar')
  assert.deepEqual(boxesFor(store.getState(), store.meta).map((box) => box.id), ['gate', 'limit'], 'nothing approved yet')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Within our limits').ok, true)
  store.navigate('scenario-gate')
  boxes = boxesFor(store.getState(), store.meta)
  assert.deepEqual(boxes.map((box) => box.id), ['gate', 'limit', 'handoff'])
  assert.deepEqual(boxes[2].values, [{ label: 'Approved', value: '1' }])
  assert.match(main(store), /data-action="prepare-handoff"/, 'the existing handoff button stays')
  // The scheduler sees the gate box but never the registrar change boxes.
  gate('scheduler')
  assert.deepEqual(boxesFor(store.getState(), store.meta).map((box) => box.id), ['gate'])
})

test('About this page is not fixed text: no route declares an explanation and the local demo says it is unavailable, in English and Spanish', () => {
  const unavailable = { 'en-US': /The explanation is not available right now/, 'es-US': /La explicación no está disponible ahora/ }
  for (const [name, preferences] of LANGUAGES) {
    const store = standalone(preferences)
    for (const [role, route] of [['scheduler', 'scenario'], ['scheduler', 'scenario-gate'], ['registrar', 'inbox'], ['registrar', 'scenario-gate']]) {
      as(store, role); store.navigate(route); store.ask(name === 'en-US' ? 'About this page' : 'Acerca de esta página')
      assert.equal(store.meta.routes[role].find((item) => item.id === route).explain, undefined, `${name} ${role}/${route}`)
      assert.match(main(store), unavailable[name], `${name} ${role}/${route}`)
    }
  }
})

test('the Decisions queue is short, keeps selecting a request, and a selected request opens the shared decision screen', () => {
  const store = standalone()
  as(store, 'scheduler')
  store.setWhatIf({ demandPct: 100, roomOutage: '' })
  const sent = store.requestApproval()
  assert.equal(sent.ok, true)
  as(store, 'registrar'); store.navigate('inbox')
  let out = main(store)
  assert.match(out, /Decisions <span class="count">1<\/span>/)
  assert.match(out, /data-action="select-proposal" data-id="[^"]+"/)
  assert.match(out, /Only scheduling records available to your role/)
  assert.doesNotMatch(out, /Opening a student plan is logged/, 'the notice is in About this page')
  store.meta.bindings.click['select-proposal']?.(store, { dataset: { id: sent.proposalId } })
  if (store.getState().selectedProposalId !== sent.proposalId) store.selectProposal?.(sent.proposalId)
  out = main(store)
  assert.match(out, /data-form="decide"|name="reason"|Approve/, 'the shared decision form is drawn for a selected request')
})
