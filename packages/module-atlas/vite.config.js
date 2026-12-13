import { defineConfig, loadEnv } from 'vite'
import { pilotViteConfig } from '@highered/ui-kernel/vite'
import { localPlatformProxy } from './dev-proxy.js'

export const atlasViteConfig = ({ platformUrl = '' } = {}) => {
  const config = pilotViteConfig({ port: 5200, metaUrl: import.meta.url })
  const proxy = localPlatformProxy(platformUrl)
  return {
    ...config,
    define: { __ATLAS_LOCAL_PROXY__: JSON.stringify(Boolean(proxy)), 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(platformUrl) },
    server: { ...config.server, host: '127.0.0.1', ...(proxy ? { proxy: { '/v1': proxy } } : {}) },
    plugins: [{
      name: 'atlas-local-origin',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (request.headers.host?.startsWith('127.0.0.1:')) {
            response.writeHead(307, { location: `http://localhost:${server.httpServer.address().port}${request.url}` })
            response.end()
          } else next()
        })
      },
    }],
  }
}

export default defineConfig(({ mode }) => {
  const { envDir } = pilotViteConfig({ port: 5200, metaUrl: import.meta.url })
  return atlasViteConfig({ platformUrl: loadEnv(mode, envDir, 'VITE_').VITE_PLATFORM_API_URL || '' })
})
