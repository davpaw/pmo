import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost } from './host.js'
import { renderAppHtml } from './shell.js'

// Step 8.1.9: typed, governed inputs for contextual reads in the shared intent flow.

const PARAMS = [
  { name: 'major', type: 'major', required: false, label: 'read.param.major' },
  { name: 'subject', type: 'subject', required: false, label: 'read.param.subject' },
  { name: 'accessReason', type: 'accessReason', required: false, label: 'read.param.accessReason' },
]
const SERVICE = { workUnitId: 'highered.programs.program-details', label: 'Inspect a program definition', effect: 'read', method: 'GET', path: '/v1/programs/program-details', parameters: PARAMS, parameterContract: '2026-12-08.contextual-read.v1' }
const PLAIN = { workUnitId: 'highered.academics.academic-plan', label: 'Show my plan', effect: 'read', method: 'GET', path: '/v1/academics/academic-plan' }
const module = { id: 'test', role: { id: 'viewer', landing: 'home', label: 'Viewer' }, routes: [{ id: 'home', label: 'Records' }], state: () => { throw Error('no seeds') }, platform: { roles: ['reader'], routes: { home: [] } } }
const response = (body, status = 200) => ({ status, json: async () => body })

/** A signed-in host. `service` is what the route answers; every call is recorded so a test can see what was sent. */
const rig = async ({ service = SERVICE, read = () => response({ data: { found: true, majorName: 'Theatre Arts, BA' } }), preferences } = {}) => {
  const calls = []
  const store = createHost({ modules: [module], ...(preferences ? { preferences } : {}), platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
    const u = new URL(url)
    calls.push({ method: options.method || 'GET', path: u.pathname + u.search })
    if (u.pathname.endsWith('session')) return response({ actor: { id: 'person-a', roles: ['reader'] } })
    if (u.pathname === '/v1/platform/ai/route') return response({ service, source: 'rules' })
    return read(u)
  } } })
  await store.ready
  return { store, calls }
}
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('a routed read with typed inputs shows labelled fields, and nothing is read until the person confirms', async () => {
  const { store, calls } = await rig()
  await store.ask('What does the theatre major require?')
  const html = page(store)
  assert.match(html, /<form data-form="read-inputs">/)
  assert.match(html, /<label for="read-input-major">Program name<\/label>/)
  assert.match(html, /maxlength="120"/)
  assert.ok(!calls.some((call) => call.path.startsWith('/v1/programs')), 'the suggestion alone read nothing')
})

test('labels and messages follow the language of the person', async () => {
  const { store } = await rig({ preferences: { language: 'es-US', locale: 'es-US' } })
  await store.ask('¿Qué requiere la especialidad de teatro?')
  assert.match(page(store), /Nombre del programa/)
  assert.match(page(store), /Deja un campo vacío/)
})

test('a confirmed read calls only the registered path with the declared inputs, and makes no write', async () => {
  const { store, calls } = await rig()
  await store.ask('theatre')
  const sent = await store.submitSuggestion({ major: 'Theatre Arts, BA' })
  assert.equal(sent.status, 200)
  const reads = calls.filter((call) => call.path.startsWith('/v1/programs'))
  assert.deepEqual(reads, [{ method: 'GET', path: '/v1/programs/program-details?major=Theatre%20Arts%2C%20BA' }])
  assert.ok(!calls.some((call) => call.method !== 'GET' && call.path !== '/v1/platform/ai/route'), 'no proposal or other write')
  assert.match(page(store), /Theatre Arts/)
})

test('invalid inputs are refused on the page without a request, and the field is named and marked', async () => {
  const { store, calls } = await rig()
  await store.ask('theatre')
  for (const values of [{ major: '<img src=x onerror=1>' }, { major: 'https://evil.example' }, { path: '/v1/platform/consent' }, { major: 'x'.repeat(130) }]) {
    const refused = await store.submitSuggestion(values)
    assert.equal(refused.code, 'READ_PARAMETER_INVALID')
  }
  assert.ok(!calls.some((call) => call.path.startsWith('/v1/programs')), 'nothing was requested')
  const html = page(store)
  assert.match(html, /aria-invalid="true"/)
  assert.match(html, /role="alert"/)
  assert.doesNotMatch(html, /evil\.example|onerror=1>/)
})

