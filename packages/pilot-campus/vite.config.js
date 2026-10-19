import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The campus modules on their own, with the people they need. Port 5197, no backend. */
export default defineConfig(pilotViteConfig({ port: 5197, metaUrl: import.meta.url }))
