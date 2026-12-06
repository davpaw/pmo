import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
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
window.paths=[];window.readStatus=200;
window.store=createHost({modules:[policyModule],platform:{url:location.origin,development:true,fetchImpl:async url=>{
 const u=new URL(url);window.paths.push(u.pathname+u.search);
 const body=u.pathname.endsWith('session') ? {actor:{id:'author',roles:['policy-author']}} : u.pathname.endsWith('/effective') ? {scope:{organizationId:'campus'},at:'2026-12-05',precedence:'Compatible obligations accumulate',rows:[{id:'release',inherited:true,applies:true,reason:'Inherited from college'}]} : {rows,total:1,versions:1,groups:{active:1},at:'2026-12-05',taxonomy:{categories:['privacy'],frameworks:['ferpa']}};
 return {status:u.pathname.endsWith('session') ? 200 : window.readStatus,json:async()=>body};
}}});
mountHost({root:document.querySelector('#app'),store:window.store});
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
