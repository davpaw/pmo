import { installablePilot } from './pwa-build.js'
import { fileURLToPath } from 'node:url'

/**
 * Vite settings every pilot module shares. A module's config passes its own
 * port and its own `import.meta.url`, and gets read access to the packages
 * folder so it can load the kernel and domains from source.
 */
export const pilotViteConfig = ({ port, metaUrl, installable }) => ({
  base: '/',
  plugins: installable ? [installablePilot(installable)] : [],
  envDir: fileURLToPath(new URL('../../../', import.meta.url)),
  server: { port, strictPort: true, fs: { allow: [fileURLToPath(new URL('../', metaUrl))] } },
  preview: { port: port - 1000, strictPort: true },
})
