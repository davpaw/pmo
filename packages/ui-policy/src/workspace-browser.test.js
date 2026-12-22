import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// A disposable headless browser drives the real Vite page. No user profile, dependencies or fixed ports.
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((path) => path && existsSync(path))
const root = fileURLToPath(new URL('..', import.meta.url))

const connect = async (url) => {
  const socket = new WebSocket(url)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let next = 0
  const waiting = new Map()
  const listeners = new Set()
  socket.addEventListener('message', ({ data }) => {
    const response = JSON.parse(data)
    if (response.method) { for (const listener of listeners) listener(response); return }
    const held = waiting.get(response.id)
    if (!held) return
    waiting.delete(response.id); clearTimeout(held.timer)
    if (response.error) held.reject(new Error(response.error.message))
    else held.resolve(response.result)
  })
  return {
    socket,
    listen(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    send(method, params = {}, sessionId) {
      const id = ++next
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`Browser command timed out: ${method}`)) }, 15000)
        waiting.set(id, { resolve, reject, timer })
        socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
      })
    },
  }
}

const fixture = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module">
import {createHost} from '/@fs/${fileURLToPath(new URL("../../ui-kernel/src/host.js", import.meta.url))}';
import {mountHost} from '/@fs/${fileURLToPath(new URL("../../ui-kernel/src/bootstrap.js", import.meta.url))}';
import {policyModule} from '/src/index.js';
const rows=[{id:'release',title:'Scoped release',version:2,effectiveFrom:'2026-01-01',objective:'Protect records',inventory:{state:'active',enforcement:'mapped'},metadata:{institutionId:'college',organizationIds:['college'],includeDescendants:true,ownerId:'owner',moduleIds:['records'],workspaceIds:['records'],categories:['privacy'],frameworks:['ferpa'],sources:[{id:'source',reference:'source://approved'}]}}];
window.paths=[];window.readStatus=200;window.actorId='author';window.actorRoles=['policy-author'];window.apiDrafts=[];window.apiFindings=[];window.saved={};window.posted=[];
const context=()=>({canCreate:window.actorRoles.includes('policy-author'),configured:false,organizations:[],taxonomy:{categories:['privacy'],frameworks:['ferpa']}});
const report={id:'pinned-browser-report',mode:'prospective-effective-dates',pins:{at:'2030-01-01'},coverage:{status:'unknown'},bounds:{resultsTruncated:false},unassessed:['External obligations'],results:[],findings:[]};
const draftRows=()=>window.apiDrafts.map(d=>({...d,scenarioRevision:window.saved[d.id]?.revision||0,capabilities:{write:window.actorId===d.author.id&&window.actorRoles.includes('policy-author'),actions:d.status==='proposed'?(window.actorRoles.includes('policy-author')?['adopt']:[]):window.actorId===d.author.id?[...(d.status==='approved'?['publish']:d.status==='draft'?['revise','simulate',...(d.simulation?['submit']:[]),'discard']:d.status==='rejected'?['discard']:[]),...(window.apiDrafts.some(o=>o.policy.id===d.policy.id&&['draft','in_review','approved','proposed'].includes(o.status))?[]:['duplicate'])]:window.actorRoles.includes('policy-reviewer')&&d.status==='in_review'?['review']:[]}}));
window.store=createHost({modules:[policyModule],platform:{url:location.origin,development:true,fetchImpl:async(url,options={})=>{
 const u=new URL(url);window.paths.push(u.pathname+u.search);let body,status=window.readStatus;const data=options.body?JSON.parse(options.body):{};
 if(u.pathname.endsWith('session')){body={actor:{id:window.actorId,roles:window.actorRoles}};status=200}
 else if(options.method==='POST'){
  window.posted.push({path:u.pathname,body:data});status=200;
  if(u.pathname==='/v1/platform/policy-assurance/reassess')body={reopened:1};
  else if(u.pathname==='/v1/platform/policy-assistant/as-of')body={asOf:/refuse/.test(data.question)?{answered:false,code:'NO_DATE'}:{answered:true,policyId:'release',title:'Server-owned release policy',from:'2026-03-01',to:'2026-03-31',kind:'month',basis:'effective-dates',versions:[{version:1,versionId:'release@v1',effectiveFrom:'2026-01-01T00:00:00.000Z',effectiveUntil:'2026-06-01T00:00:00.000Z',statement:'Consent first'}]}};
  else if(u.pathname==='/v1/platform/policies/drafts'){const d={id:'draft-browser',revision:1,author:{id:window.actorId},policy:{...data.policy,version:1},status:'draft',reviews:[],requiredReviews:1,assuranceStale:false};window.apiDrafts.push(d);body={draft:d};status=201}
  else if(u.pathname==='/v1/platform/policy-assistant/proposals'){
   if(/senior|standing/i.test(data.request)){status=422;body={error:{code:'ASSISTANT_REFUSED',message:'refused',details:{code:'UNSUPPORTED_CONDITION',cue:'standing'}}}}
   else{const d={id:'draft-proposed',revision:1,author:{id:'policy-assistant'},status:'proposed',policy:{id:'release',title:'Release policy',version:3},changeNote:'Proposed by the policy assistant.',reviews:[],requiredReviews:2,assuranceStale:false,assistant:{workUnit:'policy-draft-proposal',request:data.request,requestedBy:window.actorId,interpretation:{policyId:'release',title:'Release policy',path:'payload.credits',operator:'gte',from:18,to:20,fromVersion:2}}};window.apiDrafts.push(d);body={draft:d,interpretation:d.assistant.interpretation};status=201}}
  else if(u.pathname.startsWith('/v1/platform/policies/drafts/')&&u.pathname.endsWith('/discard')){const d=window.apiDrafts.find(x=>u.pathname.includes('/'+x.id+'/'));if(d.status==='in_review'){status=409;body={error:{code:'IN_REVIEW'}}}else{d.status='discarded';d.discard={by:window.actorId,at:'2026-12-22T09:00:00.000Z',from:'draft',...(data.reason?{reason:data.reason}:{})};body={draft:d}}}
  else if(u.pathname.startsWith('/v1/platform/policies/drafts/')&&u.pathname.endsWith('/duplicate')){const d=window.apiDrafts.find(x=>u.pathname.includes('/'+x.id+'/'));const c={id:'draft-copy',revision:1,author:{id:window.actorId},policy:{...d.policy,version:d.policy.version+1},status:'draft',reviews:[],requiredReviews:1,assuranceStale:false,duplicatedFrom:{id:d.id}};window.apiDrafts.push(c);body={draft:c};status=201}
  else if(u.pathname==='/v1/platform/policies/drafts/draft-proposed/adopt'){const d=window.apiDrafts.find(x=>x.id==='draft-proposed');d.status='draft';d.author={id:window.actorId};body={draft:d}}
  else if(u.pathname==='/v1/platform/policies/rollback'){body={draft:{id:'draft-rollback',status:'draft'}};status=201}
  else if(u.pathname.endsWith('/scenarios')){window.saved['draft-browser']={draftId:'draft-browser',revision:(window.saved['draft-browser']?.revision||0)+1,scenarios:data.scenarios,at:data.at,replay:data.replay};body={scenarioSet:window.saved['draft-browser']}}
  else if(u.pathname.endsWith('/compare'))body={report};
  else if(u.pathname.includes('/policy-findings/')&&u.pathname.endsWith('/decision')){const f=window.apiFindings[0];if(data.decision==='reopen'){delete f.decision;f.status='open'}else{f.decision={outcome:data.decision==='confirm'?'confirmed':'dismissed',reason:data.reason,byId:window.actorId,at:'2026-12-21T10:00:00.000Z'};if(data.decision==='dismiss')f.status='dismissed'}f.revision++;body={finding:f}}
  else if(u.pathname.includes('/policy-findings/')&&u.pathname.endsWith('/draft')){const f=window.apiFindings[0];f.correctiveDraftId='draft-linked';f.revision++;window.apiDrafts.push({id:'draft-linked',revision:1,author:{id:window.actorId},policy:{id:'release',title:'Release policy',version:4},status:'draft',reviews:[],requiredReviews:1,assuranceStale:false,fromFinding:{id:f.id,draftId:'draft-mine'}});body={finding:f,draft:window.apiDrafts.at(-1)};status=201}
  else {const d=window.apiDrafts[0];if(u.pathname.endsWith('/simulate'))d.simulation=window.simResult?JSON.parse(JSON.stringify(window.simResult)):{analysis:report};if(u.pathname.endsWith('/submit'))d.status='in_review';if(u.pathname.endsWith('/review')){d.status='approved';d.reviews.push({actorId:window.actorId,decision:data.decision})}if(u.pathname.endsWith('/publish'))d.status='published';body={draft:d}}
 }
 else if(u.pathname==='/v1/platform/policy-assurance')body={schemaVersion:'2026-12-06.policy-assurance.v1',at:'2026-12-06',canReassess:true,canPropose:window.actorRoles.includes('policy-author'),counts:{policies:1,findings:1,overdueReviews:1,staleSimulations:1},queues:[{policyId:'release',version:2,title:'Server-owned release policy',reason:'overdue-review',dueAt:'2026-12-01',ownerId:'author'}],ownerQueue:[],coverage:{universe:'unknown',denominator:0,reports:[]},reminders:[{policyId:'release',version:2,title:'Server-owned release policy',reason:'overdue-review',status:'failed',error:'INBOX_DELIVERY_FAILED'}],monitor:{configured:true,enabled:true,timezone:'UTC'},unassessed:['External sources require review.']};
 else if(u.pathname==='/v1/platform/policy-findings')body={schemaVersion:'2026-12-05.policy-finding.v1',at:'2026-12-20T15:30:00.000Z',coverage:window.apiFindings.length?'bounded-reports':'unassessed',canCollect:false,rows:window.apiFindings,truncated:false};
 else if(u.pathname.endsWith('/scenarios'))body={scenarioSet:window.saved['draft-browser']||{draftId:'draft-browser',revision:0,scenarios:[],at:'2030-01-01',replay:false}};
 else if(u.pathname.endsWith('/drafts'))body={context:context(),drafts:draftRows()};
 else if(u.pathname.endsWith('/history-export'))body={unit:'policy-history-read',policyId:'release',format:u.searchParams.get('format'),exportedAt:'2026-12-22T09:00:00.000Z',count:2,truncated:false,filename:'release-history-2026-12-22.csv',csv:'Policy ID,Version\\r\\nrelease,1\\r\\n',rows:[{version:1,versionId:'release@v1',effectiveFrom:'2026-01-01T00:00:00.000Z',effectiveUntil:'2026-06-01T00:00:00.000Z',authorId:null,reviewers:[],reason:null},{version:2,versionId:'release@v2',effectiveFrom:'2026-06-01T00:00:00.000Z',effectiveUntil:null,authorId:'author',reviewers:[{actorId:'reviewer-one',name:'Riley Reviewer'},{actorId:'reviewer-two'}],reason:'Tighten consent after the audit'}]};
 else if(u.pathname.endsWith('/effective'))body={scope:{organizationId:'campus'},at:'2026-12-05',precedence:'Compatible obligations accumulate',rows:[{id:'release',inherited:true,applies:true,reason:'Inherited from college'}]};
 else body={rows:window.historyRows||rows,total:1,versions:(window.historyRows||rows).length,groups:{active:1},at:'2026-12-05',taxonomy:{categories:['privacy'],frameworks:['ferpa']},context:context()};
 return{status,json:async()=>body};
}}});
await window.store.ready;window.store.navigate('studio');mountHost({root:document.querySelector('#app'),store:window.store});
</script></body></html>`

const launch = async (t) => {
  const server = await createServer({root,configFile:false,envFile:false,logLevel:'silent',server:{host:'127.0.0.1',port:0,strictPort:false},plugins:[{name:'workspace-fixture',configureServer(server){
   server.middlewares.use('/__workspace',async(req,res,next)=>{
    if (req.url?.includes('html-proxy')) return next()
    res.setHeader('Content-Type','text/html')
    res.end(await server.transformIndexHtml('/__workspace/',fixture))
   })
  }}]})
  await server.listen()

  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  const profile = await mkdtemp(join(tmpdir(), 'highered-policy-workspace-test-'))
  const child = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  const exited = new Promise((resolve) => child.once('exit', resolve))
  t.after(async () => { child.kill(); await exited; await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); await server.close() })
  const endpoint = await new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error(`Chrome did not start: ${output.slice(-1000)}`)), 15000)
    child.once('error', (error) => { clearTimeout(timer); reject(error) })
    child.once('exit', () => { clearTimeout(timer); reject(new Error(`Chrome exited: ${output.slice(-1000)}`)) })
    child.stderr.on('data', (data) => {
      output += data
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(output)
      if (match) { clearTimeout(timer); resolve(match[1]) }
    })
  })
  const connection = await connect(endpoint)
  t.after(() => connection.socket.close())
  return async (query = '', setup = '') => {
    const { targetId } = await connection.send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await connection.send('Target.attachToTarget', { targetId, flatten: true })
    const send = (method, params) => connection.send(method, params, sessionId)
    const on = (method, handler) => connection.listen((event) => { if (event.sessionId === sessionId && event.method === method) handler(event.params) })
    const evaluate = async (expression) => {
      const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text)
      return response.result.value
    }
    const wait = async (expression) => {
      const until = Date.now() + 15000
      while (Date.now() < until) {
        if (await evaluate(expression)) return
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      throw new Error(`Page condition timed out: ${expression}; ${JSON.stringify(errors)}; ${await evaluate("JSON.stringify({body:document.body.textContent.slice(0,500),paths:window.paths,viewState:window.store?.getState().viewState,submits:window.submitEvents,focus:document.activeElement?.outerHTML})")}`)
    }
    const errors=[]
    on('Runtime.exceptionThrown',e=>errors.push(e.exceptionDetails?.exception?.description || e.exceptionDetails?.text))
    await send('Runtime.enable')
    await send('Page.enable')
    if (setup) await send('Page.addScriptToEvaluateOnNewDocument', { source: setup })
    await send('Page.navigate', { url: `${origin}/__workspace/${query}` })
    await wait("window.store && window.store.getState().resources['policy-workspace']?.status === 'loaded'")
    return { send, evaluate, wait, on }
  }
}

test('browser workspace applies combined filters by keyboard, opens details and preserves filters', {skip:chrome ? false : 'Chrome is not installed',timeout:90000},async t=>{
 const page=await launch(t),p=await page()
 await p.evaluate(`document.querySelector('[data-action="navigate"][data-route="policy-library"]').click()`)
 await p.wait(`window.store.getState().route==='policy-library' && window.store.getState().resources['policy-workspace']?.status==='loaded'`)
 await p.evaluate(`var form=document.querySelector('[data-form="policy-workspace-filters"]'); form.elements.namedItem('category').value='privacy'; form.elements.namedItem('owner').value='owner'; form.querySelector('button').focus();window.submitEvents=0;form.addEventListener('submit',()=>window.submitEvents++)`)
 await p.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'})
 await p.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})
 await p.wait(`window.paths.some(path=>path.includes('category=privacy') && path.includes('owner=owner'))`)
 await p.wait(`!!document.querySelector('[data-action="policy-workspace-open"]')`)
 await p.evaluate(`document.querySelector('[data-action="policy-workspace-open"]').click()`)
 await p.wait(`document.body.textContent.includes('Authorized version history') && !!document.querySelector('[data-form="policy-workspace-scope"]')`)
 await p.evaluate(`var form=document.querySelector('[data-form="policy-workspace-scope"]');form.elements.namedItem('institution').value='college';form.elements.namedItem('organization').value='campus';form.requestSubmit()`)
 await p.wait(`document.body.textContent.includes('Inherited from college')`)
 await p.evaluate(`document.querySelector('[data-action="policy-workspace-open"]').click()`)
 await p.wait(`!!document.querySelector('[data-action="policy-workspace-back"]')`)
 await p.evaluate(`document.querySelector('[data-action="policy-workspace-back"]').click()`)
 await p.wait(`!!document.querySelector('[name="category"]')`)
 assert.equal(await p.evaluate(`document.querySelector('[name="category"]').value`),'privacy')
 await p.evaluate(`window.store.setPreferences({language:'es',locale:'es-ES'})`)
 await p.wait(`document.body.textContent.includes('Biblioteca de políticas')`)
 await p.evaluate(`window.store.setConnection(false)`)
 assert.equal(await p.evaluate(`document.querySelector('[data-stale="true"]')!==null`),true)
 await p.evaluate(`window.store.setConnection(true);window.readStatus=403;window.store.refresh()`)
 await p.wait(`window.store.getState().resources['policy-workspace']?.status==='denied'`)
 assert.equal(await p.evaluate(`document.querySelector('[data-action="policy-workspace-open"]')===null`),true)
 assert.deepEqual(await p.evaluate(`window.store.getState().viewState`),{})
})

test('browser authoring saves source fields and scenarios, then requires a separate reviewer before publication', {skip:chrome?false:'Chrome is not installed',timeout:90000},async t=>{
 const page=await launch(t),p=await page()
 await p.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
 await p.evaluate(`window.store.navigate('policy-drafts')`)
 await p.wait(`!!document.querySelector('[data-form="policy-source-editor"]')`)
 await p.evaluate(`var form=document.querySelector('[data-form="policy-source-editor"]');form.closest('details').open=true;for(var [key,value] of Object.entries({id:'browser-policy',title:'Browser consent policy',objective:'Respect consent',explanation:'Require consent before release.',effectiveFrom:'2030-01-01',consentScope:'records-release',changeNote:'Review the source-aware rule.'}))form.elements.namedItem(key).value=value;form.requestSubmit()`)
 await p.wait(`window.apiDrafts.length===1 && !!document.querySelector('[data-action="policy-edit-draft"]')`)
 await p.evaluate(`document.querySelector('[data-action="policy-edit-draft"]').click()`)
 await p.wait(`!!document.querySelector('[data-action="policy-edit-scenarios"]')`)
 await p.evaluate(`document.querySelector('[data-action="policy-edit-scenarios"]').click()`)
 await p.wait(`!!document.querySelector('[data-form="policy-scenarios"]')`)
 await p.evaluate(`document.querySelector('[data-form="policy-scenarios"]').requestSubmit()`)
 await p.wait(`window.saved['draft-browser']?.revision===1 && !!document.querySelector('[data-operation="simulate"]')`)
 await p.evaluate(`document.querySelector('[data-operation="simulate"]').requestSubmit()`)
 await p.wait(`!!document.querySelector('[data-operation="submit"]')`)
 assert.equal(await p.evaluate(`window.posted.find(p=>p.path.endsWith('/simulate')).body.expectedScenarioRevision`),1)
 await p.evaluate(`document.querySelector('[data-operation="submit"]').requestSubmit()`)
 await p.wait(`window.apiDrafts[0].status==='in_review'`)
 assert.equal(await p.evaluate(`!!document.querySelector('[data-form="policy-independent-review"]')`),false)
 assert.equal(await p.evaluate(`!!document.querySelector('[data-operation="publish"]')`),false)
 await p.evaluate(`window.actorId='reviewer';window.actorRoles=['policy-reviewer'];window.store.refresh()`)
 await p.wait(`window.store.getState().actor?.id==='reviewer' && window.store.getState().resources['policy-workspace']?.status==='loaded'`)
 await p.evaluate(`window.store.navigate('policy-review')`)
 await p.wait(`!!document.querySelector('[data-action="policy-edit-draft"]')`)
 await p.evaluate(`document.querySelector('[data-action="policy-edit-draft"]').click()`)
 await p.wait(`!!document.querySelector('[data-form="policy-independent-review"]')`)
 assert.equal(await p.evaluate(`window.store.getState().route`),'policy-review')
 assert.equal(await p.evaluate(`!!document.querySelector('[data-packet]') && !!document.querySelector('[data-reviewers-needed]')`),true,'the review packet shows its facts and the reviewers still needed')
 assert.equal(await p.evaluate(`[...document.querySelectorAll('[data-form="policy-independent-review"] [name="decision"]')].map(b=>b.value).join()`),'approve,changes,reject','a reviewer can approve, ask for changes or decline')
 assert.equal(await p.evaluate(`!!document.querySelector('[data-form="policy-source-editor"]')`),false)
 await p.evaluate(`var form=document.querySelector('[data-form="policy-independent-review"]');form.elements.namedItem('rationale').value='Independently checked source, scope and evidence.';form.querySelector('[value="approve"]').click()`)
 await p.wait(`window.apiDrafts[0].status==='approved'`)
 await p.evaluate(`window.actorId='author';window.actorRoles=['policy-author'];window.store.refresh()`)
 await p.wait(`window.store.getState().actor?.id==='author' && window.store.getState().resources['policy-workspace']?.status==='loaded'`)
 await p.evaluate(`window.store.navigate('policy-drafts')`)
 await p.wait(`!!document.querySelector('[data-action="policy-edit-draft"]')`)
 await p.evaluate(`document.querySelector('[data-action="policy-edit-draft"]').click()`)
 await p.wait(`!!document.querySelector('[data-operation="publish"]')`)
 await p.evaluate(`document.querySelector('[data-operation="publish"]').requestSubmit()`)
 await p.wait(`window.apiDrafts[0].status==='published'`)
 assert.equal(await p.evaluate(`window.apiDrafts[0].reviews[0].actorId`),'reviewer')
 assert.equal(await p.evaluate(`document.documentElement.scrollWidth<=window.innerWidth`),true,'structured workspace fits the phone viewport')
})

 test('browser overview shows unknown coverage and failed reminders and submits reassessment by keyboard',{skip:chrome?false:'Chrome is not installed',timeout:90000},async t=>{
 const page=await launch(t),p=await page()
 await p.wait(`document.body.textContent.includes('Policy assurance overview')`)
 assert.equal(await p.evaluate(`document.body.textContent.includes('Requirement universe is unknown.')`),true)
 assert.equal(await p.evaluate(`document.body.textContent.includes('INBOX_DELIVERY_FAILED')`),true)
 await p.evaluate(`document.querySelector('[data-form="policy-assurance-reassess"] button').focus()`)
 await p.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'})
 await p.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})
 await p.wait(`window.posted.some(row=>row.path==='/v1/platform/policy-assurance/reassess')`)
 await p.evaluate(`window.store.setPreferences({language:'es',locale:'es-ES'})`)
 await p.wait(`document.body.textContent.includes('Resumen de garantías de políticas')`)
 await p.evaluate(`window.readStatus=403;window.store.refresh()`)
 await p.wait(`window.store.getState().resources['policy-workspace']?.status==='denied'`)
 assert.equal(await p.evaluate(`!!document.querySelector('[data-form="policy-assurance-reassess"]')`),false)
})

test('browser My drafts tab shows state, last change, field changes and reviewers at 320px and 200% text in English and Spanish, left to right and right to left',{skip:chrome?false:'Chrome is not installed',timeout:120000},async t=>{
 const page=await launch(t),p=await page()
 await p.send('Emulation.setDeviceMetricsOverride',{width:320,height:800,deviceScaleFactor:1,mobile:false})
 await p.evaluate(`window.apiDrafts.push({id:'draft-mine',revision:2,author:{id:'author'},status:'in_review',displayState:'in_review',updatedAt:'2026-12-20T15:30:00.000Z',changeNote:'Align the review window with the registrar calendar',policy:{id:'release',title:'Scoped release',version:3,kind:'consent',effect:'require_approval',authority:'institution',effectiveFrom:'2027-01-01'},predecessor:{id:'release',title:'Scoped release',version:2,kind:'consent',effect:'require_consent',authority:'institution',effectiveFrom:'2026-01-01'},reviews:[{actorId:'reviewer-one',decision:'approve'}],requiredReviews:2,assuranceStale:false},{id:'draft-new',revision:1,author:{id:'author'},status:'draft',displayState:'draft',policy:{id:'fresh',title:'Brand new policy',version:1,kind:'consent',effect:'require_consent',authority:'institution',effectiveFrom:'2027-02-01'},predecessor:null,reviews:[],requiredReviews:1,assuranceStale:false})`)
 for(const [language,dir,title,last,needs] of [['en','ltr','My drafts','Last change','Needs 2 reviewers.'],['es','ltr','Mis borradores','Último cambio','Necesita 2 revisores.'],['es','rtl','Mis borradores','Último cambio','Necesita 2 revisores.'],['en','rtl','My drafts','Last change','Needs 2 reviewers.']]){
  const label=`${language}/${dir}`
  await p.evaluate(`document.documentElement.dir='${dir}';window.store.setPreferences({language:'${language}',locale:'${language==='es'?'es-US':'en-US'}',dir:'${dir}',textSize:2});window.store.navigate('policy-drafts')`)
  await p.wait(`document.querySelectorAll('[data-draft]').length===2 && document.querySelector('#app h1')?.textContent.includes(${JSON.stringify(title)})`)
  assert.equal(await p.evaluate(`document.querySelectorAll('#app h1').length`),1,`${label}: one heading`)
  const text=await p.evaluate(`document.querySelector('#app main').textContent`)
  for(const word of [last,needs,'reviewer-one']) assert.ok(text.includes(word),`${label}: ${word}`)
  assert.ok(!/\[object|undefined|NaN/.test(text),`${label}: leaked value`)
  assert.equal(await p.evaluate(`document.documentElement.scrollWidth<=window.innerWidth+1`),true,`${label}: fits 320px`)
  assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main button')].every(b=>!b.offsetParent||b.getBoundingClientRect().height>=43)`),true,`${label}: targets are 44px`)
  assert.equal(await p.evaluate(`!!document.querySelector('[data-operation="publish"], [data-operation="submit"]')`),false,`${label}: the list sends or publishes nothing`)
 }
})

