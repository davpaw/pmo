import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/ui-kernel/vite'

/** The educator module on its own. Port 5200, no backend. */
export default defineConfig(pilotViteConfig({ port: 5200, metaUrl: import.meta.url, installable: { id: 'educator', name: 'HigherEd Educator' } }))
