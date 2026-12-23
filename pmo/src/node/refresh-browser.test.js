import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

test('real PMO buttons refresh the canonical roadmap and decisions across routes without a page reload', { skip: !chrome, timeout: 60000 }, async t => {
  const root = fileURLToPath(new URL('../..', import.meta.url)), profile = mkdtempSync(join(tmpdir(), 'pmo-refresh-browser-'))
  const plan = JSON.parse(readFileSync(join(root, 'data/plan.json')))
  plan.workstreams[0].epics[0].steps.push({ id: '1.1.999', title: 'Browser decision fixture', kind: 'decision', status: 'roadmap', modules: ['pmo'], questions: [{ id: 'q', blocking: true, ask: 'Browser fixture question' }], effort: { size: 'S' }, risk: { level: 'low' }, value: { score: 3 } })
  const completed = structuredClone(plan); completed.workstreams[0].epics[0].steps.at(-1).status = 'complete'
  const catalog = JSON.parse(readFileSync(join(root, 'data/catalog.generated.json')))
  let facts = 0, forced = 0
  const tracking = done => ({ schemaVersion: 1, repository: 'fixture/pmo', checkedAt: new Date(Date.now() - 5000).toISOString(), mainOid: 'a'.repeat(40), ok: true, approvedPlan: done ? completed : plan, pullRequests: [{ number: 123, kind: 'plan', title: 'Browser scope review', url: 'https://example.test/123', state: done ? 'MERGED' : 'OPEN', mergeVerified: done, blocks: [] }] })
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'refresh-browser-fixture', configureServer(vite) {
    vite.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url, 'http://localhost').pathname
      if (path.startsWith('/api/') || path === '/data/live.json') {
        res.setHeader('content-type', 'application/json')
        if (path === '/api/pmo/snapshot') { facts++; await new Promise(r => setTimeout(r, 100)); res.end(JSON.stringify({ generatedAt: new Date().toISOString(), canonicalHead: 'a'.repeat(40), approvedPlan: facts > 1 ? completed : plan, catalog })); return }
        if (path === '/api/pmo/prs') { if (req.method === 'POST') forced++; await new Promise(r => setTimeout(r, 100)); if (forced > 1) { res.statusCode = 503; res.end('{}'); return }; res.end(JSON.stringify({ pullRequests: tracking(forced > 0) })); return }
        res.statusCode = 404; res.end('{}'); return
      }
      if (path !== '/refresh-probe') return next()
      const html = `<!doctype html><html><meta name="viewport" content="width=device-width"><div id="app"></div><pre id="result">PENDING</pre><script type="module">
      window.setInterval=()=>0;
      await import('/src/main.js');
      let stage='initial load';
      const wait=async(fn)=>{for(let n=0;n<400;n++){if(fn())return;await new Promise(r=>setTimeout(r,20))}throw Error('Refresh view did not settle at '+stage+': '+document.body.textContent.slice(0,800))};
      const check=(value,message)=>{if(!value)throw Error(message)};
      try {
        await wait(()=>document.body.textContent.includes('Browser fixture question')&&document.querySelector('[data-refresh-status="facts"]').textContent.includes('Roadmap snapshot')&&document.querySelector('[data-refresh-status="prs"]').textContent.includes('checked'));
        stage='manual roadmap refresh';document.querySelector('[data-refresh]').click();
        check(document.querySelector('[data-refresh]').disabled,'roadmap refresh did not disable immediately');
        check(document.querySelector('[data-refresh-status="facts"]').textContent.includes('Refreshing'),'no pending roadmap feedback');
        await wait(()=>!document.body.textContent.includes('Browser fixture question')&&!document.querySelector('[data-refresh]').disabled);
        stage='decisions route';location.hash='#/decisions';await wait(()=>document.querySelector('[data-pr-refresh]'));
        document.querySelector('[data-pr-refresh]').click();
        check(document.querySelector('[data-pr-refresh]').disabled,'PR refresh did not disable immediately');
        check(document.querySelector('[data-refresh-status="prs"]').textContent.includes('Refreshing'),'no PR pending feedback');
        stage='PR sync';await wait(()=>document.querySelector('[data-refresh-status="prs"]').textContent.includes('synced'));
        stage='overview route';location.hash='#/overview';await wait(()=>document.body.textContent.includes('Needs a human decision'));
        const decisions=[...document.querySelectorAll('section')].find(el=>el.querySelector('h2')?.textContent==='Needs a human decision');
        check(!decisions.textContent.includes('Browser scope review'),'merged scope decision still shown');
        stage='roadmap route';location.hash='#/roadmap';await wait(()=>document.querySelector('[data-filter="roadmap.status"]'));
        const filter=document.querySelector('[data-filter="roadmap.status"]');
        check(JSON.stringify([...filter.options].map(o=>o.text))===JSON.stringify(['Completed','Roadmap','All']),'wrong status options');
        check(filter.value==='roadmap','wrong status filter default');
        filter.value='all';
        filter.dispatchEvent(new Event('change',{bubbles:true}));
        await wait(()=>document.querySelector('.steps a[href="#/steps/1.1.999"]'));
        check(!document.body.textContent.includes('Jump to module:'),'obsolete jump links');
        location.hash='#/decisions';await wait(()=>document.querySelector('[data-pr-refresh]'));
        document.querySelector('[data-pr-refresh]').click();
        stage='failed PR refresh';await wait(()=>document.querySelector('[data-refresh-status="prs"]').textContent.includes('failed'));
        check(!document.querySelector('[data-pr-refresh]').disabled,'failed refresh stayed disabled');
        document.querySelector('#result').textContent=JSON.stringify({passed:true});
      }catch(error){document.querySelector('#result').textContent=JSON.stringify({error:error.message})}
      </script></html>`
      res.setHeader('content-type', 'text/html'); res.end(await vite.transformIndexHtml(req.url, html))
    })
  } }] })
  t.after(async () => { await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen()
  const { stdout } = await promisify(execFile)(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--virtual-time-budget=18000', '--dump-dom', `http://127.0.0.1:${server.httpServer.address().port}/refresh-probe`], { timeout: 45000, maxBuffer: 3*1024*1024 })
  const encoded = /<pre id="result">([^<]+)<\/pre>/.exec(stdout)?.[1]
  assert.ok(encoded && encoded !== 'PENDING', stdout.slice(-1800))
  const result = JSON.parse(encoded.replaceAll('&quot;', '"').replaceAll('&amp;', '&'))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.passed, true)
})
