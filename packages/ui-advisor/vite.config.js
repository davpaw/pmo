import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/ui-kernel/vite'

/** The advisor module on its own. Port 5182, no backend. */
export default defineConfig(pilotViteConfig({ port: 5182, metaUrl: import.meta.url, installable: { id: 'advisor', name: 'HigherEd Advisor' } }))
