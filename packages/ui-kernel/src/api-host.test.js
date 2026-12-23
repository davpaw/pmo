import { DEFAULT_HEADER_LAYOUT, HEADER_LAYOUTS, defineModule } from './part.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost } from './host.js'
import { renderAppHtml } from './shell.js'
import { html } from '@highered/shared-ui'

const module = { id: 'test', role: { id: 'viewer', landing: 'home', label: 'Viewer' }, routes: [{ id: 'home', label: 'Records' }], state: () => { throw Error('Seed state must never be constructed') }, platform: { roles: ['reader'], routes: { home: [{ id: 'records', label: 'your records', path: '/v1/test' }] } } }
const response = (body, status = 200) => ({ status, json: async () => body })
const rig = (handler) => createHost({ modules: [module], platform: { url: 'https://college.example', fetchImpl: async (url, options) => handler(new URL(url).pathname, options) } })

test('configured mode constructs no seeds and renders only authorized server records', async () => {
  const store = rig((path) => response(path.endsWith('session') ? { actor: { id: 'person-a', roles: ['reader'] } } : { data: { found: true, name: '<img src=x onerror=alert(1)>' } }))
  await store.ready
  const markup = renderAppHtml(store.getState(), store.meta)
  assert.match(markup, /&lt;img/)
  assert.doesNotMatch(markup, /Alex Rivera|Fixture data|onerror=alert\(1\)>/)
  assert.equal(store.setRole('other').ok, false)
  assert.equal(store.chooseOption, undefined)
})

