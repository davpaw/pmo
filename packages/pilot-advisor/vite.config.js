import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The advisor module on its own. Port 5182, no backend. */
export default defineConfig(pilotViteConfig({ port: 5182, metaUrl: import.meta.url }))
