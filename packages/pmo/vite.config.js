import { defineConfig } from 'vite'

// Static app: reads data/*.json (committed) and public/data/live.json (generated, git-ignored).
export default defineConfig({
  base: '/',
  server: { port: 5199, strictPort: true },
  preview: { port: 4199, strictPort: true },
})
