import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

const packagesRoot = fileURLToPath(new URL('../', import.meta.url))

/**
 * Pilot UI prototype. Runs on its own port beside the four existing surfaces
 * (5170-5173); it shares nothing with them and has no backend.
 * ai-first.html is the AI-first shell prototype for approval (step 8.2.15), added beside the pilot.
 */
export default defineConfig({
  base: '/',
  server: { port: 5174, strictPort: true, fs: { allow: [packagesRoot] } },
  preview: { port: 4174, strictPort: true },
  build: { rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), aiFirst: fileURLToPath(new URL('./ai-first.html', import.meta.url)) } } },
})
