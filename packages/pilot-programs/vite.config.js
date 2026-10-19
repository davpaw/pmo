import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The programs module on its own, with the reviewers it needs. Port 5192, no backend. */
export default defineConfig(pilotViteConfig({ port: 5192, metaUrl: import.meta.url }))
