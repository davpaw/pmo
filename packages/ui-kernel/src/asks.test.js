import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost } from './host.js'
import { renderAppHtml } from './shell.js'
import { defineModule } from './part.js'
import { roleOf } from './roles.js'
import { html } from '@highered/shared-ui'
import { routeLabel } from './route-label.js'
import { routeAssistant } from './assistant.js'
import { MAX_ASKS, asksFor, asksOf, asksSpecOf, isOptionsAsk, isAboutAsk, resolveAsk } from './asks.js'
import { SHELL_MESSAGES } from './shell-copy.js'

// Step 8.2.20: common asks declared by modules, filtered by role, grants and reads, and drawn as the pills "What can I do?" answers with.
const clock = () => new Date('2026-12-17T14:00:00Z')
const label = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })
const view = (name) => () => html`<h1>${name}</h1>`
const routes = [{ id: 'home', label: 'Home', icon: 'H' }, { id: 'plan', label: label('r.plan', 'Plan', 'Plan'), icon: 'P' }, { id: 'aid', label: 'Aid', icon: 'A' }]
const views = { home: view('Home'), plan: view('Plan'), aid: view('Aid') }
const mod = (id, role, extra = {}) => defineModule({ id, role: roleOf(role, 'home'), routes, views, ...extra })

// One module per role family: it declares asks behind grants and reads, it declares asks none of which are permitted, and it declares nothing.
const student = mod('ask-student', 'student', {
  grants: ['plan.read', 'plan.propose'],
  assistant: routeAssistant({ placeholder: 'Ask', hint: 'Try a screen', intents: [{ id: 'plan', match: /degree plan|open plan/, route: 'plan' }] }),
  platform: { routes: { aid: [{ id: 'aid-read', label: 'Aid', path: '/v1/aid' }] } },
  asks: [
    { id: 'plan', title: label('a.plan', 'Show my degree plan', 'Mostrar mi plan de estudios'), example: label('a.plan.x', 'Open my degree plan', 'Abrir mi plan de estudios'), grant: 'plan.read', route: 'plan' },
    { id: 'swap', kind: 'change', title: label('a.swap', 'Swap a lab', 'Cambiar un laboratorio'), example: 'Swap a lab', grant: 'plan.propose' },
    { id: 'aid', title: 'Check my aid', example: 'Check my aid', route: 'aid', reads: ['aid-read'] },
    { id: 'override', kind: 'change', title: 'Request an override', example: 'Request an override', grant: 'plan.override' },
  ],
})
const nothingPermitted = mod('ask-registrar', 'registrar', { grants: ['holds.read'], asks: [{ id: 'move', kind: 'change', title: 'Move a deadline', example: 'Move a deadline', grant: 'calendar.write' }, { id: 'sections', title: 'Which sections are full?', example: 'Which sections are full?', grant: 'sections.read' }] })
const undeclared = mod('ask-auditor', 'auditor', { grants: ['log.read'] })

test('a module declares asks that are checked when it is defined', () => {
  const bad = (asks, pattern) => assert.throws(() => mod('bad', 'advisor', { asks }), pattern)
  bad('nope', /not a list/)
  bad(Array.from({ length: MAX_ASKS + 1 }, (_, index) => ({ id: `a${index}`, title: 't', example: 'e' })), /most a module may declare/)
  bad([{ title: 't', example: 'e' }], /needs an id/)
  bad([{ id: 'a', title: 't', example: 'e' }, { id: 'a', title: 't', example: 'e' }], /two asks with the id a/)
  bad([{ id: 'a', example: 'e' }], /needs a title/)
  bad([{ id: 'a', title: 't' }], /needs an example/)
  bad([{ id: 'a', title: 't', example: 'e', kind: 'decide' }], /use answer or change/)
  bad([{ id: 'a', title: 't', example: 'e', route: 'missing' }], /a route the module does not have/)
  bad([{ id: 'a', title: 't', example: 'e', reads: [1] }], /reads that are not read unit ids/)
  bad([{ id: 'a', title: 't', example: 'e', grant: '' }], /not a capability/)
  assert.doesNotThrow(() => mod('ok', 'advisor', { asks: [{ id: 'a', title: 't', example: 'e' }] }))
})

