import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { operationsModule } from '@highered/ui-operations'
import { audienceOf, enrollmentManagerModule, patchFromFields, recruitingModule, talentLeadModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const modules = [recruitingModule, enrollmentManagerModule, talentLeadModule]
const standalone = () => createHost({ modules, clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }
const kindOf = (store, id) => store.getState().targetKinds.find((kind) => kind.id === id)
const campaignOf = (store, id) => store.getState().campaigns.find((item) => item.id === id)
const draft = (extra = {}) => ({ name: 'Autumn outreach', subject: 'Visit us this autumn', body: 'Come and see the campus and meet the team.', ...extra })

test('the recruiting module runs alone and opens on the pipeline', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'recruiter')
  assert.equal(store.getState().route, 'pipeline')
  assert.match(page(store), /Pipeline/)
  assert.deepEqual(store.getState().targetKinds.map((kind) => kind.id), ['student', 'international', 'medical', 'staff', 'professor'])
})

test('cohort builder route previews and publishes a governed cohort with stable id versioning', () => {
  const store = standalone()
  store.navigate('cohorts')
  const preview = store.previewCohort({
    domain: 'recruiting',
    prompt: 'show international prospects from website source',
    fields: 'id, territory, source, stage',
  })
  assert.equal(preview.ok, true)
  assert.ok(store.getState().cohortPreview?.count >= 0)
  assert.match(page(store), /Preview/)

  const first = store.publishCohort({ name: 'Intl website cohort' })
  const second = store.publishCohort({ name: 'Intl website cohort republish' })
  assert.equal(first.ok, true)
  assert.equal(second.ok, true)
  assert.equal(first.cohort.id, second.cohort.id)
  assert.equal(first.cohort.version, 1)
  assert.equal(second.cohort.version, 2)
  assert.match(page(store), /Published cohorts/)
})

test('cohort builder surfaces map coverage and missing-location notices explicitly', () => {
  const store = standalone()
  store.navigate('cohorts')
  assert.equal(store.previewCohort({ domain: 'reports', prompt: 'show fa26 term rows', fields: 'term, headcount, basis' }).ok, true)
  const out = page(store)
  assert.match(out, /<h3[^>]*>Map<\/h3>/)
  assert.match(out, /Without coordinates: \d+/)
  assert.match(out, /left off the map/)
})

test('every target kind renders on every screen, for the recruiter and each approver', () => {
  const store = standalone()
  for (const [role, routes] of Object.entries(store.meta.routes)) {
    as(store, role)
    for (const kind of store.getState().targetKinds) {
      store.selectTarget(kind.id)
      for (const route of routes) {
        store.navigate(route.id)
        assert.ok(!/undefined|\[object Object\]|NaN/.test(page(store)), `${role}/${route.id}/${kind.id}`)
      }
    }
  }
})

test('the pipeline follows the kind: students show admission stages, professors show hiring stages', () => {
  const store = standalone()
  assert.match(page(store), /Inquiry/)
  store.selectTarget('professor')
  assert.match(page(store), /Interview/)
  assert.doesNotMatch(page(store), /Inquiry/)
  assert.match(page(store), /Equal opportunity|EEO/)
})

test('duplicates and people who have not agreed are left out of every audience', () => {
  const store = standalone()
  for (const kind of store.getState().targetKinds) {
    for (const channel of kind.channels) {
      const audience = audienceOf(kind, channel)
      assert.equal(audience.matched - audience.excludedDuplicates - audience.excludedNoConsent, audience.size, `${kind.id}/${channel}`)
    }
  }
})