test('naming another person needs a stated reason before any request is made', async () => {
  const { store, calls } = await rig()
  await store.ask('theatre')
  const refused = await store.submitSuggestion({ subject: 'P-0001' })
  assert.deepEqual(refused.fields, [{ field: 'accessReason', code: 'READ_PARAMETER_REQUIRED' }])
  assert.ok(!calls.some((call) => call.path.startsWith('/v1/programs')))
  const ok = await store.submitSuggestion({ subject: 'P-0001', accessReason: 'Reviewing the application file' })
  assert.equal(ok.status, 200)
  assert.ok(calls.some((call) => call.path === '/v1/programs/program-details?accessReason=Reviewing%20the%20application%20file&subject=P-0001'))
})

test('the server refusal is shown truthfully and the unit is not treated as delivered', async () => {
  const { store } = await rig({ read: () => response({ error: { code: 'ROLE_REQUIRED', message: 'no' } }, 403) })
  await store.ask('theatre')
  await store.submitSuggestion({ major: 'Theatre Arts, BA' })
  assert.notEqual(store.getState().submission.status, 'loaded')
  assert.doesNotMatch(page(store), /Theatre Arts, BA\b.*found/)
})

test('a forged service path, or one that already carries a query, is never called', async () => {
  for (const path of ['/v1/programs/program-details?major=A&url=http://evil.example', 'https://evil.example/v1/x', '/other']) {
    const { store, calls } = await rig({ service: { ...SERVICE, path } })
    await store.ask('x')
    const result = await store.submitSuggestion({ major: 'Theatre Arts, BA' })
    assert.equal(result.code, 'INVALID_SERVICE', path)
    assert.ok(!calls.some((call) => call.path.includes('evil') || call.path === '/other'))
  }
})

test('an identity refresh clears the pending inputs and the result', async () => {
  const { store } = await rig()
  await store.ask('theatre')
  await store.submitSuggestion({ major: 'Theatre Arts, BA' })
  assert.match(page(store), /Theatre Arts/)
  await store.refresh()
  assert.equal(store.getState().suggestion, null)
  assert.equal(store.getState().submission, null)
  assert.doesNotMatch(page(store), /Theatre Arts, BA|read-inputs/)
})

test('a reply that arrives after the records were invalidated is ignored, and an identity change is refused while a read is in flight', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const { store } = await rig({ read: async () => { await gate; return response({ data: { found: true, majorName: 'LATE' } }) } })
  await store.ask('theatre')
  const pending = store.submitSuggestion({ major: 'Theatre Arts, BA' })
  assert.equal((await store.refresh()).code, 'BUSY')
  store.requireRecordRefresh()
  release()
  await pending
  assert.doesNotMatch(page(store), /LATE/)
})

test('a read with no declared inputs keeps its one-click flow and old behaviour', async () => {
  const { store, calls } = await rig({ service: PLAIN, read: () => response({ data: { found: true, plan: 'x' } }) })
  await store.ask('my plan')
  assert.doesNotMatch(page(store), /data-form="read-inputs"/)
  assert.match(page(store), /data-action="api-submit"/)
  await store.submitSuggestion()
  assert.ok(calls.some((call) => call.path === '/v1/academics/academic-plan'))
})

// Step 8.9.14: application status in the shared result area.
const STATUS = { workUnitId: 'highered.admissions.application-status', label: 'Check application status', effect: 'read', method: 'GET', path: '/v1/admissions/application-status', parameters: PARAMS.slice(1), parameterContract: '2026-12-08.contextual-read.v1' }
const APPLICATION = { found: true, applicationId: 'application-1', term: '2027FA', intendedMajor: 'Theatre Arts, BA', stage: 'in-review', submittedAt: '2026-11-02T15:00:00Z', documents: ['private-evidence-ref-1', 'private-evidence-ref-2'], decision: null, interview: { evidenceRef: 'private-interview-ref' } }

