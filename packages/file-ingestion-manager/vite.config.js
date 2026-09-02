import { defineConfig } from 'vite'

/**
 * File Ingestion Manager.
 *
 * Ports pinned with strictPort so all four demo surfaces can run together;
 * see docs/MVP-DEMO-PLAN.md for the full port map.
 */
export default defineConfig({
  // Served from one origin under this path by scripts/serve-demo.mjs.
  // localStorage and BroadcastChannel are origin-scoped, and a port is part of
  // the origin — running the surfaces on separate ports meant they shared
  // nothing, so cross-surface state was impossible.
  base: '/ingest/',
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
})
