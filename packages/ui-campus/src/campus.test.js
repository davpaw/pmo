import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { operationsModule } from '@highered/ui-operations'
import {
  diningManagerModule, eventsModeratorModule, housingCoordinatorModule, parkingManagerModule, safetyResponderModule, studentAffairsModule,
} from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const modules = [housingCoordinatorModule, diningManagerModule, parkingManagerModule, safetyResponderModule, eventsModeratorModule, studentAffairsModule]
const standalone = () => createHost({ modules, clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }

const draft = { title: 'Fall cookout', body: 'Join us on the lawn at six.', audience: 'residents' }

test('the campus modules open on Home and keep the housing coordinator’s existing screen reachable', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'housing-coordinator')
  assert.equal(store.getState().route, 'housing-home')
  assert.match(page(store), /Open Housing/)
  assert.doesNotMatch(page(store), /data-form="housing-rule"/)
  store.navigate('housing')
  assert.match(page(store), /Accessible reserve/)
  assert.equal(store.getState().housingRule.accessibleReserveBeds, 2)
  assert.equal(store.getState().diningRule.paceTolerancePct, 15)
  assert.equal(store.getState().parkingRule.crowdedPct, 90)
  assert.equal(store.getState().safetyRule.escalateAfterHours, 24)
})

test('every screen renders for every role', () => {
  const store = standalone()
  for (const [role, routes] of Object.entries(store.meta.routes)) {
    as(store, role)
    for (const route of routes) {
      store.navigate(route.id)
      assert.ok(!/undefined|\[object Object\]|NaN/.test(page(store)), `${role}/${route.id}`)
    }
  }
})

