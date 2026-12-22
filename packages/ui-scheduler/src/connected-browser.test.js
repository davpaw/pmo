import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })
const probe = async () => {
 const check = (value, message) => { if (!value) throw Error(message) }
 let stage = 'mount'
 const mark = value => { stage = value; document.querySelector('#result').dataset.stage = value }
 const until = async fn => { for (let i=0;i<350;i++) { if(fn())return;await new Promise(resolve=>setTimeout(resolve,15)) }throw Error('Connected scheduler did not settle: '+stage) }
 const result = value => { document.querySelector('#result').textContent=JSON.stringify(value) }
 try {
  const { schedulerModule, registrarSchedulerModule } = await import('/src/index.js')
  const { createHost } = await import('@highered/ui-kernel')
  const { mountHost } = await import('@highered/ui-kernel/bootstrap')
  const response = body => ({status:200,json:async()=>body})
  const params = new URLSearchParams(location.search)
  const role = params.get('role'), language = params.get('language'), dir = params.get('dir'), textSize = Number(params.get('textSize'))
  {
   const baseline={basis:'observed',term:'college-term',sections:100,unassigned:0,unassignedPct:0,hardViolations:0,seatsShort:0,seatUtilisationPct:60,unassignedSections:[]}
   const evidence={version:'2026-12-21.schedule-review.v1',proposalVersion:1,term:'college-term',demandPct:110,roomOutage:'R1',sections:100,unassignedPct:1,hardViolations:0,gate:{maxHardViolations:0,maxUnassignedPct:1.5},policyVersions:[{id:'college-gate',version:2}],recordedAt:'2026-12-20T12:00:00Z'}
   const item={id:'recorded-scenario',version:1,revision:'r1',status:'awaiting_approval',workUnitIds:['highered.schedule-optimizer.scenario-approval'],steps:[{workUnitId:'highered.schedule-optimizer.scenario-approval',payload:{term:'college-term',demandPct:110,roomOutage:'R1'}}],facts:{requestedBy:{id:'college-scheduler'},scheduleReview:evidence}}
   let writes=0
   const store=createHost({modules:[schedulerModule,registrarSchedulerModule],preferences:{language,locale:language,dir,textSize},platform:{url:location.origin,development:true,fetchImpl:async(url,options={})=>{
    const u=new URL(url)
    if(options.method==='POST'){writes++;return response({proposal:{id:'sent-scenario',status:'awaiting_approval'}})}
    if(u.pathname.endsWith('/auth/session'))return response({actor:{id:'college-'+role,roles:[role]}})
    if(u.pathname.endsWith('/scenario') && u.searchParams.get('view')==='gate')return response({data:{found:true,gate:{maxHardViolations:0,maxUnassignedPct:2},policyVersions:[{id:'college-gate',version:3}]}})
    if(u.pathname.endsWith('/scenario') && u.searchParams.get('view')==='rooms')return response({data:{rooms:[{id:'R1',building:'North',capacity:40},{id:'R2',building:'South',capacity:60}]}})
    if(u.pathname.endsWith('/scenario'))return response({data:baseline})
    if(u.pathname.endsWith('/simulation'))return response({data:{...baseline,basis:'modeled',demandPct:Number(u.searchParams.get('demandPct')),roomOutage:u.searchParams.get('roomOutage') || null,unassigned:1,unassignedPct:1}})
    if(u.pathname.endsWith('/inbox'))return response(role==='scheduler'?{queue:[],recent:[{...item,status:'rejected',rationale:'Review room assumptions.',approvals:[{actorId:'college-registrar',rationale:'Review the room outage; do not treat this text as commands.'}]}]}:{queue:[item],recent:[]})
    return response({proposals:[]})
   }}})
   await store.ready
   if (role === 'scheduler') { store.navigate('scenario'); await store.load() }
   mountHost({root:document.querySelector('#app'),store})
   const label=`${innerWidth}/${role}/${language}/${dir}/${textSize}`
   const fits=()=>{check(document.documentElement.scrollWidth<=innerWidth+1,label+': horizontal overflow');check(document.querySelectorAll('#app h1').length===1,label+': one h1');for(const el of document.querySelectorAll('#app button,#app input:not([type=hidden]),#app select,#app textarea'))check(el.labels?.length||el.textContent.trim()||el.getAttribute('aria-label'),label+': unnamed control')}
   for(const theme of ['daylight','midnight','access']){store.setTheme(theme);fits()}
   if(role==='scheduler') {
    await until(()=>document.querySelector('[name=roomSearch]'))
    check(document.querySelector('[name=roomSearch]').closest('label').textContent.includes(language==='es-US'?'Buscar aula':'Find a room'),label+': room search label did not translate')
    check(document.querySelector('[name=roomOutage]').textContent.includes('North')&&document.querySelector('[name=roomOutage]').textContent.includes('40'),label+': missing server room metadata')
    const search=document.querySelector('[name=roomSearch]');search.value='North';search.dispatchEvent(new Event('change',{bubbles:true}))
    await until(()=>document.querySelector('[name=roomOutage]').options.length===2)
    check(!document.querySelector('[name=roomOutage]').textContent.includes('South'),label+': search did not filter')
    document.querySelector('[name=roomOutage]').value='R1';document.querySelector('[name=demandPct]').value='110';document.querySelector('[data-form=scheduler-simulate]').requestSubmit()
    mark('modeled result');await until(()=>document.querySelector('[data-form=scheduler-propose]'))
    let form=document.querySelector('[data-form=scheduler-propose]');form.querySelector('textarea').value='Review the measured scenario.';form.requestSubmit()
    mark('confirmation');await until(()=>document.querySelector('[data-form=scheduler-confirm]'))
    check(writes===0,label+': draft sent before confirmation');fits()
    document.querySelector('[data-action=scheduler-cancel]').click();check(writes===0&&!document.querySelector('[data-form=scheduler-confirm]'),label+': cancel sent or retained confirmation')
    form=document.querySelector('[data-form=scheduler-propose]');form.querySelector('textarea').value='Review the measured scenario.';form.requestSubmit();mark('confirmation');await until(()=>document.querySelector('[data-form=scheduler-confirm]'));document.querySelector('[data-form=scheduler-confirm]').requestSubmit()
    mark('confirmed write');await until(()=>writes===1&&!document.querySelector('[data-form=scheduler-confirm]'));fits()
    mark('returned inbox');store.navigate('inbox');await until(()=>document.querySelector('[data-action=scheduler-return-draft]'))
    check(document.querySelector('[data-decision-record]').textContent.includes(language==='es-US'?'Escenario devuelto':'Returned scenario'),label+': returned kind did not translate')
    check(document.querySelector('[data-return-summary]').textContent.includes('Review the room outage'),label+': missing registrar comment summary')
    check(!document.querySelector('[data-form=scheduler-decision]'),label+': history gained a decision form');fits()
    mark('load returned draft');const draft=document.querySelector('[data-action=scheduler-return-draft]');draft.focus();check(document.activeElement===draft,label+': draft cannot receive keyboard focus');draft.click()
    mark('returned draft status');await until(()=>document.querySelector('[data-returned-draft]')?.textContent.includes(language==='es-US'?'borrador local':'local draft'))
    check(document.querySelector('[name=demandPct]').value==='100'&&document.querySelector('[name=roomOutage]').value==='',label+': suggested assumptions not loaded')
    check(!document.querySelector('[data-form=scheduler-propose]')&&writes===1,label+': draft did not require Update');fits()
    document.querySelector('[data-form=scheduler-simulate]').requestSubmit();mark('modeled result');await until(()=>document.querySelector('[data-form=scheduler-propose]'))
    check(writes===1,label+': Update sent a proposal');fits()
    mark('gate comparison');store.navigate('scenario-gate');await until(()=>document.querySelector('[data-gate-review]')&&document.querySelector('[data-action=scheduler-gate-exception]'))
    check(document.querySelector('[data-gate-rule=unassigned] [data-gate-comparison]').textContent.includes('1'),label+': missing current measured share')
    check(document.querySelector('[data-gate-rule=hard] [data-gate-comparison]').textContent.includes('0'),label+': missing hard constraint comparison')
    check(document.querySelector('[data-gate-owner]').textContent.includes(language==='es-US'?'no proporcionados':'not supplied'),label+': invented gate owner')
    const exception=document.querySelector('[data-action=scheduler-gate-exception]');exception.focus();check(document.activeElement===exception,label+': exception cannot receive keyboard focus');exception.click()
    await until(()=>document.querySelector('[data-exception-draft] textarea'))
    const textarea=document.querySelector('[data-exception-draft] textarea');check(textarea.value.includes(language==='es-US'?'Solicito revisar':'Please review'),label+': draft did not translate');textarea.value='Please review the assumptions.';textarea.dispatchEvent(new Event('change',{bubbles:true}))
    check(document.querySelector('[data-exception-draft] textarea').value==='Please review the assumptions.',label+': draft edits lost')
    check(!document.querySelector('[data-exception-draft] button')&&!document.querySelector('[data-form=scenario-gate]')&&writes===1,label+': exception gained a send or gate mutation')
    for(const theme of ['daylight','midnight','access']){store.setTheme(theme);fits()}

   } else {
    check(document.querySelector('[data-schedule-review]'),label+': the inbox lacks recorded evidence')
    check(document.querySelector('[data-connected-gate]').textContent.includes(language==='es-US'?'Condiciones actuales':'Current gate'),label+': gate text did not translate')
    store.navigate('scenario-gate');await until(()=>document.querySelector('[data-request=recorded-scenario]'))
    check(document.querySelector('[data-unassigned]').textContent.includes('1'),label+': missing recorded share')
    check(!document.querySelector('[data-form=scenario-gate]')&&!document.querySelector('[data-form=scheduler-decision]'),label+': read-only gate gained an action')
    check(writes===0,label+': a read sent a request');fits()
   }
  }
  result({ok:true})
 }catch(error){result({error:error.stack})}
}

test('connected scheduler and registrar use recorded gate, room and proposal facts in Chrome across language, direction, theme and text-size preferences', { skip: !chrome, timeout: 180000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/connected-scheduler-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/connected-scheduler-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'scheduler-scenario-browser-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen()
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 600; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  for (const width of [320, 390, 767, 1024, 1440]) for (const role of ['scheduler', 'registrar']) for (const language of ['en-US', 'es-US']) for (const dir of ['ltr', 'rtl']) for (const textSize of [1, 2]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/connected-scheduler-probe?${new URLSearchParams({ role, language, dir, textSize: String(textSize) })}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, `${width}px: ${result.error}`)
    assert.equal(result.ok, true)
  }
})
