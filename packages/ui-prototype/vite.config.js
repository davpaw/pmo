import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

const packagesRoot = fileURLToPath(new URL('../', import.meta.url))

/**
 * Pilot UI prototype. Runs on its own port beside the four existing surfaces
 * (5170-5173); it shares nothing with them and has no backend.
 */
export default defineConfig({
  base: '/',
  server: { port: 5174, strictPort: true, fs: { allow: [packagesRoot] } },
  preview: { port: 4174, strictPort: true },
})