test('housing says when the accessible reserve is short, and the reserve is bounded and recorded', () => {
  const store = standalone()
  store.navigate('housing')
  assert.match(page(store), /so the reserve is short by 2/)
  assert.doesNotMatch(page(store), /S1\d{6}/)
  for (const bad of [{ accessibleReserveBeds: -1 }, { accessibleReserveBeds: 11 }, { accessibleReserveBeds: 1.5 }, { accessibleReserveBeds: Number.NaN }]) {
    assert.equal(store.setHousingRule(bad).code, 'HOUSING_RULE_REJECTED', JSON.stringify(bad))
  }
  const before = store.getState().ledger.length
  assert.equal(store.setHousingRule({ accessibleReserveBeds: 2 }).changed, false)
  assert.equal(store.getState().ledger.length, before, 'no change, no record')
  assert.equal(store.setHousingRule({ accessibleReserveBeds: 0 }).changed, true)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.housing_reserve_changed')
  assert.doesNotMatch(page(store), /The reserve is short/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  assert.equal(as(store, 'dining-manager').setHousingRule({ accessibleReserveBeds: 5 }).code, 'POLICY_DENIED')
})

test('the dining manager sets a bounded pace tolerance, and the summary is counts only', () => {
  const store = as(standalone(), 'dining-manager')
  assert.match(page(store), /fewer than 5|\d/)
  assert.doesNotMatch(page(store), /S1\d{6}/)
  for (const bad of [{ paceTolerancePct: 4 }, { paceTolerancePct: 41 }, { paceTolerancePct: 7.5 }]) {
    assert.equal(store.setDiningRule(bad).code, 'DINING_RULE_REJECTED', JSON.stringify(bad))
  }
  assert.equal(store.setDiningRule({ paceTolerancePct: 15 }).changed, false)
  assert.equal(store.setDiningRule({ paceTolerancePct: 25 }).changed, true)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.dining_pace_changed')
  assert.match(page(store), /more than 25%/)
  assert.equal(as(store, 'parking-manager').setDiningRule({ paceTolerancePct: 10 }).code, 'POLICY_DENIED')
})

test('the parking manager sets what crowded means, and the lots follow', () => {
  const store = as(standalone(), 'parking-manager')
  assert.match(page(store), /North Garage/)
  assert.match(page(store), /sample reading/)
  const crowdedAt = (pct) => { store.setParkingRule({ crowdedPct: pct }); return (page(store).match(/Crowded/g) || []).length }
  assert.ok(crowdedAt(70) >= crowdedAt(100))
  for (const bad of [{ crowdedPct: 69 }, { crowdedPct: 101 }, { crowdedPct: 85.5 }]) {
    assert.equal(store.setParkingRule(bad).code, 'PARKING_RULE_REJECTED', JSON.stringify(bad))
  }
  assert.equal(store.getState().ledger.at(-1).action, 'policy.parking_crowded_changed')
  assert.equal(as(store, 'safety-responder').setParkingRule({ crowdedPct: 80 }).code, 'POLICY_DENIED')
})

test('the safety brief is counts only, and the escalation window is bounded and recorded', () => {
  const store = as(standalone(), 'safety-responder')
  assert.doesNotMatch(page(store), /SIM-|E\d{5}|S1\d{6}|Slip/)
  assert.match(page(store), /restricted record/)
  for (const bad of [{ escalateAfterHours: 0 }, { escalateAfterHours: 73 }, { escalateAfterHours: 2.5 }]) {
    assert.equal(store.setSafetyRule(bad).code, 'SAFETY_RULE_REJECTED', JSON.stringify(bad))
  }
  assert.equal(store.setSafetyRule({ escalateAfterHours: 24 }).changed, false)
  assert.equal(store.setSafetyRule({ escalateAfterHours: 12 }).changed, true)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.safety_escalation_changed')
  assert.match(page(store), /12 hours or more overdue/)
  assert.equal(as(store, 'housing-coordinator').setSafetyRule({ escalateAfterHours: 6 }).code, 'POLICY_DENIED')
})

test('an announcement goes to student affairs, who decide it; the moderator cannot', () => {
  const store = as(standalone(), 'events-moderator')
  const sent = store.draftAnnouncement(draft)
  assert.equal(sent.ok, true)
  assert.equal(store.draftAnnouncement(draft).code, 'ANNOUNCEMENT_REQUESTED')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Mine').code, 'POLICY_DENIED')
  const proposal = store.getState().proposals.find((item) => item.id === sent.proposalId)
  assert.equal(proposal.approverRole, 'student-affairs')
  assert.equal(proposal.impact['people reached'], 183)
  assert.equal(proposal.impact['screening result'], 'none')
  assert.match(page(store), /Awaiting a decision/)
  as(store, 'student-affairs')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Fine to send').ok, true)
  as(store, 'events-moderator')
  store.navigate('announcements')
  assert.match(page(store), /Approved to publish/)
})

test('a screening hit raises attention on the request without blocking it', () => {
  const store = as(standalone(), 'events-moderator')
  const sent = store.draftAnnouncement({ title: 'Notice', body: 'This hallway is unsafe', audience: 'all-students' })
  assert.equal(sent.ok, true)
  const proposal = store.getState().proposals.find((item) => item.id === sent.proposalId)
  assert.equal(proposal.impact['screening result'], 'low')
  assert.match(proposal.rationale.join(' '), /unsafe/)
  assert.equal(proposal.impact['people reached'], 400)
})

test('an invalid announcement is stopped before it is sent', () => {
  const store = as(standalone(), 'events-moderator')
  for (const bad of [{}, { ...draft, title: '' }, { ...draft, body: 'x'.repeat(501) }, { ...draft, audience: 'staff' }]) {
    assert.equal(store.draftAnnouncement(bad).code, 'ANNOUNCEMENT_REJECTED', JSON.stringify(bad).slice(0, 40))
  }
  assert.equal(store.getState().announcements.length, 0)
  assert.equal(as(store, 'student-affairs').draftAnnouncement(draft).code, 'POLICY_DENIED')
})

test('draft events are counted for the moderator and are not listed for students', () => {
  const store = as(standalone(), 'events-moderator')
  store.navigate('events')
  assert.match(page(store), /Draft: 2/)
  assert.match(page(store), /A draft is not shown to students/)
})

test('forms appear only for the role that may use them', () => {
  const store = standalone()
  store.navigate('housing')
  assert.match(page(store), /data-form="housing-rule"/)
  assert.doesNotMatch(page(as(store, 'dining-manager').navigate('dining') && store), /data-form="housing-rule"/)
  assert.match(page(store), /data-form="dining-rule"/)
  assert.match(page(as(store, 'events-moderator')), /data-form="announcement"/)
  assert.doesNotMatch(page(as(store, 'student-affairs').navigate('announcements') && store), /data-form="announcement"/)
})

test('changes are paused while the audit record is unverified', () => {
  const store = createHost({ modules: [...modules, operationsModule], clock })
  assert.equal(as(store, 'admin').injectFault().ok, true)
  assert.equal(as(store, 'housing-coordinator').setHousingRule({ accessibleReserveBeds: 3 }).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'dining-manager').setDiningRule({ paceTolerancePct: 20 }).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'parking-manager').setParkingRule({ crowdedPct: 80 }).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'safety-responder').setSafetyRule({ escalateAfterHours: 6 }).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'events-moderator').draftAnnouncement(draft).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'housing-coordinator').setRoommateRule({ minScore: 70 }).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'parking-manager').setFineRule({ lateAfterDays: 20 }).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'safety-responder').setDisclosureRule({ validHours: 24 }).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'events-moderator').setModerationRule({ reviewAfterReports: 5 }).code, 'LEDGER_INTEGRITY')
})

