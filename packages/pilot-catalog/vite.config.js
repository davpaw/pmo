import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The catalog module on its own, with the people it needs. Port 5193, no backend. */
export default defineConfig(pilotViteConfig({ port: 5193, metaUrl: import.meta.url }))
