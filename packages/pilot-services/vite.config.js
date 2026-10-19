import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The student-services modules on their own, with the people they need. Port 5196, no backend. */
export default defineConfig(pilotViteConfig({ port: 5196, metaUrl: import.meta.url }))