test('the pills are the declared asks the role holds the grant and reads for, in declaration order', () => {
  const store = createHost({ modules: [student], clock })
  const { asks, withheld } = asksFor(store.getState(), store.meta)
  assert.deepEqual(asks.map((ask) => [ask.id, ask.kind, ask.title]), [['plan', 'answer', 'Show my degree plan'], ['swap', 'change', 'Swap a lab'], ['aid', 'answer', 'Check my aid']])
  assert.deepEqual(withheld, [{ id: 'override', reason: 'grant' }])
})

test('a pill never appears for an ask the person lacks the grant or the read for', () => {
  const spec = asksSpecOf(student)
  const ids = (state, grants = spec.grants) => asksOf({ ...spec, grants }, state).asks.map((ask) => ask.id)
  assert.deepEqual(ids({}, []), ['aid'], 'with no grants only the asks that name none remain')
  assert.deepEqual(ids({}, ['plan.read']), ['plan', 'aid'])
  for (const status of ['denied', 'session-expired', 'step-up-required']) {
    assert.deepEqual(ids({ reads: { 'aid-read': { status } } }), ['plan', 'swap'], `a ${status} read withholds the ask behind it`)
    assert.deepEqual(ids({ resources: { 'aid-read': { status } } }), ['plan', 'swap'], `a ${status} resource withholds the ask behind it`)
  }
  assert.deepEqual(ids({ reads: { 'aid-read': { status: 'loaded' } } }), ['plan', 'swap', 'aid'])
  assert.deepEqual(asksOf({ ...spec, grants: [] }, { reads: { 'aid-read': { status: 'denied' } } }).withheld.map((item) => item.id), ['plan', 'swap', 'aid', 'override'])
})

test('a role with no permitted ask sees no pill, and a role with no declaration gets one pill per screen it has', () => {
  const store = createHost({ modules: [nothingPermitted, undeclared, student], clock })
  store.setRole('registrar')
  assert.deepEqual(asksFor(store.getState(), store.meta).asks, [])
  const out = renderAppHtml(store.getState(), store.meta)
  store.ask('What can I do?')
  const none = renderAppHtml(store.getState(), store.meta)
  assert.match(none, /There is nothing to do from here right now\./)
  assert.doesNotMatch(none, /class="ask-pills"/)
  assert.match(out, /class="ask-first__lead"/, 'the lead pills are always there')
  store.setRole('auditor')
  assert.deepEqual(asksFor(store.getState(), store.meta).asks.map((ask) => [ask.id, ask.title, ask.source]), [['route:home', 'Open Home', 'route'], ['route:plan', 'Open Plan', 'route'], ['route:aid', 'Open Aid', 'route']])
})

test('What can I do? typed or from a pill is answered by the kernel with the role pills, and runs nothing', () => {
  const store = createHost({ modules: [student], clock })
  for (const text of ['What can I do?', 'what can i do', '  WHAT CAN I DO  ', 'What are my options?', 'Options', '¿Qué puedo hacer?', 'que puedo hacer']) {
    store.dismissAnswer()
    assert.equal(store.ask(text).ok, true, text)
    assert.equal(store.getState().answer.kind, 'options', text)
  }
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /<h2>You can<\/h2>/)
  const list = out.slice(out.indexOf('class="ask-pills"'), out.indexOf('</ul>', out.indexOf('class="ask-pills"')))
  assert.deepEqual([...list.matchAll(/data-ask-id="([^"]+)"/g)].map((match) => match[1]), ['plan', 'swap', 'aid'])
  assert.match(list, /data-action="ask-preset" data-text="Open my degree plan" data-ask-id="plan" data-ask-module="ask-student" data-ask-role="student" data-kind="answer"/)
  assert.match(list, /<bdi>Swap a lab<\/bdi> <span class="sr-only">\(May propose a change that you confirm\)<\/span>/)
  assert.doesNotMatch(out, /Request an override/, 'an ask the role lacks the grant for is not drawn')
  assert.deepEqual(store.getState().ledger, createHost({ modules: [student], clock }).getState().ledger, 'asking what can I do records and changes nothing')
  assert.equal(isOptionsAsk('Show my schedule'), false)
  assert.equal(isOptionsAsk('What can I do about my hold?'), false, 'a longer question goes to the assistant')
  assert.equal(isAboutAsk('About this page'), true)
  assert.equal(isAboutAsk('Acerca de esta página'), true)
})

