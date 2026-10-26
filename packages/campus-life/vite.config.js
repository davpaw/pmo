import { defineConfig, loadEnv } from 'vite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { resolveInstitutionPolicyData } from '../../src/contracts/front-door-policies.js'


// Read only non-secret, validated rule data into the client bundle.
const root = fileURLToPath(new URL('../../', import.meta.url))
const definitions = (mode) => {
  const env = { ...loadEnv(mode, root, ''), ...process.env }
  const reference = env.HIGHERED_INSTITUTION_POLICY_FILE
  const data = resolveInstitutionPolicyData(reference ? JSON.parse(readFileSync(resolve(root, reference), 'utf8')) : {})
  return { 'import.meta.env.HIGHERED_CONDUCT_STANDARD': JSON.stringify(data.conduct) }
}

/**
 * Campus Life.
 *
 * Ports pinned with strictPort so all four demo surfaces can run together;
 * see docs/MVP-DEMO-PLAN.md for the full port map.
 */
export default defineConfig(({ mode }) => ({
  define: definitions(mode),
  // Served from one origin under this path by scripts/serve-demo.mjs.
  // localStorage and BroadcastChannel are origin-scoped, and a port is part of
  // the origin — running the surfaces on separate ports meant they shared
  // nothing, so cross-surface state was impossible.
  base: '/campus/',
  server: { port: 5172, strictPort: true },
  preview: { port: 4172, strictPort: true },
}))
