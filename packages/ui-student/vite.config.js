import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/ui-kernel/vite'

/** The student module on its own. Port 5181, no backend. */
export default defineConfig(pilotViteConfig({ port: 5181, metaUrl: import.meta.url, installable: { id: 'student', name: 'HigherEd Student' } }))
