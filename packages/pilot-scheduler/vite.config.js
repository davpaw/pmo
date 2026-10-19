import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The scheduler module on its own, with the people it needs. Port 5194, no backend. */
export default defineConfig(pilotViteConfig({ port: 5194, metaUrl: import.meta.url }))
