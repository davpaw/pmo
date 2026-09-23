import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { createPittCatalogApi } from './server/pitt-catalog-api.js'

const catalogRoot = fileURLToPath(new URL('.', import.meta.url))
const queryProjectRoot = fileURLToPath(new URL('../../../projects/query', import.meta.url))

export default defineConfig(async ({ command }) => {
  const pittCatalogApi = command === 'serve' ? await createPittCatalogApi() : null
  return {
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
        allow: [catalogRoot, queryProjectRoot],
      },
    },
  }
})
