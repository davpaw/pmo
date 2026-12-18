import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_ASKS, MAX_EXPLAIN_WORDS, asksFor, boxesFor, budgetViolations, createHost, measureScreen, renderAppHtml } from '@highered/ui-kernel'
import { audienceOf, pipelineOf } from './data.js'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from './index.js'
import { approverAsks, recruiterAsks } from './recruiting-asks.js'

// Step 8.2.40: the text budget, the asks, the answer and change boxes and the page explanations of the recruiting roles.
// Owner approved prototype 8.2.40 on 2026-12-17; the screens are built to match it.
const clock = () => new Date('2026-10-18T14:00:00Z')
const modules = [recruitingModule, enrollmentManagerModule, talentLeadModule]
const demo = (language = 'en-US', role = 'recruiter', route) => { const store = createHost({ modules, clock, preferences: { language, locale: language } }); store.setRole(role); if (route) store.navigate(route); return store }
const SCREENS = [['recruiter', 'pipeline'], ['recruiter', 'campaigns'], ['recruiter', 'targets'], ['recruiter', 'cohorts'], ['enrollment-manager', 'inbox'], ['enrollment-manager', 'targets'], ['talent-lead', 'inbox'], ['talent-lead', 'targets']]
const said = (store, text) => { store.ask(text); const a = store.getState().answer; return [a.title, ...(a.lines ?? [])].join('\n') }

for (const language of ['en-US', 'es-US']) {
  test(`every screen of the package is within the text budget in the default state (${language})`, () => {
    for (const [role, route] of SCREENS) {
      const store = demo(language, role, route)
      const m = measureScreen(store.getState(), store.meta)
      assert.deepEqual(budgetViolations(m), [], `${role} ${route}`)
      assert.ok(m.totalWords > 0 && m.titleWords <= 6, `${role} ${route}`)
    }
  })

  test(`the budget also holds for each target kind on the pipeline and the targets screens (${language})`, () => {
    for (const [role, route] of [['recruiter', 'pipeline'], ['recruiter', 'targets'], ['enrollment-manager', 'targets'], ['talent-lead', 'targets']]) {
      const store = demo(language, role, route)
      for (const kind of store.getState().targetKinds) { store.selectTarget(kind.id); assert.deepEqual(budgetViolations(measureScreen(store.getState(), store.meta)), [], `${role} ${route} ${kind.id}`) }
    }
  })
}

test('each removed explanation is returned by About this page, in both languages, and each role keeps a short list of asks', () => {
  for (const [language, marker] of [['en-US', { pipeline: /counted once/, campaigns: /approved sections and media/, targets: /group of people your campaigns can reach/, cohorts: /Describe a group of people in words/ }], ['es-US', { pipeline: /se cuenta una vez/, campaigns: /secciones y archivos aprobados/, targets: /grupo de personas al que pueden llegar/, cohorts: /Describa con palabras/ }]]) {
    for (const route of ['pipeline', 'campaigns', 'targets', 'cohorts']) {
      const store = demo(language, 'recruiter', route)
      store.ask(language === 'en-US' ? 'About this page' : 'Acerca de esta página')
      assert.match(renderAppHtml(store.getState(), store.meta), marker[route], `${language} ${route}`)
    }
  }
  for (const route of ['inbox', 'targets']) for (const role of ['enrollment-manager', 'talent-lead']) {
    const store = demo('en-US', role, route); store.ask('About this page')
    assert.match(renderAppHtml(store.getState(), store.meta), route === 'inbox' ? /recorded in the audit trail/ : /number of people a campaign may reach/, `${role} ${route}`)
  }
  for (const asks of [recruiterAsks, approverAsks]) assert.ok(asks.length >= 1 && asks.length <= MAX_ASKS)
  for (const module of modules) for (const route of module.routes) for (const text of [...Object.values(route.explain.messages)]) assert.ok(text.split(/\s+/).length <= MAX_EXPLAIN_WORDS)
})

test('the recruiter sees boxes only for the screen they are about, each with at most three figures from the module records', () => {
  const store = demo('en-US', 'recruiter', 'pipeline')
  const boxes = boxesFor(store.getState(), store.meta)
  assert.deepEqual(boxes.map((box) => box.id), ['pipeline', 'stuck', 'left', 'start'])
  for (const box of boxes) assert.ok(box.values.length >= 1 && box.values.length <= 3, box.id)
  const kind = store.getState().targetKinds[0], funnel = pipelineOf(kind), audience = audienceOf(kind, kind.channels[0])
  const by = Object.fromEntries(boxes.map((box) => [box.id, Object.fromEntries(box.values.map((item) => [item.label, item.value]))]))
  assert.equal(by.pipeline['In the funnel'], String(funnel.total)); assert.equal(by.pipeline['Can be contacted'], String(audience.size))
  assert.deepEqual([by.stuck.Inquiry, by.stuck.Engaged, by.stuck.Applied], funnel.stages.map((stage) => String(stage.count)))
  assert.equal(by.left.Duplicates, String(audience.excludedDuplicates)); assert.equal(by.left['Not agreed'], String(audience.excludedNoConsent))
  assert.equal(by.start.Approval, 'Needed'); assert.equal(boxes.find((box) => box.id === 'start').kind, 'change')
  store.selectTarget('professor')
  const professor = boxesFor(store.getState(), store.meta)
  assert.equal(professor.some((box) => box.id === 'stuck'), false, 'a kind with no inquiry and applied stages has no stuck box')
  assert.equal(professor.find((box) => box.id === 'start').values.find((item) => item.label === 'Approval').value, 'Needed')
  for (const [route, ids] of [['campaigns', ['status']], ['targets', ['settings']], ['cohorts', ['cohorts']]]) { store.navigate(route); assert.deepEqual(boxesFor(store.getState(), store.meta).map((box) => box.id), ids, route) }
})

