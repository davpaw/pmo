import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// The connected Review queue (8.20.20) with a due time, overdue text and decided reviews, rendered by the real ui-governance code in a disposable headless Chrome. No user profile and no fixed port.
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((path) => path && existsSync(path))
const root = fileURLToPath(new URL('..', import.meta.url))
const asset = (path) => fileURLToPath(new URL(path, import.meta.url))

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

const fixture = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main id="app"></main><script type="module">
import '/@fs/${asset('../../shared-personalization/src/tokens.css')}';
import '/@fs/${asset('../../shared-ui/src/patterns.css')}';
import {toHtml} from '/@fs/${asset('../../shared-ui/src/index.js')}';
import {createPolicyWorkspace,policyWorkspaceResource} from '/src/policy-workspace.js';
const api=createPolicyWorkspace();
const long='registrar-office-of-institutional-research-and-assessment-1';
const sim={summary:{replayed:10,unchanged:7,looser:2,stricter:1}};
const drafts=[
 {id:'late',author:{id:'author-9'},status:'in_review',policy:{title:'Transcript release requires written consent',version:2},requiredReviews:2,reviews:[],submittedAt:'2026-12-10T12:00:00.000Z',updatedAt:'2026-12-10T12:00:00.000Z',dueAt:'2026-12-15T12:00:00.000Z',overdue:true,simulation:sim,capabilities:{review:false,actions:[]}},
 {id:'ontime',author:{id:'author-9'},status:'in_review',policy:{title:'Consent',version:1},requiredReviews:1,reviews:[],submittedAt:'2026-12-20T12:00:00.000Z',updatedAt:'2026-12-20T12:00:00.000Z',dueAt:'2026-12-25T12:00:00.000Z',overdue:false,simulation:sim,capabilities:{review:false,actions:[]}},
 {id:'done1',author:{id:'author-9'},status:'rejected',policy:{title:'Waivers',version:1},reviews:[{actorId:long,decision:'reject',rationale:'The waiver wording would loosen the consent rule for every office that holds transcripts.',at:'2026-12-13T09:00:00.000Z'}]},
 {id:'done2',author:{id:'author-9'},status:'draft',policy:{title:'Holds',version:3},reviews:[],reviewHistory:[{actorId:'rv-b',decision:'changes',rationale:'Name the offices',at:'2026-12-11T09:00:00.000Z'},{actorId:'rv-c',decision:'approve',rationale:'',at:'2026-12-10T09:00:00.000Z'}]}];