test('choosing a pill runs the governed ask: the assistant answers, and a change is only proposed', () => {
  const store = createHost({ modules: [student], clock })
  store.ask('What can I do?')
  const plan = asksFor(store.getState(), store.meta).asks.find((ask) => ask.id === 'plan')
  assert.equal(store.ask(plan.example, plan.context).ok, true)
  const answer = store.getState().answer
  assert.equal(answer.kind, 'info')
  assert.equal(answer.askId, 'plan')
  assert.equal(answer.utterance, 'Open my degree plan', 'the declared example is what ran')
  assert.deepEqual(answer.action, { label: 'Open Plan', route: 'plan' }, 'the person opens the screen; nothing is opened for them')
  assert.equal(store.getState().route, 'home')
  const swap = asksFor(store.getState(), store.meta).asks.find((ask) => ask.id === 'swap')
  assert.equal(store.ask('anything else', swap.context).ok, true)
  assert.equal(store.getState().answer.utterance, 'Swap a lab', 'a pill cannot carry other text than the module declared')
  assert.equal(store.getState().route, 'home')
})

test('a pill for an ask the person may not run is refused even when its context is forged', () => {
  const store = createHost({ modules: [student], clock })
  const forged = { module: 'ask-student', role: 'student', ask: 'override' }
  assert.equal(resolveAsk(store.getState(), store.meta, forged), null)
  const result = store.ask('Request an override', forged)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'POLICY_DENIED')
  assert.equal(store.getState().answer.kind, 'blocked')
  assert.equal(store.ask('x', { module: 'ask-student', role: 'advisor', ask: 'plan' }).ok, false, 'a context for another role does nothing')
  assert.equal(store.ask('x', { module: 'other', role: 'student', ask: 'plan' }).ok, false)
})

test('a screen pill from a module with no declaration opens that screen only when the person chooses to', () => {
  const store = createHost({ modules: [undeclared], clock })
  const pill = asksFor(store.getState(), store.meta).asks.find((ask) => ask.id === 'route:plan')
  assert.equal(store.ask(pill.example, pill.context).ok, true)
  assert.deepEqual([store.getState().answer.kind, store.getState().answer.route, store.getState().route], ['route', 'plan', 'home'])
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /<h2>Open Plan<\/h2>/)
  assert.match(out, /data-action="navigate" data-route="plan"/)
})

test('without a platform, About this page and Explain this say the explanation is unavailable and offer the same permitted pills', () => {
  const store = createHost({ modules: [student], clock })
  store.navigate('plan')
  for (const words of ['About this page', 'Explain this', 'explain']) {
    store.ask(words)
    assert.equal(store.getState().answer.kind, 'about')
    const out = renderAppHtml(store.getState(), store.meta)
    assert.match(out, /<h2>About Plan<\/h2>/)
    assert.match(out, /data-explanation-unavailable>The explanation is not available right now\. Nothing was changed\./)
    assert.doesNotMatch(out, /You are on Plan/)
    assert.equal([...out.matchAll(/data-ask-id=/g)].length, 3)
  }
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  store.ask('Explica esto')
  assert.match(renderAppHtml(store.getState(), store.meta), /La explicación no está disponible ahora\. No se cambió nada\./)
})

