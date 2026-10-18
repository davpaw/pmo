import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The policy author module on its own. Port 5184, no backend. */
export default defineConfig(pilotViteConfig({ port: 5184, metaUrl: import.meta.url }))
