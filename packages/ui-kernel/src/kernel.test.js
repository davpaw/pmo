import test from 'node:test'
import assert from 'node:assert/strict'
import {
  GENESIS_HASH, appendEntry, createHost, defineModule, definePart, filterLedger, renderAppHtml, roleOf, routeAssistant, seedLedger, tamperLedger, verifyLedger,
} from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const SEED = [
  { ago: 300, actor: 'A', action: 'access.granted', subject: 's1', summary: 'one' },
  { ago: 100, actor: 'B', action: 'policy.published', subject: 's2', summary: 'two' },
]

const noteDomain = definePart({
  id: 'notes',
  errors: { NOTE_EMPTY: { title: 'Empty note', message: 'A note needs text.', action: 'Type something.' } },
  state: () => ({ notes: [] }),
  ledgerSeed: SEED,
  actions: (ctx) => ({
    addNote(text) {
      if (!String(text).trim()) return ctx.refuse('NOTE_EMPTY')
      if (ctx.degraded()) return ctx.paused()
      ctx.set({ notes: [...ctx.get().notes, text], ...ctx.record('note.added', 'n', text) })
      return { ok: true }
    },
  }),
  bindings: { click: { 'add-note': (store, el) => store.addNote(el.dataset.text) } },
})

const writer = defineModule({
  id: 'writer',
  requires: [noteDomain],
  role: roleOf('advisor', 'notes'),
  routes: [{ id: 'notes', label: 'Notes', icon: 'N' }],
  views: { notes: (state) => `<h1>Notes ${state.notes.length}</h1>` },
  grants: ['ledger.verify'],
  assistant: routeAssistant({ placeholder: 'Ask', hint: 'Try: show notes', intents: [{ id: 'notes', match: /note/, route: 'notes' }] }),
})

const reader = defineModule({
  id: 'reader',
  role: roleOf('auditor', 'log'),
  routes: [{ id: 'log', label: 'Log', icon: 'L' }],
  views: { log: () => '<h1>Log</h1>' },
})

test('a ledger built from seeds verifies, and editing any entry breaks the chain at that entry', () => {
  const ledger = seedLedger(clock, SEED)
  assert.equal(verifyLedger(ledger).ok, true)
  assert.equal(ledger[0].prevHash, GENESIS_HASH)
  const broken = verifyLedger(tamperLedger(ledger, 1))
  assert.equal(broken.ok, false)
  assert.equal(broken.brokenAt, ledger[1].seq)
})

test('appending links to the previous entry and filtering groups by action family', () => {
  const ledger = seedLedger(clock, SEED)
  const next = appendEntry(ledger, { at: clock().toISOString(), actor: 'T', action: 'policy.draft', subject: 'p', summary: 'x' })
  assert.equal(next.at(-1).prevHash, ledger.at(-1).hash)
  assert.equal(verifyLedger(next).ok, true)
  assert.equal(filterLedger(next, 'policy').length, 2)
  assert.equal(filterLedger(next, 'all').length, next.length)
})

test('a module runs alone with only the domains it requires', () => {
  const host = createHost({ modules: [writer], clock })
  assert.deepEqual(host.meta.roles.map((role) => role.id), ['advisor'])
  assert.equal(host.getState().route, 'notes')
  assert.equal(host.addNote('hello').ok, true)
  assert.equal(host.getState().ledger.at(-1).action, 'note.added')
  assert.ok(renderAppHtml(host.getState(), host.meta).includes('Notes 1'))
})

test('a domain is loaded once when several modules require it', () => {
  const second = defineModule({ ...writer, id: 'writer-2', role: roleOf('registrar', 'notes') })
  const host = createHost({ modules: [writer, second], clock })
  assert.equal(host.setRole('registrar').ok, true)
  assert.equal(host.getState().notes.length, 0)
  assert.equal(host.meta.roles.length, 2)
})

test('grants decide who may use a kernel action, and the kernel names no role', () => {
  const host = createHost({ modules: [writer, reader], clock })
  assert.equal(host.verifyLedger().ok, true)
  host.setRole('auditor')
  assert.deepEqual(host.verifyLedger(), { ok: false, code: 'POLICY_DENIED' })
})

