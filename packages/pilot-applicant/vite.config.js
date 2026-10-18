import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The applicant module on its own. Port 5188, no backend. */
export default defineConfig(pilotViteConfig({ port: 5188, metaUrl: import.meta.url }))