test('the new campus settings are bounded, owned and recorded', () => {
  const store = standalone()
  assert.equal(store.getState().roommateRule.minScore, 60)
  assert.equal(store.getState().fineRule.lateAfterDays, 30)
  assert.equal(store.getState().disclosureRule.validHours, 72)
  assert.equal(store.getState().moderationRule.reviewAfterReports, 3)
  const cases = [
    ['housing-coordinator', 'setRoommateRule', 'minScore', [39, 91, 60.5], 75, 'ROOMMATE_RULE_REJECTED', 'policy.roommate_minimum_changed'],
    ['parking-manager', 'setFineRule', 'lateAfterDays', [6, 91, 10.5], 14, 'FINE_RULE_REJECTED', 'policy.fine_late_changed'],
    ['safety-responder', 'setDisclosureRule', 'validHours', [0, 169, 1.5], 48, 'DISCLOSURE_RULE_REJECTED', 'policy.disclosure_window_changed'],
    ['events-moderator', 'setModerationRule', 'reviewAfterReports', [0, 11, 2.5], 5, 'MODERATION_RULE_REJECTED', 'policy.moderation_threshold_changed'],
  ]
  for (const [role, action, field, bad, good, code, event] of cases) {
    as(store, role)
    for (const value of bad) assert.equal(store[action]({ [field]: value }).code, code, `${action} ${value}`)
    assert.equal(store[action]({ [field]: good }).changed, true)
    assert.equal(store.getState().ledger.at(-1).action, event)
    assert.equal(store[action]({ [field]: good }).changed, false)
    assert.equal(as(store, 'dining-manager')[action]({ [field]: good }).code, 'POLICY_DENIED')
  }
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('housing, parking and safety show the new answers as counts only, labelled as samples', () => {
  const store = standalone()
  store.navigate('housing')
  assert.match(page(store), /Roommate matches/)
  assert.match(page(store), /Repair crews on/)
  assert.match(page(store), /Sample records for demonstration/)
  assert.doesNotMatch(page(store), /sample-\d|job-\d/)
  store.setRoommateRule({ minScore: 90 })
  assert.match(page(store), /Minimum to match<\/dt><dd>90/)
  as(store, 'parking-manager')
  assert.match(page(store), /Gate check/)
  assert.match(page(store), /different kind of lot/)
  assert.match(page(store), /\$100\.00/)
  assert.doesNotMatch(page(store), /sample-\d|cit-\d/)
  store.setFineRule({ lateAfterDays: 90 })
  assert.match(page(store), /Late \(past 90 days\)<\/dt><dd>0/)
  as(store, 'safety-responder')
  assert.match(page(store), /Disclosure requests/)
  assert.doesNotMatch(page(store), /inc-\d|sample-staff/)
})

test('reported posts are counted without naming reporters, for the moderator and student affairs', () => {
  const store = as(standalone(), 'events-moderator')
  store.navigate('moderation')
  assert.match(page(store), /Reported posts/)
  assert.match(page(store), /data-form="moderation-rule"/)
  assert.doesNotMatch(page(store), /r-\d|reporter[A-Z]/)
  assert.match(page(store), /Urgent/)
  store.setModerationRule({ reviewAfterReports: 4 })
  assert.doesNotMatch(page(store), /data-report="msg-1"/)
  as(store, 'student-affairs')
  store.navigate('moderation')
  assert.match(page(store), /Reported posts/)
  assert.doesNotMatch(page(store), /data-form="moderation-rule"/)
})

test('the package writes nothing to the page directly and holds no colour values', () => {
  for (const name of readdirSync(new URL('.', import.meta.url)).filter((file) => file.endsWith('.js') && !file.endsWith('.test.js'))) {
    const src = readFileSync(new URL(name, import.meta.url), 'utf8')
    assert.ok(!/\.innerHTML\s*=/.test(src), `${name} writes innerHTML`)
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(src.replace(/\/\/.*$/gm, '')), `${name} holds a colour`)
  }
})