test('the pills and their answers are in en-US and es-US from message keys, with the declared text translated', () => {
  assert.deepEqual(Object.keys(SHELL_MESSAGES['es-US']).filter((key) => key.startsWith('asks.')).sort(), Object.keys(SHELL_MESSAGES['en-US']).filter((key) => key.startsWith('asks.')).sort())
  const store = createHost({ modules: [student], clock })
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  store.ask('¿Qué puedo hacer?')
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /<h2>Puedes<\/h2>/)
  assert.match(out, /Mostrar mi plan de estudios/)
  assert.match(out, /data-text="Abrir mi plan de estudios"/)
  assert.match(out, /Cambiar un laboratorio/)
  assert.match(out, /Puede proponer un cambio que tú confirmas/)
  assert.match(out, />¿Qué puedo hacer\?<\/bdi><\/button>/)
  assert.doesNotMatch(out, />Acerca de esta página<\/bdi><\/button>/, 'no About this page pill (8.2.63); typing it still works')
})

test('a hostile ask title or screen name is escaped', () => {
  const evil = mod('ask-evil', 'advisor', { asks: [{ id: 'x', title: '<img src=x onerror=alert(1)>', example: '"><script>alert(1)</script>' }] })
  const store = createHost({ modules: [evil], clock })
  store.ask('What can I do?')
  const out = renderAppHtml(store.getState(), store.meta)
  assert.doesNotMatch(out, /<img src=x|<script>alert/)
  assert.match(out, /&lt;img src=x onerror=alert\(1\)&gt;/)
})

test('the ask box is the first thing in the main column, with the answer under it, and the rail holds no ask box', () => {
  const store = createHost({ modules: [student], clock })
  store.ask('What can I do?')
  const out = renderAppHtml(store.getState(), store.meta)
  const rail = out.slice(out.indexOf('<aside class="ds-rail"'), out.indexOf('</aside>'))
  const main = out.slice(out.indexOf('<main class="ds-main"'))
  assert.doesNotMatch(rail, /ds-ask|data-form="ask"/)
  const order = ['class="ask-first"', 'id="ask-first-input"', 'class="ask-first__lead"', 'id="ask-answer"', '<h1>Home</h1>'].map((part) => main.indexOf(part))
  assert.ok(order.every((position) => position > 0) && order.every((position, index) => !index || order[index - 1] < position), `main order ${order}`)
  assert.match(main, /<label class="ds-ask__label" for="ask-first-input">/)
})

test('the connected host answers What can I do? locally from the same asks, and a pill goes through the governed route', async () => {
  const calls = []
  const connected = mod('ask-connected', 'student', {
    grants: ['plan.read'],
    platform: { roles: ['reviewer'], routes: { home: [{ id: 'cases', label: 'Cases', path: '/v1/cases' }] } },
    asks: [{ id: 'plan', title: 'Show my degree plan', example: 'Open my degree plan', grant: 'plan.read', route: 'plan' }, { id: 'swap', title: 'Swap a lab', example: 'Swap a lab', grant: 'plan.propose' }],
  })
  const response = (body, status = 200) => ({ status, json: async () => body })
  const store = createHost({ modules: [connected], platform: { url: 'https://college.example', now: () => '2026-12-17T12:00:00Z', fetchImpl: async (url, options = {}) => {
    const path = new URL(url).pathname
    calls.push(`${options.method || 'GET'} ${path}`)
    if (path.endsWith('/session')) return response({ actor: { id: 'reviewer', roles: ['reviewer'] } })
    if (path.endsWith('/ai/route')) return response({ service: null, data: { clarify: 'Say more' } })
    return response({ data: {} })
  } } })
  await store.ready
  const before = calls.length
  await store.ask('What can I do?')
  assert.equal(calls.length, before, 'nothing is sent to the server for What can I do?')
  assert.equal(store.getState().answer.status, 'options')
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /<h2>You can<\/h2>/)
  assert.deepEqual([...out.matchAll(/data-ask-id="([^"]+)"/g)].map((match) => match[1]), ['plan'], 'the ask without the grant is not offered')
  assert.equal((await store.ask('x', { module: 'ask-connected', role: 'student', ask: 'swap' })).code, 'ROLE_REQUIRED')
  await store.ask('x', { module: 'ask-connected', role: 'student', ask: 'plan' })
  assert.ok(calls.at(-1).endsWith('/ai/route'), 'a pill runs the same governed route as typing the ask')
})

