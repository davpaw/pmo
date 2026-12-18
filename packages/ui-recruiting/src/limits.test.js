import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { CAMPAIGN_MESSAGES } from './campaign-copy.js'
import { LIMITS_MESSAGES } from './limits-copy.js'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from './index.js'

// Step 8.22.4: the approver's Targets screen is the approval limit, with its unit, ceiling, history, effect and a confirmed raise.
const clock = () => new Date('2026-10-18T14:00:00Z')
const modules = [recruitingModule, enrollmentManagerModule, talentLeadModule]
const demo = (language = 'en-US', role = 'enrollment-manager') => { const store = createHost({ modules, clock, preferences: { language, locale: language } }); store.setRole(role); store.navigate('targets'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
// What the screen no longer carries is asked for, and the assistant answers it (step 8.2.40).
const said = (store, text) => { store.ask(text); const a = store.getState().answer; return [a.title, ...(a.lines ?? [])].join('\n') }
// The screen only: the tour text after it is the module's own and not part of this step.
const screen = (store) => { const out = page(store); const from = out.indexOf('data-approval-limits'); return out.slice(from, out.indexOf('</table>', out.indexOf('data-limit-table', from))) }
const kindOf = (store, id = 'student') => store.getState().targetKinds.find((kind) => kind.id === id)
const campaign = (store, channel, name) => { store.setRole('recruiter'); const result = store.createCampaign('student', { name, channel, subject: 'Visit us', body: 'Come and see the campus and meet the team.' }); assert.equal(result.ok, true); store.setRole('enrollment-manager'); store.navigate('targets'); return result }

test('both languages have the same limit messages, and every domain error code has words', () => {
  assert.deepEqual(Object.keys(LIMITS_MESSAGES['es-US']).sort(), Object.keys(LIMITS_MESSAGES['en-US']).sort())
  for (const language of ['en-US', 'es-US']) for (const id of Object.keys(LIMITS_MESSAGES[language])) assert.equal(CAMPAIGN_MESSAGES[language][id], LIMITS_MESSAGES[language][id])
  for (const code of ['AUTOSEND_INVALID', 'LIMIT_AUTOSEND', 'FIELD_LOCKED', 'NOT_FOUND', 'OTHER']) assert.ok(LIMITS_MESSAGES['en-US'][`limit.error.${code}`] && LIMITS_MESSAGES['es-US'][`limit.error.${code}`], code)
})

test('the unit is stated and the maximum is enforced and explained', () => {
  const store = demo()
  const out = screen(store)
  assert.match(out, /<h1[^>]*>Targets: approval limits/)
  assert.match(out, /Most allowed<\/dt><dd>500 people/)
  const said1 = said(store, 'What is the approval limit for this kind?')
  assert.match(said1, /people reached per campaign/)
  assert.match(said1, /The most allowed for this kind is 500/)
  assert.match(out, /name="autoSendBelow" type="number"[^>]*max="500"/)
  for (const bad of [501, -1, 'abc', '', 2.5]) {
    const result = store.requestLimit('student', bad)
    assert.equal(result.ok, false, String(bad))
    assert.equal(kindOf(store).autoSendBelow, 200)
  }
  assert.match(screen(store), /Enter a whole number from 0 to 500/)
  assert.doesNotMatch(screen(store), /Send without approval below a whole number/)
})

test('the last change, who made it and the 90-day counts above and below the limit are shown', () => {
  const store = demo()
  assert.match(said(store, 'Show the limit history'), /has not been changed since the session started/)
  campaign(store, 'email', 'Big one'); campaign(store, 'sms', 'Small one')
  const out = said(store, 'Show the limit history')
  assert.match(out, /1 campaign reached the limit and went to you/)
  assert.match(out, /1 campaign was below the limit and could be sent by the recruiter/)
  assert.equal(store.requestLimit('student', 150).ok, true)
  assert.equal(kindOf(store).autoSendBelow, 150)
  const after = said(store, 'Show the limit history')
  assert.match(after, /200 to 150 by Noor Haddad on Oct 18, 2026/)
  assert.match(screen(store), /data-kind="student"[\s\S]*?150 people/)
})

test('raising the limit asks for confirmation, changes nothing until confirmed, and is audited', () => {
  const store = demo()
  const result = store.requestLimit('student', 300)
  assert.deepEqual([result.ok, result.needsConfirmation], [true, true])
  assert.equal(kindOf(store).autoSendBelow, 200)
  const out = screen(store)
  assert.match(out, /role="alertdialog"/); assert.match(out, /Raise the limit for Student\?/); assert.match(out, /from 200 to 300/)
  assert.match(out, /data-action="confirm-limit"/); assert.match(out, /data-action="cancel-limit"/)
  store.cancelLimit()
  assert.equal(kindOf(store).autoSendBelow, 200); assert.doesNotMatch(screen(store), /role="alertdialog"/)
  store.requestLimit('student', 300)
  assert.equal(store.confirmLimit().ok, true)
  assert.equal(kindOf(store).autoSendBelow, 300)
  const entry = store.getState().ledger.find((item) => item.action === 'policy.limit_raised')
  assert.match(entry.summary, /approval limit 200 to 300, raise confirmed/)
  assert.match(store.getState().flash.text, /approval limit raised/)
  assert.equal(store.confirmLimit().ok, false)
})

test('lowering the limit needs no confirmation and is audited', () => {
  const store = demo()
  const result = store.requestLimit('student', 100)
  assert.equal(result.needsConfirmation, undefined)
  assert.equal(kindOf(store).autoSendBelow, 100)
  assert.match(store.getState().ledger.find((item) => item.action === 'policy.target_configured').summary, /approval limit 200 to 100/)
})

test('the effect of a number on today’s audiences is shown before saving, and nothing changes', () => {
  const store = demo()
  assert.match(screen(store), /data-limit-whatif[\s\S]*?Needs your approval/)
  assert.equal(store.previewLimit('student', 400).ok, true)
  const out = screen(store)
  assert.match(out, /At 400/)
  assert.match(out, /data-channel="email"[\s\S]*?356[\s\S]*?Needs your approval[\s\S]*?The recruiter may send/)
  assert.match(out, /data-channel="sms"[\s\S]*?161[\s\S]*?The recruiter may send[\s\S]*?The recruiter may send/)
  assert.equal(kindOf(store).autoSendBelow, 200)
  assert.equal(store.getState().ledger.some((item) => item.action.startsWith('policy.')), false)
  assert.equal(store.previewLimit('student', 900).ok, false)
})

test('the assistant suggests a limit from campaigns approved unchanged and the approver still decides', () => {
  const store = demo()
  assert.match(said(store, 'Suggest a limit'), /no past campaigns for this kind yet/)
  const { proposalId } = campaign(store, 'email', 'Approved one')
  assert.equal(store.decide(proposalId, 'approve', 'Looks right').ok, true)
  const out = said(store, 'Suggest a limit')
  assert.match(out, /Campaigns of up to 356 people were approved without changes 1 time/)
  assert.match(out, /A limit of 357/)
  assert.match(out, /Draft reason: raised from 200 to 357 because 1 campaign of up to 356 people were approved unchanged/)
  assert.equal(kindOf(store).autoSendBelow, 200)
})

test('only the approver of a kind changes its limit', () => {
  const store = demo()
  store.setRole('recruiter')
  assert.equal(store.requestLimit('student', 100).code, 'POLICY_DENIED')
  assert.equal(store.previewLimit('student', 100).code, 'POLICY_DENIED')
  store.setRole('talent-lead'); store.navigate('targets')
  assert.equal(store.requestLimit('student', 100).code, 'POLICY_DENIED')
  assert.match(screen(store), /Approved by the Enrollment manager\. Read only/)
  store.selectTarget('staff')
  assert.match(screen(store), /Most allowed<\/dt><dd>Every campaign needs approval/)
  assert.match(said(store, 'What is the approval limit for this kind?'), /This kind always needs approval/)
  assert.match(screen(store), /name="autoSendBelow"[^>]*disabled/)
})

test('every kind is in one table with its limit; the ceiling and approver are in the answer', () => {
  const out = screen(demo())
  const rows = out.match(/<tr data-kind="/g) ?? []
  assert.equal(rows.length, 5)
  assert.match(out, /data-kind="student"[\s\S]*?Student[\s\S]*?Yours[\s\S]*?200 people/)
  assert.match(out, /data-kind="staff"[\s\S]*?Every campaign needs approval/)
  assert.doesNotMatch(out, /data-kind="staff"[\s\S]*?Yours/)
  assert.doesNotMatch(out, /\[object Object\]|undefined|NaN/)
})

test('Spanish shows the screen in Spanish, with numbers and dates for the locale', () => {
  const store = demo('es-US')
  campaign(store, 'email', 'Grande')
  store.requestLimit('student', 150)
  store.requestLimit('student', 300)
  const out = screen(store), said2 = said(store, 'Mostrar el límite')
  assert.match(out, /Destinatarios: límites de aprobación/); assert.match(said2, /personas alcanzadas por campaña/)
  assert.match(said2, /El máximo permitido para este tipo es 500/); assert.match(out, /Guardar límite/); assert.match(out, /Ver primero el efecto/)
  assert.match(out, /¿Aumentar el límite de Student\?/); assert.match(said2, /De 200 a 150 por Noor Haddad el 18 oct 2026/)
  assert.match(said2, /1 campaña llegó al límite/); assert.match(out, /Suyo/)
  assert.doesNotMatch(out, /approval limit|people reached|Keep the current limit|Show the effect/)
  store.cancelLimit(); store.requestLimit('student', 501)
  assert.match(screen(store), /Escriba un número entero de 0 a 500/)
})
