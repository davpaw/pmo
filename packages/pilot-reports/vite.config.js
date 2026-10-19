import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The reports modules on their own, with the people they need. Port 5198, no backend. */
export default defineConfig(pilotViteConfig({ port: 5198, metaUrl: import.meta.url }))
