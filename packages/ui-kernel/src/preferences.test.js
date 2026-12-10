import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, defineModule, html, renderAppHtml, renderApiRecord, renderReadNotice, readWording, money, when } from './index.js'
import { createFormatters, toHtml } from '@highered/shared-ui'
import { shellMessage, SHELL_MESSAGES } from './shell-copy.js'
import { renderConnectionStatus } from './mobile-runtime.js'

const moduleOf = id => defineModule({ id, role: { id, label: id, person: 'Synthetic person', title: 'Fixture role', landing: 'home' }, routes: [{ id:'home',label:'Fixture page' }], views:{ home:()=>html`<h1>Fixture</h1>` } })
const modules=[moduleOf('first'),moduleOf('second')], clock=()=>new Date('2026-01-01T01:30:00Z')

test('English source copy stays unchanged and every shell key has a Spanish translation', () => {
  assert.deepEqual(Object.keys(SHELL_MESSAGES['en-US']).sort(),Object.keys(SHELL_MESSAGES['es-US']).sort())
  const host=createHost({modules,clock}), out=renderAppHtml(host.getState(),host.meta)
  for(const text of ['Ask or tell me anything','View as','Fixture data, no network. Nothing here changes a real record.','Skip to content','Reset demo','Theme'])assert.ok(out.includes(text),text)
  assert.equal(money(1234.5,{locale:'en-US',timeZone:'UTC'}),'$1,234.5')
  assert.deepEqual(readWording({label:'your record'},{status:'loading'}),{title:'Loading your record',message:'This is still being read. Nothing is shown until it arrives.',action:'',tone:'neutral',role:'status'})
})

test('preferences change all shell roles without domain writes and survive demo reset', () => {
  const host=createHost({modules,clock}), ledger=structuredClone(host.getState().ledger), grants=structuredClone(host.meta.grants)
  assert.equal(host.setPreferences({language:'es-US',locale:'es-US',timeZone:'America/Los_Angeles',theme:'midnight',textSize:2,reducedMotion:true}).ok,true)
  assert.match(renderAppHtml(host.getState(),host.meta),/Preguntar/)
  host.setRole('second');assert.match(renderAppHtml(host.getState(),host.meta),/Restablecer demostración/)
  assert.deepEqual(host.getState().ledger,ledger);assert.deepEqual(host.meta.grants,grants)
  const before=host.getState().preferences
  assert.equal(host.setPreferences({textSize:100}).ok,false);assert.deepEqual(host.getState().preferences,before)
  host.reset();assert.deepEqual(host.getState().preferences,before)
  host.setTheme('midnight');assert.equal(host.getState().preferences.theme,'midnight')
})

test('runtime switches toggle debug and UAT mode, and UAT mode shows an unobtrusive id badge', () => {
  const host = createHost({ modules, clock })
  const firstId = host.getState().runtime.uatId
  assert.match(firstId, /.+/)
  assert.equal(host.getState().runtime.debugMode, false)
  assert.equal(host.getState().runtime.uatMode, false)
  assert.equal(host.setDebugMode(true).ok, true)
  assert.equal(host.getState().runtime.debugMode, true)
  assert.equal(host.setUatMode(true).ok, true)
  const state = host.getState()
  assert.equal(state.runtime.uatMode, true)
  assert.equal(state.runtime.uatId, firstId)
  assert.equal(host.setUatMode(false).ok, true)
  assert.equal(host.getState().runtime.uatId, firstId)
  host.reset()
  assert.equal(host.getState().runtime.uatId, firstId)

  const secondHost = createHost({ modules, clock })
  assert.equal(secondHost.getState().runtime.uatId, firstId)
  const html = renderAppHtml(state, host.meta)
  assert.match(html, /runtime-badge/)
  assert.match(html, /UAT /)
  assert.match(html, /data-action="copy-runtime-id"/)
  assert.match(html, new RegExp(`data-text="${firstId}"`))
})

test('language and number/date locale remain separate; shell dates honor the chosen zone', () => {
  const p={language:'es-US',locale:'ar-EG',timeZone:'America/Los_Angeles'}
  const out=toHtml(renderApiRecord(Array.from({length:101},(_,i)=>i),0,p))
  assert.match(out,/Se muestran/);assert.ok(out.includes(new Intl.NumberFormat('ar-EG').format(101)))
  const at=clock().toISOString(), connection=toHtml(renderConnectionStatus({preferences:p,locale:p.locale,connection:{online:true,lastCheckedAt:at}}))
  assert.match(connection,/Última comprobación/)
  assert.ok(connection.includes(toHtml(createFormatters(p).dateTime(at))))
  assert.equal(when(at,p),toHtml(createFormatters(p).dateTime(at,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})))
})

test('shell messages, notices and errors escape untrusted data exactly once', () => {
  const attack='<img src=x onerror=alert(1)>', prefs={language:'es-US',locale:'es-US'}
  const out=toHtml(html`${shellMessage(prefs,'youAsked',{utterance:attack})}${renderReadNotice({label:attack},{status:'not-loaded'},'',prefs)}`)
  assert.ok(out.includes('&lt;img'));assert.ok(!out.includes('<img'));assert.ok(!out.includes('&amp;lt;img'))
  const host=createHost({modules,clock,preferences:prefs})
  assert.equal(host.getState().preferences.language,'es-US')
})

test('remote preference changes send no request, preserve actor/data and apply while offline', async () => {
  let calls=0
  const module={ id:'remote',role:{id:'viewer',label:'Viewer',landing:'home'},routes:[{id:'home',label:'Records'}],platform:{roles:['reader'],routes:{home:[{id:'record',label:'record',path:'/v1/test'}]}} }
  const host=createHost({modules:[module],platform:{
    url:'https://college.example',
    fetchImpl:async url=>{
      calls++
      const body=url.endsWith('/session')?{actor:{id:'person-a',roles:['reader']}}:{data:{found:true,value:'same'}}
      return {status:200,json:async()=>body}
    },
  }})
  await host.ready
  const before=calls, actor=structuredClone(host.getState().actor), resources=structuredClone(host.getState().resources)
  assert.equal(host.setPreferences({language:'es-US',locale:'de-DE'}).ok,true)
  assert.equal(calls,before);assert.deepEqual(host.getState().actor,actor);assert.deepEqual(host.getState().resources,resources)
  host.setConnection(false);assert.equal(host.setPreferences({textSize:1.5,reducedMotion:true}).ok,true)
  assert.equal(calls,before);assert.equal(host.getState().connection.online,false)
  assert.match(renderAppHtml(host.getState(),host.meta),/No tienes conexión/)
})

test('a removed theme named by the host or by a preference patch resolves to Daylight or is refused', () => {
  for (const removed of ['graphite', 'spirit', 'paper', 'busmap', 'forest', 'sunset']) {
    const host = createHost({ modules, clock, theme: removed })
    assert.equal(host.getState().theme, 'daylight', `${removed} as the starting theme`)
    assert.equal(host.setTheme(removed).ok, false, `${removed} cannot be chosen`)
  }
})
