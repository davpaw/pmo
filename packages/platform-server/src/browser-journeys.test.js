import test from 'node:test'
import assert from 'node:assert/strict'
import { collegeFixture, openBrowser, until } from './browser-journeys.test-support.mjs'

const database = process.env.HIGHERED_TEST_DATABASE_URL
test('real PostgreSQL browser journeys: student, advisor and registrar', { skip: !database && 'Set HIGHERED_TEST_DATABASE_URL; CI supplies its isolated PostgreSQL service.', timeout: 240000 }, async t => {
  const cleanup = []
  t.after(async () => {
    const errors = []
    for (const close of cleanup.reverse()) { try { await close() } catch (error) { errors.push(error) } }
    if (errors.length) throw new AggregateError(errors, 'Isolated browser fixture cleanup failed.')
  })
  const college = await collegeFixture(database, cleanup)
  const publish = async (entity, rows) => {
    const staged = await college.call('institution-admin', 'POST', '/v1/platform/imports', { entity, rows })
    assert.equal(staged.status, 201, `Seed college: stage ${entity}: ${JSON.stringify(staged.body.error || {})}`)
    const published = await college.call('data-steward', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { rationale: 'Independent review of isolated browser fixture inputs.' })
    assert.equal(published.status, 200, `Seed college: publish ${entity}: ${JSON.stringify(published.body.error || {})}`)
  }
  let seeded = false
  await t.test('Seed college: independently publish source records and assign the advisor', async () => {
    await publish('terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
    await publish('programs', [{ program_code: 'CS', title: 'Computer Science' }])
    await publish('courses', [{ course_code: 'CS 101', title: 'Browser Journey Computing', credits: '3', subject: 'CS' }])
    await publish('staff', ['advisor', 'registrar', 'catalog-manager'].map(role => ({ staff_id: `journey-${role}`, name: `Journey ${role}`, email: `${role}@example.test`, role })))
    await publish('sections', [{ term_code: 'F26', course_code: 'CS 101', section_code: '01', capacity: '30', meeting_days: 'MWF', start_time: '09:00', end_time: '09:50' }])
    await publish('students', [{ student_id: 'journey-student', first_name: 'Journey', last_name: 'Student', email: 'journey-student@example.test', program_code: 'CS', term_code: 'F26', status: 'active' }])
    await publish('enrollments', [{ student_id: 'journey-student', term_code: 'F26', course_code: 'CS 101', section_code: '01', status: 'enrolled' }])
    const assigned = await college.call('registrar', 'POST', '/v1/platform/assignments', { staffId: 'journey-advisor', studentIds: ['journey-student'] })
    assert.equal(assigned.status, 201)
    assert.equal(assigned.body.assignments.length, 1)
    const session = await college.call('advisor', 'GET', '/v1/platform/auth/session')
    assert.equal(session.status, 200)
    assert.equal(session.body.actor.id, 'journey-advisor')
    seeded = true
  })
  if (!seeded) return
  const browser = await openBrowser(cleanup)
  const executed = []
  const journeys = [
    { name: 'Student registration review', requester: 'student', reviewer: 'advisor', text: 'Request a prerequisite override', unit: 'highered.registration.override-request', owner: 'registration' },
    { name: 'Advisor academic-plan decision', requester: 'student', reviewer: 'advisor', text: 'Plan my next two terms', unit: 'highered.academics.academic-plan', owner: 'academics' },
    { name: 'Registrar catalog-source decision', requester: 'catalog-manager', reviewer: 'registrar', text: 'Review this catalog source', unit: 'highered.catalog.source-review', owner: 'catalog' },
  ]
  for (const journey of journeys) {
  await t.test(journey.name, async context => {
    let proposal
    const step = async (name, run) => {
      let passed = false
      await context.test(name, async () => {
        try { await run(); passed = true }
        catch (error) {
          let status
          try { status = college.diagnostics() } catch { status = { diagnostics: 'unavailable' } }
          throw new Error(`${error.message}; fixture status: ${JSON.stringify(status)}`, { cause: error })
        }
      })
      return passed
    }
    const form = () => `[data-form="api-decision"][data-id="${proposal.id}"]`
    const clickDecision = async decision => {
      await until(() => browser.evaluate(`Boolean(document.querySelector(${JSON.stringify(`${form()} button[value="${decision}"]`)}))`), `${journey.name}: ${decision} control`)
      await browser.evaluate(`(() => {const form=document.querySelector(${JSON.stringify(form())});form.querySelector('textarea').value='Reviewed the current college record and policy.';form.requestSubmit(form.querySelector('button[value="${decision}"]'));})()`)
    }
    if (!await step('Read the real college and submit a proposal through the browser', async () => {
      await browser.identity(college.origin, journey.requester)
      if (journey.requester === 'student') {
        const schedule = await college.call('student', 'GET', '/v1/registration/schedule')
        assert.equal(schedule.status, 200, JSON.stringify(schedule.body))
        assert.equal(schedule.body.data.credits, 3)
        assert.deepEqual(schedule.body.data.meetings.map(meeting => [meeting.id, meeting.courseId]), [['F26-CS101-01', 'CS101']])
        await browser.evaluate(`document.querySelector('[data-action="navigate"][data-route="schedule"]').click()`)
        try {
          await until(() => browser.evaluate(`Boolean(document.querySelector('[data-my-schedule] [data-class="CS101"]'))`), `${journey.name}: published schedule read`)
        } catch (error) {
          const shown = await browser.evaluate(`({ title:document.querySelector('h1')?.textContent, classes:[...document.querySelectorAll('[data-class]')].map(el=>el.dataset.class) })`)
          throw Error(`${error.message}; fixture screen: ${JSON.stringify(shown)}`)
        }
      }
      await until(() => browser.evaluate(`Boolean(document.querySelector('#intent-input'))`), `${journey.name}: request input`)
      await browser.evaluate(`document.querySelector('#intent-input').value=${JSON.stringify(journey.text)};document.querySelector('[data-form="ask"]').requestSubmit()`)
      await until(() => browser.evaluate(`Boolean(document.querySelector('[data-action="api-submit"]'))`), `${journey.name}: governed suggestion`)
      await browser.evaluate(`document.querySelector('[data-action="api-submit"]').click()`)
      proposal = await until(async () => {
        const response = await college.call(journey.requester, 'GET', '/v1/platform/proposals')
        return response.body.proposals?.find(record => record.workUnitIds?.includes(journey.unit) || record.steps?.some(step => step.workUnitId === journey.unit))
      }, `${journey.name}: persisted proposal`)
      assert.equal(proposal.status, 'awaiting_approval')
      assert.equal(college.ownerRows(journey.owner).some(row => row.proposalId === proposal.id), false, 'Submission is not execution.')
      assert.equal((await college.call(journey.requester, 'POST', `/v1/platform/proposals/${proposal.id}/approve`, { rationale: 'Self approval must fail.', baseRevision: proposal.revision })).status, 403)
    })) return
    if (!await step('An independent authorized reviewer approves in the real inbox', async () => {
      await browser.identity(college.origin, journey.reviewer)
      await clickDecision('approve')
      await until(() => browser.evaluate(`Boolean(document.querySelector(${JSON.stringify(`${form()} button[value="execute"]`)}))`), `${journey.name}: approved inbox refresh`)
      const detail = await college.call(journey.reviewer, 'GET', `/v1/platform/proposals/${proposal.id}`)
      assert.equal(detail.body.proposal.status, 'approved')
      assert.equal(college.ownerRows(journey.owner).some(row => row.proposalId === proposal.id), false, 'Approval alone must leave the owner record unchanged.')
    })) return
    if (!await step('Execution without verified recent MFA is refused in the browser', async () => {
      await browser.identity(college.origin, `${journey.reviewer}-no-mfa`)
      await clickDecision('execute')
      await until(() => browser.evaluate(`document.body.textContent.includes('STEP_UP_REQUIRED')`), `${journey.name}: MFA refusal`)
      assert.equal(college.ownerRows(journey.owner).some(row => row.proposalId === proposal.id), false)
    })) return
    await step('Verified MFA execution records exactly one owning-service result', async () => {
      await browser.identity(college.origin, journey.reviewer)
      await clickDecision('execute')
      await until(async () => (await college.call(journey.reviewer, 'GET', `/v1/platform/proposals/${proposal.id}`)).body.proposal?.status === 'executed', `${journey.name}: durable execution`)
      const rows = college.ownerRows(journey.owner).filter(row => row.proposalId === proposal.id)
      assert.equal(rows.length, 1)
      assert.equal(rows[0].workUnitId, journey.unit)
      assert.equal(rows[0].actorId, `journey-${journey.reviewer}`)
      assert.ok(rows[0].policyVersions.length)
      assert.ok(rows[0].approvedBy.some(approval => approval.actorId === `journey-${journey.reviewer}`))
      executed.push({ ...journey, proposalId: proposal.id, recordId: rows[0].id })
    })
  })
  if (!executed.some(item => item.unit === journey.unit)) return
  }
  await t.test('All three journeys survive a real server restart and reject replay', async () => {
    assert.equal(executed.length, 3)
    await college.restart()
    for (const journey of executed) {
      const detail = await college.call(journey.reviewer, 'GET', `/v1/platform/proposals/${journey.proposalId}`)
      assert.equal(detail.body.proposal.status, 'executed', journey.name)
      const replay = await college.call(journey.reviewer, 'POST', `/v1/platform/proposals/${journey.proposalId}/execute`, { rationale: 'A duplicate must not execute.', baseRevision: detail.body.proposal.revision })
      assert.notEqual(replay.status, 200, journey.name)
      assert.deepEqual(college.ownerRows(journey.owner).filter(row => row.proposalId === journey.proposalId).map(row => row.id), [journey.recordId], journey.name)
    }
    const status = college.diagnostics()
    assert.equal(status.statuses[429] ?? 0, 0, 'The fixture must respect the unchanged client rate limit.')
    assert.equal(status.policy.published, 1)
    assert.equal(status.policy.publicationFacts, 1)
    assert.equal(status.policy.storedReceiptMatches, true, 'Persisted policy must still match its publication receipt after restart.')
  })
})
