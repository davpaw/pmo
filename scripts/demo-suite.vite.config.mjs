// Vite settings for the buyer-demo copy of ui-suite (see packages/platform-server/src/demo-suite.js).
// The browser talks to the platform server through this server's own origin, so the sign-in cookie, CORS and the
// redirect address all stay on one origin. DEMO_API_ORIGIN is set by the launcher; nothing here is a secret.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loopbackRedirect } from '../packages/ui-suite/src/loopback-host.js'

const root = fileURLToPath(new URL('..', import.meta.url))

// One host name for the whole sign-in: a request at localhost (or any name but 127.0.0.1) is sent to the same address on 127.0.0.1.
const loopbackOnly = {
  name: 'loopback-only',
  configureServer: (server) => {
    server.middlewares.use((req, res, next) => {
      const to = loopbackRedirect(req.headers.host, req.url)
      if (!to) return next()
      res.statusCode = 302
      res.setHeader('location', to)
      res.end()
    })
  },
}

export default {
  plugins: [loopbackOnly],
  root: path.join(root, 'packages/ui-suite'),
  envDir: false,
  logLevel: 'warn',
  server: {
    host: '127.0.0.1',
    fs: { allow: [root] },
    proxy: { '/v1/': { target: process.env.DEMO_API_ORIGIN } },
  },
}
