import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/pilot-kernel/vite'

/** The recruiting module on its own, with the approvers it needs. Port 5191, no backend. */
export default defineConfig(pilotViteConfig({ port: 5191, metaUrl: import.meta.url }))