test('denied identity performs no reads; expired data clears actor and resources', async () => {
  let reads = 0
  const denied = rig((path) => { if (!path.endsWith('session')) reads++; return response({ actor: { id: 'person-a', roles: ['other'] } }) })
  await denied.ready
  assert.equal(reads, 0)
  assert.equal(denied.getState().identity.status, 'denied')
  const expired = rig((path) => path.endsWith('session') ? response({ actor: { id: 'person-a', roles: ['reader'] } }) : response({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401))
  await expired.ready
  assert.equal(expired.getState().actor, null)
  assert.deepEqual(expired.getState().resources, {})
})

test('repeated submission cannot make a second proposal, including uncertain responses', async () => {
  let writes = 0
  for (const fail of [false, true]) {
    const store = rig((path) => {
      if (path.endsWith('session')) return response({ actor: { id: 'person-a', roles: ['reader'] } })
      if (path.endsWith('/ai/route')) return response({ service: { method: 'POST', path: '/v1/request', label: 'Request', effect: 'propose' } })
      if (path === '/v1/request') { writes++; if (fail) throw Error('connection lost'); return response({ proposal: { id: 'p1', status: 'awaiting_approval' } }, 202) }
      return response({ data: { found: false } })
    })
    await store.ready
    await store.ask('Request help')
    const before = writes
    await Promise.all([store.submitSuggestion(), store.submitSuggestion()])
    await store.submitSuggestion()
    assert.equal(writes, before + 1)
    assert.equal(store.getState().submission.status, fail ? 'failed' : 'loaded')
  }
})

test('old read responses cannot overwrite a refreshed identity', async () => {
  let resolveOld, session = 0
  const store = rig((path) => {
    if (path.endsWith('session')) return response({ actor: { id: `person-${++session}`, roles: ['reader'] } })
    if (session === 1) return new Promise(resolve => { resolveOld = resolve })
    return response({ data: { name: 'new person' } })
  })
  while (!resolveOld) await new Promise(resolve => setTimeout(resolve, 1))
  await store.refresh()
  resolveOld(response({ data: { name: 'old private record' } }))
  await store.ready
  assert.doesNotMatch(JSON.stringify(store.getState()), /old private record/)
})

 test('opted-in presentation state survives navigation, controls read paths and resets with identity', async () => {
  const paths=[]
  let expired=false
  const domain={viewState:true,allows:(path,method)=>method==='GET' && path.startsWith('/v1/test?'),readPath:(resource,state)=>state.viewState.query ? `/v1/test?q=${encodeURIComponent(state.viewState.query)}` : resource.path}
  const store=createHost({modules:[{...module,platform:{...module.platform,domain}}],platform:{url:'https://college.example',fetchImpl:async url=>{
   const path=new URL(url).pathname+new URL(url).search;paths.push(path)
   return path.endsWith('session') ? response({actor:{id:'a',roles:['reader']}}) : expired ? response({},401) : response({data:{found:true}})
  }}})
  await store.ready
  assert.equal(store.setViewState({query:'private filter'}).ok,true)
  store.navigate('home');await store.load()
  assert.ok(paths.includes('/v1/test?q=private%20filter'))
  assert.equal(store.getState().viewState.query,'private filter')
  assert.equal(store.setViewState([]).code,'INVALID_VIEW_STATE')
  assert.equal(store.setViewState({query:'a'.repeat(60000)}).code,'INVALID_VIEW_STATE')
  expired=true;await store.load()
  assert.equal(store.getState().actor,null)
  assert.deepEqual(store.getState().viewState,{})
  assert.equal(store.setViewState({query:'no identity'}).ok,false)
})
 test('a dynamic presentation read cannot escape the domain allowlist', async () => {
  let foreignReads=0
  const store=createHost({modules:[{...module,platform:{...module.platform,domain:{viewState:true,readPath:()=>'/v1/private',allows:()=>false}}}],platform:{url:'https://college.example',fetchImpl:async url=>{
   if(!url.endsWith('session'))foreignReads++
   return response({actor:{id:'a',roles:['reader']}})
  }}})
  await store.ready
  assert.equal(foreignReads,0)
  assert.equal(store.getState().resources.records.status,'denied')
})

test('read-only POST inspection displays a report without invoking mutation effects or granting other paths',async()=>{
 let writes=0
 const domain={allows:()=>false,allowsRead:(path,method)=>path==='/v1/compare'&&method==='POST'}
 const store=createHost({modules:[{...module,platform:{...module.platform,domain}}],platform:{url:'https://college.example',fetchImpl:async(url,options)=>{
  if(url.endsWith('/session'))return response({actor:{id:'reader',roles:['reader']}})
  if(options.method==='POST'){writes++;return response({report:{id:'pinned',coverage:'unknown'}})}
  return response({data:{found:true}})
 }}})
 await store.ready
 assert.equal((await store.inspect('/v1/private',{})).ok,false)
 await store.inspect('/v1/compare',{draftIds:['candidate']})
 assert.equal(writes,1)
 assert.equal(store.getState().detail.data.report.id,'pinned')
 assert.equal(store.getState().flash,null)
 assert.equal(store.getState().connection.uncertain,false)
 assert.equal((await store.change('/v1/compare',{})).ok,false)
})

const withProfile = (handler) => {
  const calls = []
  const store = createHost({ modules: [module], platform: { displayProfile: true, url: 'https://college.example', fetchImpl: async (url, options = {}) => { const path = new URL(url).pathname; const method = options.method || 'GET'; calls.push({ path, method, body: options.body && JSON.parse(options.body) }); return path.endsWith('session') ? response({ actor: { id: 'person-a', roles: ['reader'] } }) : path === '/v1/platform/profile' ? handler(method, options) : response({ data: { found: false } }) } } })
  return { store, calls }
}
const saved = (calls) => calls.filter((call) => call.method === 'PUT')
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

test('saved display settings come from the profile and apply on sign-in', async () => {
  const { store } = withProfile(() => response({ version: 3, profile: { display: { language: { state: 'provided', value: 'es-US' }, textSize: { state: 'provided', value: 'larger' }, reducedMotion: { state: 'provided', value: true }, theme: { state: 'provided', value: 'midnight' } } } }))
  await store.ready; await settle()
  const state = store.getState()
  assert.equal(state.theme, 'midnight')
  assert.equal(state.preferences.textSize, 1.5)
  assert.equal(state.preferences.reducedMotion, true)
  assert.equal(state.displaySync.status, 'applied')
})

test('a choice is saved to the profile with the version it read, then the new version is used', async () => {
  const { store, calls } = withProfile((method) => response({ version: method === 'PUT' ? 5 : 4, profile: {} }))
  await store.ready; await settle()
  store.setPreferences({ reducedMotion: true }); await settle()
  store.setTheme('access'); await settle()
  const puts = saved(calls)
  assert.equal(puts[0].body.expectedVersion, 4)
  assert.equal(puts[0].body.changes.display.reducedMotion.value, true)
  assert.equal(puts[1].body.expectedVersion, 5)
  assert.equal(puts[1].body.changes.display.theme.value, 'access')
  assert.equal(store.getState().displaySync.status, 'saved')
})

test('a person with no profile, or a failed save, keeps the choice locally and never loses it', async () => {
  const none = withProfile(() => response({ error: { code: 'PROFILE_NOT_LOADED' } }, 404))
  await none.store.ready; await settle()
  none.store.setTheme('midnight'); await settle()
  assert.equal(saved(none.calls).length, 0)
  assert.equal(none.store.getState().theme, 'midnight')
  assert.equal(none.store.getState().displaySync.status, 'local')
  const failing = withProfile((method) => method === 'PUT' ? response({ error: { code: 'BOOM' } }, 500) : response({ version: 1, profile: {} }))
  await failing.store.ready; await settle()
  failing.store.setTheme('access'); await settle()
  assert.equal(failing.store.getState().theme, 'access')
  assert.equal(failing.store.getState().displaySync.status, 'failed')
})

test('a version conflict re-reads the profile and retries the save once', async () => {
  let puts = 0
  const { store, calls } = withProfile((method) => method === 'PUT' ? (++puts === 1 ? response({ error: { code: 'VERSION_CONFLICT' } }, 409) : response({ version: 8, profile: {} })) : response({ version: puts ? 7 : 2, profile: {} }))
  await store.ready; await settle()
  store.setTheme('midnight'); await settle()
  assert.deepEqual(saved(calls).map((call) => call.body.expectedVersion), [2, 7])
  assert.equal(store.getState().displaySync.status, 'saved')
})

test('without the opt-in the host never reads or writes the profile', async () => {
  const seen = []
  const store = rig((path) => { seen.push(path); return path.endsWith('session') ? response({ actor: { id: 'person-a', roles: ['reader'] } }) : response({ data: { found: false } }) })
  await store.ready; store.setTheme('midnight'); await settle()
  assert.ok(!seen.includes('/v1/platform/profile'))
})

// Step 8.27.20: a route with no resource list draws the module's own view only when the module opts in.
test('a route with no resource list draws the module view only when platform.screens names it', async () => {
  const views = { home: () => 'HOME', own: () => html`<p id="own-screen">Own screen</p>`, other: () => html`<p id="other-screen">Other</p>` }
  const screenModule = { id: 'screens', role: { id: 'viewer', landing: 'home', label: 'Viewer' }, routes: [{ id: 'home', label: 'Home' }, { id: 'own', label: 'Own' }, { id: 'other', label: 'Other' }], views,
    platform: { roles: ['reader'], routes: { home: [{ id: 'records', label: 'Records', path: '/v1/records' }] }, screens: { own: { reads: [{ id: 'extra', label: 'Extra', path: '/v1/extra' }] } } } }
  const reads = []
  const store = createHost({ modules: [screenModule], platform: { url: 'https://college.example', fetchImpl: async (url) => { const path = new URL(url).pathname; reads.push(path); return response(path.endsWith('session') ? { actor: { id: 'person-a', roles: ['reader'] } } : { data: { found: false } }) } } })
  await store.ready
  store.navigate('own'); await new Promise((resolve) => setTimeout(resolve, 20))
  const own = renderAppHtml(store.getState(), store.meta)
  assert.match(own, /id="own-screen"/)
  assert.doesNotMatch(own, /not yet connected/)
  assert.ok(reads.includes('/v1/extra'), 'the screen reads load')
  store.navigate('other'); await new Promise((resolve) => setTimeout(resolve, 20))
  const other = renderAppHtml(store.getState(), store.meta)
  assert.doesNotMatch(other, /id="other-screen"/)
  assert.match(other, /not yet connected/)
  store.navigate('home'); await new Promise((resolve) => setTimeout(resolve, 20))
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /HOME|own-screen/)
})