// Step 8.2.66: the connected host asks the platform to explain; the person sees its text and sources, or that it is not available.
const connectedExplain = async (reply) => {
  const calls = []
  const connected = mod('explain-connected', 'student', {
    grants: ['plan.read'],
    routes: [{ id: 'home', label: 'Home', icon: 'H' }, { id: 'plan', label: label('r.plan', 'Plan', 'Plan'), icon: 'P' }],
    platform: { roles: ['reviewer'], routes: { home: [{ id: 'cases', label: 'Cases', path: '/v1/cases' }] } },
    asks: [{ id: 'plan', title: 'Show my degree plan', example: 'Open my degree plan', grant: 'plan.read', route: 'plan' }],
  })
  const response = (body, status = 200) => ({ status, json: async () => body })
  const store = createHost({ modules: [connected], platform: { url: 'https://college.example', now: () => '2026-12-17T12:00:00Z', fetchImpl: async (url, options = {}) => {
    const path = new URL(url).pathname
    calls.push({ method: options.method || 'GET', path, body: options.body ? JSON.parse(options.body) : null })
    if (path.endsWith('/session')) return response({ actor: { id: 'reviewer', roles: ['reviewer'] } })
    if (path.endsWith('/ai/explain')) return reply()
    return response({ data: {} })
  } } })
  await store.ready
  store.navigate('plan')
  return { store, calls, response }
}

test('the connected host explains through the platform: the text and the sources it used are shown, escaped, and nothing is changed', async () => {
  const { store, calls } = await connectedExplain(() => ({ status: 200, json: async () => ({ explanation: 'Your plan lists courses. <b>x</b>', sources: [{ id: 'a', label: 'My degree plan' }, { id: 'b', label: 'My holds' }] }) }))
  for (const words of ['About this page', 'Explain this']) {
    calls.length = 0
    await store.ask(words)
    assert.deepEqual(calls.map((call) => `${call.method} ${call.path}`), ['POST /v1/platform/ai/explain'], `${words} asks only the explain endpoint`)
    assert.deepEqual(calls[0].body, { route: 'plan', screen: 'Plan', language: 'en-US' })
    const out = renderAppHtml(store.getState(), store.meta)
    assert.match(out, /data-explanation><bdi>Your plan lists courses\. &lt;b&gt;x&lt;\/b&gt;<\/bdi>/)
    assert.doesNotMatch(out, /<b>x<\/b>/)
    assert.match(out, /Used: <bdi>My degree plan, My holds<\/bdi>/)
    assert.match(out, /Nothing changed/)
  }
  assert.equal(calls.every((call) => call.method === 'POST' && call.path.endsWith('/ai/explain')), true)
})

test('when the platform cannot explain, the person is told so and sees what the screen can do, with no fixed text', async () => {
  for (const status of [409, 503]) {
    const { store } = await connectedExplain(() => ({ status, json: async () => ({ error: { code: status === 409 ? 'CONSENT_REQUIRED' : 'AI_UNAVAILABLE' } }) }))
    await store.ask('Explain this')
    const out = renderAppHtml(store.getState(), store.meta)
    assert.match(out, /data-explanation-unavailable>The explanation is not available right now\. Nothing was changed\./)
    assert.match(out, /On this screen you can:/)
    assert.equal([...out.matchAll(/data-ask-id=/g)].length, 1, 'the permitted ask is listed')
    assert.doesNotMatch(out, /data-explanation>/)
  }
})

test('the explanation keys are in both languages', () => {
  for (const key of ['asks.aboutDecide', 'asks.aboutUsed', 'asks.aboutUnavailable', 'asks.aboutCan']) {
    assert.ok(SHELL_MESSAGES['en-US'][key] && SHELL_MESSAGES['es-US'][key], key)
  }
})
