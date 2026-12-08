import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { pmoPlanAssetsPlugin } from './src/node/plan-assets.js'
import { createSnapshotMiddleware } from './src/node/snapshot-http.js'
import { pmoRepositoryPlugin } from './src/node/repository-http.js'
import { pmoPrPlugin } from './src/node/pr-http.js'
import { pmoArchitecturePlugin } from './src/node/architecture-http.js'
import { pmoAgentPlugin } from './src/node/agent-http.js'
import { pmoPlanPlugin } from './src/node/plan-http.js'
import { pmoEntityPlugin, createEntityService } from './src/node/entity-http.js'
import { scanHigherEdEntities } from './src/node/highered-entities.js'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const entityService = createEntityService({ scan: () => scanHigherEdEntities({ root: repoRoot }) })
const entityArtifact = { name: 'highered-entity-artifact', generateBundle() {
  this.emitFile({ type: 'asset', fileName: 'data/entities.json', source: JSON.stringify(scanHigherEdEntities({ root: repoRoot, mode: 'static' })) })
} }
const entityPresentation = { name: 'highered-entity-presentation', transformIndexHtml() { return [{ tag: 'style', children: '.entities{min-width:0}.entities code,.entities dd,.entities li,.entities p{overflow-wrap:anywhere}.entity-canvas{height:28rem;min-width:0;border:1px solid var(--border)}.entity-table{overflow:auto;max-width:100%}.entities aside{padding:var(--space-3);background:var(--surface-1)}.entities button:focus-visible,.entities input:focus-visible,.entities select:focus-visible,.entities a:focus-visible{outline:3px solid var(--text);outline-offset:3px}@media(prefers-reduced-motion:reduce){.entities *{animation:none!important;transition:none!important}}', injectTo: 'head' }] } }

// The app reads data/*.json (committed) and public/data/live.json (generated, git-ignored).
// The agent endpoint (/api/agent/*) is served by the dev and preview servers; its key never reaches the browser.
export default defineConfig({
  base: '/',
  plugins: [pmoPlanAssetsPlugin({ root: fileURLToPath(new URL('.', import.meta.url)) }), entityArtifact, entityPresentation, pmoEntityPlugin({ root: repoRoot, service: entityService }), pmoPlanPlugin({ root: repoRoot }), pmoArchitecturePlugin({ root: repoRoot }), pmoAgentPlugin({ root: repoRoot, entityService }), pmoPrPlugin({ root: repoRoot }), pmoRepositoryPlugin({ root: repoRoot }), { name: 'pmo-snapshot', configureServer(server) { server.middlewares.use(createSnapshotMiddleware({ root: repoRoot })) }, configurePreviewServer(server) { server.middlewares.use(createSnapshotMiddleware({ root: repoRoot })) } }],
  server: { port: 5199, strictPort: true },
  preview: { port: 4199, strictPort: true },
})
