import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/ui-kernel/vite'

/** The money modules on their own, with the people they need. Port 5195, no backend. */
export default defineConfig(pilotViteConfig({ port: 5195, metaUrl: import.meta.url }))
