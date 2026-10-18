import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The admissions module on its own. Port 5189, no backend. */
export default defineConfig(pilotViteConfig({ port: 5189, metaUrl: import.meta.url }))
