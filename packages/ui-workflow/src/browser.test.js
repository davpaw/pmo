import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { createServer } from 'vite'
import { createPlatformApi, createPlatformStorage, withAuthContext, credentialHash } from '@highered/platform-server'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

test('browser mounts the real configured workflow, delegates native forms and renders safe accessible proposal details on a phone', { skip: !chrome, timeout: 60000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'workflow-browser-')), profile = mkdtempSync(join(tmpdir(), 'workflow-chrome-'))
  const at = new Date().toISOString()
  const authenticator = { authenticate() { return withAuthContext({ id: 'browser-author', kind: 'person', roles: ['institution-admin'] }, { kind: 'token', key: credentialHash('test', 'browser-author'), issuedAt: at, expiresAt: null, stepUpAt: at }) } }
  const api = createPlatformApi({ storage: createPlatformStorage({ root: dir }), authenticator, now: () => at })
  const server = await createServer({ configFile: false, root, server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent', plugins: [{ name: 'local-workflow-probe', configureServer(s) {
    s.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url, 'http://localhost')
      if (url.pathname.startsWith('/v1/')) {
        let text = ''; for await (const chunk of req) text += chunk
        const response = await api.handle({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body: text ? JSON.parse(text) : null })
        res.statusCode = response.status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(response.body)); return
      }
      if (url.pathname !== '/workflow-probe') return next()
      const html = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><div id="app"></div><pre id="result">PENDING</pre><script type="module">
        import { createHost } from '/@fs/${fileURLToPath(new URL('../../ui-kernel/src/index.js', import.meta.url))}';
        import { mountHost } from '/@fs/${fileURLToPath(new URL('../../ui-kernel/src/bootstrap.js', import.meta.url))}';
        import { workflowDesignerModule, workflowReviewerModule } from '/src/index.js';
        const wait = async predicate => { for(let n=0;n<150;n++) { if(predicate()) return; await new Promise(r=>setTimeout(r,20)); } throw Error('Timed out waiting for rendered command'); };
        try {
          const store = createHost({ modules: [workflowDesignerModule, workflowReviewerModule], platform: { url: location.origin, development: true } });
          mountHost({ root: document.querySelector('#app'), store }); await store.ready;
          const f = document.querySelector('[data-form="api-wf-create"]'); f.elements.title.value = '<img src=x onerror=alert(1)>Workflow'; f.requestSubmit();
          await wait(()=>store.getState().detail?.data?.draft);
          const d = store.getState().detail.data.draft;
          const proposal = document.querySelector('[data-form="api-wf-propose"]'); proposal.elements.request.value = 'Rename finish to Closed'; proposal.requestSubmit();
          await wait(()=>store.getState().detail?.data?.draft?.pendingChange);
          document.querySelector('[data-action="api-wf-apply"]').click();
          await wait(()=>store.getState().detail?.data?.draft?.workspace.graph.nodes.at(-1).label === 'Closed');
          const app = document.querySelector('#app'), ids = [...app.querySelectorAll('[id]')].map(e=>e.id);
          const result = { proposalApplied: true, draftId: d.id.startsWith('wf-'), injectedImages: app.querySelectorAll('img[src="x"]').length, uniqueIds: new Set(ids).size===ids.length, styles: document.styleSheets.length, overflow: document.documentElement.scrollWidth > innerWidth + 2, badText: /undefined|\\[object Object\\]|NaN/.test(app.textContent) };
          document.querySelector('#result').textContent = JSON.stringify(result);
        } catch(e) { document.querySelector('#result').textContent = JSON.stringify({error:e.message}); }
      </script></html>`
      res.setHeader('Content-Type', 'text/html'); res.end(await s.transformIndexHtml(url.pathname, html))
    })
  } }] })
  t.after(async () => { await server.close(); rmSync(dir, { recursive: true, force: true }); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen()
  const address = server.httpServer.address()
  const { stdout } = await promisify(execFile)(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--window-size=390,844', '--virtual-time-budget=15000', '--dump-dom', `http://127.0.0.1:${address.port}/workflow-probe`], { timeout: 45000, maxBuffer: 2 * 1024 * 1024 })
  const encoded = /<pre id="result">([^<]+)<\/pre>/.exec(stdout)?.[1]
  assert.ok(encoded && encoded !== 'PENDING', stdout.slice(-3000))
  const result = JSON.parse(encoded.replaceAll('&quot;', '"').replaceAll('&amp;', '&'))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.proposalApplied, true)
  assert.equal(result.draftId, true)
  assert.equal(result.injectedImages, 0)
  assert.equal(result.uniqueIds, true)
  assert.ok(result.styles > 0)
  assert.equal(result.overflow, false)
  assert.equal(result.badText, false)
})