test('an application status is shown as a status, with only the fields that answer it, and offers no decision', async () => {
  const { store, calls } = await rig({ service: STATUS, read: () => response({ data: APPLICATION }) })
  await store.ask('What is the status of my application?')
  await store.submitSuggestion({})
  const html = page(store)
  assert.match(html, /data-read-status="application"/)
  assert.match(html, /ds-pill ds-pill--info[^>]*>In review</)
  assert.match(html, /2027FA/); assert.match(html, /Theatre Arts, BA/); assert.match(html, /Nov 2, 2026/)
  assert.match(html, /<dt>Documents received<\/dt><dd>2<\/dd>/)
  assert.ok(!/private-evidence-ref|private-interview-ref|application-1/.test(html), 'evidence references and ids are not shown')
  assert.ok(!/data-action="api-submit"|data-form="lifecycle-proposal"|<textarea/.test(html), 'no decision or proposal control')
  assert.deepEqual(calls.filter((call) => call.path.startsWith('/v1/admissions')), [{ method: 'GET', path: '/v1/admissions/application-status' }])
})

test('the status follows the language and says plainly when no application is on file', async () => {
  const es = await rig({ service: STATUS, read: () => response({ data: APPLICATION }), preferences: { language: 'es-US', locale: 'es-US' } })
  await es.store.ask('¿Cuál es el estado de mi solicitud?'); await es.store.submitSuggestion({})
  assert.match(page(es.store), /En revisión/); assert.match(page(es.store), /Estado de la solicitud/); assert.match(page(es.store), /2 nov 2026/)
  const none = await rig({ service: STATUS, read: () => response({ data: { found: false } }) })
  await none.store.ask('status'); await none.store.submitSuggestion({})
  assert.ok(!/data-read-status/.test(page(none.store)), 'no status card for an empty result')
  assert.match(page(none.store), /If you expected something, check with the office that owns it\./)
})

test('a refused or failed status read shows the refusal and none of the record, and a new sign-in clears the result', async () => {
  const { store } = await rig({ service: STATUS, read: () => response({ error: { code: 'CROSS_SUBJECT_DENIED', message: 'You can only act on your own record.' } }, 403) })
  await store.ask('status'); await store.submitSuggestion({ subject: 'person-b', accessReason: 'checking' })
  assert.ok(!/data-read-status/.test(page(store)))
  assert.ok(!/person-b/.test(page(store)), 'the other person is not echoed')
  const ok = await rig({ service: STATUS, read: () => response({ data: APPLICATION }) })
  await ok.store.ask('status'); await ok.store.submitSuggestion({})
  assert.match(page(ok.store), /data-read-status/)
  await ok.store.refresh()
  assert.ok(!/data-read-status|Theatre Arts/.test(page(ok.store)), 'the result is cleared when the identity is read again')
})

// Step 8.9.15: an enrollment offer read by staff in the shared result area.
const OFFER_SERVICE = { workUnitId: 'highered.enrollment.offer', label: 'Review an enrollment offer', effect: 'read', method: 'GET', path: '/v1/enrollment/offer', parameters: PARAMS.slice(1), parameterContract: '2026-12-08.contextual-read.v1' }
const OFFER = { found: true, revision: 'rev-private', offerId: 'offer-private-1', status: 'accepted', depositCents: 50000, deadline: '2027-05-01T00:00:00Z', deposit: { status: 'prepared', evidenceRef: 'private-deposit-ref' },
  tasks: { deposit: { status: 'completed', evidenceRef: 'private-task-ref' }, housing: { status: 'open', dueAt: '2027-05-01T00:00:00Z' }, 'meal-plan': { status: 'overdue' } }, smsConsent: { active: true } }

