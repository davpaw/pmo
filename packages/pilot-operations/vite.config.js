import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The operations module on its own. Port 5186, no backend. */
export default defineConfig(pilotViteConfig({ port: 5186, metaUrl: import.meta.url }))
