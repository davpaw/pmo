import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { createServer } from 'vite'
import { physicalFixture } from '../test-helpers/entity-physical-fixture.js'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find((path) => { try { accessSync(path); return true } catch { return false } })

test('physical ER and security layers render declared keys, owners and unknowns with accessible tables', { skip: !chrome, timeout: 45000 }, async (t) => {
  const root = fileURLToPath(new URL('../..', import.meta.url)), profile = mkdtempSync(join(tmpdir(), 'pmo-physical-browser-'))
  const metadata = physicalFixture()
  metadata.entities[0].name = '<img src=x onerror=alert(1)>'
  const snapshot = { ...metadata, identity: 'a'.repeat(64), generatedAt: '2026-12-04T12:00:00.000Z', revision: null, workingTree: 'synthetic public schema fixture', stale: true, warnings: [], mode: 'static' }
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'physical-er-browser-probe', configureServer(vite) {
    vite.middlewares.use(async (req, res, next) => {
      if (new URL(req.url, 'http://localhost').pathname !== '/physical-probe') return next()
      const html = `<!doctype html><html lang="en" data-theme="midnight" dir="rtl"><meta name="viewport" content="width=device-width"><div id="app"></div><pre id="result">PENDING</pre><script type="module">
        import {createEntityClient} from '/src/entities.js'; import {mountEntities} from '/src/entities/viewer.jsx'; import '/src/style.css';
        const snapshot=${JSON.stringify(snapshot)}, client=createEntityClient({fetchImpl:async()=>({ok:true,json:async()=>({snapshot})})});
        const wait=async(fn)=>{for(let n=0;n<300;n++){if(fn())return;await new Promise(r=>setTimeout(r,20))}throw Error('View did not settle')};
        try {
          await client.load(); client.update({selected:'person'}); mountEntities(document.querySelector('#app'),client);
          await wait(()=>document.querySelector('[aria-label="Diagram view"]'));
          const mode=document.querySelector('[aria-label="Diagram view"]');mode.value='table';mode.dispatchEvent(new Event('change',{bubbles:true}));
          await wait(()=>document.querySelectorAll('.physical-node').length===2);
          const security=[...document.querySelectorAll('fieldset label')].find(label=>label.textContent.trim()==='security').querySelector('input'); security.click();
          await wait(()=>document.querySelector('[aria-label="Declared field security"]'));
          const tableGraph=[...document.querySelectorAll('.physical-node')].map(node=>node.textContent).join(' ');
          const panel=document.querySelector('[aria-label="Declared field security"]');
          const result={tables:tableGraph.includes('public.people')&&tableGraph.includes('public.units'),keys:tableGraph.includes('PK')&&tableGraph.includes('FK'),owner:panel.textContent.includes('Records Office'),declared:panel.textContent.includes('not verified'),fk:document.querySelector('[aria-label="Declared physical storage"]').textContent.includes('people_unit_fk'),safe:document.querySelectorAll('img[src="x"]').length===0,night:getComputedStyle(document.querySelector('.react-flow__node-default')).backgroundColor!=='rgb(255, 255, 255)',accessibleTables:document.querySelectorAll('aside table').length};
          mode.value='csv';mode.dispatchEvent(new Event('change',{bubbles:true}));await wait(()=>document.querySelectorAll('.physical-node').length===1&&document.querySelector('.physical-node').textContent.includes('people.csv'));result.csv=true;
          const target=[...document.querySelectorAll('[aria-label="Declared physical storage"] button')].find(button=>button.textContent.includes('units'));target.click();
          await wait(()=>client.state.selected==='unit'&&document.querySelector('[aria-label="Declared field security"]').textContent.includes('unknown'));result.unknown=true;
          mode.value='table';mode.dispatchEvent(new Event('change',{bubbles:true}));client.update({selected:'person'});await wait(()=>document.querySelectorAll('.physical-node').length===2);
          document.querySelector('#result').textContent=JSON.stringify(result);
        } catch(error){document.querySelector('#result').textContent=JSON.stringify({error:error.message})}
      </script></html>`
      res.setHeader('Content-Type', 'text/html');res.end(await vite.transformIndexHtml('/physical-probe',html))
    })
  } }] })
  t.after(async () => { await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen()
  const port = server.httpServer.address().port
  const { stdout } = await promisify(execFile)(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--window-size=1200,1000', ...(process.env.PMO_PHYSICAL_SCREENSHOT ? [`--screenshot=${process.env.PMO_PHYSICAL_SCREENSHOT}`] : []), '--virtual-time-budget=12000', '--dump-dom', `http://127.0.0.1:${port}/physical-probe`], { timeout: 35000, maxBuffer: 3 * 1024 * 1024 })
  const encoded = /<pre id="result">([^<]+)<\/pre>/.exec(stdout)?.[1]
  assert.ok(encoded && encoded !== 'PENDING', stdout.slice(-2500))
  const result = JSON.parse(encoded.replaceAll('&quot;', '"').replaceAll('&amp;', '&'))
  assert.equal(result.error, undefined, result.error)
  for (const key of ['tables', 'keys', 'owner', 'declared', 'fk', 'safe', 'night', 'csv', 'unknown']) assert.equal(result[key], true, key)
  assert.ok(result.accessibleTables >= 3)
})
