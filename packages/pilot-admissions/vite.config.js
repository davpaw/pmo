import { defineConfig, loadEnv } from 'vite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { resolveInstitutionPolicyData } from '../../src/contracts/front-door-policies.js'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'


// Read only non-secret, validated rule data into the client bundle.
const root = fileURLToPath(new URL('../../', import.meta.url))
const definitions = (mode) => {
  const env = { ...loadEnv(mode, root, ''), ...process.env }
  const reference = env.HIGHERED_INSTITUTION_POLICY_FILE
  const data = resolveInstitutionPolicyData(reference ? JSON.parse(readFileSync(resolve(root, reference), 'utf8')) : {})
  return { 'import.meta.env.HIGHERED_ADMISSIONS_CRITERIA': JSON.stringify(data.admissions) }
}

/** The admissions module on its own. Port 5189, no backend. */
export default defineConfig(({ mode }) => ({ ...pilotViteConfig({ port: 5189, metaUrl: import.meta.url }), define: definitions(mode) }))