test('an offer is shown as a status with its deposit, deadline and tasks, and no identifier, evidence reference or control', async () => {
  const { store, calls } = await rig({ service: OFFER_SERVICE, read: () => response({ data: OFFER }) })
  await store.ask('Review an enrollment offer')
  await store.submitSuggestion({ subject: 'student-1', accessReason: 'Advising meeting' })
  const html = page(store)
  assert.match(html, /data-read-status="offer"/)
  assert.match(html, /ds-pill ds-pill--ok[^>]*>Accepted</)
  assert.match(html, /\$500/); assert.match(html, /May 1, 2027/)
  assert.match(html, /Deposit<\/span><span class="ds-pill ds-pill--ok[^>]*>Done/); assert.match(html, /Housing<\/span><span class="ds-pill ds-pill--info[^>]*>Open/); assert.match(html, /Meal plan<\/span><span class="ds-pill ds-pill--warn[^>]*>Overdue/)
  assert.match(html, /Opted in/)
  assert.ok(!/rev-private|offer-private|private-deposit|private-task/.test(html))
  assert.ok(!/data-action="api-submit"|data-form="lifecycle-proposal"|<textarea/.test(html))
  assert.deepEqual(calls.filter((call) => call.path.startsWith('/v1/enrollment')), [{ method: 'GET', path: '/v1/enrollment/offer?accessReason=Advising%20meeting&subject=student-1' }])
})

test('the offer follows the language, and a refusal shows no offer data', async () => {
  const es = await rig({ service: OFFER_SERVICE, read: () => response({ data: OFFER }), preferences: { language: 'es-US', locale: 'es-US' } })
  await es.store.ask('Revisar una oferta de inscripción'); await es.store.submitSuggestion({ subject: 'student-1', accessReason: 'Reunión de asesoría' })
  assert.match(page(es.store), /Oferta de inscripción/); assert.match(page(es.store), /Aceptada/); assert.match(page(es.store), /Vivienda/); assert.match(page(es.store), /1 may 2027/)
  const refused = await rig({ service: OFFER_SERVICE, read: () => response({ error: { code: 'CROSS_SUBJECT_DENIED', message: 'This student is not assigned to you.' } }, 403) })
  await refused.store.ask('offer'); await refused.store.submitSuggestion({ subject: 'student-9', accessReason: 'Checking' })
  assert.ok(!/data-read-status/.test(page(refused.store)))
  assert.ok(!/student-9|\$500/.test(page(refused.store)))
})

// Step 8.21.9: a named program in the shared result area.
const PROGRAM_SERVICE = { ...SERVICE, parameters: PARAMS }
const PROGRAM = { found: true, majorName: 'Theatre Arts, BA', core: ['THEA0505', 'THEA0804', 'THEA0810'], electives: 16, openRevisions: 1 }

test('a named program is shown with its required courses and counts, and no person', async () => {
  const { store, calls } = await rig({ service: PROGRAM_SERVICE, read: () => response({ data: PROGRAM }) })
  await store.ask('What does the theatre major require?')
  await store.submitSuggestion({ major: 'Theatre Arts, BA' })
  const html = page(store)
  assert.match(html, /data-read-status="program"/)
  assert.match(html, /<h2>Theatre Arts, BA<\/h2>/)
  assert.match(html, /<dt>Required courses<\/dt><dd>3<\/dd>/); assert.match(html, /<dt>Elective options<\/dt><dd>16<\/dd>/); assert.match(html, /<dt>Open curriculum revisions<\/dt><dd>1<\/dd>/)
  assert.match(html, /THEA0505/)
  assert.ok(!/data-action="api-submit"|data-form="lifecycle-proposal"|<textarea/.test(html))
  assert.deepEqual(calls.filter((call) => call.path.startsWith('/v1/programs')), [{ method: 'GET', path: '/v1/programs/program-details?major=Theatre%20Arts%2C%20BA' }])
})

test('an unknown program is reported as not found without inventing a result, and the program follows the language', async () => {
  const none = await rig({ service: PROGRAM_SERVICE, read: () => response({ data: { found: false, message: 'No program with that name.' } }) })
  await none.store.ask('program'); await none.store.submitSuggestion({ major: 'Underwater Basket Weaving' })
  assert.ok(!/data-read-status="program"[^>]*>[\s\S]*Required courses/.test(page(none.store)))
  assert.match(page(none.store), /No program with that name\.|If you expected something/)
  assert.ok(!/Underwater Basket Weaving/.test(page(none.store).replace(/value="[^"]*"/g, '')), 'the unknown name is not made into a result')
  const es = await rig({ service: PROGRAM_SERVICE, read: () => response({ data: PROGRAM }), preferences: { language: 'es-US', locale: 'es-US' } })
  await es.store.ask('especialidad'); await es.store.submitSuggestion({ major: 'Theatre Arts, BA' })
  assert.match(page(es.store), /Cursos obligatorios/); assert.match(page(es.store), /Opciones de cursos optativos/)
})
