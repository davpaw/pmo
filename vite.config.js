import { defineConfig } from 'vite'

/**
 * Root app — the "Opening Portal" role-aware shell.
 *
 * Ports are pinned and `strictPort` is on because four surfaces run at once for
 * a demo. Three of them previously fell through to vite's 4173/5173 defaults
 * and collided, so whichever started second silently landed on a different port
 * and any written-down URL was wrong.
 *
 * Demo port map (see docs/MVP-DEMO-PLAN.md):
 *   root shell             dev 5170 / preview 4170
 *   student-portal         dev 5171 / preview 4171
 *   campus-life            dev 5172 / preview 4172
 *   file-ingestion-manager dev 5173 / preview 4173
 */
export default defineConfig({
  // Served from one origin under this path by scripts/serve-demo.mjs.
  // localStorage and BroadcastChannel are origin-scoped, and a port is part of
  // the origin — running the surfaces on separate ports meant they shared
  // nothing, so cross-surface state was impossible.
  base: '/',
  server: { port: 5170, strictPort: true },
  preview: { port: 4170, strictPort: true },
})
