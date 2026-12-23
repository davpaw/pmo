import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { createSafetyService } from '@highered/safety'
import { renderSafety, safetyResponderModule, studentAffairsModule } from './index.js'
import { SAFETY_MESSAGES } from './safety-copy.js'
import { disclosureEffect, escalationDraft, escalationEffect, grantCounts, safetyHistory } from './safety-part.js'

// Step 8.14.25: plurals, open or closed apart from approved or requested, a link only for a named read, effects and confirmation, Spanish.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences, role = 'safety-responder') => { const store = createHost({ modules: [safetyResponderModule, studentAffairsModule], clock, preferences }); store.setRole(role); store.navigate('safety'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const rule = { escalateAfterHours: 24 }

test('plural labels are right in English and Spanish', () => {
  const en = page(open())
  assert.match(en, /Counseling · 2 fields/)
  assert.match(en, /Conduct office · 1 field</)
  assert.doesNotMatch(en, /1 fields/)
  assert.match(en, /Escalated \(24 hours or more overdue\)/)
  const es = page(open({ language: 'es-US', locale: 'es-US' }))
  assert.match(es, /Consejería · 2 campos/)
  assert.match(es, /Oficina de conducta · 1 campo</)
  assert.match(es, /Escalados \(24 horas o más de atraso\)/)
  const one = open(); one.setSafetyRule({ escalateAfterHours: 1 })
  assert.match(page(one), /Escalated \(1 hour or more overdue\)/)
})

test('open or closed is stated apart from approved or requested, with the grant expiry', () => {
  const out = page(open())
  assert.equal((out.match(/data-grant /g) || []).length, 3)
  assert.match(out, /Approved<[\s\S]*?Access open[\s\S]*?Open until [^<]*2026/)
  assert.match(out, /Closed: the grant ended [^<]*2026/)
  assert.match(out, /Requested[\s\S]*?Access closed[\s\S]*?no access until a person approves it\. Once approved it lasts 72 hours/)
  assert.deepEqual(grantCounts(), { open: 1, waiting: 1 })
  assert.match(out, /Open now: 1\. Waiting for approval: 1\./)
  assert.doesNotMatch(out, /inc-\d|sample-staff|SIM-|S1\d{6}/)
})

test('the restricted record link shows only for a role with a named read', () => {
  assert.match(page(open()), /<a href="\/v1\/safety\/disclosure-requests" data-restricted-record>/)
  const other = toHtml(renderSafety({ ...open().getState(), role: 'student-affairs' }))
  assert.doesNotMatch(other, /data-restricted-record|href=/)
  assert.match(other, /Only roles with a named read can open it/)
  assert.doesNotMatch(other, /data-form=|data-action="safety-ask"/)
  assert.match(other, /Only the safety responder changes these settings/)
})

