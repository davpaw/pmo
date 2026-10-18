import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The registrar module on its own. Port 5183, no backend. */
export default defineConfig(pilotViteConfig({ port: 5183, metaUrl: import.meta.url }))