test('a resource-list route draws a module section from quiet reads, and a route with none draws as before (4.8.19)', async () => {
  const build = (platformExtra, routes) => createHost({ modules: [{ id: 'sec', role: { id: 'viewer', landing: 'home', label: 'Viewer' }, routes: [{ id: 'home', label: 'Home' }],
    platform: { roles: ['reader'], routes: { home: routes }, ...platformExtra } }], platform: { url: 'https://college.example', fetchImpl: async (url) => { const path = new URL(url).pathname; return response(path.endsWith('session') ? { actor: { id: 'person-a', roles: ['reader'] } } : { data: { found: true, name: path } }) } } })
  const draw = async (store) => { await store.ready; await new Promise((resolve) => setTimeout(resolve, 20)); return renderAppHtml(store.getState(), store.meta) }
  const plain = [{ id: 'records', label: 'Records', path: '/v1/records' }]
  const before = await draw(build({}, plain))
  assert.equal(await draw(build({ sections: {} }, plain)), before, 'an empty sections map changes nothing')
  assert.equal(await draw(build({ sections: { other: { render: () => 'X' } } }, plain)), before, 'a section on another route changes nothing')
  const quiet = [...plain, { id: 'hidden', label: 'Hidden read', path: '/v1/hidden', quiet: true }]
  let seen = null
  const withSection = await draw(build({ sections: { home: { render: (state) => { seen = state.resources.hidden?.status; return html`<p id="own-section">Own section</p>` } } } }, quiet))
  assert.match(withSection, /id="own-section"/)
  assert.match(withSection, /Records/)
  assert.doesNotMatch(withSection, /Hidden read/, 'a quiet read is not drawn as a card')
  assert.equal(seen, 'loaded', 'the quiet read still loads and the section can use it')
})

