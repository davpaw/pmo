import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// The connected Overview (8.20.18) rendered by the real ui-governance code in a disposable headless Chrome. No user profile and no fixed port.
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
import {renderPolicyMonitor} from '/src/policy-monitor.js';
const long='registrar-office-of-institutional-research-and-assessment-1';
const body={schemaVersion:'2026-12-06.policy-assurance.v1',at:'2026-12-06',counts:{policies:3,findings:0},coverage:{universe:'unknown',denominator:0,reports:[]},ownerQueue:[],queues:[],reminders:[],monitor:{configured:false},unassessed:[],policyListTotal:60,policyList:[
 {policyId:'transcript-release',version:3,title:'Transcript release requires written consent',ownerId:long,effectiveFrom:'2026-03-01',changes:[{version:3,at:'2026-03-02T10:00:00Z',by:long},{version:2,at:'2026-02-01',by:null}]},
 {policyId:'consent',version:1,title:'Consent',ownerId:null,effectiveFrom:null,changes:[]}]};
window.draw=(prefs,dir)=>{document.documentElement.dir=dir;document.documentElement.lang=prefs.language;document.querySelector('#app').innerHTML=toHtml(renderPolicyMonitor(body,{preferences:prefs}));window.ready=true};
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

for (const [language, dir, owner, effective, change] of [['en-US', 'ltr', 'Owner: Not recorded', 'In force since Not recorded', 'No changes are recorded.'], ['es-US', 'rtl', 'Responsable: No registrado', 'Vigente desde No registrado', 'No hay cambios registrados.']]) {
  test(`connected Overview per-policy rows fit 320 px at 200% text in ${language} ${dir}`, { skip: chrome ? false : 'Chrome is not installed', timeout: 90000 }, async (t) => {
    const page = await (await launch(t))()
    await page.evaluate(`window.draw({language:${JSON.stringify(language)},locale:${JSON.stringify(language)}},${JSON.stringify(dir)})`)
    await page.evaluate(`document.documentElement.style.fontSize='200%'`)
    const result = await page.evaluate(`(()=>{
      const list=document.querySelector('[data-assurance-policies]'),rows=[...list.children],doc=document.documentElement
      const clipped=[...list.querySelectorAll('*')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&(r.right>doc.clientWidth+1||r.left<-1)}).map(el=>el.tagName)
      const buttons=[...list.querySelectorAll('button')].map(el=>Math.round(el.getBoundingClientRect().height))
      return {rows:rows.length,text:list.textContent,overflow:doc.scrollWidth-doc.clientWidth,clipped,buttons,dir:getComputedStyle(list).direction,width:doc.clientWidth,heading:document.querySelector('#assurance-policies').textContent,status:document.querySelector('[role=status]')?.textContent}
    })()`)
    assert.equal(result.width, 320); assert.equal(result.rows, 2); assert.equal(result.dir, dir)
    assert.ok(result.overflow <= 0, `no horizontal scroll, got ${result.overflow}`); assert.deepEqual(result.clipped, [])
    assert.ok(result.buttons.every((height) => height >= 44), `44px targets: ${result.buttons}`)
    assert.ok(result.text.includes(owner) && result.text.includes(effective) && result.text.includes(change), result.text)
    assert.match(result.text, language === 'en-US' ? /Owner: registrar-office-of-institutional-research-and-assessment-1/ : /Responsable: registrar-office-of-institutional-research-and-assessment-1/)
    assert.match(result.text, language === 'en-US' ? /Mar 1, 2026/ : /1 mar 2026/)
    assert.match(result.status, language === 'en-US' ? /Showing 2 policies of 60/ : /Se muestran 2 políticas de 60/)
    assert.equal(result.heading, language === 'en-US' ? 'Policies you can read' : 'Políticas que puede leer')
  })
}