test('the campaign status box counts the recruiter\'s campaigns and the cohorts box counts published cohorts', () => {
  const store = demo('en-US', 'recruiter', 'campaigns')
  const value = (id, label) => boxesFor(store.getState(), store.meta).find((box) => box.id === id).values.find((item) => item.label === label).value
  assert.equal(value('status', 'Campaigns'), '0')
  assert.equal(store.createCampaign('student', { name: 'Big', channel: 'email', subject: 'Visit us', body: 'Come and see the campus and meet the team.' }).ok, true)
  assert.equal(store.createCampaign('student', { name: 'Small', channel: 'sms', subject: 'Visit us', body: 'Come and see the campus and meet the team.' }).ok, true)
  assert.equal(value('status', 'Campaigns'), '2'); assert.equal(value('status', 'Awaiting approval'), '1'); assert.equal(value('status', 'Ready to send'), '1')
  assert.match(said(store, 'What is the status of my campaigns?'), /2 campaigns: 1 awaiting approval, 1 ready to send/)
  store.navigate('cohorts')
  assert.equal(value('cohorts', 'Published'), '0')
  store.previewCohort({ domain: 'recruiting', prompt: 'show international prospects from website source', fields: 'id, territory' })
  assert.equal(store.publishCohort({ name: 'Intl cohort' }).ok, true)
  assert.equal(value('cohorts', 'Published'), '1'); assert.equal(value('cohorts', 'Latest'), 'Intl cohort')
  assert.match(said(store, 'Which cohorts are published?'), /Intl cohort/)
})

test('the approvers see the queue and the limit boxes, a change box adds no authority, and the roles keep their own grants', () => {
  const store = demo('en-US', 'enrollment-manager', 'inbox')
  const queue = boxesFor(store.getState(), store.meta)
  assert.deepEqual(queue.map((box) => box.id), ['queue']); assert.equal(queue[0].values[0].value, '1')
  store.navigate('targets')
  const limits = boxesFor(store.getState(), store.meta)
  assert.deepEqual(limits.map((box) => [box.id, box.kind]), [['limit', 'answer'], ['changeLimit', 'change']])
  assert.equal(limits[1].values.find((item) => item.label === 'Current limit').value, '200 people')
  const before = store.getState().targetKinds.find((kind) => kind.id === 'student').autoSendBelow
  const answer = said(store, 'Change the limit for this kind')
  assert.match(answer, /The approval limit for Student/)
  assert.equal(store.getState().targetKinds.find((kind) => kind.id === 'student').autoSendBelow, before, 'asking changes nothing; only the approver form changes the limit')
  assert.equal(store.requestLimit('student', 100).ok, true)
  // The recruiter holds no limit grant: the limit asks are not offered to that role at all.
  assert.deepEqual(asksFor(demo('en-US', 'recruiter', 'targets').getState(), demo().meta).asks.map((ask) => ask.id).filter((id) => /limit/i.test(id)), [])
})

test('every declared ask is answered by the module itself, in both languages, and nothing it names is a pill without a screen', () => {
  for (const [role, asks] of [['recruiter', recruiterAsks], ['enrollment-manager', approverAsks], ['talent-lead', approverAsks]]) {
    for (const language of ['en-US', 'es-US']) {
      const store = demo(language, role, role === 'recruiter' ? 'pipeline' : 'inbox')
      const offered = asksFor(store.getState(), store.meta).asks
      assert.equal(offered.length, asks.length, `${role} ${language} offers every ask its grants allow`)
      for (const ask of offered) {
        store.ask(ask.example, ask.context)
        const answer = store.getState().answer
        assert.ok(answer && !/^Try asking|^Pruebe/.test(answer.title ?? ''), `${role} ${language} ${ask.id}: ${answer?.title}`)
      }
    }
  }
})

test('the existing actions stay reachable: Start a campaign, the kind tabs, the panes and the approval limit form', () => {
  const store = demo('en-US', 'recruiter', 'pipeline')
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /data-action="start-campaign"/); assert.match(out, /data-action="select-target"/)
  store.navigate('campaigns')
  for (const pane of ['build', 'library', 'report']) { assert.equal(store.campaignPane(pane).ok, true); assert.match(renderAppHtml(store.getState(), store.meta), new RegExp(`data-action="campaign-pane" data-pane="${pane}"`)) }
  assert.equal(store.campaignPane('nowhere').ok, false)
  assert.match(renderAppHtml(store.getState(), store.meta), /data-governance-report/)
  store.filterLibrary({ channel: 'email' }); assert.equal(store.getState().campaignPane, 'library')
  const approver = demo('en-US', 'enrollment-manager', 'targets')
  assert.match(renderAppHtml(approver.getState(), approver.meta), /data-form="target-configure"/)
})