test('a section that owns the detail replaces the generic detail card, others keep it (4.8.19)', async () => {
  const build = (owns) => createHost({ modules: [{ id: 'sec2', role: { id: 'viewer', landing: 'home', label: 'Viewer' }, routes: [{ id: 'home', label: 'Home' }],
    platform: { roles: ['reader'], routes: { home: [{ id: 'records', label: 'Records', path: '/v1/records' }] }, domain: { allows: () => true }, sections: { home: { render: () => 'SECTION', ownsDetail: () => owns } } } }], platform: { url: 'https://college.example', fetchImpl: async (url) => { const path = new URL(url).pathname; return response(path.endsWith('session') ? { actor: { id: 'person-a', roles: ['reader'] } } : { data: { found: true, marker: path === '/v1/detail' ? 'DETAILTEXT' : 'plain' } }) } } })
  for (const [owns, shown] of [[false, true], [true, false]]) {
    const store = build(owns)
    await store.ready; await store.loadDetail('/v1/detail')
    assert.equal(renderAppHtml(store.getState(), store.meta).includes('DETAILTEXT'), shown ? true : false)
  }
})

// Step 8.2.4: both hosts give a module that names no header layout the same one, taken from one place.
test('the connected and demo hosts give a module with no header layout the same layout', async () => {
  const bare = defineModule({ id: 'bare', role: { id: 'viewer', landing: 'home', label: 'Viewer' }, routes: [{ id: 'home', label: 'Home' }], views: { home: () => '' }, platform: { roles: ['reader'], routes: {} } })
  const demo = createHost({ modules: [bare] })
  const connected = createHost({ modules: [bare], platform: { url: 'https://college.example', fetchImpl: async () => response({ actor: { id: 'p', roles: ['reader'] } }) } })
  await connected.ready
  assert.equal(connected.meta.headerLayouts.viewer, demo.meta.headerLayouts.viewer)
  assert.equal(demo.meta.headerLayouts.viewer, DEFAULT_HEADER_LAYOUT)
  assert.ok(HEADER_LAYOUTS.includes(connected.meta.headerLayouts.viewer))
  assert.equal(demo.meta.headerLayouts.viewer, 'rail')
  assert.throws(() => defineModule({ ...bare, id: 'std', headerLayout: 'standard' }), /Unknown header layout/)
})

test('a refused read keeps its short contract reason, a false read path skips the read, and afterLoad runs once the reads settle (8.83.4)', async () => {
  const calls = []
  const afterLoad = []
  const domain = { viewState: true, allows: (path, method) => method === 'GET' && path.startsWith('/v1/test'), readPath: (resource) => (resource.id === 'skipped' ? false : resource.path), afterLoad: async (store) => { afterLoad.push(Object.keys(store.getState().resources).sort().join(',')) } }
  const withDomain = { ...module, platform: { ...module.platform, domain, routes: { home: [{ id: 'records', label: 'records', path: '/v1/test' }, { id: 'skipped', label: 'skipped', path: '/v1/test-skipped' }] } } }
  const store = createHost({ modules: [withDomain], platform: { url: 'https://college.example', fetchImpl: async (url) => {
    const path = new URL(url).pathname
    calls.push(path)
    if (path.endsWith('session')) return response({ actor: { id: 'person-a', roles: ['reader'] } })
    return response({ error: { code: 'BROWSE_UNAVAILABLE', message: 'x', details: { contract: 'highered.catalog.browse.v1', reason: 'release_not_bound', field: 'f', secret: 'must not pass', long: 'y'.repeat(900) } } }, 503)
  } } })
  await store.ready
  assert.ok(!calls.includes('/v1/test-skipped'))
  assert.equal(store.getState().resources.skipped.status, 'idle')
  const refused = store.getState().resources.records
  assert.deepEqual(refused.refusal, { contract: 'highered.catalog.browse.v1', reason: 'release_not_bound', field: 'f' })
  assert.doesNotMatch(JSON.stringify(refused), /must not pass|yyyy/)
  assert.ok(afterLoad.length >= 1)
})
