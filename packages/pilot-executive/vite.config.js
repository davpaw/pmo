import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The executive module on its own. Port 5187, no backend. */
export default defineConfig(pilotViteConfig({ port: 5187, metaUrl: import.meta.url }))
