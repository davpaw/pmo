import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost } from './host.js'
import { renderAppHtml } from './shell.js'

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