test('a campaign below the kind limit can be created and sent by the recruiter alone', () => {
  const store = standalone()
  const kind = kindOf(store, 'international')
  const audience = audienceOf(kind, 'email')
  assert.ok(audience.size > 0 && audience.size < kind.autoSendBelow)
  const made = store.createCampaign('international', draft())
  assert.equal(made.ok, true)
  assert.equal(made.proposalId, null)
  assert.equal(store.sendCampaign(made.campaignId).ok, true)
  assert.ok(campaignOf(store, made.campaignId).sentAt)
  assert.deepEqual(store.getState().ledger.slice(-2).map((entry) => entry.action), ['campaign.created', 'campaign.sent'])
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('a campaign that needs approval cannot send until the right approver decides', () => {
  const store = standalone()
  const made = store.createCampaign('medical', draft())
  assert.equal(made.ok, true)
  assert.equal(made.approval.approverRole, 'enrollment-manager')
  assert.equal(store.sendCampaign(made.campaignId).code, 'NOT_READY')
  assert.match(page(as(store, 'recruiter').navigate('campaigns') && store), /Awaiting approval/)

  assert.equal(store.decide(made.proposalId, 'approve', 'Looks fine').code, 'POLICY_DENIED', 'the recruiter cannot approve their own campaign')
  assert.equal(as(store, 'talent-lead').decide(made.proposalId, 'approve', 'Looks fine').code, 'POLICY_DENIED', 'the wrong approver cannot either')
  assert.equal(as(store, 'enrollment-manager').decide(made.proposalId, 'approve', 'Audience is right').ok, true)

  as(store, 'recruiter').navigate('campaigns')
  assert.match(page(store), /Ready to send/)
  assert.equal(store.sendCampaign(made.campaignId).ok, true)
  assert.ok(store.getState().ledger.some((entry) => entry.action === 'proposal.approved'))
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('a declined campaign never sends', () => {
  const store = standalone()
  const made = store.createCampaign('medical', draft())
  as(store, 'enrollment-manager')
  assert.equal(store.decide(made.proposalId, 'reject', 'Wrong audience').ok, true)
  as(store, 'recruiter').navigate('campaigns')
  assert.match(page(store), /Declined/)
  assert.equal(store.sendCampaign(made.campaignId).code, 'NOT_READY')
})

test('staff and professor campaigns always go to the talent lead', () => {
  const store = standalone()
  for (const id of ['staff', 'professor']) {
    const made = store.createCampaign(id, draft({ name: `${id} search` }))
    assert.equal(made.ok, true, id)
    assert.equal(made.approval.approverRole, 'talent-lead')
    assert.equal(as(store, 'enrollment-manager').decide(made.proposalId, 'approve', 'Not mine').code, 'POLICY_DENIED')
    assert.match(page(as(store, 'talent-lead')), new RegExp(`${id} search`, 'i'))
    assert.equal(store.decide(made.proposalId, 'approve', 'Posting is accurate').ok, true)
    as(store, 'recruiter')
  }
})

test('the channel must be one the kind allows', () => {
  const store = standalone()
  assert.equal(store.createCampaign('professor', draft({ channel: 'sms' })).code, 'CHANNEL_NOT_ALLOWED')
  assert.equal(store.createCampaign('medical', draft({ channel: 'sms' })).code, 'CHANNEL_NOT_ALLOWED')
  assert.equal(store.getState().campaigns.length, 0)
})

test('a message that breaks a rule is refused with the reason, and nothing is created', () => {
  const store = standalone()
  const before = store.getState().ledger.length
  store.navigate('campaigns')
  assert.equal(store.createCampaign('student', draft({ body: 'We guarantee admission to everyone who replies.' })).code, 'DRAFT_REJECTED')
  assert.ok(store.navigate('campaigns'))
  assert.match(page(store), /never promised/)
  assert.equal(store.createCampaign('professor', draft({ body: 'We want an energetic young team member.' })).code, 'DRAFT_REJECTED')
  assert.equal(store.getState().campaigns.length, 0)
  assert.equal(store.getState().ledger.length, before)
  assert.equal(store.createCampaign('student', draft({ name: '  ' })).code, 'CAMPAIGN_INVALID')
  assert.equal(store.createCampaign('student', draft({ subject: '' })).code, 'DRAFT_REJECTED')
})

test('the audience must still match what was approved when the campaign sends', () => {
  const store = standalone()
  const made = store.createCampaign('medical', draft())
  as(store, 'enrollment-manager')
  assert.equal(store.decide(made.proposalId, 'approve', 'Audience is right').ok, true)
  as(store, 'recruiter')
  assert.equal(store.configureTarget('medical', { filter: { majorAny: ['Health'] } }).ok, true)
  assert.equal(store.sendCampaign(made.campaignId).code, 'AUDIENCE_CHANGED')
  assert.equal(campaignOf(store, made.campaignId).sentAt, null)
})

test('the recruiter changes filters, channels and notices, and each change is recorded', () => {
  const store = standalone()
  const done = store.configureTarget('student', { channels: ['email'], notices: ['Unsubscribe link', 'Mailing address'], filter: { territory: 'Northeast' } })
  assert.equal(done.ok, true)
  assert.deepEqual(kindOf(store, 'student').channels, ['email'])
  const entry = store.getState().ledger.at(-1)
  assert.equal(entry.action, 'policy.target_configured')
  assert.match(entry.summary, /channels/)
  assert.equal(store.configureTarget('student', { channels: ['email'] }).ok, true)
    assert.equal(store.getState().ledger.filter((item) => item.action === 'policy.target_configured').length, 1)
})

test('the floors hold: no channel beyond the kind limit, no bad filter, no locked field', () => {
  const store = standalone()
  assert.equal(store.configureTarget('professor', { channels: ['email', 'sms'] }).code, 'TARGET_REJECTED')
  assert.equal(store.configureTarget('professor', { filter: { majorAny: ['Health'] } }).code, 'TARGET_REJECTED')
  assert.equal(store.configureTarget('professor', { limits: { channels: ['sms'], autoSendBelow: 500 } }).code, 'TARGET_REJECTED')
  assert.equal(store.configureTarget('professor', { privacy: { regimes: [], note: '' } }).code, 'TARGET_REJECTED')
  assert.deepEqual(kindOf(store, 'professor').channels, ['email'])
  assert.match(page(store.navigate('targets') && store), /cannot be changed|not a filter/)
})

test('only the approver of a kind changes its limit, within the ceiling', () => {
  const store = standalone()
  assert.equal(store.configureTarget('student', { autoSendBelow: 450 }).code, 'POLICY_DENIED', 'the recruiter cannot raise the limit')
  assert.equal(as(store, 'talent-lead').configureTarget('student', { autoSendBelow: 450 }).code, 'POLICY_DENIED', 'nor can the wrong approver')
  assert.equal(as(store, 'enrollment-manager').configureTarget('student', { autoSendBelow: 450 }).ok, true)
  assert.equal(kindOf(store, 'student').autoSendBelow, 450)
  assert.equal(store.configureTarget('student', { autoSendBelow: 501 }).code, 'TARGET_REJECTED', 'never above the ceiling')
  assert.equal(store.configureTarget('student', { autoSendBelow: Number.NaN }).code, 'TARGET_REJECTED')
  assert.equal(store.configureTarget('student', { label: 'Renamed' }).code, 'POLICY_DENIED', 'an approver changes only the limit')
  assert.equal(as(store, 'talent-lead').configureTarget('staff', { autoSendBelow: 5 }).code, 'TARGET_REJECTED', 'staff searches always need approval')
})

test('raising the limit lets a campaign through without approval; lowering it brings approval back', () => {
  const store = standalone()
  const size = audienceOf(kindOf(store, 'student'), 'email').size
  const first = store.createCampaign('student', draft({ name: 'Before' }))
  assert.equal(first.proposalId === null, size < 200)
  as(store, 'enrollment-manager')
  assert.equal(store.configureTarget('student', { autoSendBelow: size + 1 }).ok, true)
  as(store, 'recruiter')
  assert.equal(store.createCampaign('student', draft({ name: 'After' })).proposalId, null)
  as(store, 'enrollment-manager')
  assert.equal(store.configureTarget('student', { autoSendBelow: 0 }).ok, true)
  const third = as(store, 'recruiter').createCampaign('student', draft({ name: 'Strict' }))
  assert.ok(third.proposalId)
})

test('a new target kind starts strict, and only custom kinds can be removed', () => {
  const store = standalone()
  assert.equal(store.addTarget({ label: 'Alumni mentors', pool: 'prospects' }).ok, true)
  const added = kindOf(store, 'alumni-mentors')
  assert.equal(added.autoSendBelow, 0)
  assert.equal(added.preset, false)
  assert.equal(store.getState().activeKindId, 'alumni-mentors')
  assert.equal(store.createCampaign('alumni-mentors', draft()).approval.required, true)
  assert.equal(store.addTarget({ label: 'Alumni mentors', pool: 'prospects' }).code, 'TARGET_REJECTED', 'a duplicate id is refused')
  assert.equal(store.addTarget({ label: 'X', pool: 'nowhere' }).code, 'TARGET_REJECTED')
  assert.equal(store.removeTarget('medical').code, 'TARGET_REJECTED')
  assert.equal(store.removeTarget('alumni-mentors').ok, true)
  assert.equal(store.getState().activeKindId, 'student')
  assert.ok(kindOf(store, 'alumni-mentors') === undefined)
  assert.equal(as(store, 'enrollment-manager').addTarget({ label: 'Other', pool: 'prospects' }).code, 'POLICY_DENIED')
  assert.equal(store.removeTarget('alumni-mentors').code, 'POLICY_DENIED')
})

test('the target forms are read into the same changes the actions accept', () => {
  const kind = kindOf(standalone(), 'student')
  const patch = patchFromFields(kind, { label: ' Student ', summary: 'x', excludeTerritory: 'International, Abroad', majorAny: '', territory: '', source: 'Fair', 'channel-email': 'on', notices: 'One\n\n Two ' })
  assert.deepEqual(patch, { label: 'Student', summary: 'x', channels: ['email'], filter: { excludeTerritory: ['International', 'Abroad'], source: 'Fair' }, notices: ['One', 'Two'] })
  assert.deepEqual(patchFromFields(kind, { autoSendBelow: '120' }, 'limit'), { autoSendBelow: 120 })
  assert.ok(Number.isNaN(patchFromFields(kind, { autoSendBelow: '' }, 'limit').autoSendBelow))
  assert.deepEqual(patchFromFields(kindOf(standalone(), 'staff'), { track: 'staff', roleFamily: '' }, 'settings').filter, { track: 'staff' })
})

test('each role sees its own screen: the recruiter edits settings, an approver edits only the limit they own', () => {
  const store = standalone()
  store.navigate('targets')
  assert.match(page(store), /name="label"/)
  assert.doesNotMatch(page(store), /name="autoSendBelow"/)
  as(store, 'enrollment-manager').navigate('targets')
  assert.match(page(store), /name="autoSendBelow"/)
  assert.doesNotMatch(page(store), /name="label"/)
  store.selectTarget('staff')
  assert.doesNotMatch(page(store), /name="autoSendBelow"/, 'a kind decided by someone else is read-only')
  assert.match(page(as(store, 'talent-lead').navigate('targets') && store), /Every campaign needs approval/)
})

test('changes are paused while the audit record is unverified, and nothing is lost', () => {
  const store = createHost({ modules: [...modules, operationsModule], clock })
  const made = store.createCampaign('medical', draft())
  assert.equal(as(store, 'admin').injectFault().ok, true)
  as(store, 'recruiter')
  assert.equal(store.createCampaign('international', draft()).code, 'LEDGER_INTEGRITY')
  assert.equal(store.configureTarget('student', { channels: ['email'] }).code, 'LEDGER_INTEGRITY')
  assert.equal(store.sendCampaign(made.campaignId).code, 'LEDGER_INTEGRITY')
  assert.equal(store.getState().campaigns.length, 1)
  assert.match(page(store.navigate('campaigns') && store), /Changes are paused/)
})

test('an unknown id is refused, not guessed', () => {
  const store = standalone()
  assert.equal(store.selectTarget('nope').code, 'NOT_FOUND')
  assert.equal(store.sendCampaign('nope').code, 'NOT_FOUND')
  assert.equal(store.createCampaign('nope', draft()).code, 'NOT_FOUND')
  assert.equal(store.configureTarget('nope', {}).code, 'NOT_FOUND')
})

test('the package writes nothing to the page directly and holds no colour values', () => {
  for (const name of readdirSync(new URL('.', import.meta.url)).filter((file) => file.endsWith('.js') && !file.endsWith('.test.js'))) {
    const src = readFileSync(new URL(name, import.meta.url), 'utf8')
    assert.ok(!/\.innerHTML\s*=/.test(src), `${name} writes innerHTML`)
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(src.replace(/\/\/.*$/gm, '')), `${name} holds a colour value`)
  }
})

test('the funnel rows use the kernel bar-row grid so each bar has a visible track', () => {
  const store = standalone()
  const out = page(store)
  assert.ok((out.match(/<li class="bar-row"[^>]*><span>[^<]+<\/span><span class="bar-track"/g) || []).length >= 3)
  assert.doesNotMatch(out, /row--between"><span>Inquiry/)
})
