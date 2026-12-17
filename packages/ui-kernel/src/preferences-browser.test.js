import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome=[process.env.CHROME_PATH,'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'].filter(Boolean).find(path=>{try{accessSync(path);return true}catch{return false}})

// Runs as a real module in the browser; only synthetic fixture data is rendered.
const probe = async () => {
  const result = value => { document.querySelector('#result').textContent=JSON.stringify(value); parent.postMessage({localeProbe:value},location.origin) }
  const wait = async fn => { for(let n=0;n<500;n++){if(fn())return;await new Promise(resolve=>setTimeout(resolve,10))}throw Error('Shell did not settle') }
  try {
    const { bootstrap }=await import('/src/bootstrap.js')
    const { defineModule,html,renderApiRecord }=await import('/src/index.js')
    const { renderConnectionStatus }=await import('/src/mobile-runtime.js')
    const { shellMessage }=await import('/src/shell-copy.js')
    const clock='2026-01-01T01:30:00Z'
    const make=id=>defineModule({id,role:{id,label:'Fixture role',person:'Synthetic person',title:'Fixture',landing:'home'},routes:[{id:'home',label:'Fixture page'}],views:{home:state=>html(['<h1>Fixture</h1><textarea id="locale-draft" style="width:100%;max-width:100%"></textarea>','','',''],renderConnectionStatus({...state,connection:{online:true,lastCheckedAt:clock}}),renderApiRecord(Array.from({length:101},(_,i)=>i),0,state.preferences),shellMessage(state,'youAsked',{utterance:'<img src=x onerror=alert(1)>'}))}})
    const store=bootstrap({modules:[make('first'),make('second')],root:document.querySelector('#app')})
    // From 768px the personal choices are on the Preferences page the rail item opens (8.2.37); below it they stay in the compact menu.
    const wide=id=>innerWidth>=768?'page-'+id:id
    const openPrefs=async()=>{if(innerWidth>=768&&!document.querySelector('#page-language-select')){document.querySelector('.ds-rail [data-action="open-preferences"]').click()}await wait(()=>document.querySelector('#'+wide('language-select')))}
    await wait(()=>document.querySelector('.ds-rail [data-action="open-preferences"]'))
    if(!new URL(location.href).searchParams.has('reloaded'))document.querySelector('#locale-draft').value='Half-written reason'
    if(document.querySelector('#wide-language-select,.rail-prefs'))throw Error('The rail still holds the display controls')
    await openPrefs()
    const change=(id,value)=>{const field=document.getElementById(id);if(!field)throw Error('No control '+id+' on '+innerWidth+'px');field.value=value;field.focus();field.dispatchEvent(new Event('change',{bubbles:true}))}
    if(!new URL(location.href).searchParams.has('reloaded')) {
      change(wide('language-select'),'es-US')
      await wait(()=>document.documentElement.lang==='es-US')
      if(document.activeElement.id!==wide('language-select'))throw Error('Preference change lost focus')
      const key='highered-preferences-v1'
      const saved=JSON.parse(localStorage.getItem(key));saved.locale='de-DE';saved.timeZone='America/Los_Angeles'
      localStorage.setItem(key,JSON.stringify(saved));dispatchEvent(new StorageEvent('storage',{key}))
      await openPrefs()
      change(wide('language-select'),'en-US');change(wide('language-select'),'es-US')
      if(store.getState().preferences.locale!=='de-DE'||store.getState().preferences.timeZone!=='America/Los_Angeles')throw Error('Language overwrote an explicit formatting choice')
      const restored=JSON.parse(localStorage.getItem(key));delete restored.locale;delete restored.timeZone
      localStorage.setItem(key,JSON.stringify(restored));dispatchEvent(new StorageEvent('storage',{key}))
      await openPrefs()
      change(wide('theme-select'),'midnight')
      if(!document.querySelector('#'+wide('theme-select')))throw Error('Preferences page closed during selection')
      change(wide('text-size-select'),'2')
      document.querySelector('#'+wide('motion-select')).click()
      store.setRole('second')
      if(store.getState().preferences.textSize!==2)throw Error('Role switch lost preferences')
      // The page covers the fixture screen while it is open (8.2.37), so the draft typed before the preference changes is checked once the screen is back.
      if(document.querySelector('#locale-draft').value!=='Half-written reason')throw Error('Preference change lost a draft')
      await openPrefs()
      const write=Storage.prototype.setItem
      Storage.prototype.setItem=()=>{throw Error('blocked storage')}
      await openPrefs()
      change(wide('language-select'),'en-US');change(wide('text-size-select'),'1.5')
      if(store.getState().preferences.language!=='en-US'||store.getState().preferences.textSize!==1.5)throw Error('Blocked storage lost session choices')
      Storage.prototype.setItem=write;dispatchEvent(new StorageEvent('storage',{key}))
      store.setRole('first')
      store.setPreferences({language:'es-US',locale:'ar-EG',timeZone:'America/Los_Angeles'})
      const reference=new Intl.DateTimeFormat('ar-EG',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Los_Angeles'}).format(new Date(clock))
      if(!document.body.textContent.includes(reference))throw Error('Date ignored locale or zone')
      if(!document.body.textContent.includes(new Intl.NumberFormat('ar-EG').format(101)))throw Error('Count ignored locale')
      store.setPreferences({dir:'rtl'})
      if(document.documentElement.dir!=='rtl')throw Error('RTL did not apply')
      const frame=parent.document.querySelector('iframe')
      for(const width of [1024,768]) {
        frame.style.width=width+'px'
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        await openPrefs()
        const rect=document.querySelector('.prefs-display').getBoundingClientRect()
        if(document.documentElement.scrollWidth>document.documentElement.clientWidth+1||rect.left<0||rect.right>width+1)throw Error('Preferences page overflowed at '+width+'px / RTL / 200%')
      }
      for(const width of [320,390]) {
        frame.style.width=width+'px'
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        document.querySelector('#header-menu').open=true
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        const rect=document.querySelector('.header-menu-panel').getBoundingClientRect()
        if(document.documentElement.scrollWidth>document.documentElement.clientWidth+1||rect.left<0||rect.right>width+1)throw Error('Open menu overflowed at '+width+'px / RTL / 200%')
      }
      frame.style.width='390px'
      store.reset()
      if(store.getState().preferences.dir!=='rtl'||store.getState().preferences.textSize!==2)throw Error('Demo reset lost preferences')
      const url=new URL(location.href);url.searchParams.set('reloaded','1');location.replace(url.href);return
    }
    await wait(()=>document.documentElement.lang==='es-US'&&getComputedStyle(document.body).fontSize==='32px')
    const prefs=store.getState().preferences, text=document.body.textContent
    const found={language:document.documentElement.lang,dir:document.documentElement.dir,theme:document.documentElement.dataset.theme,size:prefs.textSize,motion:prefs.reducedMotion,font:getComputedStyle(document.documentElement).fontSize,bodyFont:getComputedStyle(document.body).fontSize,spanish:text.includes('Preguntar')&&text.includes('Tamaño del texto')&&text.includes('Tema'),safe:document.querySelectorAll('img[src="x"]').length===0,viewport:innerWidth,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1}
    result(found)
  } catch(error) { result({error:error.message}) }
}

test('real shell settings persist across reload, preserve drafts/focus, format data and apply across roles', {skip:!chrome,timeout:45000}, async t=>{
  const root=fileURLToPath(new URL('..',import.meta.url)),profile=mkdtempSync(join(tmpdir(),'kernel-locale-'))
  const server=await createServer({configFile:false,root,logLevel:'silent',server:{host:'127.0.0.1',port:0},plugins:[{name:'locale-shell-probe',configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
    const path=new URL(req.url,'http://localhost').pathname
    if(path==='/locale-probe'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><style>html,body{margin:0}#result{display:none}iframe{border:0;width:1024px;height:1200px}</style><pre id="result">PENDING</pre><iframe src="/locale-frame"></iframe><script>addEventListener("message",e=>{if(e.origin===location.origin&&e.data.localeProbe)document.getElementById("result").textContent=JSON.stringify(e.data.localeProbe)})</script>');return}
    if(path!=='/locale-frame')return next()
    const source='<!doctype html><html lang="en-US"><meta name="viewport" content="width=device-width"><style>#result{display:none}</style><div id="app"></div><pre id="result">PENDING</pre><script type="module">('+probe.toString()+')()</script></html>'
    res.setHeader('Content-Type','text/html');res.end(await vite.transformIndexHtml('/locale-frame',source))
  })}}]})
  let child, socket
  t.after(async()=>{
    socket?.close()
    if(child&&child.exitCode===null&&child.signalCode===null){const stopped=new Promise(resolve=>child.once('exit',resolve));child.kill();await stopped}
    await server.close();rmSync(profile,{recursive:true,force:true})
  })
  await server.listen();const port=server.httpServer.address().port
  // Poll a live browser instead of advancing virtual time: inherited font/layout
  // updates need real rendering frames, including after the iframe reloads.
  child=spawn(chrome,[`--user-data-dir=${profile}`,'--headless=new','--no-sandbox','--disable-gpu','--no-first-run','--no-default-browser-check','--window-size=500,1200','--remote-debugging-port=0','about:blank'],{stdio:'ignore'})
  const until=async fn=>{for(let n=0;n<300;n++){const value=await fn();if(value)return value;await new Promise(resolve=>setTimeout(resolve,50))}throw Error('Browser probe did not finish')}
  const debugPort=await until(()=>{try{return readFileSync(join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]}catch{return null}})
  const pages=await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()
  socket=new WebSocket(pages.find(page=>page.type==='page').webSocketDebuggerUrl)
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})})
  let sequence=0
  const pending=new Map()
  socket.addEventListener('message',event=>{const data=JSON.parse(event.data);const handlers=pending.get(data.id);if(handlers){pending.delete(data.id);data.error?handlers.reject(Error(data.error.message)):handlers.resolve(data.result)}})
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}))})
  await call('Page.navigate',{url:`http://127.0.0.1:${port}/locale-probe`})
  const encoded=await until(async()=>{const value=await call('Runtime.evaluate',{expression:'document.querySelector("#result")?.textContent',returnByValue:true});const text=value.result?.value;return text&&text!=='PENDING'?text:null})
  if(process.env.SHELL_LOCALE_SCREENSHOT){const shot=await call('Page.captureScreenshot');writeFileSync(process.env.SHELL_LOCALE_SCREENSHOT,Buffer.from(shot.data,'base64'))}
  const found=JSON.parse(encoded)
  assert.equal(found.error,undefined,found.error)
  assert.deepEqual(found,{language:'es-US',dir:'ltr',theme:'midnight',size:2,motion:true,font:'32px',bodyFont:'32px',spanish:true,safe:true,viewport:390,overflow:false})
})