test('an escalation setting shows its effect before it is staged, and nothing saves until Confirm', () => {
  assert.deepEqual(escalationEffect(rule, 6), { now: 0, next: 0 })
  assert.equal(disclosureEffect().open, 1)
  const store = open()
  assert.equal(store.previewSafetySetting('escalation', '6').ok, true)
  assert.match(page(store), /What 6 hours would change/)
  assert.match(page(store), /Escalated follow-ups would be 0, compared with 0 now\./)
  assert.equal(store.previewSafetySetting('escalation', '99').code, 'SAFETY_RULE_REJECTED')
  assert.equal(store.previewSafetySetting('disclosure', '12').ok, true)
  assert.match(page(store), /What 12 hours would change/)
  assert.match(page(store), /1 grant that is open keeps its current end time/)
  const ledger = store.getState().ledger.length
  assert.equal(store.stageSafetySetting('escalation', '6').staged, true)
  assert.match(page(store), /Change the escalation window to 6 hours\? Nothing changes until you confirm\./)
  assert.equal(store.getState().safetyRule.escalateAfterHours, 24)
  assert.equal(store.getState().ledger.length, ledger)
  assert.equal(store.confirmSafetySetting(false).cancelled, true)
  assert.equal(store.getState().safetyRule.escalateAfterHours, 24)
  store.stageSafetySetting('escalation', '6')
  assert.equal(store.confirmSafetySetting(true).changed, true)
  assert.equal(store.getState().safetyRule.escalateAfterHours, 6)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.safety_escalation_changed')
  assert.match(page(store), /Saved: an overdue follow-up is escalated after 6 hours\./)
  store.stageSafetySetting('disclosure', '12')
  assert.match(page(store), /Change how long a granted disclosure lasts to 12 hours\?/)
  assert.equal(store.confirmSafetySetting(true).changed, true)
  assert.equal(store.getState().disclosureRule.validHours, 12)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.disclosure_window_changed')
  assert.deepEqual(safetyHistory(store.getState().ledger).map((item) => [item.setting, item.from, item.to]), [['disclosure', 72, 12], ['escalation', 24, 6]])
  assert.match(page(store), /changed how long a disclosure lasts on .*: from 72 to 12 hours\./)
  assert.equal(store.stageSafetySetting('escalation', '6').changed, false)
  assert.equal(store.stageSafetySetting('escalation', '2.5').code, 'SAFETY_RULE_REJECTED')
  assert.equal(store.confirmSafetySetting(true).code, 'NO_PROPOSAL')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('the assistant answers from counts and suggests nothing when no shorter window escalates more', () => {
  const store = open()
  assert.equal(store.proposeSafetyChange().code, 'NO_QUESTION_OPEN')
  assert.equal(store.askSafety('other').code, 'UNKNOWN_TOPIC')
  assert.equal(store.askSafety('overdue').ok, true)
  assert.match(page(store), /Overdue follow-ups: fewer than 5\. Escalated after 24 hours: 0\./)
  assert.equal(escalationDraft(rule), null)
  assert.match(page(store), /No shorter window would escalate more, so no change is suggested\./)
  assert.doesNotMatch(page(store), /data-action="safety-propose"/)
  assert.match(page(store), /rule-based suggestion on this screen, not a model/)
  assert.equal(store.proposeSafetyChange().code, 'NO_SUGGESTION')
  assert.equal(store.getState().safetyRule.escalateAfterHours, 24)
  store.askSafety('grants')
  assert.match(page(store), /1 grant is open now and 1 request is waiting for a person to decide/)
  assert.match(page(store), /does not grant, extend or read them/)
  assert.equal(store.proposeSafetyChange().code, 'NO_QUESTION_OPEN')
  const other = open({}, 'student-affairs')
  assert.equal(other.askSafety('overdue').code, 'POLICY_DENIED')
  assert.equal(other.stageSafetySetting('escalation', '6').code, 'POLICY_DENIED')
  assert.equal(other.confirmSafetySetting(true).code, 'NO_PROPOSAL')
})

test('the suggested window is the highest shorter one that escalates more follow-ups', () => {
  const base = createSafetyService()
  const late = (hours) => ({ ...base.tables.incidents[0], status: 'open', followUpDueAt: new Date(Date.parse(base.asOf) - hours * 3600000).toISOString() })
  const service = createSafetyService({ meta: { id: base.dataset, asOf: base.asOf }, tables: { ...base.tables, incidents: [late(10), late(30)] } })
  assert.equal(escalationDraft({ escalateAfterHours: 48 }, service), 30)
  assert.equal(escalationDraft({ escalateAfterHours: 24 }, service), 10)
  assert.equal(escalationDraft({ escalateAfterHours: 10 }, service), null)
})

test('the screen says it dispatches nothing and sends emergencies to the emergency number', () => {
  assert.match(page(open()), /call your institution’s emergency number first\. Nothing on this screen dispatches help or decides an emergency\./)
  assert.match(page(open({ language: 'es-US', locale: 'es-US' })), /llame primero al número de emergencias de su institución/)
})

test('the screen reads in Spanish with every message present, in step with English', () => {
  const store = open({ language: 'es-US', locale: 'es-US' })
  store.askSafety('overdue'); store.previewSafetySetting('escalation', '6'); store.previewSafetySetting('disclosure', '12'); store.stageSafetySetting('escalation', '6')
  const out = page(store)
  assert.match(out, /Seguridad/)
  assert.match(out, /Gravedad alta/)
  assert.match(out, /Acceso cerrado/)
  assert.match(out, /Abierto hasta el/)
  assert.match(out, /Qué cambiaría con 6 horas/)
  assert.doesNotMatch(out, /disc\.|effect\.|assist\.|brief\./)
  const en = SAFETY_MESSAGES['en-US'], es = SAFETY_MESSAGES['es-US']
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  for (const key of Object.keys(en)) assert.deepEqual([...en[key].matchAll(/\{(\w+)(?=[,}])/g)].map((found) => found[1]).sort(), [...es[key].matchAll(/\{(\w+)(?=[,}])/g)].map((found) => found[1]).sort(), key)
})