test('browser Findings tab shows severity, policy, rule and source and says it proves nothing at 320px and 200% text in English and Spanish, left to right and right to left',{skip:chrome?false:'Chrome is not installed',timeout:120000},async t=>{
 const page=await launch(t),p=await page()
 await p.send('Emulation.setDeviceMetricsOverride',{width:320,height:800,deviceScaleFactor:1,mobile:false})
 await p.evaluate(`window.apiFindings.push({schemaVersion:'2026-12-05.policy-finding.v1',id:'${'a'.repeat(32)}',draftId:'draft-mine',sourceId:'f',type:'coverage-warning',severity:'warning',blocking:false,policyVersions:['release@3'],scope:{frameworks:['FERPA'],sources:[{id:'s',reference:'34 CFR 99',section:'99.31'}]},evidence:{requirementId:'req-7',message:'Requirement req-7: uncovered.'},ownerId:null,dueAt:null,status:'open',revision:1,binding:'${'b'.repeat(64)}',observedAt:'2026-12-20T15:30:00.000Z',history:[],actions:[]})`)
 for(const [language,dir,title,proof,sev,rule] of [['en','ltr','Findings','not proof of coverage','Warning','Rule involved'],['es','ltr','Hallazgos','no prueba la cobertura','Advertencia','Regla afectada'],['es','rtl','Hallazgos','no prueba la cobertura','Advertencia','Regla afectada'],['en','rtl','Findings','not proof of coverage','Warning','Rule involved']]){
  const label=`${language}/${dir}`
  await p.evaluate(`document.documentElement.dir='${dir}';window.store.setPreferences({language:'${language}',locale:'${language==='es'?'es-US':'en-US'}',dir:'${dir}',textSize:2});window.store.navigate('policy-findings')`)
  await p.wait(`document.querySelectorAll('[data-finding]').length===1 && document.querySelector('#app h1')?.textContent.includes(${JSON.stringify(title)})`)
  assert.equal(await p.evaluate(`document.querySelectorAll('#app h1').length`),1,`${label}: one heading`)
  const text=await p.evaluate(`document.querySelector('#app main').textContent`)
  for(const word of [proof,sev,rule,'req-7','release@3','FERPA']) assert.ok(text.includes(word),`${label}: ${word}`)
  assert.ok(!/\[object|undefined|NaN/.test(text),`${label}: leaked value`)
  assert.equal(await p.evaluate(`!!document.querySelector('[data-action="policy-workspace-open"]') && !!document.querySelector('[data-action="policy-edit-draft"]')`),true,`${label}: links to the policy and the draft`)
  assert.equal(await p.evaluate(`document.documentElement.scrollWidth<=window.innerWidth+1`),true,`${label}: fits 320px`)
  assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main button')].every(b=>!b.offsetParent||b.getBoundingClientRect().height>=43)`),true,`${label}: targets are 44px`)
 }
})

test('browser Findings: the owner decides with a required reason, a dismissal stays in the decided list and can be reopened, a confirmation starts a linked draft, and a reader cannot decide (8.20.16)',{skip:chrome?false:'Chrome is not installed',timeout:120000},async t=>{
 const page=await launch(t),p=await page()
 await p.send('Emulation.setDeviceMetricsOverride',{width:320,height:800,deviceScaleFactor:1,mobile:false})
 const id='a'.repeat(32)
 await p.evaluate(`window.apiFindings.push({schemaVersion:'2026-12-05.policy-finding.v1',id:'${id}',draftId:'draft-mine',sourceId:'f',type:'coverage-warning',severity:'warning',blocking:false,policyVersions:['release@3'],scope:{},evidence:{requirementId:'req-7',message:'Requirement req-7: uncovered.'},ownerId:null,dueAt:null,status:'open',revision:1,canDecide:true,binding:'${'b'.repeat(64)}',observedAt:'2026-12-20T15:30:00.000Z',history:[],actions:[]})`)
 const fit=async label=>{
  assert.equal(await p.evaluate(`document.documentElement.scrollWidth<=window.innerWidth+1`),true,`${label}: fits 320px`)
  assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main button')].every(b=>!b.offsetParent||b.getBoundingClientRect().height>=43)`),true,`${label}: targets are 44px`)
 }
 for(const [language,dir,decided,reopen,start] of [['en','ltr','Decided finding (1)','Reopen this finding','Start a draft from this finding'],['es','rtl','Hallazgo decidido (1)','Reabrir este hallazgo','Iniciar un borrador a partir de este hallazgo']]){
  const label=`${language}/${dir}`,card=`[data-finding="${id}"]`
  await p.evaluate(`window.posted=[];window.apiDrafts=[];var f=window.apiFindings[0];delete f.decision;delete f.correctiveDraftId;f.status='open';f.revision=1;f.canDecide=true;document.documentElement.dir='${dir}';window.store.setPreferences({language:'${language}',locale:'${language==='es'?'es-US':'en-US'}',dir:'${dir}',textSize:2});window.store.navigate('policy-findings')`)
  await p.wait(`document.querySelector('${card}[data-decided=open] form[data-form=policy-finding-decision]')`)
  await fit(label)
  assert.equal(await p.evaluate(`document.querySelector('${card} textarea[name=reason]').required`),true,`${label}: the reason is required`)
  await p.evaluate(`document.querySelector('${card} textarea[name=reason]').value='Tracked in another report.';document.querySelector('${card} button[value=dismiss]').click()`)
  await p.wait(`document.querySelector('[data-findings=decided] ${card}[data-decided=dismissed]')`)
  assert.deepEqual(await p.evaluate(`window.posted.map(x=>[x.path.split('/').slice(-1)[0],x.body.decision,x.body.reason,x.body.expectedRevision])`),[['decision','dismiss','Tracked in another report.',1]],`${label}: the dismissal was posted with its reason and revision`)
  const text=await p.evaluate(`document.querySelector('#app main').textContent`)
  for(const word of [decided,'Tracked in another report.',reopen,'author']) assert.ok(text.includes(word),`${label}: ${word}`)
  await fit(label)
  await p.evaluate(`document.querySelector('${card} [data-action=policy-finding-reopen]').click()`)
  await p.wait(`document.querySelector('[data-findings=open] ${card}[data-decided=open]')`)
  await p.evaluate(`document.querySelector('${card} textarea[name=reason]').value='This is a real gap.';document.querySelector('${card} button[value=confirm]').click()`)
  await p.wait(`document.querySelector('${card}[data-decided=confirmed] [data-action=policy-finding-draft]')`)
  assert.ok((await p.evaluate(`document.querySelector('#app main').textContent`)).includes(start),`${label}: offers a draft`)
  await fit(label)
  await p.evaluate(`document.querySelector('${card} [data-action=policy-finding-draft]').click()`)
  await p.wait(`window.store.getState().route==='policy-drafts' && document.querySelector('[data-from-finding="${id}"]')`)
  assert.deepEqual(await p.evaluate(`window.posted.slice(-1).map(x=>[x.path.split('/').slice(-1)[0],x.body.expectedRevision])`),[['draft',4]],`${label}: the draft request carries the revision`)
  await fit(label)
 }
 await p.evaluate(`var f=window.apiFindings[0];delete f.decision;delete f.correctiveDraftId;f.status='open';f.canDecide=false;window.store.navigate('policy-findings')`)
 await p.wait(`document.querySelector('${`[data-finding="${id}"]`} [data-reader-note]')`)
 assert.equal(await p.evaluate(`!document.querySelector('[data-form=policy-finding-decision]')`),true,'a reader sees no decision form')
})

test('browser History tab lists versions with author, reviewers and reason, compares two and proposes a rollback only as a draft at 320px and 200% text in English and Spanish, left to right and right to left',{skip:chrome?false:'Chrome is not installed',timeout:120000},async t=>{
 const page=await launch(t),p=await page()
 await p.send('Emulation.setDeviceMetricsOverride',{width:320,height:800,deviceScaleFactor:1,mobile:false})
 await p.evaluate(`window.historyRows=[{id:'release',version:2,title:'Server-owned release policy',objective:'Protect records',explanation:'Consent first',effect:'require_consent',effectiveFrom:'2026-06-01',metadata:{ownerId:'office',reviewBy:'2027-06-01',frameworks:['ferpa'],sources:[{id:'s',reference:'34 CFR 99',section:'99.31'}]},inventory:{state:'active',enforcement:'mapped'},publication:{at:'2026-05-20T15:00:00.000Z',reviewers:[{actorId:'reviewer-one'},{actorId:'reviewer-two'}]},provenance:{authorId:'author',reason:'Tighten consent after the audit'},capabilities:{write:true}},{id:'release',version:1,title:'Server-owned release policy',objective:'Protect records',explanation:'Consent',effect:'require_consent',effectiveFrom:'2026-01-01',effectiveUntil:'2026-06-01',metadata:{ownerId:'office'},inventory:{state:'superseded',enforcement:'mapped'},publication:{at:'2025-12-20T15:00:00.000Z',reviewers:[{actorId:'reviewer-one'}]},provenance:{authorId:'author',reason:'First version'},capabilities:{write:true}}]`)
 for(const [language,dir,title,compare,reason,rollback] of [['en','ltr','History','Version 1 beside version 2','Tighten consent after the audit','Propose rollback as a draft'],['es','ltr','Historial','Versión 1 junto a la versión 2','Tighten consent after the audit','Proponer como borrador volver a la versión'],['es','rtl','Historial','Versión 1 junto a la versión 2','Tighten consent after the audit','Proponer como borrador volver a la versión'],['en','rtl','History','Version 1 beside version 2','Tighten consent after the audit','Propose rollback as a draft']]){
  const label=`${language}/${dir}`
  await p.evaluate(`document.documentElement.dir='${dir}';window.store.setPreferences({language:'${language}',locale:'${language==='es'?'es-US':'en-US'}',dir:'${dir}',textSize:2});window.store.navigate('policy-history')`)
  await p.wait(`document.querySelectorAll('[data-history]').length===1 && document.querySelector('#app h1')?.textContent.includes(${JSON.stringify(title)})`)
  assert.equal(await p.evaluate(`document.querySelectorAll('#app h1').length`),1,`${label}: one heading`)
  const text=await p.evaluate(`document.querySelector('#app main').textContent`)
  for(const word of [compare,reason,rollback,'reviewer-one, reviewer-two','34 CFR 99']) assert.ok(text.includes(word),`${label}: ${word}`)
  assert.ok(!/\[object|undefined|NaN/.test(text),`${label}: leaked value`)
  assert.equal(await p.evaluate(`document.documentElement.scrollWidth<=window.innerWidth+1`),true,`${label}: fits 320px`)
  assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main button, #app main select, #app main input')].every(b=>!b.offsetParent||b.getBoundingClientRect().height>=43)`),true,`${label}: targets are 44px`)
  assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main select, #app main input, #app main button')].every(c=>c.labels?.length||c.textContent.trim()||c.getAttribute('aria-label'))`),true,`${label}: controls are named`)
 }
 await p.evaluate(`window.posted.length=0;const form=document.querySelector('[data-form=policy-history-rollback]');form.elements.effectiveFrom.value='2027-01-01';form.elements.changeNote.value='Restore the first version';form.requestSubmit()`)
 await p.wait(`window.posted.some(entry=>entry.path==='/v1/platform/policies/rollback')`)
 assert.deepEqual(await p.evaluate(`window.posted.find(entry=>entry.path==='/v1/platform/policies/rollback').body`),{policyId:'release',version:1,effectiveFrom:'2027-01-01T00:00:00.000Z',effectiveUntil:null,changeNote:'Restore the first version'})
 assert.equal(await p.evaluate(`window.posted.every(entry=>entry.path==='/v1/platform/policies/rollback')`),true,'a rollback only proposes a draft')
})

test('browser History tab exports a policy for audit and answers an as-of question with version ids at 320px and 200% text in English and Spanish, left to right and right to left',{skip:chrome?false:'Chrome is not installed',timeout:120000},async t=>{
 const page=await launch(t),p=await page()
 await p.send('Emulation.setDeviceMetricsOverride',{width:320,height:800,deviceScaleFactor:1,mobile:false})
 await p.evaluate(`window.actorId='auditor-1';window.actorRoles=['auditor'];window.historyRows=[{id:'release',version:2,title:'Server-owned release policy',effectiveFrom:'2026-06-01',inventory:{state:'active'},publication:{at:'2026-05-20T15:00:00.000Z',reviewers:[{actorId:'reviewer-one',name:'Riley Reviewer'},{actorId:'reviewer-two'}]},provenance:{authorId:'author',reason:'Tighten consent after the audit'}},{id:'release',version:1,title:'Server-owned release policy',effectiveFrom:'2026-01-01',effectiveUntil:'2026-06-01',inventory:{state:'superseded'}}]`)
 for(const [language,dir,ask,askButton,answerWord,refusalWord,exportButton,readyWord] of [['en','ltr','What did a policy say on a date?','Ask','was in force as','The question names no date','Prepare CSV export','prepared on'],['es','ltr','¿Qué decía una política en una fecha?','Preguntar','estaba vigente como','La pregunta no indica una fecha','Preparar exportación CSV','preparadas el'],['es','rtl','¿Qué decía una política en una fecha?','Preguntar','estaba vigente como','La pregunta no indica una fecha','Preparar exportación CSV','preparadas el'],['en','rtl','What did a policy say on a date?','Ask','was in force as','The question names no date','Prepare CSV export','prepared on']]){
  const label=`${language}/${dir}`
  await p.evaluate(`document.documentElement.dir='${dir}';window.store.setPreferences({language:'${language}',locale:'${language==='es'?'es-US':'en-US'}',dir:'${dir}',textSize:2});window.store.navigate('policy-history')`)
  await p.wait(`document.querySelector('[data-form=policy-history-asof]') && document.querySelectorAll('[data-history]').length===1`)
  const text=await p.evaluate(`document.querySelector('#app main').textContent`)
  for(const word of [ask,askButton,exportButton,'Riley Reviewer (reviewer-one), reviewer-two']) assert.ok(text.includes(word),`${label}: ${word}`)
  await p.evaluate(`window.posted.length=0;{const f=document.querySelector('[data-form=policy-history-asof]');f.elements.question.value='what did release say last March';f.requestSubmit()}`)
  await p.wait(`document.querySelector('[data-as-of-answer=answered]')`)
  assert.deepEqual(await p.evaluate(`window.posted.map(entry=>[entry.path,entry.body])`),[['/v1/platform/policy-assistant/as-of',{question:'what did release say last March'}]],`${label}: the question is the only thing sent`)
  const answer=await p.evaluate(`document.querySelector('[data-as-of-answer]').textContent`)
  for(const word of [answerWord,'release@v1','Consent first']) assert.ok(answer.includes(word),`${label}: answer has ${word}`)
  assert.equal(await p.evaluate(`document.documentElement.scrollWidth<=window.innerWidth+1`),true,`${label}: the answer fits 320px`)
  await p.evaluate(`{const f=document.querySelector('[data-form=policy-history-asof]');f.elements.question.value='refuse this';f.requestSubmit()}`)
  await p.wait(`document.querySelector('[data-as-of-answer=refused]')`)
  assert.ok((await p.evaluate(`document.querySelector('[data-as-of-answer]').textContent`)).includes(refusalWord),`${label}: refusal reason`)
  await p.evaluate(`document.querySelector('[data-action=policy-history-export][data-format=csv]').click()`)
  await p.wait(`document.querySelector('[data-history-export=release]')`)
  assert.ok((await p.evaluate(`document.querySelector('[data-history-export]').textContent`)).includes(readyWord),`${label}: export ready`)
  assert.equal(await p.evaluate(`document.querySelector('[data-history-export] a[download]').getAttribute('href').startsWith('data:text/csv;charset=utf-8,')`),true,`${label}: a CSV download`)
  assert.equal(await p.evaluate(`document.querySelectorAll('[data-history-export] tbody tr').length`),2,`${label}: both versions listed`)
  assert.equal(await p.evaluate(`document.documentElement.scrollWidth<=window.innerWidth+1`),true,`${label}: the export fits 320px`)
  assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main button, #app main select, #app main input, #app main a.ds-button')].every(b=>!b.offsetParent||b.getBoundingClientRect().height>=43)`),true,`${label}: targets are 44px`)
  assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main select, #app main input, #app main button')].every(c=>c.labels?.length||c.textContent.trim()||c.getAttribute('aria-label'))`),true,`${label}: controls are named`)
  assert.equal(await p.evaluate(`window.paths.some(path=>path.includes('/history-export?format=csv'))`),true,`${label}: the export is a read`)
 }
})

test('browser connected Policy library lists the open filters and says what is missing at 320px and 200% text in English and Spanish, left to right and right to left',{skip:chrome?false:'Chrome is not installed',timeout:90000},async t=>{
 const page=await launch(t),p=await page()
 await p.send('Emulation.setDeviceMetricsOverride',{width:320,height:800,deviceScaleFactor:1,mobile:false})
 await p.evaluate(`window.historyRows=[{id:'bare',version:1,title:'Server bare policy',effectiveFrom:'2026-01-01',inventory:{state:'active'}}]`)
 for(const [language,dir,title,filters,owner,source] of [['en','ltr','Policy library','Open filters','Owner not recorded','No source recorded'],['es','ltr','Biblioteca de políticas','Filtros abiertos','Responsable no registrado','Sin fuente registrada'],['es','rtl','Biblioteca de políticas','Filtros abiertos','Responsable no registrado','Sin fuente registrada'],['en','rtl','Policy library','Open filters','Owner not recorded','No source recorded']]){
  const label=`${language}/${dir}`
  await p.evaluate(`document.documentElement.dir='${dir}';window.store.setPreferences({language:'${language}',locale:'${language==='es'?'es-US':'en-US'}',dir:'${dir}',textSize:2});window.store.navigate('policy-library')`)
  await p.wait(`document.querySelector('#app h1')?.textContent.includes(${JSON.stringify(title)}) && document.querySelector('[data-open-filters]')`)
  assert.equal(await p.evaluate(`document.querySelectorAll('#app h1').length`),1,`${label}: one heading`)
  const text=await p.evaluate(`document.querySelector('#app main').textContent`)
  for(const word of [filters,owner,source,'Server bare policy']) assert.ok(text.includes(word),`${label}: ${word}`)
  assert.ok(!/\[object|undefined|NaN/.test(text),`${label}: leaked value`)
  assert.equal(await p.evaluate(`document.documentElement.scrollWidth<=window.innerWidth+1`),true,`${label}: fits 320px`)
  assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main button, #app main select, #app main input')].every(b=>!b.offsetParent||b.getBoundingClientRect().height>=43)`),true,`${label}: targets are 44px`)
  assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main select, #app main input, #app main button')].every(c=>c.labels?.length||c.textContent.trim()||c.getAttribute('aria-label'))`),true,`${label}: controls are named`)
 }
})

test('browser connected assistant: a sentence becomes a proposal the author must take, an unsupported condition is refused with its reason, and nothing is published (8.20.17)',{skip:chrome?false:'Chrome is not installed',timeout:120000},async t=>{
 const page=await launch(t),p=await page()
 const fits=async label=>{
  assert.equal(await p.evaluate(`document.documentElement.scrollWidth<=window.innerWidth+1`),true,`${label}: fits`)
  assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main button, #app main input')].every(b=>!b.offsetParent||b.getBoundingClientRect().height>=43)`),true,`${label}: targets are 44px`)
  assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main select, #app main input, #app main button')].every(c=>c.labels?.length||c.textContent.trim()||c.getAttribute('aria-label'))`),true,`${label}: controls are named`)
  assert.ok(!/\[object|undefined|NaN/.test(await p.evaluate(`document.querySelector('#app main').textContent`)),`${label}: leaked value`)
 }
 for(const width of [1024,320]){
  await p.send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false})
  for(const [language,dir,heading,refusedHead,reason,badge,take,cited,effect] of [
   ['en','ltr','Ask the policy assistant for a draft','The assistant did not draft a proposal','a standing','Proposed by the assistant','Take this proposal as my draft','Simulation cited','Proposed by the assistant: Release policy, payload.credits from 18 to 20.'],
   ['es','rtl','Pide un borrador al asistente de políticas','El asistente no redactó una propuesta','una situación académica','Propuesto por el asistente','Tomar esta propuesta como mi borrador','Simulación citada','Propuesto por el asistente: Release policy, payload.credits de 18 a 20.'],
  ]){
   const label=`${language}/${dir}/${width}`
   await p.evaluate(`window.posted=[];window.apiDrafts=[];document.documentElement.dir='${dir}';window.store.setPreferences({language:'${language}',locale:'${language==='es'?'es-US':'en-US'}',dir:'${dir}',textSize:2});window.store.setViewState({assistantResult:null});window.store.navigate('studio')`)
   await p.wait(`document.querySelector('[data-form=policy-assistant-propose]') && document.querySelector('#app main').textContent.includes(${JSON.stringify(heading)})`)
   await fits(label)
   // The refused request: only the reason is shown, nothing is drafted.
   await p.evaluate(`var f=document.querySelector('[data-form=policy-assistant-propose]');f.elements.words.value='allow 20 credits for seniors in good standing';f.requestSubmit()`)
   await p.wait(`document.querySelector('[data-assistant=refused][data-reason=UNSUPPORTED_CONDITION]')`)
   const refused=await p.evaluate(`document.querySelector('[data-assistant=refused]').textContent`)
   for(const word of [refusedHead,reason]) assert.ok(refused.includes(word),`${label}: ${word}`)
   assert.equal(await p.evaluate(`window.apiDrafts.length`),0,`${label}: nothing was drafted`)
   await fits(label)
   // The accepted request: a proposal in My drafts, waiting for the author.
   await p.evaluate(`var f=document.querySelector('[data-form=policy-assistant-propose]');f.elements.words.value='raise the release limit to 20';f.requestSubmit()`)
   await p.wait(`window.store.getState().route==='policy-drafts' && document.querySelector('[data-draft=draft-proposed] [data-effect][data-effect-recorded=no]')`)
   const card=await p.evaluate(`document.querySelector('[data-draft=draft-proposed]').textContent`)
   for(const word of [badge,take,effect]) assert.ok(card.includes(word),`${label}: ${word}`)
   assert.equal(await p.evaluate(`!document.querySelector('[data-draft=draft-proposed] [data-form=policy-lifecycle]')`),true,`${label}: the proposal has no simulate, submit or publish control`)
   assert.deepEqual(await p.evaluate(`window.posted.map(x=>x.path.split('/').slice(-2).join('/'))`),['policy-assistant/proposals','policy-assistant/proposals'],`${label}: the assistant was only asked`)
   await fits(label)
   // The author takes it; the same request path adopts it, and nothing is published.
   await p.evaluate(`document.querySelector('[data-form=policy-adopt] button').click()`)
   await p.wait(`window.apiDrafts[0].status==='draft' && !document.querySelector('[data-form=policy-adopt]')`)
   assert.equal(await p.evaluate(`window.posted.some(x=>/publish|submit|review/.test(x.path))`),false,`${label}: the assistant path never publishes, sends or reviews`)
  }
 }
})

// 8.20.19: connected My drafts: discard and duplicate are the author's own, a discarded draft is hidden behind "Show discarded", in both languages and directions.
test('browser My drafts discards and duplicates the author\'s own drafts and shows discarded ones on request at 320px and 200% text in English and Spanish, left to right and right to left',{skip:chrome?false:'Chrome is not installed',timeout:180000},async t=>{
 const page=await launch(t),p=await page()
 await p.send('Emulation.setDeviceMetricsOverride',{width:320,height:800,deviceScaleFactor:1,mobile:false})
 const base=(id,status,policyId,extra={})=>`{id:'${id}',revision:1,author:{id:'author'},status:'${status}',displayState:'${status}',updatedAt:'2026-12-20T15:30:00.000Z',changeNote:'Note ${id}',policy:{id:'${policyId}',title:'Policy ${policyId}',version:3,kind:'consent',effect:'require_approval',authority:'institution',effectiveFrom:'2027-01-01'},predecessor:null,reviews:[],requiredReviews:1,assuranceStale:false${extra.more||''}}`
 const seed=`window.apiDrafts.length=0;window.apiDrafts.push(${base('draft-review','in_review','inrev')},${base('draft-new','draft','fresh')},${base('draft-rej','rejected','rejpol')},{...${base('draft-other','draft','theirs')},author:{id:'someone-else'}})`
 for(const [language,dir,title,show,hide,discardBtn,dupBtn,inReview] of [['en','ltr','My drafts','Show discarded (1 draft)','Hide discarded drafts','Discard this draft','Duplicate as a new draft','You can discard it after a reviewer returns it to you.'],['es','ltr','Mis borradores','Mostrar descartados (1 borrador)','Ocultar borradores descartados','Descartar este borrador','Duplicar como borrador nuevo','Podrás descartarlo cuando un revisor te lo devuelva.'],['es','rtl','Mis borradores','Mostrar descartados (1 borrador)','Ocultar borradores descartados','Descartar este borrador','Duplicar como borrador nuevo','Podrás descartarlo cuando un revisor te lo devuelva.'],['en','rtl','My drafts','Show discarded (1 draft)','Hide discarded drafts','Discard this draft','Duplicate as a new draft','You can discard it after a reviewer returns it to you.']]){
  const label=`${language}/${dir}`
  await p.evaluate(`${seed};document.documentElement.dir='${dir}';window.store.setPreferences({language:'${language}',locale:'${language==='es'?'es-US':'en-US'}',dir:'${dir}',textSize:2});window.store.setViewState({showDiscarded:false});window.store.navigate('policy-drafts');window.store.refresh()`)
  await p.wait(`document.querySelectorAll('[data-draft]').length===3 && document.querySelector('#app h1')?.textContent.includes(${JSON.stringify(title)})`)
  const text=await p.evaluate(`document.querySelector('#app main').textContent`)
  for(const word of [inReview,discardBtn,dupBtn]) assert.ok(text.includes(word),`${label}: ${word}`)
  assert.equal(await p.evaluate(`!!document.querySelector('[data-draft="draft-review"] [data-form="policy-draft-discard"]')`),false,`${label}: no discard while in review`)
  assert.equal(await p.evaluate(`!!document.querySelector('[data-draft="draft-new"] [data-form="policy-draft-discard"]')`),true,`${label}: own draft can be discarded`)
  assert.equal(await p.evaluate(`!!document.querySelector('[data-draft="draft-new"] [data-action="policy-draft-duplicate"]')`),false,`${label}: an open draft is not duplicated`)
  assert.equal(await p.evaluate(`!!document.querySelector('[data-draft="draft-rej"] [data-action="policy-draft-duplicate"]')`),true,`${label}: a rejected draft can be duplicated`)
  assert.equal(await p.evaluate(`!!document.querySelector('[data-draft="draft-other"]')`),false,`${label}: another author's draft is not listed`)
  assert.equal(await p.evaluate(`!!document.querySelector('[data-action="policy-discarded-toggle"]')`),false,`${label}: nothing discarded, nothing to show`)
  assert.equal(await p.evaluate(`document.documentElement.scrollWidth<=window.innerWidth+1`),true,`${label}: fits 320px`)
  assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main button, #app main input')].every(b=>!b.offsetParent||b.getBoundingClientRect().height>=43)`),true,`${label}: targets are 44px`)
  // Discard with a reason: it leaves the list and a control offers it back.
  await p.evaluate(`{const f=document.querySelector('[data-draft="draft-new"] [data-form="policy-draft-discard"]');f.querySelector('[name=reason]').value='Not needed';f.requestSubmit()}`)
  await p.wait(`!document.querySelector('[data-draft="draft-new"]') && document.querySelector('[data-action="policy-discarded-toggle"]')`)
  assert.equal(await p.evaluate(`window.posted.at(-1).path.endsWith('/draft-new/discard') && window.posted.at(-1).body.reason==='Not needed'`),true,`${label}: the discard is posted with its reason`)
  assert.ok((await p.evaluate(`document.querySelector('[data-action="policy-discarded-toggle"]').textContent`)).includes(show),`${label}: ${show}`)
  assert.equal(await p.evaluate(`document.querySelector('[data-action="policy-discarded-toggle"]').getAttribute('aria-expanded')`),'false')
  await p.evaluate(`document.querySelector('[data-action="policy-discarded-toggle"]').click()`)
  await p.wait(`document.querySelector('[data-discarded-list] [data-draft="draft-new"]')`)
  assert.ok((await p.evaluate(`document.querySelector('[data-action="policy-discarded-toggle"]').textContent`)).includes(hide),`${label}: ${hide}`)
  assert.equal(await p.evaluate(`!!document.querySelector('[data-discarded-list] [data-draft="draft-new"] [data-action="policy-draft-duplicate"]') && !document.querySelector('[data-discarded-list] [data-form="policy-draft-discard"]')`),true,`${label}: a discarded draft offers duplicate only`)
  assert.equal(await p.evaluate(`document.documentElement.scrollWidth<=window.innerWidth+1`),true,`${label}: discarded list fits 320px`)
  assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main button, #app main input')].every(b=>!b.offsetParent||b.getBoundingClientRect().height>=43)`),true,`${label}: discarded list targets are 44px`)
  // Duplicate the discarded draft: a fresh draft appears in the active list.
  await p.evaluate(`document.querySelector('[data-discarded-list] [data-draft="draft-new"] [data-action="policy-draft-duplicate"]').click()`)
  await p.wait(`document.querySelector('[data-draft="draft-copy"][data-draft]') && document.querySelector('[data-duplicated-from="draft-new"]')`)
  assert.equal(await p.evaluate(`window.posted.at(-1).path.endsWith('/draft-new/duplicate')`),true,`${label}: the duplicate is posted`)
  await p.evaluate(`document.querySelector('[data-action="policy-discarded-toggle"]').click()`)
  await p.wait(`!document.querySelector('[data-discarded-list]')`)
  assert.ok(!/\[object|undefined|NaN/.test(await p.evaluate(`document.querySelector('#app main').textContent`)),`${label}: leaked value`)
 }
})
// Step 8.20.21: the connected Simulation lab shows the server's before and after counts, the flipped cases with reasons and the run version.
test('browser connected Simulation lab shows counts, flipped cases and the run version, with a case-set picker only for more than one set (8.20.21)', {skip:chrome?false:'Chrome is not installed',timeout:120000}, async t => {
 const page=await launch(t),p=await page()
 // The fixture page has no stylesheet; load the kernel's so the select is sized as it is in the app.
 await p.evaluate(`document.head.appendChild(Object.assign(document.createElement('style'),{textContent:${JSON.stringify(readFileSync(fileURLToPath(new URL('../../ui-kernel/src/style.css', import.meta.url)), 'utf8'))}}))`)
 const run={runId:'draft-lab-run-2',version:2,at:'2026-12-22T15:00:00.000Z',caseSet:'history',caseCount:30,comparison:{before:{require_approval:30},after:{deny:21,require_approval:9},flipped:Array.from({length:20},(_,i)=>({caseRef:i+1,workUnitIds:['highered.academics.academic-plan'],direction:'stricter',reason:'outcome',before:{outcome:'require_approval',consentScopes:[],approverRoles:['advisor']},after:{outcome:'deny',consentScopes:[],approverRoles:[]}})),flippedTotal:21,flippedLimit:20}}
 await p.evaluate(`window.simResult={summary:{replayed:30,unchanged:9,looser:0,stricter:21},run:${JSON.stringify(run)}};window.apiDrafts=[{id:'draft-lab',revision:1,author:{id:window.actorId},policy:{id:'release',title:'Release policy',version:3},status:'draft',reviews:[],requiredReviews:1,assuranceStale:false,caseSets:[{id:'synthetic'},{id:'history',count:30}],simulation:null}]`)
 const cases=[['en','en-US','ltr','Cases that flip','9 cases flip'.replace('9','21'),'Case set','Recorded run'],['es','es-US','ltr','Casos que cambian','Cambian 21 casos','Conjunto de casos','Ejecución registrada'],['es','es-US','rtl','Casos que cambian','Cambian 21 casos','Conjunto de casos','Ejecución registrada'],['en','en-US','rtl','Cases that flip','21 cases flip','Case set','Recorded run']]
 for(const width of [1024,320]){
  await p.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false})
  for(const [language,locale,dir,heading,summary,picker,runLabel] of cases){
   const label=`${locale}/${dir}/${width}`
   await p.evaluate(`window.posted=[];window.apiDrafts[0].simulation=null;window.apiDrafts[0].revision=1;document.documentElement.dir='${dir}';window.store.setPreferences({language:'${language}',locale:'${locale}',dir:'${dir}',textSize:2});window.store.setViewState({editDraftId:'draft-lab'});window.store.navigate('policy-simulation')`)
   await p.wait(`document.querySelector('[data-draft=draft-lab] [data-lab-norun]') && document.querySelector('[data-case-set]')`)
   assert.equal(await p.evaluate(`document.querySelectorAll('[data-case-set] input[name=caseSet]').length`),2,`${label}: the picker lists both sets`)
   await p.evaluate(`var f=document.querySelector('[data-form=policy-lifecycle][data-operation=simulate]');f.elements.namedItem('caseSet').value='history';f.requestSubmit()`)
   await p.wait(`document.querySelector('[data-lab-flipped]')`)
   assert.equal(await p.evaluate(`window.posted.find(x=>x.path.endsWith('/simulate')).body.caseSet`),'history',`${label}: the chosen set was sent`)
   const text=await p.evaluate(`document.querySelector('[data-draft=draft-lab]').textContent`)
   for(const word of [heading,summary,runLabel]) assert.ok(text.includes(word),`${label}: ${word}`)
   assert.equal(await p.evaluate(`document.querySelectorAll('[data-flipped-case]').length`),20,`${label}: the list is bounded`)
   assert.ok(await p.evaluate(`!!document.querySelector('[data-lab-before]') && !!document.querySelector('[data-lab-after]') && !!document.querySelector('[data-run-version="2"]')`),`${label}: counts and version`)
   assert.ok(await p.evaluate(`!!document.querySelector('[data-source=live]')`),`${label}: live label`)
   assert.equal(await p.evaluate(`['[object','undefined','NaN','proposalId'].some(w=>document.querySelector('#app main').textContent.includes(w))`),false,`${label}: a value leaked`)
   // The run, counts, flipped cases and picker must fit. (The existing revise form in the same packet is not part of this step.)
   assert.equal(await p.evaluate(`[...document.querySelectorAll('[data-lab-run],[data-lab-run] *,[data-lab-flipped],[data-lab-flipped] *,[data-case-set]')].filter(el=>{var b=el.getBoundingClientRect();return b.right>innerWidth+1||b.left<-1}).map(el=>el.outerHTML.slice(0,100)).join('~')`),'',`${label}: the lab overflows`)
   assert.equal(await p.evaluate(`[...document.querySelectorAll('#app main button, #app main select, #app main input:not([type=hidden]):not([type=checkbox]):not([type=radio]), #app main [data-case-set] label')].filter(el=>el.offsetParent&&el.getBoundingClientRect().height<43).map(el=>el.outerHTML.slice(0,90)).join('~')`),'',`${label}: a control is under 44px`)
  }
 }
 // One set only: no picker.
 await p.evaluate(`window.apiDrafts[0].caseSets=[{id:'synthetic'}];window.store.refresh()`)
 await p.wait(`document.querySelector('[data-draft=draft-lab]') && !document.querySelector('[data-case-set]')`)
})
