import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The auditor module on its own. Port 5185, no backend. */
export default defineConfig(pilotViteConfig({ port: 5185, metaUrl: import.meta.url }))
