import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { createPittCatalogApi } from './server/pitt-catalog-api.js'

const catalogRoot = fileURLToPath(new URL('.', import.meta.url))
const queryProjectRoot = fileURLToPath(new URL('../../../projects/query', import.meta.url))
const workspacePackagesRoot = fileURLToPath(new URL('../', import.meta.url))
const mapViewsRoot = fileURLToPath(new URL('../map-views/src/index.js', import.meta.url))
const scheduleOptimizerRoot = fileURLToPath(new URL('../schedule-optimizer/src/index.js', import.meta.url))

export default defineConfig(async ({ command }) => {
  const pittCatalogApi = command === 'serve' ? await createPittCatalogApi() : null
  return {
    resolve: {
      // Workspace packages are symlinked from the monorepo root. Resolve Map
      // Views explicitly so Vite's dev import analysis does not depend on a
      // server-start-time node_modules scan.
      alias: {
        '@highered/map-views': mapViewsRoot,
        '@highered/schedule-optimizer': scheduleOptimizerRoot,
      },
    },
    plugins: pittCatalogApi ? [{
      name: 'pitt-catalog-api',
      configureServer(server) {
        server.middlewares.use('/api/catalog', (request, response, next) => {
          request.url = `/api/catalog${request.url || ''}`
          pittCatalogApi(request, response, next)
        })
      },
    }] : [],
    server: {
      fs: {
        allow: [catalogRoot, queryProjectRoot, workspacePackagesRoot],
      },
    },
  }
})