test('a ledger fault pauses changes in every module until it is recovered by a role with the grant', () => {
  const operator = defineModule({
    id: 'operator', role: roleOf('admin', 'ops'), routes: [{ id: 'ops', label: 'Ops', icon: 'O' }], views: { ops: () => '' },
    grants: ['ledger.verify', 'platform.inject-fault', 'platform.recover'],
  })
  const host = createHost({ modules: [writer, operator], clock })
  assert.deepEqual(host.injectFault(), { ok: false, code: 'POLICY_DENIED' })
  host.setRole('admin')
  assert.equal(host.injectFault().ok, true)
  host.setRole('advisor')
  assert.equal(host.addNote('blocked').code, 'LEDGER_INTEGRITY')
  host.setRole('admin')
  assert.equal(host.recover('restore from backup').ok, true)
  host.setRole('advisor')
  assert.equal(host.addNote('fine').ok, true)
})

test('a clash in state keys, actions, bindings, errors or roles is refused', () => {
  const dup = (extra) => definePart({ id: `dup-${Math.random()}`, ...extra })
  const host = (part) => () => createHost({ modules: [writer, defineModule({ ...reader, requires: [part] })], clock })
  assert.throws(host(dup({ state: () => ({ notes: [] }) })), /State key notes/)
  assert.throws(host(dup({ actions: () => ({ addNote() {} }) })), /Action addNote/)
  assert.throws(host(dup({ actions: () => ({ ask() {} }) })), /clashes with a kernel action/)
  assert.throws(host(dup({ bindings: { click: { 'add-note': () => {} } } })), /Click binding add-note/)
  assert.throws(host(dup({ errors: { NOTE_EMPTY: { title: '', message: '', action: '' } } })), /Error code NOTE_EMPTY/)
  assert.throws(() => createHost({ modules: [writer, writer], clock }), /Two modules claim the role advisor|share the id/)
})

test('a module must provide a view for every route and land on one of them', () => {
  assert.throws(() => defineModule({ id: 'x', role: roleOf('advisor', 'a'), routes: [{ id: 'a', label: 'A', icon: '' }], views: {} }), /no view for route a/)
  assert.throws(() => defineModule({ id: 'x', role: roleOf('advisor', 'zzz'), routes: [{ id: 'a', label: 'A', icon: '' }], views: { a: () => '' } }), /lands on a route/)
})

test('each module only answers for its own screens', () => {
  const host = createHost({ modules: [writer], clock })
  assert.equal(host.interpret('show my notes'), 'notes')
  assert.equal(host.interpret('what is the weather'), 'unknown')
  host.ask('show my notes')
  assert.equal(host.getState().answer.action.route, 'notes')
  host.ask('something else')
  assert.equal(host.getState().answer.title, 'Try asking for a screen')
})

test('role changes reset parts that declare it, and reset restores seeded state', () => {
  const sticky = definePart({ id: 'sticky', state: () => ({ picked: null }), actions: (ctx) => ({ pick: (id) => ctx.set({ picked: id }) }), onRoleChange: () => ({ picked: null }) })
  const host = createHost({ modules: [defineModule({ ...writer, id: 'w3', requires: [noteDomain, sticky] }), reader], clock })
  host.pick('x')
  host.setRole('auditor')
  assert.equal(host.getState().picked, null)
  host.setTheme('midnight')
  host.reset()
  assert.equal(host.getState().theme, 'midnight')
  assert.equal(host.getState().role, 'advisor')
})

test('asking too often is rate limited', () => {
  const host = createHost({ modules: [writer], clock })
  for (let i = 0; i < 8; i += 1) host.ask('show notes')
  assert.equal(host.ask('show notes').code, 'RATE_LIMITED')
})

test('the shell renders the shared theme menu in the header and no theme picker of its own', () => {
  const host = createHost({ modules: [defineModule({ ...writer, id: 'w-theme', requires: [noteDomain] }), reader], clock, theme: 'midnight' })
  const out = renderAppHtml(host.getState(), host.meta)
  const header = out.slice(0, out.indexOf('</header>'))
  assert.match(header, /<details class="theme-menu display-menu" id="theme-menu">/)
  assert.match(header, /<label for="theme-select">Theme<select id="theme-select"/)
  assert.match(header, /<span class="sr-only">Display<\/span>/, 'the menu keeps its name for assistive technology, hidden from view')
  assert.match(header, /<option value="midnight" selected>/)
  assert.ok(!out.includes('theme-pick'))
  assert.equal(host.setTheme('neon').ok, false)
})
