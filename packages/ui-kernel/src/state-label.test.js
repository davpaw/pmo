import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHost, defineModule, html, renderAppHtml, roleOf } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const mod = (id, role, landing, extra = {}) => defineModule({ id, role: roleOf(role, landing), routes: [{ id: landing, label: 'Home', icon: 'H' }], views: { [landing]: () => html`<h1>${id}</h1>` }, ...extra })
const view = (extra = {}) => ({ id: 'overview', label: 'All roles', audience: ['institution-admin'], view: () => html`<h1>Overview</h1>`, ...extra })
const render = (modules, hostViews, open) => {
  const store = createHost({ modules, clock, hostViews })
  if (open) store.openHostView(open)
  return renderAppHtml(store.getState(), store.meta)
}
const options = (out) => [...out.matchAll(/<option [^>]*>([^<]*)<\/option>/g)].map((m) => m[1])
const advisor = (extra) => mod('sl-advisor', 'advisor', 'inbox', extra)
const auditor = mod('sl-auditor', 'auditor', 'log')

test('a module label shows in its View-as entry and in the header while it is open', () => {
  const out = render([advisor({ stateLabel: 'Sample data' }), auditor])
  assert.ok(options(out).some((text) => text.includes('Sample data') && text.includes('Advisor')), out)
  assert.match(out, /<span class="state-label" data-state-label>Sample data<\/span>/)
  assert.ok(!options(out).find((text) => text.includes('Auditor') && text.includes('Sample data')), 'only the module that supplied it')
})

test('a host view label shows in its entry, and in the header only while that view is open', () => {
  const closed = render([advisor(), auditor], [view({ stateLabel: 'Demo only' })])
  assert.ok(options(closed).includes('All roles (Demo only)'))
  assert.ok(!closed.includes('data-state-label'))
  const open = render([advisor(), auditor], [view({ stateLabel: 'Demo only' })], 'overview')
  assert.match(open, /<span class="state-label" data-state-label>Demo only<\/span>/)
})

test('a function label receives the shell state and the label shown is exactly the supplied value', () => {
  let seen
  const out = render([advisor({ stateLabel: (state) => { seen = state.locale; return 'Live on the platform API' } }), auditor])
  assert.ok(seen)
  assert.match(out, /data-state-label>Live on the platform API</)
  assert.ok(!out.includes('Sample data'))
})

test('no label supplied adds nothing to the shell', () => {
  const out = render([advisor(), auditor], [view()], 'overview')
  assert.ok(!out.includes('state-label'))
  assert.deepEqual(options(out).slice(0, 3), ['All roles', 'Advisor', 'Auditor'])
  assert.ok(options(out).slice(0, 3).every((text) => !text.includes('(')), options(out).join('|'))
  assert.ok(!render([advisor({ stateLabel: '   ' }), auditor]).includes('state-label'))
})

test('a compact header shows the module label too', () => {
  const out = render([advisor({ stateLabel: 'Demo only', headerLayout: 'compact' }), auditor])
  assert.match(out, /compact-topbar[\s\S]*data-state-label>Demo only</)
  assert.ok(!/pilot/i.test(out))
})

test('hostile label text is escaped', () => {
  const evil = '<img src=x onerror=alert(1)>"&'
  for (const out of [render([advisor({ stateLabel: evil }), auditor]), render([advisor(), auditor], [view({ stateLabel: evil })], 'overview')]) {
    assert.ok(!out.includes('<img'), out)
    assert.ok(out.includes('&lt;img'))
  }
})

test('the brand no longer says Pilot', () => {
  const out = render([advisor(), auditor])
  assert.ok(!/pilot|piloto/i.test(out))
  assert.match(out, /compact-logo|<div class="brand">/)
})

test('no user-facing Pilot wording remains in the kernel sources', () => {
  const dir = fileURLToPath(new URL('.', import.meta.url))
  const allowed = [/pilotViteConfig/, /installablePilot/, /highered-installable-pilot/, /Installable pilot identity required/, /pilot-roles/, /PILOT_PLATFORM_ROLES/, /pilotRolesOf/, /--pilot-max/]
  const literal = /(['"`])(?:\\.|(?!\1).)*pilot(?:\\.|(?!\1).)*\1/gi
  const hits = []
  for (const file of readdirSync(dir).filter((name) => /\.(js|css)$/.test(name) && !name.endsWith('.test.js'))) {
    const text = readFileSync(dir + file, 'utf8')
    if (file.endsWith('.css')) { hits.push(...text.split('\n').filter((line) => /pilot/i.test(line) && !allowed.some((a) => a.test(line))).map((line) => `${file}: ${line}`)); continue }
    for (const match of text.matchAll(literal)) if (!allowed.some((a) => a.test(match[0]))) hits.push(`${file}: ${match[0]}`)
  }
  assert.deepEqual(hits, [])
})
