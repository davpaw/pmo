import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The financial aid module on its own. Port 5190, no backend. */
export default defineConfig(pilotViteConfig({ port: 5190, metaUrl: import.meta.url }))