window.draw=(prefs,dir)=>{document.documentElement.dir=dir;document.documentElement.lang=prefs.language;document.querySelector('#app').innerHTML=toHtml(api.render(policyWorkspaceResource.id,{drafts},{route:'policy-review',actor:{id:'rv-z'},preferences:prefs,viewState:{},resources:{}}));window.ready=true};
window.ready=false;
</script></body></html>`

const launch = async (t) => {
  const server = await createServer({root,configFile:false,envFile:false,logLevel:'silent',server:{host:'127.0.0.1',port:0,strictPort:false,fs:{strict:false}},plugins:[{name:'overview-fixture',configureServer(server){
   server.middlewares.use('/__overview',async(req,res,next)=>{
    if (req.url?.includes('html-proxy')) return next()
    res.setHeader('Content-Type','text/html')
    res.end(await server.transformIndexHtml('/__overview/',fixture))
   })
  }}]})
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  const profile = await mkdtemp(join(tmpdir(), 'highered-governance-overview-test-'))
  const child = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  const exited = new Promise((resolve) => child.once('exit', resolve))
  t.after(async () => { child.kill(); await exited; await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); await server.close() })
  const endpoint = await new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error(`Chrome did not start: ${output.slice(-1000)}`)), 15000)
    child.once('error', (error) => { clearTimeout(timer); reject(error) })
    child.once('exit', () => { clearTimeout(timer); reject(new Error(`Chrome exited: ${output.slice(-1000)}`)) })
    child.stderr.on('data', (data) => { output += data; const match = /DevTools listening on (ws:\/\/\S+)/.exec(output); if (match) { clearTimeout(timer); resolve(match[1]) } })
  })
  const connection = await connect(endpoint)
  t.after(() => connection.socket.close())
  return async () => {
    const { targetId } = await connection.send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await connection.send('Target.attachToTarget', { targetId, flatten: true })
    const send = (method, params) => connection.send(method, params, sessionId)
    const evaluate = async (expression) => {
      const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text)
      return response.result.value
    }
    await send('Runtime.enable'); await send('Page.enable')
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: true })
    await send('Page.navigate', { url: `${origin}/__overview/` })
    const until = Date.now() + 15000
    while (Date.now() < until && (await evaluate('typeof window.draw')) !== 'function') await new Promise((resolve) => setTimeout(resolve, 50))
    return { send, evaluate }
  }
}

for (const dir of ['ltr', 'rtl']) for (const [language, due, overdue, count, heading, reject, noReason, dateLike] of [
  ['en-US', /Due Dec 25, 2026/, /Overdue since Dec 15, 2026/, /1 is overdue\./, 'Decided reviews', /Declined by registrar-office/, 'No reason recorded', /Dec 13, 2026/],
  ['es-US', /Vence el 25 dic 2026/, /Vencida desde el 15 dic 2026/, /1 está vencida\./, 'Revisiones decididas', /Rechazado por registrar-office/, 'Sin motivo registrado', /13 dic 2026/],
]) {
  test(`connected Review queue shows due and overdue in text and decided reviews at 320 px, 200% text, ${language} ${dir}`, { skip: chrome ? false : 'Chrome is not installed', timeout: 90000 }, async (t) => {
    const page = await (await launch(t))()
    await page.evaluate(`window.draw({language:${JSON.stringify(language)},locale:${JSON.stringify(language)},timeZone:'UTC'},${JSON.stringify(dir)})`)
    await page.evaluate(`document.documentElement.style.fontSize='200%'`)
    const result = await page.evaluate(`(()=>{
      const doc=document.documentElement,app=document.querySelector('#app')
      const clipped=[...app.querySelectorAll('*')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&(r.right>doc.clientWidth+1||r.left<-1)}).map(el=>el.tagName+'.'+(el.getAttribute('data-due')||''))
      const buttons=[...app.querySelectorAll('button')].map(el=>Math.round(el.getBoundingClientRect().height))
      const dues=[...app.querySelectorAll('[data-due]')].map(el=>({kind:el.dataset.due,text:el.textContent.trim()}))
      const decided=document.querySelector('[data-decided-reviews]')
      return {text:app.textContent,dues,decided:decided?decided.textContent:null,items:decided?decided.querySelectorAll('li').length:0,overflow:doc.scrollWidth-doc.clientWidth,clipped,buttons,width:doc.clientWidth,dir:getComputedStyle(app).direction,h1:app.querySelectorAll('h1').length}
    })()`)
    assert.equal(result.width, 320); assert.equal(result.dir, dir); assert.equal(result.h1, 1)
    assert.ok(result.overflow <= 0, `no horizontal scroll, got ${result.overflow}`); assert.deepEqual(result.clipped, [])
    assert.ok(result.buttons.every((height) => height >= 44), `44px targets: ${result.buttons}`)
    assert.deepEqual(result.dues.map((entry) => entry.kind), ['overdue', 'due'])
    assert.match(result.dues[0].text, overdue); assert.match(result.dues[1].text, due)
    assert.match(result.text, count)
    assert.ok(result.decided.includes(heading) && result.items === 3, result.decided)
    assert.match(result.decided, reject); assert.match(result.decided, dateLike); assert.ok(result.decided.includes(noReason))
    assert.ok(result.decided.indexOf('Waivers') < result.decided.indexOf('Holds'), 'newest first')
    assert.doesNotMatch(result.text, /undefined|NaN|\[object/)
  })
}
